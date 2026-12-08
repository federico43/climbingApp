import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useState } from "react"
import { Pressable, Text, View } from "react-native"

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
  clock, onBack, onMenu, onMinimize, onClose, blocks, current, fraction, started, topInset,
}: {
  clock: HeaderClock | null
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
        {clock ? <TimerPill clock={clock} /> : <View style={{ flex: 1 }} />}
        <View style={{ flexDirection: "row", gap: 6 }}>
          {onBack && <HeaderButton icon="chevron-back" label="Back" onPress={onBack} />}
          <HeaderButton icon="ellipsis-horizontal" label="Block options" onPress={onMenu} />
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
function TimerPill({ clock }: { clock: HeaderClock }) {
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
      accessibilityLabel={`${text} left in this block${paused ? ", paused" : ""}`}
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
          {paused && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Ionicons name="pause" size={14} color={t.ink} />
              <Text style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, color: t.ink, textTransform: "uppercase" }}>Paused</Text>
            </View>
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
