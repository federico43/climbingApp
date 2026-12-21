import { StartBar, usePaper } from "@/components/paper"
import { IntroHero } from "@/components/workout/WorkoutHero"
import { font } from "@/theme/paper/tokens"
import { useState } from "react"
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"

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

// Restyle canvas (board "Project bouldering starts", Federico 2026-12-12):
// the block's name centred with the curtain melt, its minutes as level 2,
// the three cards like the steps' cards (outlined on the paper, light type
// with the key words heavy), dots and a hint under them, the ink bar.
export function StrategyIntro({ onNext, minutes }: { onNext: () => void; minutes?: number }) {
  const t = usePaper()
  const { width } = useWindowDimensions()
  const [area, setArea] = useState(0)
  const [index, setIndex] = useState(0)
  const cardW = width - SIDE * 2
  const cardH = Math.min(CARD_MAX, Math.max(0, area - 40))
  return (
    <View style={{ flex: 1 }}>
      <IntroHero title="Project bouldering" l2={minutes ? `${minutes} min` : null} />
      <View style={{ flex: 1, marginTop: 26 }} onLayout={(e) => setArea(e.nativeEvent.layout.height)}>
        {cardH > 0 && (
          <>
            <ScrollView
              horizontal
              style={{ flexGrow: 0, height: cardH }}
              contentContainerStyle={{ paddingHorizontal: SIDE, gap: GAP }}
              snapToInterval={cardW + GAP}
              decelerationRate="fast"
              disableIntervalMomentum
              showsHorizontalScrollIndicator={false}
              accessibilityLabel="The strategy for this session, swipe for more"
              onScroll={(e) => setIndex(Math.max(0, Math.min(STRATEGY.length - 1, Math.round(e.nativeEvent.contentOffset.x / (cardW + GAP)))))}
              scrollEventThrottle={32}
            >
              {STRATEGY.map((s, i) => <StrategyCard key={s.label} slide={s} index={i} width={cardW} height={cardH} />)}
            </ScrollView>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginTop: 14 }}>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {STRATEGY.map((_, j) => (
                  <View key={j} style={{ width: j === index ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: j === index ? t.ink : t.outline }} />
                ))}
              </View>
              <Text style={[styles.eyebrow, { color: t.muted, fontSize: 10 }]}>Swipe for the next card</Text>
            </View>
          </>
        )}
      </View>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
        <StartBar label="Choose your project" sub={minutes ? `Project bouldering · ${minutes} min` : "Project bouldering"} icon="arrow-forward" onPress={onNext} />
      </View>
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
        width, height, borderRadius: 26, padding: 22,
        backgroundColor: dark ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.55)", borderWidth: 1.5, borderColor: t.outline,
      }}
    >
      <Text style={[styles.eyebrow, { color: t.muted }]}>{`The strategy · ${index + 1} of ${STRATEGY.length}`}</Text>
      <ScrollView style={{ flex: 1, marginTop: 14 }} showsVerticalScrollIndicator={false}>
        <Text style={{ fontFamily: font.light, fontSize: 25, lineHeight: 33, color: t.ink }}>
          <Text style={{ fontFamily: font.bold }}>{slide.hi}</Text>
          {slide.rest}
        </Text>
        {slide.body.map((b, j) => (
          <Text key={j} style={{ marginTop: j ? 10 : 14, fontFamily: font.light, fontSize: 17, lineHeight: 25, color: t.ink }}>{b}</Text>
        ))}
        {!!slide.bullets && (
          <View style={{ marginTop: 10, gap: 7 }}>
            {slide.bullets.map((b) => (
              <View key={b} style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 9, backgroundColor: t.mintDeep }} />
                <Text style={{ flex: 1, fontFamily: font.light, fontSize: 17, lineHeight: 25, color: t.ink }}>{b}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  eyebrow: { fontFamily: font.mono, fontSize: 10.5, lineHeight: 15, letterSpacing: 1.4, textTransform: "uppercase" },
})
