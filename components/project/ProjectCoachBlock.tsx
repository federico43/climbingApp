import { useAuth } from "@/components/auth-context"
import VideoRecorder from "@/components/VideoRecorder"
import { useCoachBlockInfo } from "@/contexts/WorkoutContext"
import type { Attempt } from "@/hooks/WorkoutHook"
import { useProjects } from "@/services/projects"
import { useNextBlockLabel } from "@/utils/blockNav"
import { blockSecondsLeft, useBlockMenuItems, useBlockSecondsLeft, useBlockTimer, useHeaderBack, type HeaderBack } from "@/utils/blockTimer"
import { normalizeProjectBlock } from "@/utils/progression/projectBouldering"
import {
  autoEvent, autoStep, isCoachEvent, logStrip, replay, screen, skipEvent, skippedSeconds, skipTarget, startEvent, summarize, timed,
  type CoachEvent, type ProjectStart, type Timing,
} from "@/utils/projectCoach"
import { hardestColour } from "@/utils/boulderColours"
import { colours, coachRun, listAfterRuns, projectStart, type CoachRun, type ProjectPick } from "@/utils/projects"
import { saveVideoLocally } from "@/utils/saveVideo"
import { ID } from "appwrite"
import * as Haptics from "expo-haptics"
import { useEffect, useRef, useState } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { ChooseProject } from "./ChooseProject"
import { CoachTitle, MintBar } from "./CoachParts"
import { CoachScreen, LogStrip } from "./CoachScreen"
import { CoachSummaryCard, MomentsRow } from "./CoachSummaryView"
import { StrategyIntro } from "./StrategyIntro"

// The Project bouldering block (Federico's design 2026-12-08, the
// testApp/project-bouldering-design folder; docs/project-guide.md):
//   strategy slides (the workout's first Project block only)
//   → Choose your project (name, colour, wall angle)
//   → the coach: film the first go, work the boulder, step back, answer one
//     thing at a time, back on the wall with a plan… at 5 minutes left
//     "Film a good go", at 0:00 the summary. ⋯ Skip time jumps the clock
//     there (Federico 2026-12-08).
// Every tap is one attempt carrying a coach event (`pe`); the state is the
// events replayed (utils/projectCoach.ts), so the header's Back undoes the
// last tap and a resumed workout lands where it was. The block's clock is
// the header's timer pill. No rest countdown between goes: answering is
// the rest (Federico 2026-12-08).

interface Props {
  block: any
  logAttempt: (attempt: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => void
  undoLastAttempt?: () => void
  attempts: Attempt[]       // this block's
  allAttempts: Attempt[]    // the whole workout's
  goToNextBlock: () => void
}

// The log strip's height plus its gap to the bottom, kept free under the screens.
const STRIP_SPACE = 92

export function ProjectCoachBlock({ block, logAttempt, undoLastAttempt, attempts, allAttempts, goToNextBlock }: Props) {
  const userId = useAuth().User?.$id ?? null
  const store = useProjects(userId)
  const info = useCoachBlockInfo()
  const timer = useBlockTimer()
  const total = normalizeProjectBlock(block).timeLimit * 60
  const nextLabel = useNextBlockLabel("Next block")

  // The coach's taps so far in this block, replayed.
  const own = attempts.filter((a) => isCoachEvent(a.pe))
  const state = replay(own.map((a) => a.pe))
  const firstAt = own[0]?.timestamp ?? null

  // The athlete's projects as they'll be once this workout's earlier
  // Project blocks are saved (the second block sees the first one's).
  const earlier = (info?.earlier ?? []).map((i) => coachRun(allAttempts, i)).filter((r): r is CoachRun => !!r)
  const list = listAfterRuns(store.list, earlier, Date.now())

  const first = info?.first ?? true
  const [phase, setPhase] = useState<"intro" | "choose">(first ? "intro" : "choose")
  const [pick, setPick] = useState<ProjectPick>(() => ({
    pid: null, name: "", wall: "vertical",
    colour: colours().some((c) => c.id === block?.grade) ? block.grade : hardestColour(),
  }))
  // The event a film circle logs once its clip is saved.
  const [filming, setFilming] = useState<CoachEvent | null>(null)

  // The clock: picked back up from the first tap when coming back to the
  // block (or after a restart of the app), with any time skipped.
  const timerStart = timer.start
  const timerRunning = timer.startedAt != null
  const skipped = skippedSeconds(own.map((a) => a.pe))
  useEffect(() => {
    if (state.started && firstAt != null && !timerRunning) timerStart({ at: firstAt - skipped * 1000, total })
  }, [state.started, firstAt, timerRunning, timerStart, total, skipped])

  const left = useBlockSecondsLeft()
  const timing: Timing = { left, total, lastFilmDone: state.sawLastFilm }

  function log(ev: CoachEvent, extra: { videoId?: string } = {}) {
    const start: ProjectStart | null = ev.start ?? state.start
    const topped = !!ev.e?.some((x) => x.k === "topped")
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    if (topped) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    logAttempt({ success: topped, level: start?.colour ?? "", pe: ev.start ? ev : timed(ev, timing), ...extra })
  }

  // The clock moves the athlete on from the wall: "Film a good go" at 5
  // minutes left, the summary at 0:00. Once per state, so Back from there
  // stays back (one more go).
  const auto = state.started && !filming ? autoStep(state, timing) : null
  const autoDone = useRef<string | null>(null)
  useEffect(() => {
    if (!auto) return
    // The clock may have just moved (Skip time, or Back undoing it): check
    // with the time now, not the last tick.
    if (autoStep(state, { ...timing, left: blockSecondsLeft(timer) }) !== auto) return
    const key = `${state.events}:${auto}`
    if (autoDone.current === key) return
    autoDone.current = key
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {})
    log(autoEvent(auto))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per (state, step)
  }, [auto, state.events])

  function begin(p: ProjectPick) {
    setPick(p)
    const start = projectStart(list, p, Date.now(), ID.unique())
    timer.start({ total })
    log(startEvent(start))
  }

  function onVideo(uri: string) {
    const ev = filming
    setFilming(null)
    const start = state.start
    if (!ev || !start) return
    const rowId = ID.unique()
    const last = !!ev.e?.some((x) => x.k === "film" && x.last)
    saveVideoLocally(uri, "project_bouldering", {
      grade: start.colour, projectId: start.pid, projectName: `${start.name} · ${last ? "a good go" : "first go"}`, rowId,
    })
    log(ev, { videoId: rowId })
  }

  // ⋯ Skip time: to the last 5 minutes, or to the end.
  const skipTo = filming ? null : skipTarget(state, timing)
  function skipTime() {
    if (!skipTo || left == null) return
    const ev = skipEvent(skipTo, left)
    if (ev.skip) timer.skip(ev.skip)
    log(ev)
  }
  useBlockMenuItems(skipTo ? [{
    key: "skip-time", label: "Skip time", icon: "play-forward-outline", onPress: skipTime,
    sub: skipTo === "lastFilm" ? "To the last 5 minutes: film a good go" : "To the end of the block: the summary",
  }] : [])

  // The header's Back: one step back. Before the start: the slides (first
  // block) or the previous block; after it: undo the last tap (undoing the
  // start goes back to Choose your project, the clock with it; undoing a
  // Skip time gives the time back).
  const lastEvent = own[own.length - 1]?.pe
  const back: HeaderBack = filming
    ? () => setFilming(null)
    : state.started
      ? () => {
          undoLastAttempt?.()
          if (lastEvent?.start) { timer.stop(); setPhase("choose") }
          else if (lastEvent?.skip) timer.skip(-lastEvent.skip)
        }
      : phase === "choose" && first
        ? () => setPhase("intro")
        : undefined
  useHeaderBack(back)

  if (!state.started) {
    if (phase === "intro") return <StrategyIntro minutes={Math.round(total / 60)} onNext={() => setPhase("choose")} />
    return <ChooseProject list={list} initial={pick} onStart={begin} />
  }

  const scr = screen(state)
  if (scr.kind === "summary") {
    const sum = summarize(state.log)
    return (
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        <CoachTitle>Summary</CoachTitle>
        <View style={{ marginTop: 22 }}>
          <CoachSummaryCard summary={sum} />
        </View>
        <View style={{ flex: 1, minHeight: 20 }} />
        {sum.moments.length > 0 && <MomentsRow moments={sum.moments} />}
        <MintBar label={nextLabel} onPress={goToNextBlock} style={{ marginTop: 24 }} />
      </ScrollView>
    )
  }

  const strip = logStrip(state.log)
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, paddingBottom: STRIP_SPACE }}>
        <CoachScreen key={state.events} screen={scr} onEvent={(ev) => log(ev)} onFilm={setFilming} />
      </View>
      <LogStrip title={strip.title} last={strip.last} bottom={12} />
      {filming && (
        <View style={styles.camera}>
          <VideoRecorder onFinish={onVideo} onClose={() => setFilming(null)} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  camera: { ...StyleSheet.absoluteFillObject, zIndex: 10, backgroundColor: "#000" },
})
