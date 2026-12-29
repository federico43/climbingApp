import { BlockIntro } from "@/components/BlockIntro"
import { paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { shared_stylesSheet, TopBar } from "@/utils/BlockStyles"
import type { Attempt } from "@/hooks/WorkoutHook"
import { getSessions } from "@/services/BoulderGraphService"
import { findBlockRuns } from "@/utils/blockHistory"
import {
  intervalsDescription, intervalsLog, intervalsMinutes, liveWorkAfterFall, suggestNextIntervals, type IntervalsLog, type IntervalsSuggestion,
} from "@/utils/progression/intervals"
import { INTERVALS_RULES } from "@/utils/progression/profiles"
import { Audio } from "expo-av"
import React, { useEffect, useRef, useState } from "react"
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native"
import { TimerRing } from "@/components/IntervalVisuals"
import { MonoLink, OutlineButton } from "@/components/home/day/parts"
import { Options } from "@/components/paper/Options"
import { Facts, SectionLabel } from "@/components/paper/PaperRows"
import { StartBar, usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { CountLeft, restArc } from "@/components/workout/CountLeft"
import { countModel } from "@/utils/countLeft"
import { useNextBlockLabel } from "@/utils/blockNav"

interface Props {
  block: any  // { blockName, description, series, workTime, restTime, kind? }
  logAttempt: (attempt: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => void
  attempts: Attempt[]
  goToNextBlock: () => void
  goToPreviousBlock?: () => void
}

type Phase = "ready" | "prepare" | "work" | "rest" | "done"

const PREPARE_SECS = 5

function fmt(sec: number): string {
  if (sec >= 60) {
    const m = Math.floor(sec / 60), s = sec % 60
    return `${m}:${String(s).padStart(2, "0")}`
  }
  return `${sec}s`
}

// Configurable work/rest interval timer (a broader version of the 7/3s).
//
// Progression (spec §3.4, utils/progression/intervals.ts), when the coach
// set the block's kind: the suggested work time (and rounds) are preloaded
// with a banner that stays until the athlete chooses their own work time.
// "I fell" records the round — during work (which ends the round and starts
// the rest at once), or during the rest/done screen right after it, for a
// fall near the end of a round. Warm-up: each fall
// cuts 10 s off the following rounds. With no fall, the end asks one
// question — warm-up: "very pumped in the last two rounds?", power
// endurance: "felt very easy?".
export function IntervalsBlock({ block, logAttempt, attempts, goToNextBlock, goToPreviousBlock }: Props) {
  const C = useC()
  const t = usePaper()
  const s = useSheet(sheet)
  const shared_styles = useSheet(shared_stylesSheet)
  const nextLabel = useNextBlockLabel("Continue")
  const plannedSeries = Math.max(1, block.series ?? 6)
  const plannedWork = Math.max(1, block.workTime ?? 30)
  const restTime = Math.max(0, block.restTime ?? 60)
  const kind = block.kind as IntervalsLog["kind"]
  const blockTitle = block.blockName || "Intervals"
  const attemptsDone = attempts.length
  // Revisiting a finished block shows what was logged, without re-logging.
  const logged = intervalsLog(attempts[attempts.length - 1])

  const [series, setSeries] = useState(logged?.series ?? plannedSeries)
  // Work time for the coming rounds. Mirrored in a ref because the round
  // timers chain from callbacks, and a warm-up fall changes it mid-block.
  const [workTime, setWorkTimeState] = useState(logged?.workTime ?? plannedWork)
  const workRef = useRef(workTime)
  function setWorkTime(v: number) { workRef.current = v; setWorkTimeState(v) }
  // Length of the work round now running (a cut applies from the next one).
  const [roundWork, setRoundWork] = useState(workTime)
  const [startWork, setStartWork] = useState(logged?.startWorkTime ?? workTime)
  const [suggestion, setSuggestion] = useState<IntervalsSuggestion | null>(null)
  const [suggestionReady, setSuggestionReady] = useState(attemptsDone > 0 || !kind)
  // True once the athlete chose to set their own work time.
  const [pickOwn, setPickOwn] = useState(false)
  // Rounds with a fall, in order. Power endurance only reads the first.
  const [falls, setFalls] = useState<number[]>(
    () => logged?.falls ?? (logged?.fellInRound != null ? [logged.fellInRound] : [])
  )
  const fellInRound = falls[0]
  const [fallNotice, setFallNotice] = useState<string | null>(null)
  // End-of-block answer (only asked with no fall): pumped / very easy.
  const [answer, setAnswer] = useState<boolean | undefined>(undefined)

  useEffect(() => {
    if (attemptsDone > 0 || !kind) return
    let cancelled = false
    getSessions()
      .then((sessions) => {
        if (cancelled) return
        const runs = findBlockRuns(sessions, { type: "intervals", blockName: block.blockName, libraryBlockId: block.libraryBlockId })
        const sug = suggestNextIntervals(runs, kind)
        if (!sug) return
        setSuggestion(sug)
        setWorkTime(sug.workTime)
        setSeries(sug.series)
      })
      .catch(console.error)
      .finally(() => { if (!cancelled) setSuggestionReady(true) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Override: the athlete sets their own work time (the coach already
  // approved the block's rounds). The banner goes with it.
  function chooseOwnTime() {
    setSuggestion(null)
    setSeries(plannedSeries)
    setPickOwn(true)
  }
  const ownTimes: number[] = []
  for (let t = INTERVALS_RULES.minWork; t <= INTERVALS_RULES.maxWork; t += INTERVALS_RULES.workStep) ownTimes.push(t)

  // A fall in `r` (1-based). Reachable during that round's work, the rest
  // after it, or the done screen after the last round — a fall right at the
  // end of a round leaves no time to tap during work.
  function recordFall(r: number) {
    if (falls.includes(r) || (kind !== "warmup" && falls.length > 0)) return
    setFalls([...falls, r].sort((a, b) => a - b))
    if (kind === "warmup" && r < series) {
      const next = liveWorkAfterFall(workRef.current)
      if (next !== workRef.current) {
        setWorkTime(next)
        setFallNotice(`Next rounds: ${fmt(next)} work`)
      }
    }
  }

  const [phase, setPhase] = useState<Phase>(attemptsDone > 0 ? "done" : "ready")
  const [round, setRound] = useState(0) // completed work rounds
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const workSoundRef = useRef<Audio.Sound | null>(null)
  const restSoundRef = useRef<Audio.Sound | null>(null)

  useEffect(() => {
    Audio.setAudioModeAsync({ playsInSilentModeIOS: true })
    async function load() {
      try {
        const { sound: w } = await Audio.Sound.createAsync(require("@/assets/images/sounds/beepExercise.mp3"))
        const { sound: r } = await Audio.Sound.createAsync(require("@/assets/images/sounds/beepRest.mp3"))
        workSoundRef.current = w
        restSoundRef.current = r
      } catch { /* sounds optional */ }
    }
    load()
    return () => {
      if (timerRef.current !== null) clearInterval(timerRef.current)
      workSoundRef.current?.unloadAsync()
      restSoundRef.current?.unloadAsync()
    }
  }, [])

  async function play(ref: React.MutableRefObject<Audio.Sound | null>) {
    try { await ref.current?.replayAsync() } catch { /* skip */ }
  }

  // The running countdown: what to call when it ends, and the ms left while
  // paused. One timer at a time — starting one replaces the last.
  const onDoneRef = useRef<(() => void) | null>(null)
  const endRef = useRef(0)
  const pausedMsRef = useRef(0)
  const [paused, setPaused] = useState(false)

  function clearTimer() {
    if (timerRef.current !== null) { clearInterval(timerRef.current); timerRef.current = null }
  }

  function tick(ms: number) {
    clearTimer()
    const end = Date.now() + ms
    endRef.current = end
    timerRef.current = setInterval(() => {
      const remaining = Math.ceil((end - Date.now()) / 1000)
      if (remaining <= 0) {
        clearTimer()
        setTimeRemaining(0)
        onDoneRef.current?.()
      } else {
        setTimeRemaining(remaining)
      }
    }, 100)
  }

  function startTimer(duration: number, onDone: () => void) {
    onDoneRef.current = onDone
    setPaused(false)
    setTimeRemaining(duration)
    tick(duration * 1000)
  }

  function pauseTimer() {
    if (timerRef.current === null) return
    pausedMsRef.current = Math.max(0, endRef.current - Date.now())
    clearTimer()
    setPaused(true)
  }

  function resumeTimer() {
    setPaused(false)
    tick(pausedMsRef.current)
  }


  function handleStart() {
    setRound(0)
    setFalls([])
    setFallNotice(null)
    setAnswer(undefined)
    setStartWork(workRef.current)
    setPhase("prepare")
    startTimer(PREPARE_SECS, () => { play(workSoundRef); runWork(0) })
  }

  function runWork(done: number) {
    setRound(done)
    setPhase("work")
    setRoundWork(workRef.current)
    startTimer(workRef.current, () => endWork(done))
  }

  // End of a work round — its timer ran out, or the athlete fell (a fall ends
  // the round there and the rest starts straight away).
  function endWork(done: number) {
    clearTimer()
    setPaused(false)
    play(restSoundRef)
    if (done + 1 >= series) {
      setRound(done + 1)
      setPhase("done")
    } else if (restTime > 0) {
      setPhase("rest")
      startTimer(restTime, () => { play(workSoundRef); runWork(done + 1) })
    } else {
      runWork(done + 1)
    }
  }

  // Asked only when the athlete didn't fall and the block has a kind.
  const question = attemptsDone > 0 || fellInRound != null || !kind
    ? null
    : kind === "warmup" ? "Did you feel very pumped in the last two rounds?" : "Did it feel very easy?"

  function handleFinish() {
    if (attemptsDone > 0) { goToNextBlock(); return }
    const scData: IntervalsLog = { kind, series, workTime, startWorkTime: startWork, restTime }
    if (fellInRound != null) { scData.fellInRound = fellInRound; scData.falls = falls }
    else if (kind === "warmup") scData.pumped = answer
    else if (kind === "power_endurance") scData.veryEasy = answer
    // Logged as completed, as before; the fall lives in scData.
    logAttempt({ success: true, scData })
    goToNextBlock()
  }

  // ── Ready ──
  // Board "1 on 1 off · before it starts": the name centred, its minutes as
  // level 2, the block's shape as three facts (no bars), the steps as cards.
  if (phase === "ready") {
    const minutes = intervalsMinutes({ series, workTime, restTime })
    const steps = suggestionReady
      ? [intervalsDescription({ kind, series, workTime, restTime }), block.description].filter((x) => !!x?.trim()).join("\n")
      : block.description
    return (
      <BlockIntro
        title={blockTitle}
        onBack={goToPreviousBlock}
        facts={suggestionReady ? [`About ${minutes} min`] : []}
        note={steps}
        startSub={suggestionReady ? `Intervals · about ${minutes} min` : "Intervals"}
        onStart={handleStart}
        startDisabled={!suggestionReady}
      >
        {!suggestionReady ? <ActivityIndicator color={t.ink} /> : (
          <Facts
            style={{ borderTopWidth: 0, paddingTop: 0 }}
            items={[
              { value: String(series), label: series === 1 ? "Round" : "Rounds" },
              { value: fmt(workTime), label: "On the wall" },
              { value: fmt(restTime), label: "Rest" },
            ]}
          />
        )}
        {/* Progression suggestion — stays until the athlete overrides it. */}
        {!!suggestion && (
          <View style={[s.suggestion, { borderTopColor: t.hairline }]}>
            <Text style={[s.suggestionLast, { color: t.muted }]}>{suggestion.lastTime}</Text>
            <Text style={[s.suggestionText, { color: t.ink }]}>{suggestion.note}</Text>
            <MonoLink label="Choose my own time" onPress={chooseOwnTime} style={{ marginTop: 8 }} />
          </View>
        )}
        {pickOwn && (
          <Options
            label="Work time"
            style={{ marginTop: 14 }}
            columns={Math.min(4, ownTimes.length)}
            options={ownTimes.map((sec) => ({ key: String(sec), label: `${sec}s` }))}
            value={String(workTime)}
            onChange={(k) => setWorkTime(Number(k))}
          />
        )}
      </BlockIntro>
    )
  }

  // ── Done / review ──
  // Board "Intervals · done: one question": the question is the big name
  // ("Very pumped?"), Yes / No as two equal options, what was done as facts.
  if (phase === "done") {
    const hero = question ? (kind === "warmup" ? "Very pumped?" : "Very easy?") : "Intervals complete"
    const l2 = question ? (kind === "warmup" ? "In the last two rounds" : blockTitle) : blockTitle
    const fellText = falls.length > 0 ? `Fell in round${falls.length > 1 ? "s" : ""} ${falls.join(", ")}` : "no falls"
    return (
      <View style={shared_styles.screen}>
        <TopBar title={hero} l2={l2} />
        <ScrollView contentContainerStyle={s.doneContent} showsVerticalScrollIndicator={false}>
          {!!question && (
            <Options
              label={question}
              options={[{ key: "yes", label: "Yes" }, { key: "no", label: "No" }]}
              value={answer === undefined ? null : answer ? "yes" : "no"}
              onChange={(k) => setAnswer(k === "yes")}
            />
          )}
          <SectionLabel style={{ marginTop: question ? 34 : 0 }}>{`Intervals complete · ${fellText}`}</SectionLabel>
          <Facts
            style={{ marginTop: 6 }}
            items={[
              { value: String(series), label: series === 1 ? "Round" : "Rounds" },
              { value: fmt(workTime), label: "On the wall" },
              { value: fmt(restTime), label: "Rest" },
            ]}
          />
          {attemptsDone === 0 && !falls.includes(series) && (kind === "warmup" || falls.length === 0) && (
            <MonoLink label="I fell in the last round" onPress={() => recordFall(series)} style={{ marginTop: 22 }} />
          )}
        </ScrollView>
        <View style={s.doneFooter}>
          <StartBar label={nextLabel} icon="arrow-forward" onPress={handleFinish} disabled={!!question && answer === undefined} />
        </View>
      </View>
    )
  }

  // ── Prepare / Work / Rest (live timer) ──
  // The timer in the middle and the number under it (restyle canvas,
  // Federico 2026-12-12 22:12): what you do now is the big name ("Work",
  // "Rest") with the round as level 2; the dial (its ink button is the only
  // pause) with "Then: …" under it; how many are left and a dot per round.
  const dur = phase === "prepare" ? PREPARE_SECS : phase === "work" ? roundWork : restTime
  const left = timeRemaining ?? 0
  const fill = dur > 0 ? ((dur - left) / dur) * 100 : 0
  const label = paused ? "Paused" : phase === "prepare" ? "Get ready" : phase === "work" ? "Work" : "Rest"
  const tint = paused ? C.textPrimary : phase === "work" ? C.green : phase === "rest" ? restArc(t.mode) : C.textSecondary
  const caption = phase === "work" ? "On the wall" : phase === "rest" ? "Rest" : "Get ready"
  const nextText = phase === "prepare"
    ? `Then: work ${fmt(workRef.current)}`
    : phase === "work"
      ? (round + 1 >= series ? (series > 1 ? "Last one!" : null) : restTime > 0 ? `Then: rest ${fmt(restTime)}` : null)
      : `Then: round ${round + 2} of ${series}`
  const count = countModel(phase === "prepare" ? "prepare" : phase === "work" ? "work" : "rest", round, series, "rounds")
  const l2 = phase === "prepare" ? `${series} round${series === 1 ? "" : "s"}` : phase === "work" ? `Round ${round + 1} of ${series}` : `Round ${round + 1} of ${series} done`

  return (
    <View style={shared_styles.screen}>
      <TopBar title={label} l2={l2} />
      <View style={s.center}>
        <TimerRing fill={fill} color={tint} title={caption} seconds={left} next={nextText} glow={phase === "work" && !paused} paused={paused} onTogglePause={paused ? resumeTimer : pauseTimer} size={236} />
        {series > 1 && <CountLeft {...count} total={series} style={{ marginTop: 10 }} />}
        {/* A fall during work ends the round and starts the rest at once.
            During rest the button still records the round just finished
            (a fall right at the end of a round). */}
        {(() => {
          const r = round + 1
          const canFall = (phase === "work" || phase === "rest")
            && !falls.includes(r) && (kind === "warmup" || falls.length === 0)
          return (
            <>
              {falls.length > 0 && <Text style={s.fellNote}>Fall logged in round{falls.length > 1 ? "s" : ""} {falls.join(", ")}</Text>}
              {!!fallNotice && <Text style={s.fallNotice}>{fallNotice}</Text>}
              {canFall && (
                <OutlineButton
                  label={phase === "rest" ? `I fell in round ${r}` : "I fell"}
                  onPress={() => { recordFall(r); if (phase === "work") endWork(round) }}
                  style={s.fellBtn}
                />
              )}
            </>
          )
        })()}
      </View>
    </View>
  )
}

const sheet = paperSheet((C) => StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 },
  doneContent: { paddingHorizontal: 24, paddingTop: 22, paddingBottom: 16 },
  doneFooter: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  centerScroll: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 },
  card: {
    width: "100%", backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.border,
    padding: 18, gap: 16, marginVertical: 8,
  },
  footRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  foot: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
  doneRing: {
    width: 88, height: 88, borderRadius: 44, backgroundColor: "rgba(111,207,151,0.12)",
    borderWidth: 1, borderColor: "rgba(111,207,151,0.35)", alignItems: "center", justifyContent: "center",
  },
  fellBtn: { alignSelf: "stretch", justifyContent: "center", marginTop: 8 },
  fellNote: { fontSize: 14, fontWeight: "600", color: C.textSecondary },
  fallNotice: { fontSize: 14, fontWeight: "600", color: C.textSecondary },
  lateFallLink: { fontSize: 13, fontWeight: "600", color: C.textSecondary, textDecorationLine: "underline" },
  timeChip: {
    minWidth: 52, alignItems: "center", paddingVertical: 8, paddingHorizontal: 10, borderRadius: 18,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
  },
  questionBox: { width: "100%", gap: 10, alignItems: "center", marginTop: 8 },
  questionText: { fontSize: 15, fontWeight: "600", color: C.textPrimary, textAlign: "center" },
  answerRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 12 },
  answerBtn: {
    minWidth: 96, alignItems: "center", paddingVertical: 10, borderRadius: 20,
    borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
  },
  answerBtnOn: { backgroundColor: C.green, borderColor: C.green },
  answerText: { fontSize: 15, fontWeight: "700", color: C.textSecondary },
  answerTextOn: { color: C.onAccent },
  suggestion: { marginTop: 18, paddingTop: 14, borderTopWidth: 1, gap: 2 },
  suggestionLast: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  suggestionText: { fontFamily: font.bold, fontSize: 15, lineHeight: 20 },
  suggestionBanner: {
    width: "100%", backgroundColor: "rgba(111,207,151,0.12)", borderWidth: 1, borderColor: C.green,
    borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, gap: 6,
  },
  suggestionBannerLast: { fontSize: 12.5, color: C.textSecondary, lineHeight: 17 },
  suggestionBannerText: { fontSize: 12.5, fontWeight: "600", color: C.green, lineHeight: 17 },
  suggestionDecline: { fontSize: 12.5, fontWeight: "600", color: C.textSecondary, textDecorationLine: "underline" },
}))
