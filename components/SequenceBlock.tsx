import { usePageSize } from "@/components/home/day/pageSize"
import { MonoLink, MonoText } from "@/components/home/day/parts"
import { StartBar, usePaper } from "@/components/paper"
import { Facts, HoldDot, RichLine, SectionLabel, SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { AttemptBoxes } from "@/components/workout/AttemptBoxes"
import { StepDeck } from "@/components/workout/Steps"
import { useHeaderRest } from "@/components/workout/useHeaderRest"
import { twoLines } from "@/components/workout/WorkoutHero"
import { paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { BoulderLevelOptions } from "@/utils/boulderColours"
import { noteSteps } from "@/utils/blockNotes"
import { sequenceLevelColour } from "@/utils/sprayBlocks"
import { PlacedHold, SprayWallBuilder } from "@/components/SprayWallBuilder"
import { SprayWallViewer } from "@/components/SprayWallViewer"
import VideoRecorder from "@/components/VideoRecorder"
import type { Attempt } from "@/hooks/WorkoutHook"
import { useBlockTimer, useRestPause } from "@/utils/blockTimer"
import {
  getSessions, getSprayRoute, getSprayRoutes, getSprayWall, saveSprayRoute,
  SprayRouteRow, SprayWallRow,
} from "@/services/BoulderGraphService"
import { RoutePickerModal } from "@/components/workoutBlocks"
import { ConsumeAuth } from "@/components/auth-context"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Alert, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { shared_stylesSheet, TopBar } from "@/utils/BlockStyles"
import { saveVideoLocally } from "@/utils/saveVideo"
import {
  parseVariations,
  variationHolds,
  availableVariations,
  VARIATION_LABEL,
  VARIATION_KEYS,
  type RouteVariations,
  type VariationKey,
} from "@/utils/sequenceVariations"
import { findBlockRuns, type BlockRun } from "@/utils/blockHistory"
import {
  isEarlyFall, pickRoute, routesVisibleTo, suggestNextSequence,
  type RouteInfo, type SequenceSuggestion,
} from "@/utils/progression/sequence"
import { useNextBlockLabel, useNextBlockSub } from "@/utils/blockNav"

const SEQUENCE_HERO = require("@/assets/images/sequenceBlockPicture.jpeg")

const WALL_IMAGE = require("@/assets/images/spraywall.jpg")

type SequencePhase = "choose_route" | "intro" | "active" | "recording" | "rest1" | "review"
type Outcome = "sent" | "fell"

interface Props {
  block: any
  logAttempt: (attempt: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => void
  restTimeRemaining: number | null
  startRestTimer: (duration: number) => void
  attempts: Attempt[]
  goToNextBlock: () => void
  goToPreviousBlock?: () => void
}

export function SequenceBlock({
  block,
  logAttempt,
  restTimeRemaining,
  startRestTimer,
  attempts,
  goToNextBlock,
  goToPreviousBlock,
}: Props) {
  const C = useC()
  const shared_styles = useSheet(shared_stylesSheet)
  const styles = useSheet(sheet)
  const nextLabel = useNextBlockLabel("Continue")
  const nextSub = useNextBlockSub()
  const t = usePaper()
  const targetAttempts: number = block.targetAttempts ?? 5
  const restTime: number       = block.restTime ?? 120
  const { User } = ConsumeAuth()

  // The route id in effect for this run. Normally just the coach-assigned
  // block.routeId, but when the block was authored with no fixed route
  // (athleteChoosesRoute), it starts empty and is filled in once the athlete
  // picks or builds a sequence — or, on resume, recovered from whichever
  // route earlier attempts were logged against.
  // On resume, the route of the *last* logged attempt — the athlete may have
  // been moved to an easier route mid-block (see dropALevel).
  const [effectiveRouteId, setEffectiveRouteId] = useState<string>(
    () => [...attempts].reverse().find((a) => a.routeId)?.routeId || block.routeId || ""
  )
  const needsRouteChoice = !!block.athleteChoosesRoute && !effectiveRouteId

  // Attempts on the route currently being climbed. Moving to an easier route
  // mid-block restarts the count, so the attempt target, dots and RPE timing
  // all work off the trailing run of attempts logged on this route — the
  // block's full attempt list (shown in review) still keeps every route.
  const routeStart = (() => {
    let i = attempts.length
    while (i > 0 && (attempts[i - 1].routeId ?? "") === effectiveRouteId) i--
    return i
  })()
  const routeAttempts = attempts.slice(routeStart)
  const attemptsDone  = routeAttempts.length

  // Revisiting a block that already met its target lands on the review state
  // (not the logging UI), so attempts are preserved and can't be over-logged.
  // A block with no route chosen yet opens on the picker instead of the intro.
  const [phase, setPhase]               = useState<SequencePhase>(() => {
    if (attemptsDone >= targetAttempts) return "review"
    if (needsRouteChoice) return "choose_route"
    return "intro"
  })
  const [pendingVideoUri, setPendingVideoUri] = useState<string | null>(null)
  const blockTimer = useBlockTimer()
  const rest = useRestPause()
  const [outcome, setOutcome]           = useState<Outcome | null>(null)
  const [highPoint, setHighPoint]       = useState<number>(1)
  const [rpe, setRpe]                   = useState<string>("")
  const [rest1Step, setRest1Step]       = useState<"outcome" | "rpe">("outcome")
  // While the questions are up, the rest's clock is the header's pill.
  useHeaderRest({ active: phase === "rest1", total: restTime, remaining: restTimeRemaining, rest })

  // Route variations + which one we're on. The block was authored with a
  // snapshot of routeHolds (the original) at design time, but the route may
  // have been edited since — we re-fetch by routeId on mount for the current
  // variations. We start on the coach-chosen variation (default Original) —
  // or the suggested one, see below; the in-session early-fall step-down and
  // the manual switcher move between the available variations from there.
  const [variations, setVariations] = useState<RouteVariations>(() => {
    try { return { original: JSON.parse(block.routeHolds ?? "[]") } } catch { return { original: [] } }
  })
  const [activeVariation, setActiveVariation] = useState<VariationKey>(
    VARIATION_KEYS.includes(block.startingVariation) ? block.startingVariation : "original"
  )
  const holds: PlacedHold[] = variationHolds(variations, activeVariation)
  const availableVars = availableVariations(variations)

  // In-session step-down (spec §3.2b), replacing the old blind "how did that
  // feel?" calibration: a fall in the first third of the sequence on the
  // first attempt drops to Easier; the same on the first Easier attempt moves
  // to a route one level down and restarts the attempts. "off" once the first
  // attempt went fine, and on resume (not reconstructed from the log).
  const [earlyCheck, setEarlyCheck] = useState<"first" | "first_on_easier" | "off">(() => attempts.length > 0 ? "off" : "first")
  const [varMenuOpen, setVarMenuOpen] = useState(false)

  // Between-session suggestion (spec §3.2a): the athlete's history on this
  // block + the routes they can see. Loaded once; the suggested route and
  // starting variation are preloaded, with a banner that stays until the
  // athlete chooses the authored route instead. Not applied on resume.
  const [allRoutes, setAllRoutes] = useState<Map<string, RouteInfo>>(new Map())
  const [runs, setRuns] = useState<BlockRun[]>([])
  const [suggestion, setSuggestion] = useState<SequenceSuggestion | null>(null)
  const [suggestionReady, setSuggestionReady] = useState(attempts.length > 0)

  const [routeName, setRouteName] = useState<string>(block.routeName ?? "")
  const [refreshing, setRefreshing] = useState(false)
  // Seed from the wall snapshot stored on the block (captured at design time) so
  // the real wall renders on first paint — no flash of the bundled placeholder
  // while the route → wall fetch resolves. Falls back to the placeholder only
  // for older blocks authored before the snapshot existed.
  const [wallImageSource, setWallImageSource] = useState<any>(
    block.wallImageUri ? { uri: block.wallImageUri } : WALL_IMAGE
  )
  const [wallSize, setWallSize] = useState<{ w: number; h: number } | null>(
    block.wallWidth && block.wallHeight ? { w: block.wallWidth, h: block.wallHeight } : null
  )

  // Resume: restore the variation the athlete was on from the last attempt.
  useEffect(() => {
    if (attemptsDone === 0) return
    const v = [...attempts].reverse().find((a) => a.variation)?.variation as VariationKey | undefined
    if (v) setActiveVariation(v)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let cancelled = false
    const fresh = attempts.length === 0
    Promise.all([getSessions(), getSprayRoutes()])
      .then(([sessions, routeRows]) => {
        if (cancelled) return
        const routes = routesVisibleTo(routeRows, User?.$id)
        const history = findBlockRuns(sessions, { type: "sequence", blockName: block.blockName, libraryBlockId: block.libraryBlockId })
        setAllRoutes(routes)
        setRuns(history)
        if (!fresh) return
        const sug = suggestNextSequence(history, routes)
        if (!sug) return
        setSuggestion(sug)
        if (sug.route) {
          setEffectiveRouteId(sug.route.id)
          setRouteName(sug.route.name)
          setActiveVariation(sug.startVariation)
          if (block.athleteChoosesRoute) setPhase("intro")
        }
      })
      .catch(console.error)
      .finally(() => { if (!cancelled) setSuggestionReady(true) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Override: the athlete chooses their own sequence in the route picker.
  // There's no "use the planned sequence" — the coach already approved or
  // adjusted the suggestion in the editor. The banner goes once they pick;
  // closing the picker brings the suggestion back.
  const [declined, setDeclined] = useState<SequenceSuggestion | null>(null)
  function declineSuggestion() {
    setDeclined(suggestion)
    setSuggestion(null)
    setPhase("choose_route")
  }
  function closePicker() {
    if (!declined) { goToPreviousBlock?.(); return }
    setSuggestion(declined)
    setDeclined(null)
    setPhase("intro")
  }

  // Change the variation later — requires confirmation since it affects the
  // rest of the sets.
  function requestChangeVariation(key: VariationKey) {
    setVarMenuOpen(false)
    if (key === activeVariation) return
    Alert.alert(
      "Change variation?",
      "Are you sure you want to change your selected variation? This will affect all remaining sets.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Change", style: "destructive", onPress: () => setActiveVariation(key) },
      ],
    )
  }

  async function applyRouteRow(row: Awaited<ReturnType<typeof getSprayRoute>>) {
    setVariations(parseVariations(row))
    if (row.name) setRouteName(row.name)
    if (row.wallId) {
      const wall = await getSprayWall(row.wallId)
      if (wall?.imageUri) setWallImageSource({ uri: wall.imageUri })
      if (wall?.width && wall?.height) setWallSize({ w: wall.width, h: wall.height })
    }
  }

  async function refreshRoute() {
    if (!effectiveRouteId || refreshing) return
    setRefreshing(true)
    try {
      await applyRouteRow(await getSprayRoute(effectiveRouteId))
    } catch { /* keep current */ }
    finally { setRefreshing(false) }
  }

  useEffect(() => {
    if (!effectiveRouteId) return
    let cancelled = false
    getSprayRoute(effectiveRouteId)
      .then((row) => { if (!cancelled) applyRouteRow(row) })
      .catch(() => {/* keep snapshot on failure */})
    return () => { cancelled = true }
  }, [effectiveRouteId])

  // Athlete-picked (or freshly built) sequence, for blocks authored with no
  // fixed route. Sets the id first — the effect above then fetches its
  // current holds/wall the same way a coach-assigned route would be.
  function chooseRoute(route: SprayRouteRow, wall?: SprayWallRow | null) {
    setEffectiveRouteId(route.$id)
    setRouteName(route.name)
    if (wall?.imageUri) setWallImageSource({ uri: wall.imageUri })
    if (wall?.width && wall?.height) setWallSize({ w: wall.width, h: wall.height })
    setActiveVariation("original")
    setPhase("intro")
  }

  const [creatingRoute, setCreatingRoute] = useState<{ wall: SprayWallRow | null } | null>(null)
  const [savingRoute, setSavingRoute] = useState(false)
  // Saving closes two nested native <Modal>s at once (the builder, then the
  // picker underneath it) — races on iOS the same way the coach-side builder
  // does, so there too we defer the selection to onDismiss.
  const pendingRouteRef = useRef<{ route: SprayRouteRow; wall: SprayWallRow | null } | null>(null)

  async function saveNewRoute(name: string, data: { variations: RouteVariations; level: number; type: string }) {
    if (!name.trim()) { Alert.alert("Name required", "Give the sequence a name before saving."); return }
    const holdsToSave = data.variations.original ?? []
    const extras = { level: data.level, type: data.type, variations: data.variations, athleteId: User?.$id }
    setSavingRoute(true)
    try {
      const wall = creatingRoute?.wall ?? null
      const created = await saveSprayRoute(name.trim(), holdsToSave, wall?.$id, extras)
      if (Platform.OS === "ios") {
        pendingRouteRef.current = { route: created, wall }
        setCreatingRoute(null)
      } else {
        chooseRoute(created, wall)
        setCreatingRoute(null)
      }
    } catch (e) {
      Alert.alert("Error", "Could not save the sequence. Try again.")
      console.error(e)
    } finally {
      setSavingRoute(false)
    }
  }

  const moveSlots = moveCount(holds)
  // The reach to the top/finish hold isn't a "move" but you can still fall on
  // it, so add one extra step when the route has a finish hold.
  const hasFinish = holds.some((h) => h.type === "finish")
  const maxMove   = Math.max(1, moveSlots + (hasFinish ? 1 : 0))
  // RPE is only asked on the second and final attempts of the sequence.
  const askRpe    = attemptsDone === 1 || attemptsDone + 1 >= targetAttempts

  // The rest countdown now lives inside the active phase (a pill timer), so the
  // logging step (rest1) just starts the timer; when it expires the active
  // screen flips from "Rest" back to "Climb" on its own.
  function enterRest() {
    setOutcome(null)
    setHighPoint(1)
    setRpe("")
    setRest1Step("outcome")
    startRestTimer(restTime)
    setPhase("rest1")
  }

  // Second half of the in-session step-down: a route of the same type one
  // level down on the same wall, with the attempts starting over. Returns
  // whether it moved.
  function dropALevel(): boolean {
    const current = allRoutes.get(effectiveRouteId)
    const lower = current?.level != null && current.level > 1
      ? pickRoute(allRoutes, current, current.level - 1, runs)
      : null
    if (!lower) {
      setEarlyCheck("off")
      Alert.alert("Keep going", "There's no easier saved sequence to move to — carry on with this one.")
      return false
    }
    setEffectiveRouteId(lower.id)
    setRouteName(lower.name)
    setActiveVariation("original")
    setEarlyCheck("first")
    Alert.alert("Easier sequence", `Moving to ${lower.name} (level ${lower.level}). Your attempts start over.`)
    return true
  }

  function handleSaveAttempt() {
    const success = outcome === "sent"
    const isLast  = attemptsDone + 1 >= targetAttempts
    logAttempt({
      success,
      video: pendingVideoUri ?? undefined,
      rpe: rpe ? Number(rpe) : undefined,
      highPoint: outcome === "fell" ? highPoint : undefined,
      routeId: effectiveRouteId,
      variation: activeVariation,
    })
    setPendingVideoUri(null)

    let movedRoute = false
    if (earlyCheck !== "off") {
      const fellEarly = !success && isEarlyFall(highPoint, maxMove)
      if (!fellEarly) setEarlyCheck("off")
      else if (earlyCheck === "first" && activeVariation !== "easy" && availableVars.includes("easy")) {
        setActiveVariation("easy")
        setEarlyCheck("first_on_easier")
        Alert.alert("Easier variation", "You came off in the first third — switching to the Easier variation.")
      } else {
        movedRoute = dropALevel()
      }
    }

    // On the last set there's no next attempt, so skip the rest and go straight
    // to review (unless the attempts just restarted on an easier route).
    // Otherwise return to the active screen, which shows the running rest
    // timer as a pill until it expires.
    setPhase(isLast && !movedRoute ? "review" : "active")
  }

  // ── 0. Choose route — only for blocks authored with no fixed sequence ────────

  // Hold the picker until the suggestion has loaded — it may pick the route.
  if (phase === "choose_route" && !suggestionReady) {
    return (
      <View style={[shared_styles.screen, { justifyContent: "center" }]}>
        <ActivityIndicator color={C.green} />
      </View>
    )
  }

  if (phase === "choose_route") {
    return (
      <>
        <RoutePickerModal
          onSelect={(route, wall) => { setDeclined(null); chooseRoute(route, wall) }}
          onClose={closePicker}
          onCreateNew={(wall) => setCreatingRoute({ wall: wall ?? null })}
        />
        <Modal
          visible={creatingRoute !== null}
          animationType="slide"
          presentationStyle="fullScreen"
          onRequestClose={() => setCreatingRoute(null)}
          onDismiss={() => {
            const pending = pendingRouteRef.current
            if (!pending) return
            pendingRouteRef.current = null
            chooseRoute(pending.route, pending.wall)
          }}
        >
          {creatingRoute && (
            <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
              <SprayWallBuilder
                imageSource={creatingRoute.wall?.imageUri ? { uri: creatingRoute.wall.imageUri } : WALL_IMAGE}
                onBack={() => setCreatingRoute(null)}
                onSave={saveNewRoute}
                saving={savingRoute}
              />
            </SafeAreaView>
          )}
        </Modal>
      </>
    )
  }

  // ── 1. Intro ──────────────────────────────────────────────────────────────────

  if (phase === "intro") {
    return (
      <SequenceStart
        block={block}
        name={suggestion?.route?.name ?? routeName}
        level={suggestion?.route?.level ?? allRoutes.get(effectiveRouteId)?.level ?? null}
        starts={availableVars.includes(activeVariation) ? activeVariation : "original"}
        moves={moveSlots}
        suggestion={suggestion}
        onOwn={declineSuggestion}
        ready={suggestionReady}
        onBack={goToPreviousBlock}
        onStart={() => { blockTimer.start(); setPhase("active") }}
      />
    )
  }

  // ── 2. Active ─────────────────────────────────────────────────────────────────
  // On the wall (board "attempt 3, go climb", Federico 2026-12-12): the
  // attempt as the name, the attempts as boxes, a strip over the wall (the
  // rest while it runs, then a mint "Go climb"), the wall the full width,
  // the camera circle beside Register attempt.

  if (phase === "active") {
    // The first attempt never rests (ignores any leftover timer from a prior block).
    const resting = attemptsDone > 0 && (restTimeRemaining ?? 0) > 0
    const restDisplay = resting
      ? `${Math.floor(restTimeRemaining! / 60)}:${String(restTimeRemaining! % 60).padStart(2, "0")}`
      : null
    // While resting the controls look disabled, but tapping offers to skip the
    // rest and go straight on to the action they tapped (record / register).
    const onControlPress = (action: () => void) => {
      if (resting) {
        Alert.alert(
          "Skip rest?",
          "You're still resting. Skip the rest and continue?",
          [
            { text: "Keep resting", style: "cancel" },
            { text: "Skip rest", style: "destructive", onPress: () => { startRestTimer(0); action() } },
          ],
        )
        return
      }
      action()
    }
    const results = Array.from({ length: attemptsDone }, (_, i) => !!routeAttempts[i]?.success)
    return (
      <View style={shared_styles.screen}>
        <TopBar
          title={`Attempt ${Math.min(attemptsDone + 1, targetAttempts)}`}
          l2={[`of ${targetAttempts}`, routeName].filter(Boolean).join(" · ")}
          heroMax={48}
          onBack={() => setPhase("intro")}
        />
        <AttemptBoxes results={results} total={targetAttempts} height={48} style={{ marginHorizontal: 24, marginTop: 14 }} />
        {resting ? (
          <Pressable
            onPress={rest.toggle}
            accessibilityRole="button"
            accessibilityLabel={rest.paused ? "Resume rest" : "Pause rest"}
            style={{ marginTop: 12, height: 44, backgroundColor: t.inputFill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}
          >
            <Ionicons name={rest.paused ? "play" : "pause"} size={16} color={t.ink} />
            <Text style={{ fontFamily: font.black, fontSize: 20, letterSpacing: 1, textTransform: "uppercase", color: t.ink }}>
              {rest.paused ? `Paused · ${restDisplay}` : `Rest · ${restDisplay}`}
            </Text>
          </Pressable>
        ) : (
          <View style={{ marginTop: 12, height: 44, backgroundColor: t.mint, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
            <Ionicons name="arrow-up" size={18} color="#1D1430" />
            <Text style={{ fontFamily: font.black, fontSize: 20, letterSpacing: 1, textTransform: "uppercase", color: "#1D1430" }}>Go climb</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <SprayWallViewer imageSource={wallImageSource} holds={holds} style={{ flex: 1 }} freeGesture naturalSize={wallSize} />
          {!!effectiveRouteId && (
            <Pressable style={styles.reloadBtn} onPress={refreshRoute} hitSlop={8} accessibilityLabel="Reload the sequence">
              <Ionicons name={refreshing ? "sync" : "refresh"} size={20} color="#fff" />
            </Pressable>
          )}
          {/* Variation — only once the first attempt (and its early-fall
              check) is done. */}
          {attemptsDone > 0 && availableVars.length > 1 && (
            <View style={{ position: "absolute", left: 14, bottom: 12 }}>
              {varMenuOpen && (
                <View style={{ marginBottom: 8, borderRadius: 16, backgroundColor: t.paper, borderWidth: 1.5, borderColor: t.outline, overflow: "hidden" }}>
                  {availableVars.map((k, i) => (
                    <Pressable
                      key={k}
                      onPress={() => requestChangeVariation(k)}
                      style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: t.hairline }}
                    >
                      <Text style={{ flex: 1, fontFamily: activeVariation === k ? font.bold : font.body, fontSize: 15, color: t.ink }}>{VARIATION_LABEL[k]}</Text>
                      {activeVariation === k && <Ionicons name="checkmark" size={16} color={t.ink} />}
                    </Pressable>
                  ))}
                </View>
              )}
              <Pressable
                onPress={() => setVarMenuOpen((o) => !o)}
                accessibilityRole="button"
                style={{ alignSelf: "flex-start", height: 40, borderRadius: 20, backgroundColor: "rgba(242,241,240,0.92)", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14 }}
              >
                <Text style={{ fontFamily: font.bold, fontSize: 14, color: "#1D1430" }}>Variation: {VARIATION_LABEL[activeVariation]}</Text>
                <Ionicons name={varMenuOpen ? "chevron-up" : "chevron-down"} size={14} color="#1D1430" />
              </Pressable>
            </View>
          )}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, opacity: resting ? 0.6 : 1 }}>
          <Pressable
            onPress={() => onControlPress(() => setPhase("recording"))}
            accessibilityRole="button"
            accessibilityLabel="Record"
            style={({ pressed }) => ({
              width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderColor: t.outline,
              backgroundColor: pressed ? t.inputFill : t.paper, alignItems: "center", justifyContent: "center",
            })}
          >
            <Ionicons name="camera-outline" size={24} color={t.ink} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <StartBar label="Register attempt" sub="Then: how did it go?" icon="add" onPress={() => onControlPress(enterRest)} />
          </View>
        </View>
      </View>
    )
  }

  // ── 3. Recording ──────────────────────────────────────────────────────────────

  if (phase === "recording") {
    return (
      <VideoRecorder
        onFinish={async (uri: string) => {
          const saved = await saveVideoLocally(uri, "sequence", { projectName: routeName })
          setPendingVideoUri(saved ?? uri)
          enterRest()
        }}
        onClose={() => setPhase("active")}
      />
    )
  }

  // ── 4. Rest phase 1 — data entry ──────────────────────────────────────────────
  // While the rest runs (its clock is the header's pill): how did it go
  // (Sent / Fell as boxes, the high point as a stepper), then how hard.

  if (phase === "rest1") {
    const n = attemptsDone + 1
    const footer = (label: string, sub: string | undefined, icon: "arrow-forward" | "checkmark", onPress: () => void, disabled: boolean) => (
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
        <StartBar label={label} sub={sub} icon={icon} onPress={onPress} disabled={disabled} />
      </View>
    )

    // ── Step 1: outcome
    if (rest1Step === "outcome") {
      return (
        <View style={shared_styles.screen}>
          <TopBar title="How did it go?" l2={`Attempt ${n} of ${targetAttempts} · rest`} />
          <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 26, paddingBottom: 16 }}>
            <BigBoxes options={[{ key: "sent", label: "Sent" }, { key: "fell", label: "Fell" }]} value={outcome} onPick={(o) => setOutcome(o as Outcome)} height={56} size={17} label="How did it go?" />
            {outcome === "fell" && (
              <>
                <SettingName style={{ marginTop: 30 }}>High point</SettingName>
                <SettingHelp>The last move you held.</SettingHelp>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 12 }}>
                  <StepCircle sign="−" label="One less" onPress={() => setHighPoint((p) => Math.max(1, p - 1))} />
                  <View style={{ flex: 1, alignItems: "center" }}>
                    <Text style={{ fontFamily: font.black, fontSize: 34, lineHeight: 38, color: t.heroInk }}>
                      {hasFinish && highPoint === maxMove ? "Top" : `Move ${highPoint}`}
                    </Text>
                    {!(hasFinish && highPoint === maxMove) && <MonoText size={10}>{`of ${maxMove}`}</MonoText>}
                  </View>
                  <StepCircle sign="+" label="One more" onPress={() => setHighPoint((p) => Math.min(maxMove, p + 1))} />
                </View>
              </>
            )}
          </ScrollView>
          {footer(
            askRpe ? "Next" : "Save",
            askRpe ? "How hard was it?" : `Attempt ${n} of ${targetAttempts}`,
            askRpe ? "arrow-forward" : "checkmark",
            () => { if (!outcome) return; if (askRpe) setRest1Step("rpe"); else handleSaveAttempt() },
            !outcome,
          )}
        </View>
      )
    }

    // ── Step 2: RPE
    return (
      <View style={shared_styles.screen}>
        <TopBar title="How hard was it?" l2="Rate this set only — not the whole block" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 26, paddingBottom: 16 }}>
          <SectionLabel>RPE</SectionLabel>
          <BigBoxes options={["6", "7", "8", "9", "10"].map((v) => ({ key: v, label: v }))} value={rpe || null} onPick={setRpe} height={64} size={22} label="RPE" style={{ marginTop: 10 }} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 10 }}>
            <MonoText size={9.5}>Hard</MonoText>
            <MonoText size={9.5}>Max</MonoText>
          </View>
          <MonoLink label="Back to how it went" onPress={() => setRest1Step("outcome")} style={{ marginTop: 26 }} />
        </ScrollView>
        {footer("Save", `Attempt ${n} of ${targetAttempts}`, "checkmark", handleSaveAttempt, !rpe)}
      </View>
    )
  }

  // ── 5. Review ─────────────────────────────────────────────────────────────────

  if (phase === "review") {
    const sent = attempts.filter((a) => a.success).length
    return (
      <View style={shared_styles.screen}>
        <TopBar title={`${sent} sent`} l2={`Of ${attempts.length} attempt${attempts.length !== 1 ? "s" : ""}${routeName ? ` · ${routeName}` : ""}`} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 26, paddingBottom: 16 }}>
          <AttemptBoxes results={attempts.map((a) => !!a.success)} total={attempts.length} now={false} height={52} />
          <View style={{ marginTop: 18 }}>
            {attempts.map((a, i) => (
              <React.Fragment key={i}>
                {/* Marks where the athlete was moved to an easier route mid-block. */}
                {i > 0 && (a.routeId ?? "") !== (attempts[i - 1].routeId ?? "") && (
                  <MonoText size={10} style={{ paddingVertical: 10 }}>
                    {`Moved to ${allRoutes.get(a.routeId ?? "")?.name ?? "an easier sequence"}`}
                  </MonoText>
                )}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderTopColor: t.hairline }}>
                  <MonoText size={10.5} color={t.ink}>{String(i + 1).padStart(2, "0")}</MonoText>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: font.bold, fontSize: 17, color: t.ink }}>{a.success ? "Sent" : "Fell"}</Text>
                    {!a.success && a.highPoint != null && (
                      <MonoText size={9.5}>
                        {hasFinish && a.highPoint === maxMove ? "at the top" : `at move ${a.highPoint}${maxMove > 1 ? ` / ${maxMove}` : ""}`}
                      </MonoText>
                    )}
                  </View>
                  {a.rpe != null && <MonoText size={10} color={t.ink}>{`RPE ${a.rpe}`}</MonoText>}
                  {a.video && <Ionicons name="videocam-outline" size={16} color={t.ink} />}
                </View>
              </React.Fragment>
            ))}
          </View>
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
          <StartBar label={nextLabel} sub={nextSub ?? undefined} icon="arrow-forward" onPress={goToNextBlock} />
        </View>
      </View>
    )
  }

  return null
}

// Restyle canvas (board "Sequence starts"): the photo on top, the paper
// over it with the block's name big, last time and next in light type
// (key words heavy), today's sequence as a row with its colour and the
// version it starts on, then moves · attempts · rest as facts. The phone in
// the coach's form shows it too (components/blockForm/AthletePhone.tsx).
export function SequenceStart({ block, name, level, starts, moves, suggestion, onOwn, ready = true, step, onBack, onStart }: {
  block: { blockName?: string; description?: string; targetAttempts?: number; restTime?: number }
  name: string
  level: number | null
  starts: VariationKey
  /** Count matches as two moves — same rule as the fall tracker. */
  moves: number
  suggestion?: SequenceSuggestion | null
  onOwn?: () => void
  /** Wait for the suggestion so the route can't change after Start. */
  ready?: boolean
  /** The step on show, when something else picks it. */
  step?: number
  onBack?: () => void
  onStart: () => void
}) {
  const t = usePaper()
  const shared_styles = useSheet(shared_stylesSheet)
  const colour = BoulderLevelOptions.find((o) => o.value === sequenceLevelColour(level))
  const steps = noteSteps(block.description)
  const attempts = block.targetAttempts ?? 5
  const rest = block.restTime ?? 120
  // Sized so its longest word fits: "Sequence" itself is a hair too wide at 56.
  const { width } = usePageSize()
  const title = block.blockName || "Sequence"
  const hero = twoLines(title, Math.min(345, width - 48), 56)
  return (
    <View style={shared_styles.screen}>
      <TopBar onBack={onBack} />
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        <Image source={SEQUENCE_HERO} style={{ width: "100%", height: 240 }} resizeMode="cover" />
        <View style={{ marginTop: -30, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: t.paper, paddingHorizontal: 24, paddingTop: 26 }}>
          <Text numberOfLines={hero.lines.length} adjustsFontSizeToFit accessibilityLabel={title} style={{ fontFamily: font.black, fontSize: hero.size, lineHeight: hero.size - 2, color: t.heroInk }}>
            {hero.lines.join("\n")}
          </Text>
          {!!suggestion && (
            <>
              <RichLine text={suggestion.lastTime} style={{ marginTop: 22 }} />
              <RichLine text={suggestion.note} style={{ marginTop: 14 }} />
            </>
          )}
          {!!name && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 26, paddingTop: 16, borderTopWidth: 1, borderTopColor: t.hairline }}>
              {colour && <HoldDot color={colour.color} size={12} />}
              <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.bold, fontSize: 17, color: t.ink }}>{name}</Text>
              {level != null && <MonoText size={10}>{`Level ${level}`}</MonoText>}
              {starts !== "original" && <MonoText size={10}>{`Start ${VARIATION_LABEL[starts]}`}</MonoText>}
            </View>
          )}
          {/* Progression suggestion — stays until the athlete chooses the
              authored route instead (same persistent pattern as S&C). */}
          {!!suggestion?.route && onOwn && <MonoLink label="Choose my own sequence" onPress={onOwn} style={{ marginTop: 18 }} />}
          <Facts
            style={{ marginTop: 28 }}
            items={[
              ...(moves > 0 ? [{ value: String(moves), label: "Moves" }] : []),
              { value: String(attempts), label: "Attempts" },
              { value: rest >= 60 ? `${Math.round(rest / 60)}m` : `${rest}s`, label: "Rest" },
            ]}
          />
        </View>
        {steps.length > 0 && <StepDeck steps={steps} index={step} style={{ marginTop: 26 }} />}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
        <StartBar label={ready ? "Start" : "Loading…"} sub={`Sequence · ${attempts} attempts`} disabled={!ready} onPress={onStart} />
      </View>
    </View>
  )
}

/** The moves in a sequence: a hold matched with both hands counts as two (they show two move numbers). */
export function moveCount(holds: PlacedHold[]): number {
  return holds.filter((h) => h.type === "move").reduce((s, h) => s + (h.match ? 2 : 1), 0)
}

// Equal boxes with big labels (Sent / Fell, RPE 6–10): the picked one ink.
function BigBoxes({ options, value, onPick, height, size, label, style }: {
  options: { key: string; label: string }[]
  value: string | null
  onPick: (key: string) => void
  height: number
  size: number
  label: string
  style?: object
}) {
  const t = usePaper()
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[{ flexDirection: "row", gap: 8 }, style]}>
      {options.map((o) => {
        const sel = o.key === value
        return (
          <Pressable
            key={o.key}
            onPress={() => onPick(o.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: sel }}
            accessibilityLabel={o.label}
            style={({ pressed }) => ({
              flex: 1, minWidth: 0, height, borderRadius: 16, borderWidth: 1.5,
              borderColor: sel ? t.ink : t.outline, backgroundColor: sel ? t.ink : pressed ? t.inputFill : "transparent",
              alignItems: "center", justifyContent: "center",
            })}
          >
            <Text style={{ fontFamily: size >= 20 ? font.black : font.bold, fontSize: size, color: sel ? t.paper : t.ink }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function StepCircle({ sign, label, onPress }: { sign: string; label: string; onPress: () => void }) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 56, height: 56, borderRadius: 28, borderWidth: 1.5, borderColor: t.outline,
        backgroundColor: pressed ? t.inputFill : "transparent", alignItems: "center", justifyContent: "center",
      })}
    >
      <Text style={{ fontFamily: font.light, fontSize: 30, lineHeight: 34, color: t.ink }}>{sign}</Text>
    </Pressable>
  )
}

const sheet = paperSheet((C) => StyleSheet.create({
  // ── Intro
  introContent: { padding: 20, gap: 16, paddingBottom: 8 },
  // Full-bleed hero: negative margins cancel the introContent padding so the
  // image runs edge-to-edge. Capped height + cover crops it (keeps proportions
  // without dominating the screen).
  hero: { marginTop: -20, marginHorizontal: -20, marginBottom: -8, height: 240 },
  heroImg: { width: "100%", height: "100%" },
  heroFade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 110 },
  statsCard: {
    flexDirection: "row", backgroundColor: C.surface,
    borderRadius: 16, paddingVertical: 18,
    borderWidth: 1, borderColor: C.border,
  },
  statItem: { flex: 1, alignItems: "center", gap: 4 },
  statNum: { fontSize: 26, fontWeight: "800", color: C.green, fontVariant: ["tabular-nums"] },
  statLabel: { fontSize: 12, color: C.textSecondary },
  statDivider: { width: 1, backgroundColor: C.border, marginVertical: 4 },
  reviewRouteChange: { fontSize: 12, fontWeight: "700", color: C.textSecondary, textTransform: "uppercase", letterSpacing: 0.6, marginTop: 6 },
  suggestionBanner: {
    backgroundColor: "rgba(111,207,151,0.12)", borderWidth: 1, borderColor: C.green,
    borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, gap: 6,
  },
  suggestionBannerLast: { fontSize: 12.5, color: C.textSecondary, lineHeight: 17 },
  suggestionBannerText: { fontSize: 12.5, fontWeight: "600", color: C.green, lineHeight: 17 },
  suggestionRoute: { fontSize: 14, fontWeight: "700", color: C.textPrimary },
  suggestionDecline: { fontSize: 12.5, fontWeight: "600", color: C.textSecondary, textDecorationLine: "underline" },
  previewWrapper: { gap: 8 },
  routeLabel: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
  previewWall: { height: 300, borderRadius: 14, overflow: "hidden" },
  reloadBtn: {
    position: "absolute", top: 12, right: 12,
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center", justifyContent: "center",
  },
  introFooter: {
    backgroundColor: C.bg, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36,
  },
  startBtn: {
    backgroundColor: C.green, borderRadius: 24,
    paddingVertical: 14, alignItems: "center",
  },
  startBtnText: { color: C.onAccent, fontSize: 16, fontWeight: "700" },
  rest1Footer: {
    backgroundColor: C.bg, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36,
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
  },
  rest1NextBtn: {
    borderRadius: 20, borderWidth: 1.5, borderColor: C.green,
    paddingHorizontal: 28, paddingVertical: 10,
  },
  rest1NextBtnDisabled: { borderColor: C.border },
  rest1NextBtnText: { fontSize: 15, fontWeight: "700", color: C.green },
  rest1NextBtnTextDisabled: { color: C.textMuted },

  // ── Active
  activeControls: {
    backgroundColor: C.bg, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 20,
    flexDirection: "row", gap: 10,
  },
  recordBtn: {
    flex: 1, backgroundColor: C.surfaceHigh, borderRadius: 22,
    paddingVertical: 12, alignItems: "center",
  },
  recordBtnText: { color: C.textPrimary, fontSize: 15, fontWeight: "700" },
  registerBtn: {
    flex: 1, backgroundColor: C.green, borderRadius: 22,
    paddingVertical: 12, alignItems: "center", justifyContent: "center",
  },
  registerBtnText: { fontSize: 15, fontWeight: "800", color: C.onAccent },
  controlDisabled: { opacity: 0.4 },

  // Attempt dots (top of the active phase)
  dotsRow: {
    flexDirection: "row", justifyContent: "center", alignItems: "center",
    gap: 10, backgroundColor: C.bg, paddingTop: 10, paddingBottom: 2,
  },
  dot: {
    width: 12, height: 12, borderRadius: 6,
    borderWidth: 1.5, borderColor: "transparent", backgroundColor: "transparent",
  },
  dotSent: { backgroundColor: C.green, borderColor: C.green },
  dotFell: { backgroundColor: C.red, borderColor: C.red },
  dotCurrent: { width: 15, height: 15, borderRadius: 7.5, borderColor: C.green },
  dotPending: { borderColor: C.border },

  // Rest / Climb progress bar (top of the active phase)
  restPillWrap: { backgroundColor: C.bg, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  restBar: {
    alignSelf: "stretch", height: 44, borderRadius: 14, overflow: "hidden",
    backgroundColor: C.surface, borderWidth: 1, justifyContent: "center",
  },
  restBarResting: { borderColor: C.border },
  restRingRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  restBarFill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  restBarContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  restBarText: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  goClimbText: {
    textAlign: "center", fontSize: 16, fontWeight: "800", color: C.green,
    paddingVertical: 12,
  },

  // Variation dropdown (active phase, after the initial selection)
  varDropdownWrap: {
    backgroundColor: C.bg, paddingHorizontal: 16, paddingTop: 8, alignItems: "center",
  },
  varPill: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  varPillText: { fontSize: 14, fontWeight: "700", color: C.textPrimary },
  varPillCaret: { fontSize: 12, color: C.textSecondary },
  varMenu: {
    marginTop: 6, backgroundColor: C.surface, borderRadius: 14,
    borderWidth: 1, borderColor: C.border, overflow: "hidden", minWidth: 200,
  },
  varMenuItem: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
  },
  varMenuItemActive: { backgroundColor: C.surfaceHigh },
  varMenuItemText: { fontSize: 14, fontWeight: "600", color: C.textSecondary },
  varMenuItemTextActive: { color: C.textPrimary, fontWeight: "700" },
  varMenuCheck: { fontSize: 14, color: C.green, fontWeight: "800" },

  // Calibration screen (blind selection)

  // ── Rest 1
  rest1Header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 24, paddingTop: 20, paddingBottom: 8,
  },
  rest1Question: {
    fontSize: 26, fontWeight: "700", color: C.textPrimary, flex: 1,
  },
  rest1Content: { padding: 24, gap: 16, flexGrow: 1 },
  sectionLabel: {
    fontSize: 12, color: C.textMuted,
    textTransform: "uppercase", letterSpacing: 0.6, marginBottom: -4,
  },
  outcomeRow: { flexDirection: "row", gap: 12 },
  outcomeChip: {
    flex: 1, paddingVertical: 16, borderRadius: 14,
    borderWidth: 1, borderColor: C.border, alignItems: "center",
  },
  outcomeChipSent: { backgroundColor: C.green, borderColor: C.green },
  outcomeChipFell: { backgroundColor: C.red, borderColor: C.red },
  outcomeChipText: { fontSize: 16, fontWeight: "700", color: C.textSecondary },
  outcomeChipTextSelected: { color: C.onAccent },
  stepperRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: C.surface, borderRadius: 14, overflow: "hidden",
  },
  stepperBtn: {
    width: 56, paddingVertical: 18, alignItems: "center", justifyContent: "center",
  },
  stepperBtnText: { fontSize: 26, fontWeight: "300", color: C.textPrimary },
  stepperValue: { flex: 1, alignItems: "center", gap: 2 },
  stepperValueText: { fontSize: 18, fontWeight: "700", color: C.textPrimary },
  stepperValueSub: { fontSize: 12, color: C.textMuted },
  rpeRow: { flexDirection: "row", gap: 8 },
  rpeChip: {
    flex: 1, paddingVertical: 12, borderRadius: 10,
    borderWidth: 1, borderColor: C.border, alignItems: "center",
  },
  rpeChipSelected: { backgroundColor: C.green, borderColor: C.green },
  rpeChipText: { fontSize: 15, fontWeight: "600", color: C.textSecondary },
  rpeChipTextSelected: { color: C.onAccent },
  rpeNote: { fontSize: 12, color: C.textMuted, fontStyle: "italic" },

  // ── Review
  reviewContent: { padding: 20, gap: 10 },
  reviewRow: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    backgroundColor: C.surface, borderRadius: 12, padding: 14,
  },
  reviewRowLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
  reviewRowRight: { flexDirection: "row", gap: 10, alignItems: "center" },
  reviewAttemptNum: { fontSize: 13, fontWeight: "600", color: C.textMuted },
  reviewOutcome: { fontSize: 15, fontWeight: "700" },
  reviewSent: { color: C.green },
  reviewFell: { color: C.red },
  reviewDetail: { fontSize: 13, color: C.textSecondary },
  reviewFellAt: { fontSize: 12, color: C.textMuted, marginTop: 2 },
}))
