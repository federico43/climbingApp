import { ringFill, timerColor, TimerRing } from "@/components/IntervalVisuals"
import { CardTitle, Mono, PosterHeadline, StartBar } from "@/components/paper"
import { Ghost, SideGlow, TextLink } from "@/components/sc/parts"
import { usePauseClock } from "@/hooks/usePauseClock"
import { cue, preloadCues } from "@/services/scCues"
import { useC } from "@/theme/paper/legacy"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { holdSteps, SWITCH_SECS, type Side } from "@/utils/scFlow"
import { fitDialSize } from "@/utils/timerDial"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useMemo, useRef, useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"

type IconName = React.ComponentProps<typeof Ionicons>["name"]
type RingProps = React.ComponentProps<typeof TimerRing>

/**
 * A running timed screen of the S&C block (docs/sc-block-ux.md, Phase 8):
 * the exercise, the phase as a word ("HOLD", "SWITCH", "HANG", "REST"), the
 * side being worked (word, arrow and glow), the dial as big as the room
 * allows (up to 300 pt, so the digits read from the floor; tap it to pause),
 * one button under the dial, and either what comes next or the Start bar.
 */
export function HoldFrame({ name, phase, side, sub, ring, under, next, action, glow, onNamePress }: {
  name: string
  phase: string
  /** Both sides: the side being worked. */
  side?: Side
  /** One-sided: a line under the phase, e.g. "Series 3 of 6". */
  sub?: string
  ring: Omit<RingProps, "size">
  under?: React.ReactNode
  /** Mono line at the bottom when there's no bar ("Next · switch to right side · 10 s"). */
  next?: string
  action?: { label: string; sub?: string; icon?: IconName; onPress: () => void }
  glow?: { side: Side; strong?: boolean }
  /** Ready screen: the name opens the exercise's details (the brief). */
  onNamePress?: () => void
}) {
  const t = usePaper()
  const C = useC()
  const [size, setSize] = useState(0)
  const underRoom = under ? 56 : 0
  return (
    <View style={styles.root}>
      {!!glow && <SideGlow side={glow.side} strong={glow.strong} />}
      <View style={styles.head}>
        {onNamePress ? (
          <Pressable onPress={onNamePress} accessibilityRole="button" accessibilityLabel={`${name}, exercise details`} style={styles.nameRow}>
            {({ pressed }) => (
              <>
                <CardTitle size={24} numberOfLines={1} style={[styles.nameText, pressed && { opacity: 0.6 }]}>{name}</CardTitle>
                <Ionicons name="information-circle-outline" size={20} color={t.label} />
              </>
            )}
          </Pressable>
        ) : (
          <CardTitle size={24} numberOfLines={1}>{name}</CardTitle>
        )}
        <PosterHeadline size={76} wordPerLine={false} numberOfLines={1} style={styles.phase}>{phase}</PosterHeadline>
        {side ? (
          <View style={[styles.sideRow, side === "right" && styles.sideRowRight]}>
            {side === "left" && <Ionicons name="arrow-back" size={28} color={C.side} />}
            <CardTitle size={30} style={{ color: C.side }}>{side === "left" ? "Left side" : "Right side"}</CardTitle>
            {side === "right" && <Ionicons name="arrow-forward" size={28} color={C.side} />}
          </View>
        ) : !!sub && <Mono size={12} color={t.ink} style={styles.sub}>{sub}</Mono>}
      </View>
      <View
        style={styles.ringArea}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout
          setSize(fitDialSize(width - 32, height - 16 - underRoom, 300))
        }}
      >
        {size > 0 && <TimerRing {...ring} size={size} />}
        {under}
      </View>
      {action ? (
        <View style={styles.footer}>
          <StartBar label={action.label} sub={action.sub} icon={action.icon ?? "play"} onPress={action.onPress} />
        </View>
      ) : !!next && <Mono size={11} style={styles.next} numberOfLines={1}>{next}</Mono>}
    </View>
  )
}

export interface HoldResult {
  left: number
  right?: number
  leftEarly: boolean
  rightEarly: boolean
}

/**
 * A timed hold that runs by itself once started (docs/sc-block-ux.md, Phase
 * 8): get ready 5 s → hold → (both sides: stop beep, 10 s to get ready for
 * the right side → hold right) → onDone with the seconds held. One tap in
 * all. From the brief it starts straight away (`autoStart`); otherwise it
 * waits on a ready screen with the Start bar.
 */
export function ScHold({ name, target, sides, autoStart, onDone, onManual, onNamePress }: {
  name: string
  /** Seconds per side. */
  target: number
  sides: boolean
  autoStart: boolean
  onDone: (r: HoldResult) => void
  /** "Enter seconds instead" on the ready screen. */
  onManual?: () => void
  /** Ready screen: the name opens the brief. */
  onNamePress?: () => void
}) {
  const C = useC()
  const steps = useMemo(() => holdSteps(target, sides), [target, sides])
  const secs = steps[1].secs
  // Index of the running step; -1 = the ready screen.
  const [at, setAt] = useState(autoStart ? 0 : -1)
  const [left, setLeft] = useState(steps[0].secs)
  const clock = usePauseClock()
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const result = useRef<HoldResult>({ left: 0, leftEarly: false, rightEarly: false })
  // The step whose countdown is running (-2: none), so a tap that lands in
  // the same frame as the step's end can't end it twice.
  const running = useRef(-2)
  const onDoneRef = useRef(onDone)
  useEffect(() => { onDoneRef.current = onDone })

  useEffect(() => { preloadCues() }, [])

  function stopTimer() {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = null
  }

  // Ends step `i` after `held` seconds (a hold's are logged) and runs the
  // next one, or reports the result after the last.
  function endStep(i: number, held: number, early = false) {
    if (running.current !== i) return
    running.current = -2
    stopTimer()
    const step = steps[i]
    if (step.kind === "hold") {
      cue.stop()
      if (step.side === "left") result.current = { ...result.current, left: held, leftEarly: early }
      else result.current = { ...result.current, right: held, rightEarly: early }
    }
    const next = i + 1
    if (next >= steps.length) {
      onDoneRef.current(result.current)
      return
    }
    if (steps[next].kind === "hold") cue.go()
    setAt(next)
  }

  // Each step counts down on its own pausable clock; the last 3 s tick.
  useEffect(() => {
    if (at < 0 || at >= steps.length) return
    const step = steps[at]
    running.current = at
    clock.reset()
    const end = clock.now() + step.secs * 1000
    let last = -1
    setLeft(step.secs)
    timerRef.current = setInterval(() => {
      const r = Math.max(0, Math.ceil((end - clock.now()) / 1000))
      if (r !== last) {
        last = r
        setLeft(r)
        if (r >= 1 && r <= 3) cue.tick()
      }
      if (r <= 0) endStep(at, step.secs)
    }, 100)
    return stopTimer
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one countdown per step
  }, [at])

  if (at < 0) {
    return (
      <HoldFrame
        name={name}
        phase="Hold"
        side={sides ? "left" : undefined}
        glow={sides ? { side: "left" } : undefined}
        ring={{ fill: 0, color: timerColor(C, "work"), title: sides ? "Hold · left" : "Hold", seconds: secs }}
        under={onManual ? <TextLink label="Enter seconds instead" onPress={onManual} /> : undefined}
        onNamePress={onNamePress}
        action={{
          label: `Start ${secs} s hold`,
          sub: sides ? "Left, then right · switches by itself" : "5 s to get ready",
          onPress: () => setAt(0),
        }}
      />
    )
  }

  const step = steps[Math.min(at, steps.length - 1)]
  const ring = (phase: "work" | "prepare", title: string, glow?: boolean): Omit<RingProps, "size"> => ({
    fill: ringFill(step.secs, left), color: timerColor(C, phase), title, seconds: left, glow,
    paused: clock.paused, onTogglePause: clock.toggle,
  })
  const startNow = <Ghost label="Start now" icon="play" onPress={() => endStep(at, 0)} />

  if (step.kind === "prepare") {
    return (
      <HoldFrame
        name={name}
        phase="Get ready"
        side={sides ? "left" : undefined}
        glow={sides ? { side: "left" } : undefined}
        ring={ring("prepare", sides ? "Get ready · left" : "Get ready")}
        under={startNow}
        next={`Next · hold ${sides ? "left side · " : ""}${secs} s`}
      />
    )
  }
  if (step.kind === "switch") {
    return (
      <HoldFrame
        name={name}
        phase="Switch"
        side="right"
        glow={{ side: "right", strong: true }}
        ring={ring("prepare", "Get ready · right")}
        under={startNow}
        next={`Next · hold right side · ${secs} s`}
      />
    )
  }
  const s = step.side
  return (
    <HoldFrame
      name={name}
      phase="Hold"
      side={sides ? s : undefined}
      glow={sides ? { side: s } : undefined}
      ring={ring("work", sides ? `Hold · ${s}` : "Hold", true)}
      under={<Ghost label="End hold early" icon="stop" onPress={() => endStep(at, step.secs - left, true)} />}
      next={sides && s === "left" ? `Next · switch to right side · ${SWITCH_SECS} s` : "Next · check and log it"}
    />
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: { paddingHorizontal: 16, paddingTop: 4, gap: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  nameText: { flexShrink: 1 },
  phase: { marginTop: 2 },
  sideRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  sideRowRight: { justifyContent: "flex-end" },
  sub: { marginTop: 4 },
  ringArea: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  next: { textAlign: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 20 },
})
