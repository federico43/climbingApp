import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import type { HeaderLeft } from "@/utils/blockTimer"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useState } from "react"
import { Pressable, Text, View } from "react-native"
import Svg, { Circle, Path } from "react-native-svg"

type IconName = React.ComponentProps<typeof Ionicons>["name"]

// The top of every workout screen (restyle canvas batch 2, Federico
// 2026-12-12): on the left, where you are in the workout, in a white pill
// as tall as the round buttons, "Block 2 of 3" and a short mark per block
// (outlined, so it shows on the paper); while a part runs, the running
// clock takes its place: the same pill with an ink edge, mint filling
// behind the time as it goes (tap to pause; every timer can be paused).
// On the right: Back, ⋯, minimise and close as 40 pt outlined circles.

export interface HeaderClock {
  total: number             // seconds
  startedAt: number
  paused: boolean
  now: () => number
  toggle: () => void
}

const ROW_H = 40

export function WorkoutHeader({
  clock, left, onBack, onMenu, onMinimize, onClose, blocks, current, topInset,
}: {
  clock: HeaderClock | null
  /** What the block shows on the left when no block clock runs (rounds ring, a label, a phase clock). */
  left?: HeaderLeft | null
  onBack?: () => void
  onMenu: () => void
  onMinimize?: () => void
  onClose: () => void
  blocks: number
  current: number
  /** How far through the current block (0–1), when known. Kept for callers; the marks show the blocks. */
  fraction?: number | null
  /** The current block has started. */
  started?: boolean
  topInset: number
}) {
  return (
    <View style={{ paddingTop: topInset + 4, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: ROW_H }}>
        {clock ? (
          <TimerPill clock={clock} blocks={blocks} current={current} />
        ) : left ? (
          <HeaderLeftView left={left} blocks={blocks} current={current} />
        ) : (
          <BlockPill blocks={blocks} current={current} />
        )}
        <View style={{ flexDirection: "row", gap: 8 }}>
          {onBack && <HeaderButton icon="chevron-back" label="Back" onPress={onBack} />}
          <HeaderButton icon="ellipsis-horizontal" label="Block options" onPress={onMenu} />
          {onMinimize && <HeaderButton icon="chevron-down" label="Minimise workout" onPress={onMinimize} />}
          <HeaderButton icon="close" label="Exit workout" onPress={onClose} />
        </View>
      </View>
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
            width: ROW_H, height: ROW_H, borderRadius: ROW_H / 2, borderWidth: 1.5, borderColor: t.outline,
            alignItems: "center", justifyContent: "center", backgroundColor: pressed ? t.inputFill : t.paper,
          }}
        >
          <Ionicons name={icon} size={20} color={t.ink} />
        </View>
      )}
    </Pressable>
  )
}

const clockText = (secs: number) => {
  const s = Math.max(0, secs)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

// A mark per block: done in mint, this one in ink, the rest faint. In a long
// workout they get narrower, so what's beside them is never cut.
const MARK_MIN = 2
function Marks({ blocks, current, width }: { blocks: number; current: number; width?: number }) {
  const t = usePaper()
  const n = Math.max(1, blocks)
  const faint = t.mode === "dark" ? "rgba(241,236,228,0.18)" : "rgba(29,20,48,0.16)"
  const w = width ?? (n > 3 ? 8 : 11)
  const gap = n > 6 ? 1.5 : n > 4 ? 2 : 3
  return (
    <View style={{ flexDirection: "row", gap, flexShrink: 100, minWidth: n * (MARK_MIN + gap) - gap }}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ width: w, minWidth: MARK_MIN, flexShrink: 1, height: 5, borderRadius: 3, backgroundColor: i < current ? t.mintDeep : i === current ? t.ink : faint }} />
      ))}
    </View>
  )
}

function pillBase(t: ReturnType<typeof usePaper>) {
  return {
    flex: 1, minWidth: 0, height: ROW_H, borderRadius: ROW_H / 2, borderWidth: 1.5,
    flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const,
    gap: 8, paddingLeft: 14, paddingRight: 12,
    // White on the light paper, a light wash on the dark one.
    backgroundColor: t.mode === "dark" ? "rgba(241,236,228,0.08)" : "#FFFFFF", borderColor: t.outline,
  }
}

// Where you are: "Block 2 of 3" and the marks (or the block's own words).
export function BlockPill({ blocks, current, text }: { blocks: number; current: number; text?: string }) {
  const t = usePaper()
  const n = Math.max(1, blocks)
  const words = text ?? `Block ${current + 1} of ${n}`
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={text ? `${text}. Block ${current + 1} of ${n}` : words} style={pillBase(t)}>
      <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.2, textTransform: "uppercase", color: t.ink }}>
        {words}
      </Text>
      {/* Ten or more don't fit beside "Block 10 of 12", which says it too. */}
      {(n < 10 || !!text) && <Marks blocks={n} current={current} />}
    </View>
  )
}

// The block's time left in the same pill, an ink edge, mint filling behind
// it as time goes by. Tap to pause / resume.
function TimerPill({ clock, tag, what = "in this block", blocks, current }: {
  clock: HeaderClock; tag?: string; what?: string; blocks: number; current: number
}) {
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
          height: ROW_H, borderRadius: ROW_H / 2, overflow: "hidden", borderWidth: 1.5, borderColor: t.ink,
          backgroundColor: t.paper, justifyContent: "center",
        }}
      >
        <View
          style={{
            position: "absolute", left: 0, top: 0, bottom: 0, width: `${fill * 100}%`,
            backgroundColor: dark ? "rgba(138,214,162,0.30)" : "rgba(138,214,162,0.85)",
            borderRightWidth: fill > 0 && fill < 1 ? 2 : 0, borderRightColor: t.mintDeep,
          }}
        />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingLeft: 14, paddingRight: 12 }}>
          <Text
            style={{ fontFamily: font.black, fontSize: 22, lineHeight: 26, color: t.ink, fontVariant: ["tabular-nums"], opacity: paused ? 0.55 : 1 }}
            numberOfLines={1}
          >
            {text}
          </Text>
          {paused ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Ionicons name="pause" size={13} color={t.ink} />
              <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.2, color: t.ink, textTransform: "uppercase" }}>Paused</Text>
            </View>
          ) : tag ? (
            <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.2, color: t.ink, textTransform: "uppercase" }}>{tag}</Text>
          ) : (
            <Marks blocks={blocks} current={current} width={12} />
          )}
        </View>
      </View>
    </Pressable>
  )
}

// The header's left from a block (utils/blockTimer.ts useHeaderLeft): a
// phase clock in the timer pill, the block's words in the block pill, or
// S&C's rounds: a small ring with the round and the exercise (board S2).
export function HeaderLeftView({ left, blocks = 1, current = 0 }: { left: HeaderLeft; blocks?: number; current?: number }) {
  const t = usePaper()
  if (left.kind === "clock") {
    return <TimerPill clock={left} tag={left.tag} what={left.tag ? "" : "in this block"} blocks={blocks} current={current} />
  }
  if (left.kind === "label") return <BlockPill blocks={blocks} current={current} text={left.text} />
  const { round, rounds, exercise, exercises, done } = left
  const total = Math.max(1, rounds * exercises)
  const doneSegs = done ? round * exercises : (round - 1) * exercises + (exercise - 1)
  const frac = Math.min(1, Math.max(0, doneSegs / total))
  const R = 9
  const C = 2 * Math.PI * R
  return (
    <View
      accessible
      accessibilityLabel={`Round ${round} of ${rounds}${done ? " done" : `, exercise ${exercise} of ${exercises}`}`}
      style={[pillBase(t), { justifyContent: "flex-start", gap: 9, paddingLeft: 7 }]}
    >
      <Svg width={28} height={28} viewBox="0 0 28 28">
        <Circle cx={14} cy={14} r={R} fill="none" stroke={t.hairline} strokeWidth={4} />
        <Circle
          cx={14} cy={14} r={R} fill="none" stroke={t.mintDeep} strokeWidth={4} strokeLinecap="round"
          strokeDasharray={`${(C * frac).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 14 14)"
        />
      </Svg>
      <View style={{ flexShrink: 1, gap: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.2, textTransform: "uppercase", color: t.ink }}>
          {`Round ${round}/${rounds}`}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.2, textTransform: "uppercase", color: t.muted }}>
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
