import { CardTitle, Mono, MintButton, usePaper } from "@/components/paper"
import { parseBlocks, planTag } from "@/components/LatestWorkoutCard"
import { NewFeatureRow } from "@/components/FeatureIntros"
import { useAuth } from "@/components/auth-context"
import type { ProtocolRow } from "@/services/BoulderGraphService"
import { summarizeBlocks, type DurationHistory } from "@/utils/workoutSummary"
import { font, radius, space } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { useMemo, useState } from "react"
import { Pressable, Text, View } from "react-native"
import Animated, { FadeInDown } from "react-native-reanimated"

// The workout card on slide 2 (Federico's mock-up 2026-12-05): "Workout 1 of
// 12 · 70 min", the name, one segment per part with its minutes, a row per
// part (name and a line of what's in it), "See full workout", and the Start
// bar attached to the bottom. The parts are the plan's own summary
// (utils/workoutSummary.ts), the same one the Plan detail used. A feature
// the athlete hasn't seen yet gets its "New" row above Start (FeatureIntros).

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
  const [full, setFull] = useState(false)
  const { role } = useAuth()
  const blocks = useMemo(() => parseBlocks(workout), [workout])
  const summary = useMemo(() => summarizeBlocks(blocks, history ?? new Map()), [blocks, history])
  const parts = summary.phases
  const tag = planTag(workout) ?? "Today's sequence"
  const edge = t.mode === "dark" ? t.mint : t.ink
  return (
    <Animated.View entering={FadeInDown.duration(420)}>
      <View
        style={[
          { borderRadius: radius.card, borderWidth: 2, borderColor: edge, backgroundColor: t.mode === "dark" ? "#16121C" : "#F8F8FA" },
          t.glow ? { shadowColor: t.mint, shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } } : { shadowColor: t.ink, shadowOpacity: 1, shadowRadius: 0, shadowOffset: { width: 0, height: 6 } },
        ]}
      >
        <View style={{ padding: space.cardPad + 2, paddingBottom: space.cardPad - 2, borderTopLeftRadius: radius.card - 2, borderTopRightRadius: radius.card - 2 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            <Mono size={11} style={{ flexShrink: 1 }}>{tag.split(" · ")[0]}</Mono>
            {summary.minutes > 0 && <Mono size={11} color={t.ink}>{`${summary.minutes} min`}</Mono>}
          </View>
          <CardTitle size={40} style={{ marginTop: 6 }} numberOfLines={2}>{workout.name}</CardTitle>

          {parts.length > 0 && summary.minutes > 0 && (
            <>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 16 }}>
                {parts.map((p, i) => (
                  <View key={i} style={{ flex: p.minutes, height: 8, borderRadius: 4, backgroundColor: p.key === "warmup" ? t.blockBlue : t.ink }} />
                ))}
              </View>
              <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
                {parts.map((p, i) => (
                  <View key={i} style={{ flex: p.minutes }}>
                    <Mono size={10.5} color={t.ink} numberOfLines={1}>{`${p.minutes}'`}</Mono>
                  </View>
                ))}
              </View>
            </>
          )}

          <View style={{ marginTop: 12 }}>
            {parts.map((p, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 10, paddingVertical: 11, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.hairline }}>
                <Mono size={11} style={{ width: 22, marginTop: 4 }}>{String(i + 1).padStart(2, "0")}</Mono>
                <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 7, backgroundColor: p.key === "warmup" ? t.blockBlue : t.ink }} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 19, color: t.ink }} numberOfLines={full ? 3 : 1}>{p.title}</Text>
                    <Mono size={11.5} color={t.ink}>{`${p.minutes}'`}</Mono>
                  </View>
                  {p.detail ? (
                    <Text style={{ fontFamily: font.body, fontSize: 14.5, color: t.textMuted, marginTop: 2, lineHeight: 20 }} numberOfLines={full ? undefined : 1}>{p.detail}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>

          <Pressable onPress={() => setFull((f) => !f)} accessibilityRole="button" accessibilityLabel={full ? "Show less" : "See full workout"} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
            <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.textMuted }}>{full ? "Show less" : "See full workout"}</Text>
            <Ionicons name={full ? "chevron-up" : "chevron-forward"} size={14} color={t.textMuted} />
          </Pressable>

          {scPart && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline }}>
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
        </View>

        <Pressable onPress={onStart} accessibilityRole="button" accessibilityLabel="Start workout">
          {({ pressed }) => (
            <View
              style={{
                height: 64, backgroundColor: t.mint, borderTopWidth: 2, borderTopColor: edge,
                borderBottomLeftRadius: radius.card - 2, borderBottomRightRadius: radius.card - 2,
                flexDirection: "row", alignItems: "center", paddingHorizontal: space.cardPad + 2, gap: 12, opacity: pressed ? 0.85 : 1,
              }}
            >
              <Ionicons name="play-outline" size={22} color={t.onMint} />
              <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 21, color: t.onMint }}>Start workout</Text>
              <Ionicons name="arrow-forward" size={24} color={t.onMint} />
            </View>
          )}
        </Pressable>
      </View>
    </Animated.View>
  )
}

