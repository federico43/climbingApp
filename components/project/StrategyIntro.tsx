import { Melt, PosterHeadline, usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { useState } from "react"
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { InkBar } from "./CoachParts"

// The strategy, three cards to swipe (Federico's design 2026-12-08,
// Intro.dc.html), then "Choose your project". Only on the workout's first
// Project block: the second one already knows the rules.

interface Slide { label: string; hi: string; rest: string; body: string[]; bullets?: string[] }

export const STRATEGY: Slide[] = [
  {
    label: "Make progress, 1 of 3", hi: "Make progress", rest: " on your project.", body: ["Progress means:"],
    bullets: [
      "Understanding a new movement",
      "Getting closer to sticking the crux move",
      "Re-adjusting less",
      "Climbing fast and precise",
      "Linking moves you hadn't linked before",
    ],
  },
  {
    label: "The mindset, 2 of 3", hi: "The mindset:", rest: " projecting means doing moves at your limit.",
    body: ["If they weren't at your limit, it wouldn't be a project.", "Managing frustration will be crucial."],
  },
  {
    label: "Every attempt is information, 3 of 3", hi: "Every attempt", rest: " is information.",
    body: ["A fall tells you a lot. Were you distracted? Did your foot slip because it had no tension?", "Reflect, then adjust on the next try."],
  },
]

const CARD_MAX = 464
const GAP = 12
const SIDE = 24

export function StrategyIntro({ onNext }: { onNext: () => void }) {
  const { width } = useWindowDimensions()
  const [height, setHeight] = useState(0)
  const [area, setArea] = useState(0)
  const cardW = width - SIDE * 2
  const cardH = Math.min(CARD_MAX, area)
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height > 0 && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
          <Melt top={height * 0.42} height={height * 0.62} />
        </View>
      )}
      <View style={{ paddingHorizontal: SIDE }}>
        <PosterHeadline size={54}>Project bouldering</PosterHeadline>
      </View>
      <View style={{ flex: 1, marginTop: 28 }} onLayout={(e) => setArea(e.nativeEvent.layout.height)}>
        {cardH > 0 && (
          <ScrollView
            horizontal
            style={{ flexGrow: 0, height: cardH }}
            contentContainerStyle={{ paddingHorizontal: SIDE, gap: GAP }}
            snapToInterval={cardW + GAP}
            decelerationRate="fast"
            disableIntervalMomentum
            showsHorizontalScrollIndicator={false}
            accessibilityLabel="The strategy for this session, swipe for more"
          >
            {STRATEGY.map((s, i) => <StrategyCard key={s.label} slide={s} index={i} width={cardW} height={cardH} />)}
          </ScrollView>
        )}
      </View>
      <InkBar label="Choose your project" sub="Project bouldering" onPress={onNext} style={{ marginHorizontal: SIDE, marginTop: 16, marginBottom: 16 }} />
    </View>
  )
}

function StrategyCard({ slide, index, width, height }: { slide: Slide; index: number; width: number; height: number }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  return (
    <View
      accessible
      accessibilityLabel={[slide.label, slide.hi + slide.rest, ...slide.body, ...(slide.bullets ?? [])].join(". ")}
      style={{
        width, height, borderRadius: 28, paddingTop: 30, paddingHorizontal: 26, paddingBottom: 24,
        backgroundColor: dark ? t.card : "rgba(255,255,255,0.9)", borderWidth: 1, borderColor: dark ? t.cardBorder : "rgba(255,255,255,0.9)",
        shadowColor: "#121014", shadowOpacity: dark ? 0 : 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: 16 },
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <Text style={[styles.eyebrow, { color: t.label }]}>The strategy</Text>
        <Text style={[styles.eyebrow, { color: t.ink }]}>{`${index + 1}/${STRATEGY.length}`}</Text>
      </View>
      <ScrollView style={{ flex: 1, marginTop: 24 }} showsVerticalScrollIndicator={false}>
        <Text style={{ fontFamily: font.body, fontSize: 26, lineHeight: 32, color: t.ink }}>
          <Text style={{ color: t.mintText }}>{slide.hi}</Text>
          {slide.rest}
        </Text>
        {slide.body.map((b, j) => (
          <Text key={j} style={{ marginTop: j === 0 && !slide.bullets ? 18 : 14, fontFamily: font.body, fontSize: 18, lineHeight: 28, color: t.textMuted }}>{b}</Text>
        ))}
        {!!slide.bullets && (
          <View style={{ marginTop: 14, gap: 12 }}>
            {slide.bullets.map((b) => (
              <View key={b} style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 9, backgroundColor: t.mintDeep }} />
                <Text style={{ flex: 1, fontFamily: font.body, fontSize: 17, lineHeight: 25, color: t.textMuted }}>{b}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      <View style={{ paddingTop: 18, flexDirection: "row", justifyContent: "center", gap: 6 }}>
        {STRATEGY.map((_, j) => (
          <View key={j} style={{ width: j === index ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: j === index ? t.mint : t.textMuted }} />
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  eyebrow: { fontFamily: font.mono, fontSize: 12, lineHeight: 16, letterSpacing: 1.7, textTransform: "uppercase" },
})
