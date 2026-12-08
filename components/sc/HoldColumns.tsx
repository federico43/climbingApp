import { Kicker, OutlineButton } from "@/components/sc/ui"
import { fmtKg, ScaleStatusLine, useScaleHold, type ScaleHoldResult } from "@/components/scale/ScaleViews"
import { usePauseClock } from "@/hooks/usePauseClock"
import { setDemoPull, setScaleEnabled } from "@/services/scale"
import { cue, preloadCues } from "@/services/scCues"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { holdSteps, type Side } from "@/utils/scFlow"
import type { WeightUnit } from "@/utils/scProgression"
import * as Haptics from "expo-haptics"
import React, { useEffect, useMemo, useRef, useState } from "react"
import { Pressable, StyleSheet, Text, View, type DimensionValue } from "react-native"

// The S&C holds as columns (Federico's canvas, 2026-12-08: EdgeWarmHold,
// EdgeMainHold, EdgeWarmScale, EdgeMainScale, TestEdgeMax): one column per
// side. The side being held is ink with its seconds big and a green fill
// rising; the other is dashed and faded ("10 next", "10 held"). A strip of
// small bars on top shows the warm-up holds (and tries in a test). No dial,
// no arrows, no small print: the side, the weight and the seconds.

const MINT = "#8AD6A2"
const useSeg = () => (usePaper().mode === "dark" ? "rgba(241,236,228,0.16)" : "rgba(18,16,20,0.14)")

// ─── The strip on top ───────────────────────────────────────────────────────

export interface StripBar {
  label: string
  state: "done" | "now" | "todo" | "next"
  /** The main set's bar: wider and full height. */
  main?: boolean
}

export function HoldStrip({ bars, rise = 12 }: { bars: StripBar[]; rise?: number }) {
  const t = usePaper()
  const seg = useSeg()
  if (!bars.length) return null
  return (
    <View style={styles.strip} accessible accessibilityLabel={bars.map((b) => `${b.label}${b.state === "done" ? ", done" : b.state === "now" ? ", now" : ""}`).join(". ")}>
      {bars.map((b, i) => {
        const h = b.main || b.state === "next" ? 60 : Math.min(60, 22 + i * rise)
        const bg = b.state === "done" ? t.mintDeep : b.state === "now" ? t.ink : b.state === "todo" ? seg : "transparent"
        return (
          <View
            key={`${i}-${b.label}`}
            style={[
              styles.stripBar,
              { height: h, flex: b.main ? 1.3 : 1, backgroundColor: bg },
              b.state === "next" && { borderWidth: 2, borderStyle: "dashed", borderColor: t.ghostBorder },
            ]}
          >
            {b.state !== "next" && (
              <Text style={[styles.stripText, { color: b.state === "todo" ? t.ink : t.paper }]} numberOfLines={1}>{b.label}</Text>
            )}
          </View>
        )
      })}
    </View>
  )
}

// ─── Columns ────────────────────────────────────────────────────────────────

type Align = "flex-start" | "flex-end"

/** Sizes that fit the column's room (a small phone gets smaller digits). */
function useColumnFit() {
  const [box, setBox] = useState({ w: 0, h: 0 })
  const onLayout = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout
    if (Math.abs(width - box.w) > 1 || Math.abs(height - box.h) > 1) setBox({ w: width, h: height })
  }
  return { box, onLayout }
}

function bigSize(box: { w: number; h: number }, text: string, max: number) {
  if (!box.w || !box.h) return max * 0.7
  const chars = Math.max(1, text.length)
  // The poster digits are about half as wide as they're tall.
  const byWidth = (box.w - 32) / (0.52 * chars)
  const byHeight = (box.h - 140) * 0.95
  return Math.max(40, Math.min(max, byWidth, byHeight))
}

/** The side being held (or the one hold of a one-sided exercise). */
export function ActiveColumn({ word, kg, big, unit, fill, align = "flex-start", max = 150, dim }: {
  word: string
  kg?: string
  big: string
  unit: string
  /** 0–1: the green fill rising with the hold. */
  fill: number
  align?: Align
  max?: number
  /** Paused or getting ready: the digits fade a little. */
  dim?: boolean
}) {
  const t = usePaper()
  const { box, onLayout } = useColumnFit()
  const size = bigSize(box, big, max)
  const ink = t.mode === "dark" ? "#1D1A22" : t.ink
  const fg = t.mode === "dark" ? t.ink : t.paper
  return (
    <View
      style={[styles.col, { backgroundColor: ink, alignItems: align }]}
      onLayout={onLayout}
      accessible
      accessibilityLabel={`${word}${kg ? `, ${kg}` : ""}, ${big} ${unit}`}
      accessibilityLiveRegion="polite"
    >
      <View style={[styles.fill, { height: `${Math.round(Math.max(0, Math.min(1, fill)) * 100)}%` as DimensionValue }]} />
      <Text style={[styles.word, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>{word}</Text>
      {!!kg && <Text style={[styles.kg, { color: MINT }]} numberOfLines={1} adjustsFontSizeToFit>{kg}</Text>}
      <View style={{ flex: 1 }} />
      <Text style={[styles.big, { color: fg, fontSize: size, lineHeight: Math.round(size * 0.87), opacity: dim ? 0.55 : 1 }]} numberOfLines={1}>{big}</Text>
      <Text style={[styles.unit, { color: fg }]}>{unit}</Text>
    </View>
  )
}

/** The other side: dashed and faded, with what's left or what was held. */
export function FadedColumn({ word, kg, big, small, align = "flex-end", max = 150 }: {
  word: string; kg?: string; big: string; small: string; align?: Align; max?: number
}) {
  const t = usePaper()
  const { box, onLayout } = useColumnFit()
  const size = bigSize(box, big, max)
  return (
    <View
      style={[styles.col, { borderWidth: 2, borderStyle: "dashed", borderColor: t.ghostBorder, alignItems: align, opacity: 0.6 }]}
      onLayout={onLayout}
      accessible
      accessibilityLabel={`${word}${kg ? `, ${kg}` : ""}, ${big} ${small}`}
    >
      <Text style={[styles.word, { color: t.ink }]} numberOfLines={1} adjustsFontSizeToFit>{word}</Text>
      {!!kg && <Text style={[styles.kg, { color: t.ink }]} numberOfLines={1} adjustsFontSizeToFit>{kg}</Text>}
      <View style={{ flex: 1 }} />
      <Text style={[styles.big, { color: t.ink, fontSize: size, lineHeight: Math.round(size * 0.87) }]} numberOfLines={1}>{big}</Text>
      <Text style={[styles.unit, { color: t.ink }]}>{small}</Text>
    </View>
  )
}

/** A side on the scale: the live pull fills the column up to the target line. */
export function ScaleColumn({ word, live, target, targetLabel = "target", pull, secs, running, align = "flex-start", flex = 1, words, noTarget }: {
  word: string
  /** The live reading ("18.6"), "–" without a scale. */
  live: string
  target: string
  targetLabel?: string
  /** The pull as a share of the target (1 = on the line). */
  pull: number
  secs: number
  running: boolean
  align?: Align
  flex?: number
  /** Instead of "Pull to 48 / the clock waits" (let go first, scale lost). */
  words?: { big: string; small: string }
  /** A max pull with no best yet: no line. */
  noTarget?: boolean
}) {
  const t = usePaper()
  const { box, onLayout } = useColumnFit()
  const ink = t.mode === "dark" ? "#1D1A22" : t.ink
  const fg = t.mode === "dark" ? t.ink : t.paper
  const fillPct = Math.round(Math.max(0, Math.min(1.25, pull)) * 80)
  const small = box.h > 0 && box.h < 380
  const secsSize = small ? 72 : 96
  const liveSize = small ? 64 : 84
  const side = align === "flex-end" ? { right: 16 } : { left: 16 }
  return (
    <View
      style={[styles.col, { flex, backgroundColor: ink, alignItems: align }]}
      onLayout={onLayout}
      accessible
      accessibilityLabel={`${word}, ${live} kilos now, ${targetLabel} ${target}${running ? `, ${secs} seconds left` : ""}`}
    >
      <View style={[styles.fill, { height: `${Math.min(100, fillPct)}%` as DimensionValue, backgroundColor: running ? "rgba(138,214,162,0.45)" : "rgba(138,214,162,0.22)" }]} />
      {!noTarget && <View style={[styles.targetLine, { bottom: "80%" }]} />}
      {!noTarget && <Text style={[styles.targetText, side]}>{targetLabel} {target}</Text>}
      <Text style={[styles.word, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>{word}</Text>
      <View style={{ height: 36 }} />
      <Text style={[styles.big, { color: MINT, fontSize: liveSize, lineHeight: Math.round(liveSize * 0.9) }]} numberOfLines={1} adjustsFontSizeToFit>{live}</Text>
      <Text style={[styles.unit, { color: fg }]}>kg now</Text>
      <View style={{ flex: 1 }} />
      {running ? (
        <>
          <Text style={[styles.big, { color: fg, fontSize: secsSize, lineHeight: Math.round(secsSize * 0.88) }]}>{secs}</Text>
          <Text style={[styles.unit, { color: fg }]}>seconds</Text>
        </>
      ) : (
        <>
          <Text style={[styles.pullTo, { color: MINT, textAlign: align === "flex-end" ? "right" : "left" }]} numberOfLines={2}>{words?.big ?? `Pull to ${target}`}</Text>
          <Text style={[styles.unit, { color: fg, marginTop: 4, textAlign: align === "flex-end" ? "right" : "left" }]}>{words?.small ?? "the clock waits"}</Text>
        </>
      )}
    </View>
  )
}

// ─── The buttons under the columns ──────────────────────────────────────────

export function HoldButtons({ paused, onPause, second }: {
  paused: boolean
  onPause: () => void
  second: { label: string; onPress: () => void }
}) {
  return (
    <View style={styles.buttons}>
      <OutlineButton flex label={paused ? "Resume" : "Pause"} icon={paused ? "play" : "pause"} onPress={onPause} strong />
      <OutlineButton flex label={second.label} onPress={second.onPress} />
    </View>
  )
}

// ─── A timed hold with weights (or bodyweight) ──────────────────────────────

export interface HoldResult {
  left: number
  right?: number
  leftEarly: boolean
  rightEarly: boolean
}

/**
 * Runs by itself from the Start bar before it: get ready 5 s → hold (→ 10 s
 * to switch → hold the right side) → onDone with the seconds held. Pause
 * stops every countdown; "Start now" skips a get-ready, "End early" ends a
 * hold with what was held.
 */
export function HoldColumns({ kicker, strip, target, sides, kg, word = "Hold", onDone }: {
  kicker: string
  strip?: StripBar[]
  /** Seconds per side. */
  target: number
  sides: boolean
  /** The load as shown in the column ("19 kg", "+8 kg"). */
  kg?: string
  /** One-sided: the column's word ("Hold", "Hang"). */
  word?: string
  onDone: (r: HoldResult) => void
}) {
  const steps = useMemo(() => holdSteps(target, sides), [target, sides])
  const [at, setAt] = useState(0)
  const [left, setLeft] = useState(steps[0].secs)
  const clock = usePauseClock()
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const result = useRef<HoldResult>({ left: 0, leftEarly: false, rightEarly: false })
  const running = useRef(-2)
  const onDoneRef = useRef(onDone)
  useEffect(() => { onDoneRef.current = onDone })
  useEffect(() => { preloadCues() }, [])

  function stopTimer() {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = null
  }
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
    if (steps[next].kind === "switch") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
    setAt(next)
  }
  useEffect(() => {
    if (at >= steps.length) return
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

  const step = steps[Math.min(at, steps.length - 1)]
  const holding = step.kind === "hold"
  const side: Side = step.side
  const held = Math.max(0, step.secs - left)
  const fill = holding ? held / Math.max(1, step.secs) : 0
  const big = String(left)
  const unit = holding ? "seconds" : "get ready"
  const second = holding
    ? { label: "End early", onPress: () => endStep(at, held, true) }
    : { label: "Start now", onPress: () => endStep(at, 0) }
  const secs = steps[1].secs

  const leftDone = sides && (side === "right")
  const activeLeft = (
    <ActiveColumn word={sides ? "Left" : word} kg={kg} big={big} unit={unit} fill={fill} align="flex-start" dim={clock.paused || !holding} max={sides ? 150 : 220} />
  )
  const activeRight = <ActiveColumn word="Right" kg={kg} big={big} unit={unit} fill={fill} align="flex-end" dim={clock.paused || !holding} />
  return (
    <View style={styles.root}>
      <Kicker>{kicker}</Kicker>
      {!!strip?.length && <View style={{ marginTop: 8 }}><HoldStrip bars={strip} /></View>}
      <View style={styles.cols}>
        {!sides ? activeLeft : side === "left" ? (
          <>
            {activeLeft}
            <FadedColumn word="Right" kg={kg} big={String(secs)} small="next" align="flex-end" />
          </>
        ) : (
          <>
            <FadedColumn word="Left" kg={kg} big={String(leftDone ? result.current.left : secs)} small="held" align="flex-start" />
            {activeRight}
          </>
        )}
      </View>
      <HoldButtons paused={clock.paused} onPause={clock.toggle} second={second} />
    </View>
  )
}

// ─── A hold on the portable scale ───────────────────────────────────────────

export interface ScaleHoldsResult extends HoldResult {
  forces: Partial<Record<Side, ScaleHoldResult>>
}

/**
 * Each side's clock starts when the pull reaches the target and waits when
 * it drops (utils/scale/hold.ts); the right side follows the left by itself.
 */
export function ScaleHoldColumns({ kicker, strip, targetKg, secs, sides, unit, onDone }: {
  kicker: string
  strip?: StripBar[]
  targetKg: number
  /** Seconds per side. */
  secs: number
  sides: boolean
  unit: WeightUnit
  onDone: (r: ScaleHoldsResult) => void
}) {
  const [side, setSide] = useState<Side>("left")
  const done = useRef<ScaleHoldsResult>({ left: 0, leftEarly: false, rightEarly: false, forces: {} })
  return (
    <View style={styles.root}>
      <Kicker>{kicker}</Kicker>
      {!!strip?.length && <View style={{ marginTop: 8 }}><HoldStrip bars={strip} /></View>}
      <ScaleSide
        key={side}
        side={side}
        sides={sides}
        targetKg={targetKg}
        secs={secs}
        unit={unit}
        leftHeld={done.current.left}
        onDone={(r) => {
          if (side === "left") done.current = { ...done.current, left: r.secs, leftEarly: r.endedEarly, forces: { left: r } }
          else done.current = { ...done.current, right: r.secs, rightEarly: r.endedEarly, forces: { ...done.current.forces, right: r } }
          if (sides && side === "left") {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
            setSide("right")
          } else {
            onDone(done.current)
          }
        }}
      />
    </View>
  )
}

function ScaleSide({ side, sides, targetKg, secs, unit, leftHeld, onDone }: {
  side: Side; sides: boolean; targetKg: number; secs: number; unit: WeightUnit; leftHeld: number
  onDone: (r: ScaleHoldResult) => void
}) {
  const t = usePaper()
  const mode = useMemo(() => ({ kind: "target" as const, targetKg, secs }), [targetKg, secs])
  const hold = useScaleHold(mode, unit, onDone)
  const target = fmtKg(targetKg, unit).replace(/\.0$/, "")
  const kgText = hold.live ? fmtKg(hold.kg, unit) : "–"
  const pull = targetKg > 0 ? hold.kg / targetKg : 0
  const running = hold.holding
  const words = !hold.live
    ? { big: "No scale", small: "keep it on and close" }
    : hold.paused ? { big: "Paused", small: "tap Resume" }
    : hold.h.phase === "waiting" && !hold.h.armed ? { big: "Let go", small: "then pull again" }
    : undefined
  const sideWord = sides ? (side === "left" ? "Left" : "Right") : "Pull"
  const col = (
    <ScaleColumn
      word={sideWord} live={kgText} target={target} pull={pull} secs={hold.left} running={running && !hold.paused}
      align={side === "right" ? "flex-end" : "flex-start"} words={words}
    />
  )
  const kg = `${target} ${unit}`
  return (
    <>
      <View style={styles.cols}>
        {!sides ? col : side === "left" ? (
          <>
            {col}
            <FadedColumn word="Right" kg={kg} big={String(secs)} small="next" align="flex-end" />
          </>
        ) : (
          <>
            <FadedColumn word="Left" kg={kg} big={String(leftHeld)} small="held" align="flex-start" />
            {col}
          </>
        )}
      </View>
      {!hold.live && (
        <View style={[styles.statusCard, { borderColor: t.cardBorder }]}>
          <ScaleStatusLine s={hold.s} now={hold.now} unit={unit} />
        </View>
      )}
      {hold.s.demo && (
        <Pressable
          style={({ pressed }) => [styles.demo, { borderColor: t.ghostBorder }, pressed && { opacity: 0.7 }]}
          onPressIn={() => setDemoPull(true)}
          onPressOut={() => setDemoPull(false)}
        >
          <Text style={[styles.demoText, { color: t.ink }]}>Demo scale: press and hold here to pull</Text>
        </Pressable>
      )}
      <HoldButtons
        paused={hold.paused}
        onPause={hold.togglePause}
        second={hold.live ? { label: "End early", onPress: hold.stop } : { label: "Use weights", onPress: () => setScaleEnabled(false) }}
      />
    </>
  )
}

/** A max pull on the scale (the Edge Lifts max test): as hard as you can, the clock starts by itself. */
export function ScaleMaxPull({ kicker, strip, secs, unit, bestKg, onDone }: {
  kicker: string; strip?: StripBar[]; secs: number; unit: WeightUnit; bestKg: number | null
  onDone: (r: ScaleHoldResult) => void
}) {
  const t = usePaper()
  const mode = useMemo(() => ({ kind: "max" as const, secs }), [secs])
  const hold = useScaleHold(mode, unit, onDone)
  const best = bestKg ? fmtKg(bestKg, unit) : ""
  const words = !hold.live ? { big: "No scale", small: "keep it on and close" }
    : hold.paused ? { big: "Paused", small: "tap Resume" }
    : hold.h.phase === "waiting" && !hold.h.armed ? { big: "Let go", small: "then pull again" }
    : { big: "Pull hard", small: "the clock starts by itself" }
  return (
    <View style={styles.root}>
      <Kicker>{kicker}</Kicker>
      {!!strip?.length && <View style={{ marginTop: 8 }}><HoldStrip bars={strip} rise={14} /></View>}
      <View style={styles.cols}>
        <ScaleColumn
          word="Pull hard"
          live={hold.live ? fmtKg(hold.kg, unit) : "–"}
          target={best}
          targetLabel="best so far"
          noTarget={!bestKg}
          pull={bestKg ? hold.kg / bestKg : Math.min(0.8, hold.kg / 60)}
          secs={hold.left}
          running={hold.holding && !hold.paused}
          words={words}
        />
      </View>
      {!hold.live && (
        <View style={[styles.statusCard, { borderColor: t.cardBorder }]}>
          <ScaleStatusLine s={hold.s} now={hold.now} unit={unit} />
        </View>
      )}
      {hold.s.demo && (
        <Pressable
          style={({ pressed }) => [styles.demo, { borderColor: t.ghostBorder }, pressed && { opacity: 0.7 }]}
          onPressIn={() => setDemoPull(true)}
          onPressOut={() => setDemoPull(false)}
        >
          <Text style={[styles.demoText, { color: t.ink }]}>Demo scale: press and hold here to pull</Text>
        </Pressable>
      )}
      <HoldButtons paused={hold.paused} onPause={hold.togglePause} second={{ label: "End early", onPress: hold.stop }} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  strip: { flexDirection: "row", gap: 4, alignItems: "flex-end", height: 60 },
  stripBar: { borderTopLeftRadius: 8, borderTopRightRadius: 8, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, alignItems: "center", justifyContent: "flex-end", paddingBottom: 4 },
  stripText: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1, textTransform: "uppercase" },
  cols: { flex: 1, flexDirection: "row", gap: 10, marginTop: 14, marginBottom: 16 },
  col: { flex: 1, borderRadius: 28, paddingVertical: 20, paddingHorizontal: 16, overflow: "hidden" },
  fill: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(138,214,162,0.22)" },
  word: { fontFamily: font.poster, fontSize: 56, lineHeight: 52, textTransform: "uppercase", includeFontPadding: false },
  kg: { fontFamily: font.title, fontSize: 30, lineHeight: 34, marginTop: 6, textTransform: "uppercase" },
  big: { fontFamily: font.poster, includeFontPadding: false, fontVariant: ["tabular-nums"] },
  unit: { fontFamily: font.mono, fontSize: 12, letterSpacing: 1.4, textTransform: "uppercase" },
  pullTo: { fontFamily: font.title, fontSize: 30, lineHeight: 32, textTransform: "uppercase" },
  targetLine: { position: "absolute", left: 0, right: 0, borderTopWidth: 3, borderStyle: "dashed", borderColor: MINT },
  targetText: { position: "absolute", top: "21%", fontFamily: font.mono, fontSize: 12, letterSpacing: 1.2, color: MINT, textTransform: "uppercase" },
  buttons: { flexDirection: "row", gap: 10 },
  statusCard: { borderWidth: 1, borderRadius: 20, padding: 14, gap: 8, marginBottom: 12 },
  demo: { borderWidth: 1.5, borderStyle: "dashed", borderRadius: 16, padding: 12, marginBottom: 12, alignItems: "center" },
  demoText: { fontFamily: font.body, fontSize: 14 },
})
