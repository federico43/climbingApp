import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import type { ComingUpModel, RailRow } from "@/utils/dayHome"
import type { DayItem } from "@/utils/dayPlan"
import { fitHero, type HeroFit } from "@/utils/heroFit"
import { sideMelt, type MeltBox } from "@/utils/meltShape"
import { Ionicons } from "@expo/vector-icons"
import type { ReactNode } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { DayPage } from "./DayPager"
import { HeroMelt } from "./HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "./HeroName"
import { Level2, MonoText } from "./parts"

// Coming up (canvas Home4b/Home5b/Home6): this week from today to Sunday.
// Level 1 is the NEXT thing (its name, "In 2 days" above it), with the melt
// sweeping in from the top; then a rail with one stop per day, so the empty
// days read as gaps. Tapping a day opens its card (DaySheet). Below the
// rail: the next-session tasks, homework, the training plan, cardio.

const SIDE = 24
const DAY_H = 58

// Where the side melt touches a left-aligned name: the end of its first
// line, or, when the second line is much longer, the gap beside the first
// line (canvas Home7: "comes down the right into the gap next to line 1").
export function sideMeltBox(fit: HeroFit, left: number, capTop: number): { box: MeltBox; touch: number } {
  const [w0, w1] = fit.widths
  if (w1 != null && w1 > w0 + 40) {
    return { box: { width: 0, left: left + w0 + 16, right: left + w1, top: capTop + fit.lineHeight }, touch: 1 }
  }
  return { box: { width: 0, left, right: left + w0, top: capTop }, touch: 0.32 }
}

// The band's lower edge at the left: just under the status bar.
export const bandFor = (insetTop: number) => Math.max(24, insetTop - 12)

export function useComingUpPage({ model, below, onOpen, onToday }: {
  model: ComingUpModel
  below: ReactNode
  onOpen: (item: DayItem) => void
  onToday: () => void
}): DayPage {
  const t = usePaper()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  // Level 1 here stays a size down from Today's (the canvas draws it at 66).
  const fit = fitHero(model.hero, { maxWidth: Math.min(345, width - SIDE * 2), max: 66 })
  // Content y: the mono head at 12, "In 2 days" at 38 (32 tall), the name right under it.
  const heroTop = 72 - HERO_PAD
  const capTop = insets.top + heroTop + heroCapOffset(fit)
  const { box, touch } = sideMeltBox(fit, SIDE, capTop)
  const melt = (
    <HeroMelt
      paths={sideMelt({ ...box, width }, bandFor(insets.top), touch)}
      width={width}
      height={Math.round(box.top + 60)}
    />
  )

  const content = (
    <View>
      <MonoText size={11} style={{ marginTop: 12, marginHorizontal: SIDE }}>{model.head}</MonoText>
      <Text numberOfLines={1} style={{ marginTop: 10, marginHorizontal: SIDE, height: 32, fontFamily: font.bold, fontSize: 28, lineHeight: 32, color: t.violet }}>
        {model.when ?? ""}
      </Text>
      <HeroName fit={fit} style={{ marginTop: 2 - HERO_PAD, marginLeft: SIDE - HERO_PAD, marginRight: SIDE - HERO_PAD }} />
      <Level2 style={{ marginTop: 2 - HERO_PAD, marginHorizontal: SIDE }}>{model.line2}</Level2>
      <MonoText style={{ marginTop: 50, marginHorizontal: SIDE }}>Rest of the week</MonoText>
      <Rail rows={model.rows} onOpen={onOpen} onToday={onToday} />
      <View style={{ marginTop: 40, gap: 40 }}>{below}</View>
    </View>
  )
  return { key: "coming-up", melt, content }
}

function Rail({ rows, onOpen, onToday }: { rows: RailRow[]; onOpen: (item: DayItem) => void; onToday: () => void }) {
  const t = usePaper()
  if (!rows.length) return null
  return (
    <View style={{ marginTop: 10 }}>
      {rows.length > 1 && (
        <View style={{ position: "absolute", left: 33, top: DAY_H / 2, height: (rows.length - 1) * DAY_H, width: 2, backgroundColor: t.rail }} />
      )}
      {rows.map((r) => <RailStop key={r.key} row={r} onOpen={onOpen} onToday={onToday} />)}
    </View>
  )
}

function RailStop({ row, onOpen, onToday }: { row: RailRow; onOpen: (item: DayItem) => void; onToday: () => void }) {
  const t = usePaper()
  const { item, role } = row
  if (!item) {
    return (
      <View style={{ height: DAY_H, justifyContent: "center" }}>
        <View style={{ marginLeft: 31, width: 6, height: 6, borderRadius: 3, backgroundColor: t.railDot }} />
      </View>
    )
  }
  const next = role === "next"
  const today = role === "today"
  const dot = today ? (
    <View style={{ marginLeft: 28, width: 12, height: 12, borderRadius: 6, backgroundColor: t.ink }} />
  ) : next ? (
    <View style={{ marginLeft: 22, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(138,214,162,0.6)", alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: t.violet }} />
    </View>
  ) : (
    <View style={{ marginLeft: 28, width: 12, height: 12, borderRadius: 6, backgroundColor: t.paper, borderWidth: 2, borderColor: t.ink }} />
  )
  return (
    <Pressable
      onPress={() => (today ? onToday() : onOpen(item))}
      accessibilityRole="button"
      accessibilityLabel={`${row.name}, ${row.line}`}
      style={({ pressed }) => ({ height: DAY_H, flexDirection: "row", alignItems: "center", opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ width: 58, flexDirection: "row" }}>{dot}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: next ? t.ink : t.muted }}>{row.name}</Text>
        <MonoText lines={1} color={next ? t.violet : t.muted} style={{ marginTop: 2 }}>{row.line}</MonoText>
      </View>
      {!today && <Ionicons name="chevron-forward" size={18} color={next ? t.ink : t.muted} style={{ marginRight: 20, marginLeft: 8 }} />}
    </Pressable>
  )
}
