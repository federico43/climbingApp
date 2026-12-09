import { ActiveScreen } from "@/components/ActiveScreen"
import { BlockIntro } from "@/components/BlockIntro"
import {
  Body, Card, CardTitle, GhostButton, Mono, Slides, StartBar, TextButton, usePaper,
} from "@/components/paper"
import { useAuth } from "@/components/auth-context"
import { techniqueIntroSlides } from "@/components/techniqueIntro"
import VideoRecorder from "@/components/VideoRecorder"
import { useOptionalActivePlan } from "@/contexts/ActivePlanContext"
import { useTechniqueProgress } from "@/contexts/TechniqueProgressContext"
import { useStoredValue } from "@/hooks/useStoredValue"
import type { Attempt } from "@/hooks/WorkoutHook"
import { getOwnUserRow } from "@/services/ownUserRow"
import { font } from "@/theme/paper/tokens"
import { useNextBlockLabel } from "@/utils/blockNav"
import {
  useBlockSecondsLeft, useBlockTimer, useHeaderBack, useReportBlockProgress, type HeaderBack,
} from "@/utils/blockTimer"
import { BoulderLevelOptions, colourLabel, shiftColour } from "@/utils/boulderColours"
import { isFinalPlanWeek, localDateStr } from "@/utils/planRotation"
import { saveVideoLocally } from "@/utils/saveVideo"
import {
  FOOTWORK, getTechniqueModule, moduleLevel, techniqueCard, type RouteFeel, type TechniqueModule,
} from "@/utils/techniqueModules"
import {
  getModuleProgress, logSession, revealFor, routeColour, routePasses, sessionKind, sessionLevel,
  sessionOutcome, type ModuleSessionKind, type RouteLog,
} from "@/utils/techniqueProgress"
import {
  BREAK_OPTIONS, checkLines, colourRoute, FEEL_OPTIONS, levelTitle, moduleSessionLog, outcomeText, passLine, pickChip,
  resumeStep, routeLine, routeLogs, sprayNotes, stepProgress,
  type ModuleAnswerData, type ModuleResultData, type ModuleRouteData,
} from "@/utils/techniqueSession"
import { clockText } from "@/utils/timerDial"
import { Ionicons } from "@expo/vector-icons"
import { ID } from "appwrite"
import * as Haptics from "expo-haptics"
import React, { useEffect, useMemo, useState } from "react"
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native"

// A technique module session (docs/technique-modules.md), the warm-up of a
// Technique plan's odd workouts. Built so a beginner can go through it alone,
// with no coach there to explain (Federico 2026-12-05):
//
//   (the module's intro slides with the demo video come before, in the
//   workout preview: components/FeatureIntros.tsx; Federico 2026-12-08, a
//   new feature's intro shows before the workout starts, new → name → why
//   → how)
//   → block intro: today's rule, how it works, what unlocks the next level
//   → spray wall, 10 min on the workout header's timer pill (pausable
//     there): explore with the rule
//   → each route (Footwork: 1): climb it normally → again with the rule,
//     filmed for the coach → two taps
//   → one question → what they found, and what it did to their level.
//
// A level up waits for the coach, who watches the video (Federico
// 2026-12-07): the clip goes to the coach like any workout clip (Library +
// "New video" push) and the route's attempt keeps its videoId, so the
// session history can play it.
//
// The level and colour come from the athlete's progress when they tap Start
// (contexts/TechniqueProgressContext.tsx), never from the workout, so a
// workout built weeks ago is never out of date. Every step is logged on the
// workout's attempts (utils/techniqueSession.ts), so a reopened block picks
// up where it was and the session history shows it. Back is the workout
// header's (Federico's design 2026-12-08): one step back inside the block.

type Step =
  | { at: "intro" }
  | { at: "spray" }
  | { at: "normal"; route: number }
  | { at: "rule"; route: number }
  | { at: "log"; route: number }
  | { at: "question" }
  | { at: "reveal" }

interface Setup { kind: ModuleSessionKind; level: number; colour: string }

interface Props {
  block: any
  attempts: Attempt[] // this block's
  logAttempt: (attempt: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => void
  goToNextBlock: () => void
  goToPreviousBlock?: () => void
}

export function TechniqueModuleBlock({ block, attempts, logAttempt, goToNextBlock }: Props) {
  const module: TechniqueModule = getTechniqueModule(block?.moduleId) ?? FOOTWORK
  const t = usePaper()
  const nextLabel = useNextBlockLabel("Next block")
  const userId = useAuth().User?.$id ?? null
  const plan = useOptionalActivePlan()
  const { progress, current, updateModule } = useTechniqueProgress()
  const [today] = useState(() => localDateStr(new Date()))

  const log = moduleSessionLog(attempts)
  const [resume] = useState(() => resumeStep(log, module.routesPerSession))
  const p = getModuleProgress(progress, module.id)

  // ── Session setup ──────────────────────────────────────────────────────────
  // The flash colour (routes are two below it). Only needed before the first
  // route; the shared own-row read is reused for a minute.
  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => {
    if (!userId || resume.at !== "intro") return
    let alive = true
    getOwnUserRow(userId).then((row: any) => { if (alive) setFlash(row?.flashLevel ?? null) }).catch(() => {})
    return () => { alive = false }
  }, [userId, resume.at])

  const finalWeek = plan ? isFinalPlanWeek(plan, today) : false
  const live: Setup = useMemo(() => {
    const kind = sessionKind(p, { finalWeek, planStart: plan?.windowStart })
    const colour = kind === "retest" && p.startCheck?.colour
      ? p.startCheck.colour
      : routeColour(flash, kind === "level" ? p.colourStep : 0)
    return { kind, level: sessionLevel(p, kind), colour }
  }, [p, finalWeek, plan?.windowStart, flash])
  // Fixed when they tap Start (or by what's already logged): logging routes
  // changes the progress, and the session must keep the rule it started with.
  const [frozen, setFrozen] = useState<Setup | null>(() => {
    const first = log.routes[0] ?? log.result
    return first ? { kind: first.session, level: first.level, colour: first.colour } : null
  })
  const setup = frozen ?? live
  const level = moduleLevel(module, setup.level)

  // Phone-only mark: the level last shown (for "New level").
  const [levelSeen, saveLevelSeen] = useStoredValue(`technique-level-seen:${userId ?? "-"}:${module.id}`)
  const newLevel = setup.kind !== "start_check" && levelSeen != null && Number(levelSeen) < setup.level

  // ── Where we are ───────────────────────────────────────────────────────────
  const [step, setStep] = useState<Step>(() => (resume.at === "normal" ? { at: "normal", route: resume.route } : { at: resume.at }))

  const [breaks, setBreaks] = useState<number | null>(null)
  const [feel, setFeel] = useState<RouteFeel | null>(null)
  const [chips, setChips] = useState<string[]>([])
  // Saved this session, until the attempts come back with them.
  const [localResult, setLocalResult] = useState<ModuleResultData | null>(null)
  const [localAnswer, setLocalAnswer] = useState<ModuleAnswerData | null>(null)
  const result = log.result ?? localResult
  const answer = log.answer ?? localAnswer

  const [demoOpen, setDemoOpen] = useState(false)
  const [introOpen, setIntroOpen] = useState(false)

  // Filming the route with the rule (same recorder and save as Spray wall and
  // Project bouldering): the clip is saved when the camera closes and goes to
  // the coach; Save on the two taps links it to the route's attempt.
  const [showCamera, setShowCamera] = useState(false)
  const [clipId, setClipId] = useState<string | null>(null)
  const [filmedHere, setFilmedHere] = useState(false)
  const filmed = filmedHere || attempts.some((a) => !!a.videoId)
  const one = module.routesPerSession === 1

  // ── The clock ──────────────────────────────────────────────────────────────
  // The spray wall's minutes run on the workout header's timer pill
  // (Federico's design 2026-12-08: it replaces every block's own clock),
  // pausable there and beeping at 0:00. The other steps are untimed: no pill.
  // Started by the step's way in (Start, or Back from the route); stopped as
  // soon as the step is another one, also when the block is opened again.
  const timer = useBlockTimer()
  const { stop: timerStop } = timer
  const inSpray = step.at === "spray"
  useEffect(() => { if (!inSpray) timerStop() }, [inSpray, timerStop])
  const left = useBlockSecondsLeft()
  // At 0:00 the spray wall goes on to the route.
  const sprayOver = inSpray && left != null && left <= 0
  useEffect(() => {
    if (!sprayOver) return
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    setStep({ at: "normal", route: 1 })
  }, [sprayOver])
  function goSpray() {
    timer.stop()
    timer.start({ total: module.sprayMinutes * 60 })
    setStep({ at: "spray" })
  }
  // The header's line under the buttons: the pill fills it on the spray
  // wall, the steps after it say how far along they are.
  useReportBlockProgress(stepProgress(step.at, "route" in step ? step.route : 1, module.routesPerSession))

  // ── Slides ("See the intro again", "Watch the example") ────────────────────
  // The first time, they come before the workout (components/FeatureIntros.tsx).
  const slides = techniqueIntroSlides(module)
  const demoSlides = slides.filter((s) => s.media)
  const popups = (
    <>
      <Slides visible={introOpen} label={`${module.name} module`} slides={slides} finishLabel="Got it" onClose={() => setIntroOpen(false)} />
      <Slides visible={demoOpen} label={`${module.name} · example`} slides={demoSlides} finishLabel="Got it" onClose={() => setDemoOpen(false)} />
    </>
  )
  const watchButton = demoSlides.length > 0 && (
    <GhostButton icon="play" label="Watch the example" onPress={() => setDemoOpen(true)} style={{ alignSelf: "flex-start", marginTop: 14 }} />
  )

  // ── Actions ────────────────────────────────────────────────────────────────
  function start() {
    setFrozen(live)
    saveLevelSeen(String(live.level))
    goSpray()
  }

  // The routes are done (or the athlete stops early): count them on the
  // progress, once, and keep what it led to on the attempts.
  function finishRoutes(routes: RouteLog[]): ModuleResultData {
    const before = getModuleProgress(current(), module.id)
    const after = logSession(before, module, routes, today, setup.kind, setup.colour)
    updateModule(module.id, (q) => logSession(q, module, routes, today, setup.kind, setup.colour))
    const o = sessionOutcome(before, after)
    const r: ModuleResultData = {
      kind: "result", session: setup.kind, level: setup.level, colour: setup.colour,
      outcome: o.outcome, streak: o.streak, nextLevel: o.nextLevel,
      nextColour: o.outcome === "colour_up" ? shiftColour(setup.colour, 1) : null,
    }
    logAttempt({ success: true, technique: r })
    setLocalResult(r)
    setStep({ at: "question" })
    return r
  }

  function onVideo(uri: string) {
    setShowCamera(false)
    const rowId = ID.unique()
    saveVideoLocally(uri, block.type, {
      projectName: `${module.name} module · ${levelTitle(level)} · with the rule`,
      rowId,
    })
    setClipId(rowId)
  }

  function saveRoute(route: number) {
    if (breaks == null || feel == null) return
    const entry: ModuleRouteData = { kind: "route", route, session: setup.kind, level: setup.level, colour: setup.colour, breaks, feel }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
    logAttempt({ success: routePasses(module, entry), technique: entry, ...(clipId ? { videoId: clipId } : {}) })
    if (clipId) setFilmedHere(true)
    setClipId(null)
    setBreaks(null)
    setFeel(null)
    if (route >= module.routesPerSession) finishRoutes([...routeLogs(log), { breaks: entry.breaks, feel: entry.feel }])
    else setStep({ at: "normal", route: route + 1 })
  }

  function submitAnswer() {
    if (chips.length === 0) return
    // Routes logged but never counted (the app closed in between): count them now.
    if (!result && log.routes.length > 0) finishRoutes(routeLogs(log))
    const found = getModuleProgress(current(), module.id).found
    const r = revealFor(module, chips, found)
    if (r.fresh.length > 0) {
      updateModule(module.id, (q) => {
        const next = revealFor(module, chips, q.found)
        return next.fresh.length > 0 ? { ...q, found: next.found } : q
      })
    }
    const a: ModuleAnswerData = { kind: "answer", chips, cards: r.cards, fresh: r.fresh }
    logAttempt({ success: true, technique: a })
    setLocalAnswer(a)
    setStep({ at: "reveal" })
  }

  // ── Screens ────────────────────────────────────────────────────────────────
  // (The header's Back: the previous block here, hidden on the first.)
  if (step.at === "intro") {
    return (
      <>
        <BlockIntro
          title={module.name}
          facts={[`Level ${level.number} of ${module.levels.length}`, level.name, `${colourLabel(setup.colour)} ${one ? "route" : "routes"}`, `${module.sessionMinutes} min`]}
          startLabel="Start"
          startSub={`Spray wall · ${module.sprayMinutes} min`}
          onStart={start}
        >
          {newLevel && (
            <Card eyebrow="New level">
              <CardTitle size={24}>{levelTitle(level)}</CardTitle>
              <Body muted style={styles.cardText}>You moved up. The rule changed: read it below before you climb.</Body>
            </Card>
          )}
          {setup.kind === "start_check" && (
            <Card eyebrow="Session 1 · your starting point">
              <Body style={styles.cardText}>{module.startCheck}</Body>
            </Card>
          )}
          {setup.kind === "retest" && (
            <Card eyebrow="Retest">
              <Body style={styles.cardText}>{module.retest}</Body>
            </Card>
          )}
          <Card eyebrow={`Today's rule · ${levelTitle(level)}`}>
            <Body size={17} style={styles.ruleText}>{level.rule}</Body>
            {watchButton}
          </Card>
          <Card eyebrow="How it works">
            <Numbered steps={module.howItWorks} />
            <Body muted style={[styles.cardText, { marginTop: 14 }]}>{passLine(module, setup.kind === "start_check" ? { ...p, level: 1 } : p)}</Body>
          </Card>
          <TextButton label="See the intro again" onPress={() => setIntroOpen(true)} style={styles.link} />
        </BlockIntro>
        {popups}
      </>
    )
  }

  if (step.at === "spray") {
    // The time left is the header's pill: the steps get the room.
    return (
      <ActiveScreen
        title="Spray wall"
        meta={`${clockText(module.sprayMinutes * 60)} total`}
        onBack={() => setStep({ at: "intro" })}
        notes={sprayNotes(module, setup.level)}
        action={{ label: "Done", next: one ? "Your route" : "Route 1", onPress: () => setStep({ at: "normal", route: 1 }) }}
      />
    )
  }

  if (step.at === "normal") {
    const n = step.route
    const colour = colourLabel(setup.colour).toLowerCase()
    return (
      <>
        <BlockIntro
          title={one ? "Your route" : `Route ${n}`}
          // Route 1: back to the spray wall (its minutes start again). A later
          // route: the routes before are saved, so the previous block.
          onBack={n === 1 ? goSpray : undefined}
          facts={one ? ["The normal way", "Then with the rule"] : [`Route ${n} of ${module.routesPerSession}`, "The normal way"]}
          startLabel="Done"
          startSub="Next · same route with the rule"
          startIcon="checkmark"
          onStart={() => setStep({ at: "rule", route: n })}
        >
          <ColourPill colour={setup.colour} one={one} />
          <Card eyebrow="What to do">
            <Body size={17} style={styles.ruleText}>
              {n === 1 ? `Pick ${colourRoute(setup.colour)} you can climb.` : `Pick another ${colour} route.`} Climb it once the normal way, without the rule. Notice how it feels.
            </Body>
          </Card>
          {n > 1 && log.routes.length > 0 && (
            <TextButton
              label={`Out of time? Finish with ${log.routes.length} route${log.routes.length === 1 ? "" : "s"}`}
              onPress={() => finishRoutes(routeLogs(log))}
              style={styles.link}
            />
          )}
        </BlockIntro>
        {popups}
      </>
    )
  }

  if (step.at === "rule") {
    const n = step.route
    return (
      <View style={{ flex: 1 }}>
        <BlockIntro
          title="With the rule"
          // With the camera open, the header's Back closes it (like Project bouldering's).
          onBack={showCamera ? () => setShowCamera(false) : () => setStep({ at: "normal", route: n })}
          facts={[one ? "Same route" : `Route ${n}`, levelTitle(level)]}
          startLabel="Done"
          startSub="Next · two taps"
          startIcon="checkmark"
          onStart={() => setStep({ at: "log", route: n })}
        >
          <Card eyebrow={`The rule · ${levelTitle(level)}`}>
            <Body size={17} style={styles.ruleText}>{level.rule}</Body>
            <Body muted style={[styles.cardText, { marginTop: 10 }]}>{module.ruleTip}</Body>
            {watchButton}
          </Card>
          <Card eyebrow="Film it for your coach">
            {clipId ? (
              <>
                <View style={styles.clipRow}>
                  <Ionicons name="checkmark-circle" size={22} color={t.mintText} />
                  <Body style={[styles.cardText, { flex: 1 }]}>Video saved. It goes to your coach.</Body>
                </View>
                <TextButton label="Film again" onPress={() => setShowCamera(true)} style={[styles.link, { marginTop: 6 }]} />
              </>
            ) : (
              <>
                <Body muted style={styles.cardText}>
                  Your coach watches it to move you up a level. Lean your phone somewhere it sees your whole body, or ask a friend. Tap Film it, start recording, then climb.
                </Body>
                <GhostButton icon="videocam" label="Film it" onPress={() => setShowCamera(true)} style={{ alignSelf: "flex-start", marginTop: 14 }} />
              </>
            )}
          </Card>
          <Body muted style={styles.cardText}>{"Same route again. Count the times you forget the rule: you'll tap it next."}</Body>
        </BlockIntro>
        {popups}
        {showCamera && (
          <View style={styles.cameraOverlay}>
            <VideoRecorder onFinish={onVideo} onClose={() => setShowCamera(false)} />
          </View>
        )}
      </View>
    )
  }

  if (step.at === "log") {
    const n = step.route
    const last = n >= module.routesPerSession
    return (
      <StepScreen
        title={one ? "How it went" : `Route ${n} · with the rule`}
        onBack={() => setStep({ at: "rule", route: n })}
        action={{ label: "Save", next: last ? "one question" : `route ${n + 1}`, icon: "checkmark", disabled: breaks == null || feel == null, onPress: () => saveRoute(n) }}
      >
        <Card eyebrow="1 · Times you broke the rule">
          <Body muted style={styles.cardText}>{module.breakHint}</Body>
          <View style={styles.choiceRow}>
            {BREAK_OPTIONS.map((o) => (
              <Choice key={o.breaks} label={o.label} on={breaks === o.breaks} onPress={() => setBreaks(o.breaks)} wide />
            ))}
          </View>
        </Card>
        <Card eyebrow="2 · How did it feel with the rule?">
          <View style={styles.choiceRow}>
            {FEEL_OPTIONS.map((o) => (
              <Choice key={o.feel} label={o.label} on={feel === o.feel} onPress={() => setFeel(o.feel)} wide />
            ))}
          </View>
        </Card>
        <Mono style={styles.hint}>{"Be honest: it's for your own progress."}</Mono>
      </StepScreen>
    )
  }

  if (step.at === "question") {
    return (
      <StepScreen
        title="One question"
        action={{ label: "See what you found", next: "your result", icon: "eye", disabled: chips.length === 0, onPress: submitAnswer }}
      >
        <CardTitle size={30}>{module.reflection.question}</CardTitle>
        <Mono style={styles.hint}>Think of the hardest moves · pick up to {module.reflection.maxPicks}</Mono>
        <View style={{ gap: 10 }}>
          {module.reflection.chips.map((c) => (
            <Choice key={c.id} label={c.label} on={chips.includes(c.id)} onPress={() => setChips((prev) => pickChip(module, prev, c.id))} row />
          ))}
        </View>
      </StepScreen>
    )
  }

  // ── What they found ────────────────────────────────────────────────────────
  const outcome = result ? outcomeText(module, result) : null
  const todayRoutes = routeLogs(log)
  const extra = result ? checkLines(module, result.session, p.startCheck, todayRoutes) : []
  const foundSoFar = p.found.map((id) => techniqueCard(module, id)?.name).filter(Boolean)
  return (
    <>
      <StepScreen title="What you found" action={{ label: nextLabel, icon: "arrow-forward", onPress: goToNextBlock }}>
        {(answer?.cards ?? []).map((id) => {
          const card = techniqueCard(module, id)
          if (!card) return null
          return (
            <Card key={id} eyebrow={answer?.fresh.includes(id) ? "New for you" : "You found it again"}>
              <CardTitle size={30}>{card.name}</CardTitle>
              <Body style={[styles.cardText, { marginTop: 8 }]}>{card.note}</Body>
            </Card>
          )
        })}
        {answer && answer.cards.length === 0 && (
          <Card eyebrow="Keep looking">
            <CardTitle size={26}>Not sure yet</CardTitle>
            <Body style={[styles.cardText, { marginTop: 8 }]}>{"That's fine. Next time, watch your free leg on your hardest move: is it pressing on the wall, out to the side, or swinging?"}</Body>
            {watchButton}
          </Card>
        )}
        {outcome && result && (
          <Card eyebrow={levelTitle(moduleLevel(module, result.level))}>
            <CardTitle size={26}>{outcome.title}</CardTitle>
            <Body style={[styles.cardText, { marginTop: 8 }]}>{outcome.text}</Body>
            {extra.map((line, i) => <Body key={i} muted style={[styles.cardText, { marginTop: 8 }]}>{line}</Body>)}
            <View style={[styles.clipRow, { marginTop: 12 }]}>
              <Ionicons name={filmed ? "videocam" : "videocam-outline"} size={18} color={filmed ? t.mintText : t.textMuted} />
              <Body muted style={[styles.cardText, { flex: 1 }]}>
                {filmed ? "Your video goes to your coach." : "No video today. Next time, film the climb with the rule: your coach needs it to move you up."}
              </Body>
            </View>
          </Card>
        )}
        {log.routes.length > 0 && (
          <View style={{ gap: 6 }}>
            {log.routes.map((r) => <Mono key={r.route}>Route {r.route} · {routeLine(module, r)}</Mono>)}
          </View>
        )}
        {foundSoFar.length > 0 && <Mono style={{ color: t.mintText }}>Found so far · {foundSoFar.join(" · ")}</Mono>}
      </StepScreen>
      {popups}
    </>
  )
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

// The log / question / result screens: a title row (like ActiveScreen's),
// the content scrolling, and the ink bar at the bottom. `onBack` is what the
// header's Back does here; none hides it (the routes are already counted:
// going back makes no sense).
function StepScreen({ title, onBack = null, action, children }: {
  title: string
  onBack?: HeaderBack
  action: { label: string; next?: string; icon?: React.ComponentProps<typeof Ionicons>["name"]; disabled?: boolean; onPress: () => void }
  children: React.ReactNode
}) {
  useHeaderBack(onBack)
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.titleRow}>
        <CardTitle size={22} numberOfLines={1} style={{ flex: 1 }}>{title}</CardTitle>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      <View style={styles.footer}>
        <StartBar
          offset
          label={action.label}
          sub={action.next ? `Next · ${action.next}` : undefined}
          icon={action.icon ?? "checkmark"}
          disabled={action.disabled}
          onPress={action.onPress}
        />
      </View>
    </View>
  )
}

// A tap answer: mint when picked. `wide` shares a row equally; `row` is a
// full-width line (long answers) with a tick.
function Choice({ label, on, onPress, wide, row }: { label: string; on: boolean; onPress: () => void; wide?: boolean; row?: boolean }) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.choice,
        {
          borderColor: on ? t.ink : t.ghostBorder,
          backgroundColor: on ? t.mint : pressed ? t.inputFill : "transparent",
        },
        wide && { flex: 1 },
        row && styles.choiceLine,
      ]}
    >
      <Text style={[styles.choiceText, { color: on ? t.onMint : t.ink }, row && { flex: 1, textAlign: "left" }]}>{label}</Text>
      {row && <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={22} color={on ? t.onMint : t.ghostBorder} />}
    </Pressable>
  )
}

// The route colour, as a swatch pill. `one`: a single route a session.
function ColourPill({ colour, one }: { colour: string; one?: boolean }) {
  const t = usePaper()
  const opt = BoulderLevelOptions.find((o) => o.value === colour)
  return (
    <View style={[styles.colourPill, { borderColor: t.ink }]}>
      <View style={[styles.colourDot, { backgroundColor: opt?.color ?? t.ink }]} />
      <Text style={[styles.choiceText, { color: t.ink }]}>{colourLabel(colour)} {one ? "route" : "routes today"}</Text>
    </View>
  )
}

// How it works: numbered steps in ink circles.
function Numbered({ steps }: { steps: string[] }) {
  const t = usePaper()
  return (
    <View style={{ gap: 12 }}>
      {steps.map((s, i) => (
        <View key={i} style={styles.numRow}>
          <View style={[styles.num, { backgroundColor: t.ink }]}>
            <Text style={[styles.numText, { color: t.paper }]}>{i + 1}</Text>
          </View>
          <Body style={[styles.cardText, { flex: 1 }]}>{s}</Body>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 16, paddingTop: 10 },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, gap: 14 },
  footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  cardText: { lineHeight: 21 },
  ruleText: { lineHeight: 24 },
  link: { alignSelf: "flex-start" },
  hint: { lineHeight: 16 },
  choiceRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  choice: { minHeight: 50, paddingHorizontal: 14, borderRadius: 25, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  choiceLine: { flexDirection: "row", gap: 10, paddingHorizontal: 18, borderRadius: 18 },
  choiceText: { fontFamily: font.bold, fontSize: 16 },
  colourPill: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "flex-start", height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5 },
  colourDot: { width: 16, height: 16, borderRadius: 8 },
  numRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  num: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center", marginTop: -1 },
  numText: { fontFamily: font.bold, fontSize: 12 },
  clipRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 10, backgroundColor: "#000" },
})
