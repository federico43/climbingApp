import { MonoLink } from "@/components/home/day/parts"
import { fmtSec, TimerRing } from "@/components/IntervalVisuals"
import { ScreenTop } from "@/components/paper/ScreenTop"
import { CountLeft, restArc } from "@/components/workout/CountLeft"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { useC } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { countModel } from "@/utils/countLeft"
import { Ionicons } from "@expo/vector-icons"
import { Audio } from "expo-av"
import { useEffect, useRef, useState } from "react"
import { Text, View } from "react-native"

// Work / rest countdown for jump rope cardio: 5 s to get ready, then
// `series` rounds of work and rest, with the interval blocks' beeps. Also
// used for single timed pieces (dry jumps, a test attempt): series 1, rest 0.
//
// The restyle canvas (boards "Series 4 of 10" and "Rest after series 4",
// Federico 2026-12-12 22:12: "the timer in the middle… it's what people need
// to see", plus the number): what you do now is the big name ("Jump",
// "Rest") with the series as level 2; the dial in the middle (its ink button
// is the only pause) with "Then: …" under it; how many are left and a dot
// per series under the dial.

const PREPARE_SECS = 5

type Phase = "prepare" | "work" | "rest"

export function CardioTimer({ series, workSec, restSec, label, hero = "Jump", sub, name, onClose, doublesEverySec, onDone }: {
  series: number
  workSec: number
  restSec: number
  /** The dial's caption while jumping, e.g. "Jump rope" or "No rope". */
  label: string
  /** The big name while jumping. */
  hero?: string
  /** Level 2 for a single piece ("Attempt 2 of 3"); series show "Series 4 of 10". */
  sub?: string
  /** The screen's name in mono beside close ("Jump rope cardio"). */
  name: string
  onClose: () => void
  doublesEverySec?: number | null
  onDone: () => void
}) {
  const C = useC()
  const t = usePaper()
  const [phase, setPhase] = useState<Phase>("prepare")
  const [round, setRound] = useState(0)
  const [left, setLeft] = useState(PREPARE_SECS)
  const [paused, setPaused] = useState(false)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const endAt = useRef(0)
  const pausedMs = useRef(0)
  const onEnd = useRef<() => void>(() => {})
  const workSound = useRef<Audio.Sound | null>(null)
  const restSound = useRef<Audio.Sound | null>(null)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  const clear = () => { if (timer.current) { clearInterval(timer.current); timer.current = null } }
  const play = (s: React.MutableRefObject<Audio.Sound | null>) => { s.current?.replayAsync().catch(() => {}) }

  function tick(ms: number) {
    clear()
    endAt.current = Date.now() + ms
    timer.current = setInterval(() => {
      const r = Math.ceil((endAt.current - Date.now()) / 1000)
      if (r <= 0) { clear(); setLeft(0); onEnd.current() } else setLeft(r)
    }, 100)
  }
  function run(sec: number, then: () => void) {
    onEnd.current = then
    setLeft(sec)
    tick(sec * 1000)
  }
  function work(r: number) {
    setRound(r)
    setPhase("work")
    run(workSec, () => {
      play(restSound)
      if (r + 1 >= series) { onDoneRef.current(); return }
      if (restSec <= 0) { play(workSound); work(r + 1); return }
      setPhase("rest")
      run(restSec, () => { play(workSound); work(r + 1) })
    })
  }

  useEffect(() => {
    let unmounted = false
    Audio.setAudioModeAsync({ playsInSilentModeIOS: true }).catch(() => {})
    // Each sound is unloaded even when it finishes loading after the timer
    // is gone (a quick Skip, or a 30 s piece): otherwise it leaks.
    const load = async (file: number, into: React.MutableRefObject<Audio.Sound | null>) => {
      try {
        const { sound } = await Audio.Sound.createAsync(file)
        if (unmounted) sound.unloadAsync().catch(() => {})
        else into.current = sound
      } catch { /* sounds optional */ }
    }
    load(require("@/assets/images/sounds/beepExercise.mp3"), workSound)
    load(require("@/assets/images/sounds/beepRest.mp3"), restSound)
    run(PREPARE_SECS, () => { play(workSound); work(0) })
    return () => {
      unmounted = true
      clear()
      // A moment later: the last beep plays right as the timer closes.
      // Read at cleanup on purpose: the sounds load after the effect starts.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const sounds = [workSound.current, restSound.current]
      setTimeout(() => sounds.forEach((x) => x?.unloadAsync().catch(() => {})), 2000)
    }
    // Runs once: the timer owns its own sequence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Dev builds only: jump past the whole timer to test the flow quickly.
  function skipAll() {
    clear()
    onDoneRef.current()
  }

  function togglePause() {
    if (paused) { setPaused(false); tick(pausedMs.current) }
    else { pausedMs.current = Math.max(0, endAt.current - Date.now()); clear(); setPaused(true) }
  }

  const dur = phase === "prepare" ? PREPARE_SECS : phase === "work" ? workSec : restSec
  // C.green turns into the dial's mintDeep arc; the rest arc is the purple ink.
  const color = paused ? C.textPrimary : phase === "work" ? C.green : phase === "rest" ? restArc(t.mode) : C.textSecondary
  const caption = phase === "prepare" ? "Get ready" : phase === "work" ? label : "Rest"
  const title = paused ? "Paused" : phase === "prepare" ? "Get ready" : phase === "work" ? hero : "Rest"
  const seriesLine = (n: number) => `Series ${n} of ${series}`
  const l2 = series > 1
    ? phase === "prepare" ? `${series} series` : phase === "work" ? seriesLine(round + 1) : `${seriesLine(round + 1)} done`
    : sub ?? null
  const elapsedInWork = workSec - left
  const doubles = phase === "work" && !!doublesEverySec && elapsedInWork > 0 && elapsedInWork % doublesEverySec === 0
  const last = round + 1 >= series
  const next = phase === "prepare"
    ? `Then: jump ${fmtSec(workSec)}`
    : phase === "work"
      ? (last ? (series > 1 ? "Last one!" : null) : restSec > 0 ? `Then: rest ${fmtSec(restSec)}` : null)
      : `Then: series ${round + 2} of ${series}`
  const count = countModel(phase, round, series, "series")

  return (
    <View style={{ flex: 1 }}>
      <ScreenTop back="close" name={name} hero={title} l2={l2} onBack={onClose} />
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, paddingBottom: 16, gap: 14 }}>
        <TimerRing
          size={244} fill={dur ? ((dur - left) / dur) * 100 : 0} color={color} title={caption} seconds={left}
          next={next} glow={phase === "work" && !paused}
          paused={paused} onTogglePause={togglePause}
        />
        {series > 1 && <CountLeft {...count} total={series} />}
        {doublesEverySec ? (
          <View
            style={{
              flexDirection: "row", alignItems: "center", gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17,
              borderWidth: 1.5, borderColor: doubles ? t.ink : t.outline, backgroundColor: doubles ? t.mint : "transparent",
            }}
          >
            <Ionicons name="flash" size={14} color={doubles ? t.onMint : t.ink} />
            <Text style={{ fontFamily: doubles ? font.bold : font.mono, fontSize: doubles ? 15 : 10.5, letterSpacing: doubles ? 0 : 1.2, textTransform: doubles ? "none" : "uppercase", color: doubles ? t.onMint : t.ink }}>
              {doubles ? "Doubles now!" : `Doubles every ${doublesEverySec} s`}
            </Text>
          </View>
        ) : null}
        {__DEV__ && <MonoLink label="Skip (dev)" onPress={skipAll} style={{ alignSelf: "center" }} />}
      </View>
    </View>
  )
}
