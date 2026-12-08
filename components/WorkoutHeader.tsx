import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import type { HeaderLeft } from "@/utils/blockTimer"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useState } from "react"
import { Pressable, Text, View } from "react-native"
import Svg, { Path } from "react-native-svg"

type IconName = React.ComponentProps<typeof Ionicons>["name"]

// The top of every workout screen (Federico's design 2026-12-08, the
// project-bouldering-design canvas): the block's clock as a wide pill
// (a bar fills behind the time as it runs, tap to pause), then back, ⋯,
// minimise and close as 44 pt round buttons; under them a thin line with
// one segment per block. No clock (not started, or no time limit): the
// buttons sit on the right.

export interface HeaderClock {
  total: number             // seconds
  startedAt: number
  paused: boolean
  now: () => number
  toggle: () => void
}

export function WorkoutHeader({
  clock, left, onBack, onMenu, onMinimize, onClose, blocks, current, fraction, started, topInset, menuRef,
}: {
  clock: HeaderClock | null
  /** What the block shows on the left when no block clock runs (rounds ring, a label, a phase clock). */
  left?: HeaderLeft | null
  /** The ⋯ button's wrapper, for the S&C tour's spotlight. */
  menuRef?: React.Ref<View>
  onBack?: () => void
  onMenu: () => void
  onMinimize?: () => void
  onClose: () => void
  blocks: number
  current: number
  /** How far through the current block (0–1), when known. */
  fraction: number | null
  /** The current block has started. */
  started: boolean
  topInset: number
}) {
  return (
    <View style={{ paddingTop: topInset + 8, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56 }}>
        {clock ? <TimerPill clock={clock} /> : left ? <HeaderLeftView left={left} /> : <View style={{ flex: 1 }} />}
        <View style={{ flexDirection: "row", gap: 6 }}>
          {onBack && <HeaderButton icon="chevron-back" label="Back" onPress={onBack} />}
          <View ref={menuRef} collapsable={false}>
            <HeaderButton icon="ellipsis-horizontal" label="Block options" onPress={onMenu} />
          </View>
          {onMinimize && <HeaderButton icon="chevron-down" label="Minimise workout" onPress={onMinimize} />}
          <HeaderButton icon="close" label="Exit workout" onPress={onClose} />
        </View>
      </View>
      <Segments count={blocks} current={current} fraction={fraction} started={started} clock={clock} />
    </View>
  )
}

export function HeaderButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = usePaper()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}>
      {({ pressed }) => (
        <View
          style={{
            width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: t.ink,
            alignItems: "center", justifyContent: "center", backgroundColor: pressed ? t.inputFill : "transparent",
          }}
        >
          <Ionicons name={icon} size={22} color={t.ink} />
        </View>
      )}
    </Pressable>
  )
}

const clockText = (secs: number) => {
  const s = Math.max(0, secs)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

// The block's time left, big, with a bar behind it that fills as time goes
// by. Tap to pause / resume (every timer in the app can be paused).
function TimerPill({ clock, tag, what = "in this block" }: { clock: HeaderClock; tag?: string; what?: string }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  const { total, startedAt, now, paused, toggle } = clock
  const read = () => Math.ceil((startedAt + total * 1000 - now()) / 1000)
  const [left, setLeft] = useState(read)
  useEffect(() => {
    const tick = () => setLeft(Math.ceil((startedAt + total * 1000 - now()) / 1000))
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [startedAt, total, now, paused])
  const fill = total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 0
  const text = clockText(left)
  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel={`${tag ? `${tag}, ` : ""}${text} left ${what}${paused ? ", paused" : ""}`}
      accessibilityHint={paused ? "Resumes the timer" : "Pauses the timer"}
      style={{ flex: 1, minWidth: 0 }}
    >
      <View
        style={{
          height: 56, borderRadius: 28, overflow: "hidden", justifyContent: "center",
          backgroundColor: dark ? "rgba(241,236,228,0.08)" : "rgba(18,16,20,0.06)",
        }}
      >
        <View
          style={{
            position: "absolute", left: 0, top: 0, bottom: 0, width: `${fill * 100}%`,
            backgroundColor: dark ? "rgba(138,214,162,0.30)" : "rgba(138,214,162,0.85)",
            borderRightWidth: fill > 0 && fill < 1 ? 2 : 0, borderRightColor: t.mintDeep,
          }}
        />
        <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 18, paddingRight: 14 }}>
          <Text
            style={{
              flex: 1, fontFamily: font.title, fontSize: 38, lineHeight: 46, color: t.ink,
              fontVariant: ["tabular-nums"], opacity: paused ? 0.55 : 1,
            }}
            numberOfLines={1}
          >
            {text}
          </Text>
          {paused ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Ionicons name="pause" size={14} color={t.ink} />
              <Text style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, color: t.ink, textTransform: "uppercase" }}>Paused</Text>
            </View>
          ) : !!tag && (
            <Text style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, color: t.ink, textTransform: "uppercase" }}>{tag}</Text>
          )}
        </View>
      </View>
    </Pressable>
  )
}

// One segment per block: done ones solid, the current one filling with its
// progress — its clock, or what the block reports (S&C set by set) — a
// light tint before it starts, the rest faint.
function Segments({ count, current, fraction, started, clock }: {
  count: number; current: number; fraction: number | null; started: boolean; clock: HeaderClock | null
}) {
  const t = usePaper()
  const faint = t.mode === "dark" ? "rgba(241,236,228,0.16)" : "rgba(18,16,20,0.14)"
  const n = Math.max(1, count)
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Workout progress"
      accessibilityValue={{ min: 0, max: n, now: current + 1, text: `Block ${current + 1} of ${n}${started ? "" : ", not started"}` }}
      style={{ marginTop: 16, height: 6, flexDirection: "row", gap: 4 }}
    >
      {Array.from({ length: n }, (_, i) =>
        i < current ? <View key={i} style={{ flex: 1, borderRadius: 3, backgroundColor: t.mintDeep }} />
        : i > current ? <View key={i} style={{ flex: 1, borderRadius: 3, backgroundColor: faint }} />
        : <CurrentSegment key={i} started={started} fraction={fraction} clock={clock} faint={faint} />
      )}
    </View>
  )
}

function CurrentSegment({ started, fraction, clock, faint }: { started: boolean; fraction: number | null; clock: HeaderClock | null; faint: string }) {
  const t = usePaper()
  const elapsed = () => (clock && clock.total > 0 ? 1 - (clock.startedAt + clock.total * 1000 - clock.now()) / (clock.total * 1000) : null)
  const [timed, setTimed] = useState(elapsed)
  const { startedAt, total, now, paused } = clock ?? { startedAt: 0, total: 0, now: Date.now, paused: false }
  useEffect(() => {
    if (!total) { setTimed(null); return }
    const tick = () => setTimed(1 - (startedAt + total * 1000 - now()) / (total * 1000))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [startedAt, total, now, paused])
  const raw = timed ?? fraction
  const f = started && raw != null ? Math.min(1, Math.max(0, raw)) : 0
  const tint = t.mode === "dark" ? "rgba(138,214,162,0.32)" : "rgba(47,158,99,0.32)"
  return (
    <View style={{ flex: 1, borderRadius: 3, overflow: "hidden", backgroundColor: started ? faint : tint }}>
      {f > 0 && <View style={{ width: `${f * 100}%`, height: "100%", backgroundColor: t.mintDeep }} />}
    </View>
  )
}

// The header's left from a block (utils/blockTimer.ts useHeaderLeft).
export function HeaderLeftView({ left }: { left: HeaderLeft }) {
  const t = usePaper()
  if (left.kind === "clock") {
    return <TimerPill clock={left} tag={left.tag} what={left.tag ? "" : "in this block"} />
  }
  if (left.kind === "label") {
    return (
      <Text
        numberOfLines={2}
        style={{ flex: 1, minWidth: 0, fontFamily: font.mono, fontSize: 12, lineHeight: 17, letterSpacing: 1.4, color: t.label, textTransform: "uppercase" }}
      >
        {left.text}
      </Text>
    )
  }
  const { round, rounds, exercise, exercises, done } = left
  const doneSegs = done ? round * exercises : (round - 1) * exercises + (exercise - 1)
  return (
    <View
      accessible
      accessibilityLabel={`Round ${round} of ${rounds}${done ? " done" : `, exercise ${exercise} of ${exercises}`}`}
      style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}
    >
      <View style={{ width: 56, height: 56 }}>
        <RoundsRing rounds={rounds} exercises={exercises} done={doneSegs} current={done ? -1 : doneSegs} />
        <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: font.title, fontSize: 22, color: t.ink, includeFontPadding: false }}>{round}</Text>
        </View>
      </View>
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.title, fontSize: 19, lineHeight: 21, color: t.ink, textTransform: "uppercase" }}>
          Round {round}/{rounds}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: font.body, fontSize: 14, lineHeight: 18, color: t.textMuted }}>
          {done ? "Done" : `Exercise ${exercise}/${exercises}`}
        </Text>
      </View>
    </View>
  )
}

// One arc segment per set (rounds × exercises), grouped by round: done in
// green, the current one in ink, the rest faint. Never says "sets".
export function RoundsRing({ rounds, exercises, done, current, size = 56 }: {
  rounds: number; exercises: number; done: number; current: number; size?: number
}) {
  const t = usePaper()
  const faint = t.mode === "dark" ? "rgba(241,236,228,0.16)" : "rgba(18,16,20,0.14)"
  const R = 24
  const n = Math.max(1, rounds) * Math.max(1, exercises)
  const groupGap = rounds > 1 ? (n > 18 ? 10 : 16) : 0
  const innerGap = n > 18 ? 2 : 4
  const span = (360 - Math.max(1, rounds) * groupGap) / Math.max(1, rounds)
  const seg = Math.max(1, (span - (Math.max(1, exercises) - 1) * innerGap) / Math.max(1, exercises))
  const pt = (a: number) => {
    const r = ((a - 90) * Math.PI) / 180
    return [24 + R * Math.cos(r), 24 + R * Math.sin(r)]
  }
  const paths: React.ReactNode[] = []
  for (let g = 0; g < Math.max(1, rounds); g++) {
    const start = g * (span + groupGap) + groupGap / 2
    for (let e = 0; e < Math.max(1, exercises); e++) {
      const k = g * Math.max(1, exercises) + e
      const a0 = start + e * (seg + innerGap)
      const [x0, y0] = pt(a0)
      const [x1, y1] = pt(a0 + seg)
      const color = k < done ? t.mintDeep : k === current ? t.ink : faint
      paths.push(
        <Path key={k} d={`M${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 ${seg > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`} stroke={color} strokeWidth={6} fill="none" />,
      )
    }
  }
  return (
    <Svg width={size} height={size} viewBox="-4 -4 56 56">
      {paths}
    </Svg>
  )
}
