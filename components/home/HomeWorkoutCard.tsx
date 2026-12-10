import { Mono, MintButton, CardTitle, PosterHeadline, StartBar, usePaper } from "@/components/paper"
import { parseBlocks, planTag } from "@/components/LatestWorkoutCard"
import { NewFeatureRow } from "@/components/FeatureIntros"
import { useAuth } from "@/components/auth-context"
import type { ProtocolRow } from "@/services/BoulderGraphService"
import { ADAPTATION_COLOR } from "@/utils/adaptations"
import { fitPosterSize } from "@/utils/posterFit"
import { barHeights, barTone, COLUMN } from "@/utils/timeColumn"
import { summarizeBlocks, type DurationHistory, type PhaseSummary } from "@/utils/workoutSummary"
import { font, space } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { useMemo, useState } from "react"
import { Text, useWindowDimensions, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"

// The workout on slide 2 (Federico 2026-12-10, from the Athlete Plan screen
// canvas): "Workout 2 of 12 · 70 min", the workout's name as the poster with
// the green/blue colour edge (the weekday's until now), then the workout as
// one column split by time: a bar per part, as tall as its minutes, the
// part's name at the foot of its bar and its detail on the right edge. The
// first part is dark, with its description; the rest are light, with their
// minutes (utils/timeColumn.ts). The Start bar closes it. Straight on the
// paper, no card box. The parts are the plan's own summary
// (utils/workoutSummary.ts). A feature the athlete hasn't seen yet gets its
// "New" row above Start (FeatureIntros).

const NAME_LINES = 2

export function HomeWorkoutCard({
  workout,
  scPart,
  history,
  onStart,
  onStartSc,
}: {
  workout: ProtocolRow
  scPart: ProtocolRow | null
  history: DurationHistory | null
  onStart: () => void
  onStartSc: () => void
}) {
  const t = usePaper()
  const { width } = useWindowDimensions()
  const { role } = useAuth()
  const blocks = useMemo(() => parseBlocks(workout), [workout])
  const summary = useMemo(() => summarizeBlocks(blocks, history ?? new Map()), [blocks, history])
  const parts = summary.phases
  const heights = barHeights(parts.map((p) => p.minutes))
  const tag = planTag(workout) ?? "Today's sequence"
  const name = workout.name?.trim() || "Workout"
  // As big as fits in two lines of the width it really gets (the coach's
  // preview draws it in a phone-wide frame); the colour edges stick out 3pt.
  const [boxW, setBoxW] = useState<number | null>(null)
  const room = (boxW ?? width - space.gutter * 2) - 8
  const nameSize = fitPosterSize(name, room, { min: 40, max: 82, lines: NAME_LINES })
  const count = blocks.length
  const startSub = [
    count > 0 ? `${count} block${count !== 1 ? "s" : ""}` : null,
    summary.minutes > 0 ? `${summary.minutes} min` : null,
  ].filter(Boolean).join(" · ")

  return (
    <Animated.View entering={FadeInDown.duration(420)} onLayout={(e) => setBoxW(Math.round(e.nativeEvent.layout.width))}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
        <Mono size={11} style={{ flexShrink: 1 }}>{tag.split(" · ")[0]}</Mono>
        {summary.minutes > 0 && <Mono size={11} color={t.ink}>{`${summary.minutes} min`}</Mono>}
      </View>
      <PosterHeadline size={nameSize} wordPerLine={false} numberOfLines={NAME_LINES} shrink style={{ marginTop: 8 }}>
        {name}
      </PosterHeadline>

      {parts.length > 0 && (
        <View style={{ marginTop: 20, gap: COLUMN.gap }}>
          {parts.map((p, i) => (
            <PartRow key={i} part={p} first={i === 0} height={heights[i]} />
          ))}
        </View>
      )}

      {scPart && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline }}>
          <Ionicons name="barbell" size={18} color={t.ink} />
          <View style={{ flex: 1 }}>
            <Mono>Also today</Mono>
            <CardTitle size={20} numberOfLines={1} style={{ marginTop: 2 }}>{scPart.name}</CardTitle>
          </View>
          <MintButton label="Start" icon="play" compact onPress={onStartSc} />
        </View>
      )}

      {/* A new feature in this workout (or its S&C part): its slides from here, before Start. */}
      <NewFeatureRow blocks={scPart ? [...blocks, ...parseBlocks(scPart)] : blocks} show={role === "athlete"} />

      <StartBar label="Start workout" sub={startSub || undefined} onPress={onStart} style={{ marginTop: 18 }} />
    </Animated.View>
  )
}

// One part of the workout: its bar, its name at the bar's foot, and on the
// right edge its description (first part) or its minutes (the rest). The row
// grows if a long name or detail needs more room than the bar's minutes give.
function PartRow({ part, first, height }: { part: PhaseSummary; first: boolean; height: number }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  // The canvas's quiet grey for the parts after the first and the details.
  const quiet = dark ? t.label : "#5E5866"
  const minutes = part.minutes > 0 ? `${part.minutes} min` : ""
  const detail = first ? part.detail || minutes : minutes
  return (
    <View
      style={{ minHeight: height, flexDirection: "row", gap: 16 }}
      accessible
      accessibilityLabel={[part.title, minutes, first ? part.detail : ""].filter(Boolean).join(", ")}
    >
      <View style={{ width: COLUMN.bar, borderRadius: COLUMN.bar / 2, backgroundColor: barTone(ADAPTATION_COLOR[part.adaptation], first, dark) }} />
      <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <Text
          style={{ flexShrink: 1, fontFamily: font.bold, fontSize: first ? 21 : 17, lineHeight: first ? 24 : 20, color: first ? t.ink : quiet }}
          numberOfLines={2}
        >
          {part.title}
        </Text>
        {detail ? (
          <Mono size={10} color={quiet} numberOfLines={2} style={{ maxWidth: 150, textAlign: "right", lineHeight: 13, paddingBottom: 3 }}>
            {detail}
          </Mono>
        ) : null}
      </View>
    </View>
  )
}
