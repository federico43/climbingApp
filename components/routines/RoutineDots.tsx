import { usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import { font } from "@/theme/paper/tokens"
import type { DayStatus, RoutineDay } from "@/utils/routines"
import { Text, View, type ViewStyle } from "react-native"

// A routine's last days as dots (the canvas, boards R3 and R4): done =
// filled mint, easy version = half mint, can't = dashed ring, missed = pink
// ring (routines are homework), due today = thick mint ring, other days =
// a faint ring. Told apart by fill and ring, not colour alone.

const A11Y: Record<DayStatus, string> = {
  done: "done", easy: "easy version", gym: "done at the gym", cant: "couldn't", missed: "missed",
  due: "due today", rest: "rest day", paused: "paused", off: "",
}

export function RoutineDot({ status, size = 16 }: { status: DayStatus; size?: number }) {
  const t = usePaper()
  const thin = size < 12 ? 1 : 1.5
  const base: ViewStyle = { width: size, height: size, borderRadius: size / 2, overflow: "hidden" }
  const look: ViewStyle =
    status === "done" || status === "gym" ? { backgroundColor: t.mint, borderWidth: thin, borderColor: t.mode === "dark" ? t.mint : t.ink }
    : status === "easy" ? { borderWidth: thin, borderColor: t.mode === "dark" ? t.mint : t.ink }
    : status === "cant" ? { borderWidth: thin, borderStyle: "dashed", borderColor: t.ink }
    : status === "missed" ? { borderWidth: thin + 0.5, borderColor: t.pink }
    : status === "due" ? { borderWidth: Math.max(2, size * 0.18), borderColor: t.mintDeep }
    : status === "paused" ? { borderWidth: 1, borderStyle: "dashed", borderColor: t.ringIdle }
    : status === "off" ? { borderWidth: 1, borderColor: hexAlpha(t.mode === "dark" ? "#F1ECE4" : "#121014", 0.08) }
    : { borderWidth: 1, borderColor: t.ringIdle }
  return (
    <View style={[base, look]}>
      {status === "easy" && <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: "50%", backgroundColor: t.mint }} />}
    </View>
  )
}

export function RoutineDots({ days, size = 16, gap }: { days: RoutineDay[]; size?: number; gap?: number }) {
  const label = days.map((d) => A11Y[d.status]).filter(Boolean)
  return (
    <View
      accessible
      accessibilityLabel={`Last ${days.length} days: ${label.join(", ")}`}
      style={{ flexDirection: "row", alignItems: "center", gap: gap ?? Math.round(size * 0.45) }}
    >
      {days.map((d) => <RoutineDot key={d.day} status={d.status} size={size} />)}
    </View>
  )
}

const LEGEND: [DayStatus, string][] = [["done", "done"], ["easy", "easy"], ["cant", "can't"], ["missed", "missed"]]

export function RoutineLegend() {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {LEGEND.map(([s, label]) => (
        <View key={s} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <RoutineDot status={s} size={10} />
          <Text style={{ fontFamily: font.body, fontSize: 12, color: t.textMuted }}>{label}</Text>
        </View>
      ))}
    </View>
  )
}
