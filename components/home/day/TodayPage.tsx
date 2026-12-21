import { NewFeatureRow } from "@/components/FeatureIntros"
import { StartBar, usePaper } from "@/components/paper"
import { Ionicons } from "@expo/vector-icons"
import { font } from "@/theme/paper/tokens"
import { dateBlock, nextLine, itemName, type AlsoRow, type TodayModel } from "@/utils/dayHome"
import { fitHero } from "@/utils/heroFit"
import { curtainMelt } from "@/utils/meltShape"
import type { ColumnPart } from "@/utils/timeColumn"
import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { DayPage } from "./DayPager"
import { HeroMelt } from "./HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "./HeroName"
import { usePageSize } from "./pageSize"
import { DayRow, Level2, MonoLink, MonoText, OutlineButton } from "./parts"
import { TimeColumn } from "./TimeColumn"

// Today (canvas Home1 class day, Home2 workout day, Home3 nothing planned;
// Upcoming Workouts board 7, a jump rope day): the name of what's on today
// as level 1, centred, with the melt falling on it from the top; when and
// where under it; the session as one column split by time; Start at the
// bottom. Nothing planned: REST and what comes next.

const SIDE = 24
const COLUMN_MIN = 180
const COLUMN_MAX = 380
const START_H = 64

export function useTodayPage({
  model,
  parts,
  also,
  featureBlocks,
  inProgress,
  actions,
  today,
  onStart,
  onStartAlso,
  openAlso,
  onResume,
  onComingUp,
  onLibrary,
}: {
  model: TodayModel
  parts: ColumnPart[]
  also: AlsoRow[]
  featureBlocks: unknown[] | null
  inProgress: boolean
  // "I can't today" / "Short on time" (components/home/DayActions.tsx, PR #148) go here, above Start.
  actions?: ReactNode
  today: string
  onStart: () => void
  onStartAlso: (row: AlsoRow) => void
  // What tapping a row opens (its day card), or null when it opens nothing.
  openAlso?: (row: AlsoRow) => (() => void) | null
  onResume: () => void
  onComingUp: () => void
  // No workout from the coach yet: a way to the workout library.
  onLibrary?: () => void
}): DayPage {
  const t = usePaper()
  const { width, height } = usePageSize()
  const insets = useSafeAreaInsets()
  const fit = fitHero(model.hero, { maxWidth: Math.min(345, width - SIDE * 2) })
  // The name's last line ends here (content y): 239 on the canvas phone, higher on a small one.
  const heroBottom = Math.round(Math.min(239, Math.max(180, height * 0.28)))
  const heroTop = heroBottom - fit.lines.length * fit.lineHeight - HERO_PAD
  const capTop = insets.top + heroTop + heroCapOffset(fit)
  const w0 = fit.widths[0]
  const melt = (
    <HeroMelt
      paths={curtainMelt({ width, top: capTop, left: (width - w0) / 2, right: (width + w0) / 2 })}
      width={width}
      height={Math.round(capTop + 60)}
    />
  )

  const footer = inProgress ? (
    <StartBar label="Back to your workout" sub="Still open" icon="chevron-up" onPress={onResume} />
  ) : model.start ? (
    <StartBar label={model.start.label} sub={model.start.sub} onPress={onStart} />
  ) : undefined

  const showColumn = (model.kind === "class" || model.kind === "workout" || model.kind === "cardio") && parts.length > 0

  const content = (viewport: number) => (
    <View style={{ minHeight: viewport }}>
      <View style={{ height: Math.max(0, heroTop) }} />
      <HeroName fit={fit} align="center" style={{ marginHorizontal: SIDE - HERO_PAD }} />
      <Level2 align="center" style={{ marginTop: 7 - HERO_PAD, marginHorizontal: SIDE }}>{model.line2}</Level2>
      {!!model.note && (
        <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 22, color: t.muted, textAlign: "center", marginTop: 12, marginHorizontal: SIDE + 8 }}>
          {model.note}
        </Text>
      )}
      {showColumn && <Column parts={parts} />}
      {also.length > 0 && (
        <View style={{ marginTop: 22, marginHorizontal: SIDE }}>
          <MonoText>Also today</MonoText>
          {also.map((a) => {
            const open = openAlso?.(a) ?? null
            return (
              <View key={a.key} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
                <Pressable
                  disabled={!open}
                  onPress={open ?? undefined}
                  accessibilityRole={open ? "button" : undefined}
                  accessibilityLabel={open ? `${a.name}, ${a.line}. Opens the day.` : undefined}
                  style={({ pressed }) => ({ flex: 1, minWidth: 0, opacity: pressed ? 0.6 : 1 })}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: t.ink }}>{a.name}</Text>
                    {open && <Ionicons name="chevron-forward" size={15} color={t.muted} />}
                  </View>
                  <MonoText style={{ marginTop: 2 }} lines={1}>{a.line}</MonoText>
                </Pressable>
                {!inProgress && !a.cant && <OutlineButton compact icon="play" label="Start" onPress={() => onStartAlso(a)} />}
              </View>
            )
          })}
        </View>
      )}
      {featureBlocks && featureBlocks.length > 0 && (
        <View style={{ marginHorizontal: SIDE - 8 }}>
          <NewFeatureRow blocks={featureBlocks} />
        </View>
      )}
      {actions && <View style={{ marginTop: 16, marginHorizontal: SIDE - 8 }}>{actions}</View>}
      {!showColumn && model.next && (
        <View style={{ marginTop: model.note ? 28 : 38, marginHorizontal: SIDE }}>
          <MonoText size={11}>Next</MonoText>
          <DayRow {...dateBlock(model.next.date)} name={itemName(model.next)} line={nextLine(model.next, today)} />
          <MonoLink label="See upcoming workouts" onPress={onComingUp} style={{ marginTop: 12 }} />
        </View>
      )}
      {!showColumn && !model.next && (
        <MonoLink label="See upcoming workouts" onPress={onComingUp} style={{ marginTop: 38, marginHorizontal: SIDE }} />
      )}
      {!showColumn && onLibrary && (
        <MonoLink label="Browse the workout library" onPress={onLibrary} style={{ marginTop: 18, marginHorizontal: SIDE }} />
      )}
    </View>
  )

  return { key: "today", name: "Today", melt, footer, footerHeight: footer ? START_H : 0, content }
}

// The column takes the room left between level 2 and Start.
function Column({ parts }: { parts: ColumnPart[] }) {
  const [h, setH] = useState(0)
  return (
    <View
      style={{ flexGrow: 1, minHeight: COLUMN_MIN, maxHeight: COLUMN_MAX, marginTop: 28, marginHorizontal: SIDE }}
      onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))}
    >
      {h > 0 && <TimeColumn parts={parts} height={h} />}
    </View>
  )
}
