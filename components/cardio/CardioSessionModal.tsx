import { MonoText } from "@/components/home/day/parts"
import { Options, PaperBackground, StartBar, usePaper } from "@/components/paper"
import { RichLine, SectionLabel } from "@/components/paper/PaperRows"
import { ScreenTop } from "@/components/paper/ScreenTop"
import { StepList } from "@/components/workout/Steps"
import { PaperScope } from "@/theme/paper/legacy"
import { StatusBar } from "expo-status-bar"
import { hasWorkoutToday, saveCardioPlan, saveCardioSession } from "@/services/cardio"
import {
  CAPACITY_TEST, coordinationPassed, protocolFor, protocolLabel, protocolMinutes, recordSession, recordTest, STOP_COUNTS, todaySession,
  type CardioAnswers, type CardioPlan, type CardioProtocol, type Outcome, type StopCount, type TodaySession,
} from "@/utils/cardio"
import { localDateStr } from "@/utils/planRotation"
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake"
import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Alert, Modal, ScrollView, View } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import { CardioQuestions } from "./CardioQuestions"
import { CardioTimer } from "./CardioTimer"
import { NoteLines, ProtocolFacts, protocolExtra, ProtocolLine, type CardioNote } from "./CardioVisuals"

// One jump rope session, full screen: the starting test (dry jumps, 3
// attempts counting stops, then 5 × 30/30) or a regular session (the plan's
// protocol), then the 4 questions, then what comes next. Saves the plan
// (users.cardioPlan) and a cardio_sessions row.

type Step =
  | { k: "intro" }
  | { k: "dry"; auto?: boolean }
  | { k: "attempt"; i: number }
  | { k: "stops"; i: number }
  | { k: "capacity" }
  | { k: "intervals"; auto?: boolean }
  | { k: "questions" }
  | { k: "result"; title: string; next: CardioProtocol; notes: CardioNote[] }

const KEEP_AWAKE_TAG = "cardio-session"

const STOP_LABEL: Record<StopCount, string> = { "0": "None", "1-3": "1 to 3", "4-5": "4 or 5", "6+": "More than 5" }

function outcomeTitle(o: Outcome): string {
  switch (o) {
    case "up": return "Step up!"
    case "skip": return "Two steps up!"
    case "cycleUp": return "New cycle!"
    case "down": return "A lighter session next"
    case "deloadHold": return "Moving up after a light week"
    default: return "Same session next time"
  }
}

type ModalProps = {
  visible: boolean
  userId: string
  plan: CardioPlan
  // "Short on time" on the Home: fewer rounds today (utils/cardio.ts todaySession).
  short?: boolean
  onClose: () => void
  onSaved: (plan: CardioPlan) => void
}

// The session is part of the athlete workout flow: Paper Mint (theme/paper/legacy.tsx).
export function CardioSessionModal(props: ModalProps) {
  return (
    <PaperScope>
      <SessionModal {...props} />
    </PaperScope>
  )
}

function SessionModal({ visible, userId, plan, short = false, onClose, onSaved }: ModalProps) {
  const paper = usePaper()
  const [step, setStep] = useState<Step>({ k: "intro" })
  const [climbedHard, setClimbedHard] = useState<boolean | null>(null)
  const [stops, setStops] = useState<StopCount[]>([])
  const [saving, setSaving] = useState(false)
  // A ref too: a quick double tap on the last stop count (or Done) fires
  // before `saving` re-renders, and would save the session twice.
  const savingRef = useRef(false)
  const savedRef = useRef(false)
  const today = localDateStr(new Date())

  // Today's session is fixed when the screen opens: saving the plan mid-way
  // (after the test) must not turn it into another one.
  const [session, setSession] = useState<TodaySession | null>(null)
  const planRef = useRef(plan)
  planRef.current = plan

  useEffect(() => {
    if (!visible) return
    setStep({ k: "intro" })
    setStops([])
    setClimbedHard(null)
    setSession(null)
    savedRef.current = false
    let cancelled = false
    hasWorkoutToday(userId).then((hard) => {
      if (cancelled) return
      setClimbedHard(hard)
      setSession(todaySession(planRef.current, localDateStr(new Date()), hard, { short }))
    })
    return () => { cancelled = true }
  }, [visible, userId, short])

  // 10–20 minutes of rope with the phone on the floor: without this the
  // screen locks mid-session and the timer and its beeps stop.
  useEffect(() => {
    if (!visible) return
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {})
    return () => { deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {}) }
  }, [visible])

  const isTest = session?.kind === "test"
  const name = isTest ? "Starting test" : "Jump rope cardio"

  function close() {
    if (step.k === "intro" || step.k === "result") { onClose(); return }
    Alert.alert("Stop this session?", "Nothing is saved.", [
      { text: "Keep going", style: "cancel" },
      { text: "Stop", style: "destructive", onPress: onClose },
    ])
  }

  async function persist(next: CardioPlan, row: Parameters<typeof saveCardioSession>[0]) {
    if (savingRef.current || savedRef.current) return false
    savingRef.current = true
    setSaving(true)
    try {
      await saveCardioPlan(userId, next)
      await saveCardioSession(row).catch((e) => console.log("cardio session row failed", e))
      savedRef.current = true
      onSaved(next)
      return true
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again.")
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  async function finishTest(capacity: CardioAnswers | null, attempts: StopCount[]) {
    const { plan: next, step: start } = recordTest(plan, today, attempts, capacity)
    const ok = await persist(next, {
      userId, date: today, kind: "test", step: start, cycle: 1,
      protocol: JSON.stringify(CAPACITY_TEST), answers: JSON.stringify({ attempts, capacity }),
      outcome: "start", rule: null, nextStep: start, nextCycle: 1, climbedHard: false,
    })
    if (!ok) return
    setStep({
      k: "result",
      title: "Your plan is ready",
      next: protocolFor(start, 1),
      notes: start === 0
        ? [{ icon: "school-outline", text: "First we learn the move: rope-less jumps, then short rounds with the rope." }]
        : [],
    })
  }

  async function finishSession(a: CardioAnswers) {
    if (!session) return
    const { plan: next, result } = recordSession(plan, today, a, !!climbedHard, { short })
    const ok = await persist(next, {
      userId, date: today, kind: session.kind === "deload" ? "deload" : "session",
      step: session.step, cycle: session.cycle, protocol: JSON.stringify(session.protocol), answers: JSON.stringify(a),
      outcome: result.outcome, rule: result.rule, nextStep: result.next.step, nextCycle: result.next.cycle, climbedHard: !!climbedHard,
    })
    if (!ok) return
    const upcoming = todaySession(next, today, false)
    const notes: CardioNote[] = []
    if (upcoming.kind === "deload" || result.needsDeload) notes.push({ icon: "leaf-outline", text: "Next week is a light week: fewer series, same move." })
    if (result.next.slowDown) notes.push({ icon: "speedometer-outline", text: "Go a bit slower next time — a pace you could keep for all the series.", tone: "warn" })
    if (result.next.painCap) notes.push({ icon: "calendar-outline", text: "At most 2 sessions a week until it stops hurting.", tone: "warn" })
    if (a.pain === "pain") notes.push({ icon: "medkit-outline", text: "If it keeps hurting, tell your coach.", tone: "warn" })
    setStep({ k: "result", title: outcomeTitle(result.outcome), next: protocolFor(result.next.step, result.next.cycle), notes })
  }

  function afterAttempt(i: number, c: StopCount) {
    const all = [...stops.slice(0, i), c]
    setStops(all)
    if (i < 2) { setStep({ k: "attempt", i: i + 1 }); return }
    if (coordinationPassed(all)) setStep({ k: "capacity" })
    else finishTest(null, all)
  }

  function body() {
    if (!session) {
      return (
        <View style={{ flex: 1 }}>
          {top("Jump rope", null)}
          <ActivityIndicator style={{ marginTop: 80 }} color={paper.ink} />
        </View>
      )
    }
    const timer = { name, onClose: close }
    switch (step.k) {
      case "intro": return <Intro top={top} session={session} climbedHard={!!climbedHard} short={short} onStart={() => setStep(isTest || session.protocol.dryJumps ? { k: "dry", auto: true } : { k: "intervals", auto: true })} />
      case "dry": return (
        <Timed key="dry" autoStart={step.auto} top={top("Rope-less jumps", "30 s")} text="30 seconds. Jump and *turn your wrists* as if you had the rope.">
          <CardioTimer {...timer} series={1} workSec={30} restSec={0} label="Jump, no rope" sub="Rope-less jumps" onDone={() => setStep(isTest ? { k: "attempt", i: 0 } : { k: "intervals" })} />
        </Timed>
      )
      case "attempt": return (
        <Timed key={`attempt-${step.i}`} top={top(`Attempt ${step.i + 1} of 3`, "30 s with the rope")} text="30 seconds with the rope. *Count every time it stops* — you'll enter the number at the end.">
          <CardioTimer {...timer} series={1} workSec={30} restSec={0} label="Jump rope" sub={`Attempt ${step.i + 1} of 3`} onDone={() => setStep({ k: "stops", i: step.i })} />
        </Timed>
      )
      case "stops": return (
        <Page top={top("How many stops?", `Attempt ${step.i + 1} of 3`)}>
          <RichLine text="How many times did *the rope stop*?" size={20} lineHeight={28} />
          <Options
            options={STOP_COUNTS.map((c) => ({ key: c, label: STOP_LABEL[c], disabled: saving }))}
            value={null}
            onChange={(c) => afterAttempt(step.i, c)}
            columns={2}
            label="How many times did the rope stop?"
            style={{ marginTop: 18 }}
          />
        </Page>
      )
      case "capacity": return (
        <Timed key="capacity" top={top("5 × 30 s on / 30 s off", "Only if the rope flows")} text="Jump *30 s*, rest *30 s*, *5 times*. Pick a pace you think you could keep for 10 series.">
          <CardioTimer {...timer} series={5} workSec={30} restSec={30} label="Jump rope" onDone={() => setStep({ k: "questions" })} />
        </Timed>
      )
      case "intervals": return (
        <Timed key="intervals" autoStart={step.auto} top={top("Jump rope intervals", protocolLabel(session.protocol), 2)} text={intervalsText(session)}>
          <CardioTimer
            {...timer}
            series={session.protocol.series} workSec={session.protocol.workSec} restSec={session.protocol.restSec}
            doublesEverySec={session.protocol.doublesEverySec} label="Jump rope" onDone={() => setStep({ k: "questions" })}
          />
        </Timed>
      )
      case "questions": return (
        <CardioQuestions top={top("How did it go?", "4 quick questions")} saving={saving} onDone={(a) => (isTest ? finishTest(a, stops) : finishSession(a))} />
      )
      case "result": {
        const extra = protocolExtra(step.next)
        return (
          <Page top={top(step.title, "Session saved")} footer={<StartBar label="Done" icon="checkmark" onPress={onClose} />}>
            <SectionLabel>Next time</SectionLabel>
            <View style={{ marginTop: 8 }}><ProtocolLine text={protocolLabel(step.next)} /></View>
            <MonoText size={10.5} style={{ marginTop: 8 }}>{`About ${protocolMinutes(step.next)} min`}</MonoText>
            {!!extra && <RichLine text={extra} style={{ marginTop: 12 }} />}
            <NoteLines notes={step.notes} style={{ marginTop: 22 }} />
          </Page>
        )
      }
    }
  }

  // Every screen of the session: close on the right, the session's name in
  // mono, and what this screen is for as the big name with the side melt.
  function top(hero: string, l2: string | null, l2Lines = 1) {
    return <ScreenTop back="close" name={name} hero={hero} l2={l2} l2Lines={l2Lines} onBack={close} />
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
      {/* A Modal renders outside the app's SafeAreaProvider: without its own,
          insets read as zero and the header sits under the iOS status bar. */}
      <SafeAreaProvider>
      <PaperBackground>
      {/* The melt runs under the status bar: light text on it. */}
      {visible && <StatusBar style="light" />}
      <SafeAreaView style={{ flex: 1 }}>
        {body()}
      </SafeAreaView>
      </PaperBackground>
      </SafeAreaProvider>
    </Modal>
  )
}

type Top = (hero: string, l2: string | null, l2Lines?: number) => React.ReactNode

// The session's only screen before the first timer: what today holds and
// the first piece's instructions; Start runs that piece's timer directly.
function Intro({ top, session, climbedHard, short, onStart }: { top: Top; session: TodaySession; climbedHard: boolean; short: boolean; onStart: () => void }) {
  if (session.kind === "test") {
    return (
      <Page top={top("Your starting point", "Session 1 · about 10 min")} footer={<StartBar label="Start" sub="Starting test · 10 min" onPress={onStart} />}>
        <StepList
          style={{ paddingHorizontal: 0, marginTop: -14 }}
          steps={[
            "*Jumps without the rope*: 30 s. Jump and turn your wrists as if you had it.",
            "*Three attempts with the rope*: 30 s each. Count every time the rope stops.",
            "*5 × 30 s on / 30 s off*: only if the rope flows. Then 4 quick questions.",
          ]}
        />
      </Page>
    )
  }
  const notes: CardioNote[] = []
  if (session.kind === "deload") notes.push({ icon: "leaf-outline", text: "Light week: fewer series than usual." })
  if (short) notes.push({ icon: "time-outline", text: "Short on time: fewer series today." })
  if (climbedHard) notes.push({ icon: "barbell-outline", text: "You trained today, so this one is a bit lighter." })
  if (session.slowDown) notes.push({ icon: "speedometer-outline", text: "Go a bit slower than last time.", tone: "warn" })
  if (session.protocol.dryJumps) notes.push({ icon: "footsteps-outline", text: "First, 30 s of jumps without the rope: jump and turn your wrists as if you had it." })
  const min = protocolMinutes(session.protocol)
  return (
    <Page
      top={top("Jump rope intervals", `${session.kind === "deload" ? "Light week" : "Today"} · ${min} min`)}
      footer={<StartBar label="Start" sub={`Jump rope · ${min} min`} onPress={onStart} />}
    >
      <ProtocolFacts p={session.protocol} />
      <NoteLines notes={notes} style={{ marginTop: 24 }} />
    </Page>
  )
}

// A scrolling page under the screen's top, with its button pinned at the
// bottom, like the workout blocks' screens.
function Page({ top, children, footer }: { top: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <View style={{ flex: 1 }}>
      {top}
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 26, paddingBottom: 24 }}>{children}</ScrollView>
      {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 }}>{footer}</View> : null}
    </View>
  )
}

function intervalsText(session: TodaySession): string {
  const p = session.protocol
  let t = `Jump *${p.workSec} s*, rest *${p.restSec} s*, *${p.series} times*.`
  if (p.triplesOrHeavy) t += " Use triples or a heavy rope."
  else if (p.doublesEverySec) t += ` Do doubles or crosses every ${p.doublesEverySec} s.`
  if (session.slowDown) t += " Go a bit slower than last time."
  return t
}

// A timed piece: first its instructions and a Start button, so the clock
// doesn't run while the athlete is still reading; then the timer. Each step
// gets its own key so a new piece always starts a fresh timer.
// `autoStart`: the session intro already showed these instructions.
function Timed({ top, text, autoStart, children }: {
  top: React.ReactNode; text: string | null; autoStart?: boolean; children: React.ReactNode
}) {
  const [started, setStarted] = useState(!!autoStart)
  if (!started) {
    return (
      <Page top={top} footer={<StartBar label="Start" onPress={() => setStarted(true)} />}>
        {text ? <RichLine text={text} size={20} lineHeight={28} /> : null}
      </Page>
    )
  }
  return <>{children}</>
}
