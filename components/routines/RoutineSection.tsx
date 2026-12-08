import { ConsumeAuth } from "@/components/auth-context"
import { Card, CardTitle, GhostButton, MintButton, Mono, PrimaryCTA, usePaper } from "@/components/paper"
import { useActivePlan } from "@/contexts/ActivePlanContext"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import { getSessionsByUserId, type SessionRow } from "@/services/BoulderGraphService"
import {
  listRoutinesFor, saveCantDays, saveDeal, subscribeRoutineIntent, syncRoutineReminders, takeRoutineIntent,
  type RoutineIntent,
} from "@/services/routines"
import { font } from "@/theme/paper/tokens"
import { pauseOn } from "@/utils/planPauses"
import { localDateStr } from "@/utils/planRotation"
import { usePopupTurn } from "@/utils/popupTurn"
import {
  blocksOf, CANT_REASON_LABEL, CANT_REASONS, cantDaysOf, dayWord, dealOf, EVERY_LABEL, everyOf, inlineDay, isRunning,
  lastDays, routineState, tally, timeLabel12, versionMinutes, withCantDay, withoutCantDay,
  type CantReason, type RoutineRow, type RoutineState, type StateOpts,
} from "@/utils/routines"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useFocusEffect } from "@react-navigation/native"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ActivityIndicator, Alert, Modal, Pressable, StyleProp, Text, View, ViewStyle } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import { RoutineDeal } from "./RoutineDeal"
import { RoutineDots } from "./RoutineDots"

// The athlete's home routines on Home / Plan (docs/routines.md; the canvas,
// board R3). One card per running routine: what's due, the last 12 days,
// Start · the easy version · Can't today. A routine without a deal yet
// shows "See the deal" (and opens it once by itself). Loads its own rows,
// like the cardio section, and keeps this phone's reminders in step.

const DOT_DAYS = 12
// Routines whose deal opened by itself once already (this phone).
const PROMPTED_KEY = "routine-deal-prompted"

export function RoutineSection({ style }: { style?: StyleProp<ViewStyle> }) {
  const { User } = ConsumeAuth()
  const userId = User?.$id
  const workoutCtx = useWorkoutContext()
  const { plan } = useActivePlan()
  const [routines, setRoutines] = useState<RoutineRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[] | null>(null)
  const today = localDateStr(new Date())

  const load = useCallback(async () => {
    if (!userId) return
    try {
      const [rows, sess] = await Promise.all([listRoutinesFor(userId), getSessionsByUserId(userId)])
      setRoutines(rows)
      setSessions(sess)
    } catch (e) {
      // Offline… the cards keep what they had.
      console.log("routines load failed", e)
    }
  }, [userId])

  useFocusEffect(useCallback(() => { load() }, [load]))
  // A workout just ended (maybe this routine): read again.
  useEffect(() => {
    if (workoutCtx.refreshKey > 0) load()
  }, [workoutCtx.refreshKey, load])

  const pauses = plan?.pauses
  const opts: StateOpts = useMemo(() => ({ paused: (d: string) => !!pauseOn(pauses, d) }), [pauses])
  const running = useMemo(() => routines.filter((r) => isRunning(r, today)), [routines, today])

  // This phone's reminders follow the rows and what was done.
  useEffect(() => {
    if (sessions) syncRoutineReminders(running, sessions, opts)
  }, [running, sessions, opts])

  const [dealFor, setDealFor] = useState<RoutineRow | null>(null)
  const [cantFor, setCantFor] = useState<RoutineRow | null>(null)
  const [todayFor, setTodayFor] = useState<RoutineRow | null>(null)

  // A new routine's deal opens by itself, once per routine on this phone.
  const [autoDeal, setAutoDeal] = useState<RoutineRow | null>(null)
  useEffect(() => {
    let cancelled = false
    const fresh = running.filter((r) => !dealOf(r))
    if (fresh.length === 0) return
    AsyncStorage.getItem(PROMPTED_KEY).then((raw) => {
      let seen: string[] = []
      try { seen = raw ? JSON.parse(raw) : [] } catch {}
      const next = fresh.find((r) => !seen.includes(r.$id))
      if (!cancelled && next) setAutoDeal(next)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [running])

  function markPrompted(id: string) {
    AsyncStorage.getItem(PROMPTED_KEY).then((raw) => {
      let seen: string[] = []
      try { seen = raw ? JSON.parse(raw) : [] } catch {}
      return AsyncStorage.setItem(PROMPTED_KEY, JSON.stringify([...seen.filter((x) => x !== id), id].slice(-50)))
    }).catch(() => {})
  }

  // A tapped notification: the new routine's deal, or today's choice.
  const [intent, setIntent] = useState<RoutineIntent | null>(null)
  useEffect(() => subscribeRoutineIntent(setIntent), [])
  useEffect(() => {
    if (!intent) return
    const r = running.find((x) => x.$id === intent.routineId)
    if (!r && !sessions) return // still loading
    takeRoutineIntent()
    setIntent(null)
    if (!r) return // ended or gone
    if (intent.action === "deal" || !dealOf(r)) setDealFor(r)
    else setTodayFor(r)
  }, [intent, running, sessions])

  function start(r: RoutineRow, easy: boolean) {
    const blocks = blocksOf(easy ? r.easyBlocks : r.blocks)
    if (blocks.length === 0) {
      Alert.alert("Nothing to start", "This routine has no exercises yet. Ask your coach.")
      return
    }
    setTodayFor(null)
    workoutCtx.openWorkout(
      blocks,
      easy ? `${r.name} · easy` : r.name,
      { protocolId: easy && r.easyId ? r.easyId : r.$id },
    )
  }

  async function makeDeal(r: RoutineRow, remind: string) {
    const at = dealOf(r)?.at ?? new Date().toISOString()
    const row = await saveDeal(r.$id, { at, remind })
    markPrompted(r.$id)
    setRoutines((prev) => prev.map((x) => (x.$id === row.$id ? row : x)))
    setDealFor(null)
    setAutoDeal(null)
  }

  async function setCant(r: RoutineRow, reason: CantReason | null) {
    const list = cantDaysOf(r)
    const row = await saveCantDays(r.$id, reason ? withCantDay(list, today, reason) : withoutCantDay(list, today))
    setRoutines((prev) => prev.map((x) => (x.$id === row.$id ? row : x)))
  }

  const dealShown = dealFor ?? autoDeal

  if (running.length === 0) return null

  return (
    <View style={[{ gap: 14 }, style]}>
      {running.map((r) => (
        <RoutineCard
          key={r.$id}
          routine={r}
          state={sessions ? routineState(r, sessions, today, opts) : null}
          today={today}
          onDeal={() => setDealFor(r)}
          onStart={(easy) => start(r, easy)}
          onCant={() => setCantFor(r)}
          onUndoCant={() => setCant(r, null).catch((e) => Alert.alert("Couldn't save", e?.message ?? "Try again."))}
        />
      ))}

      <RoutineDeal
        routine={dealShown}
        onClose={() => {
          if (dealShown && !dealFor) markPrompted(dealShown.$id)
          setDealFor(null)
          setAutoDeal(null)
        }}
        onDeal={(remind) => makeDeal(dealShown!, remind)}
      />
      <CantSheet
        routine={cantFor}
        onClose={() => setCantFor(null)}
        onSend={async (reason) => { await setCant(cantFor!, reason); setCantFor(null) }}
      />
      <TodaySheet
        routine={todayFor}
        state={todayFor && sessions ? routineState(todayFor, sessions, today, opts) : null}
        onClose={() => setTodayFor(null)}
        onStart={(easy) => todayFor && start(todayFor, easy)}
        onCant={() => { const r = todayFor; setTodayFor(null); setCantFor(r) }}
      />
    </View>
  )
}

// ─── The card ─────────────────────────────────────────────────────────────────

function eyebrowOf(state: RoutineState | null, today: string): string {
  const s = state?.today?.status
  if (!state || !s) return "Routine"
  if (s === "due") return "Routine · due today"
  if (s === "done" || s === "gym") return "Routine · done today"
  if (s === "easy") return "Routine · done today, easy"
  if (s === "cant") return "Routine · moved to tomorrow"
  if (s === "paused") return "Routine · plan paused"
  return state.nextDue ? `Routine · next ${inlineDay(state.nextDue, today)}` : "Routine"
}

function RoutineCard({ routine: r, state, today, onDeal, onStart, onCant, onUndoCant }: {
  routine: RoutineRow
  state: RoutineState | null
  today: string
  onDeal: () => void
  onStart: (easy: boolean) => void
  onCant: () => void
  onUndoCant: () => void
}) {
  const t = usePaper()
  const deal = dealOf(r)
  const every = EVERY_LABEL[everyOf(r)].toLowerCase()
  const full = versionMinutes(r.blocks)
  const easy = versionMinutes(r.easyBlocks)
  const name = r.name.trim() || "Routine"

  if (!deal) {
    return (
      <Card homework eyebrow="New routine from your coach" style={{ gap: 10 }}>
        <CardTitle size={30}>{name}</CardTitle>
        <Mono color={t.ink}>{[full ? `${full} min` : null, every].filter(Boolean).join(" · ")}</Mono>
        <MintButton label="See the deal" icon="arrow-forward" onPress={onDeal} style={{ alignSelf: "flex-start", marginTop: 4 }} />
      </Card>
    )
  }

  const days = state ? lastDays(state, today, DOT_DAYS) : []
  const { done, due } = tally(days.filter((d) => d.day !== today), everyOf(r))
  const status = state?.today?.status
  const facts = [full ? `${full} min` : null, every, due > 0 ? `${done} of ${due} done` : null].filter(Boolean).join(" · ")

  return (
    <Card homework eyebrow={eyebrowOf(state, today)} style={{ gap: 12 }}>
      <CardTitle size={34} numberOfLines={2}>{name}</CardTitle>
      <Mono color={t.ink}>{facts}</Mono>
      {state ? <RoutineDots days={days} /> : <ActivityIndicator color={t.mintDeep} style={{ alignSelf: "flex-start" }} />}

      {status === "due" ? (
        <>
          <PrimaryCTA label={full ? `Start · ${full} min` : "Start"} onPress={() => onStart(false)} style={{ marginTop: 2 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <GhostButton label={easy ? `Easy version · ${easy} min` : "Easy version"} onPress={() => onStart(true)} />
            </View>
            <QuietButton label="Can't today" onPress={onCant} />
          </View>
        </>
      ) : status === "cant" ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted }}>
            Your coach sees you can&apos;t today. It moves to tomorrow.
          </Text>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <GhostButton compact label="I can after all" onPress={onUndoCant} />
          </View>
        </View>
      ) : state ? (
        // Done today, a rest day, paused: it can still be done now (the next
        // one then counts from today).
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {state.nextDue && status !== "done" && status !== "easy" && status !== "gym" && (
            <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted, flexShrink: 1 }}>
              Next: {dayWord(state.nextDue, today)}
            </Text>
          )}
          <View style={{ marginLeft: "auto" }}>
            <GhostButton compact icon="play" label={status === "done" || status === "easy" || status === "gym" ? "Again" : "Do it now"} onPress={() => onStart(false)} />
          </View>
        </View>
      ) : null}

      <Pressable onPress={onDeal} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Reminder at ${timeLabel12(deal.remind)}. Change it`} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Mono>Reminder {timeLabel12(deal.remind)} · change</Mono>
      </Pressable>
    </Card>
  )
}

// The canvas's quiet "Can't today": text only, muted, a full-size tap target.
function QuietButton({ label, onPress }: { label: string; onPress: () => void }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={({ pressed }) => ({ height: 44, paddingHorizontal: 10, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.textMuted }}>{label}</Text>
    </Pressable>
  )
}

// ─── Can't today ──────────────────────────────────────────────────────────────

function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  const t = usePaper()
  const shown = usePopupTurn(visible)
  return (
    <Modal visible={shown} transparent animationType="slide" onRequestClose={onClose}>
      {/* Its own native window: its own safe-area provider, so the sheet clears the home indicator. */}
      <SafeAreaProvider>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" }} onPress={onClose}>
          <Pressable onPress={() => {}} style={{ backgroundColor: t.paper, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderWidth: 1, borderColor: t.cardBorder }}>
            <SafeAreaView edges={["bottom"]} style={{ paddingHorizontal: 18, paddingTop: 12, paddingBottom: 8, gap: 12 }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.ringIdle, alignSelf: "center" }} />
              {children}
            </SafeAreaView>
          </Pressable>
        </Pressable>
      </SafeAreaProvider>
    </Modal>
  )
}

function CantSheet({ routine, onClose, onSend }: {
  routine: RoutineRow | null
  onClose: () => void
  onSend: (reason: CantReason) => Promise<void>
}) {
  const t = usePaper()
  const [reason, setReason] = useState<CantReason | null>(null)
  const [sending, setSending] = useState(false)
  useEffect(() => { if (routine) setReason(null) }, [routine])

  async function send() {
    if (!reason) return
    setSending(true)
    try { await onSend(reason) } catch (e: any) {
      Alert.alert("Couldn't send it", e?.message ?? "Check your connection and try again.")
    } finally { setSending(false) }
  }

  return (
    <Sheet visible={!!routine} onClose={onClose}>
      <CardTitle size={26}>Can&apos;t today?</CardTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {CANT_REASONS.map((r) => {
          const on = r === reason
          return (
            <Pressable
              key={r}
              onPress={() => setReason(r)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{
                paddingHorizontal: 14, height: 40, borderRadius: 20, justifyContent: "center", borderWidth: 1.5,
                borderColor: on ? (t.mode === "dark" ? t.mint : t.ink) : t.ghostBorder, backgroundColor: on ? t.mint : "transparent",
              }}
            >
              <Text style={{ fontFamily: font.bold, fontSize: 14, color: on ? t.onMint : t.ink }}>{CANT_REASON_LABEL[r]}</Text>
            </Pressable>
          )
        })}
      </View>
      <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted }}>Your coach sees it. It moves to tomorrow.</Text>
      <PrimaryCTA label={sending ? "Sending…" : "Tell my coach"} icon={null} disabled={!reason || sending} onPress={send} />
    </Sheet>
  )
}

// ─── From a reminder or a nudge: today's choice ──────────────────────────────

function TodaySheet({ routine, state, onClose, onStart, onCant }: {
  routine: RoutineRow | null
  state: RoutineState | null
  onClose: () => void
  onStart: (easy: boolean) => void
  onCant: () => void
}) {
  const t = usePaper()
  const full = versionMinutes(routine?.blocks)
  const easy = versionMinutes(routine?.easyBlocks)
  const status = state?.today?.status
  const doneToday = status === "done" || status === "easy" || status === "gym"
  return (
    <Sheet visible={!!routine} onClose={onClose}>
      <Mono color={t.pink}>{doneToday ? "Routine · done today" : "Routine · today"}</Mono>
      <CardTitle size={30}>{routine?.name.trim() || "Routine"}</CardTitle>
      {doneToday && <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted }}>Already done today. Nice.</Text>}
      <PrimaryCTA label={full ? `Start · ${full} min` : "Start"} onPress={() => onStart(false)} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <GhostButton label={easy ? `Easy version · ${easy} min` : "Easy version"} onPress={() => onStart(true)} />
        </View>
        {!doneToday && status !== "cant" && <QuietButton label="Can't today" onPress={onCant} />}
      </View>
    </Sheet>
  )
}
