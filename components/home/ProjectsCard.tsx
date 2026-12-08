import { ColourDot, HiSentence, WallDrawing } from "@/components/project/CoachParts"
import { Mono, usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import { homeProjects, type ProjectCard, type ProjectList } from "@/utils/projects"
import { font, radius, space } from "@/theme/paper/tokens"
import { useMemo, useState } from "react"
import { ScrollView, Text, useWindowDimensions, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native"

// "Your projects" on Home (Federico's design, Home-A, 2026-12-08): one card
// per project not topped yet, last worked on first, swiped sideways. Each
// card: the hold colour and name, "Black · Overhang", how the last session
// ended ("Next time, *start with move 4*.") and its keys. The cards fill the
// slide but for a strip of the next one, so the swipe shows. Tapping a card
// does nothing (not designed).

const GAP = 10
const PEEK = 36   // the slide's width minus a card's: the next card shows by this much

export function ProjectsCard({ list }: { list: ProjectList }) {
  const t = usePaper()
  const cards = useMemo(() => homeProjects(list), [list])
  const { width: screenW } = useWindowDimensions()
  const [measured, setMeasured] = useState(0)
  const [index, setIndex] = useState(0)
  const slideW = measured || screenW - space.gutter * 2
  const cardW = Math.min(Math.max(slideW - PEEK, 240), 440)

  const onLayout = (e: LayoutChangeEvent) => setMeasured(Math.round(e.nativeEvent.layout.width))
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / (cardW + GAP))
    setIndex(Math.max(0, Math.min(cards.length - 1, i)))
  }

  if (!cards.length) {
    return (
      <View style={{ backgroundColor: t.card, borderRadius: radius.card, borderWidth: 1, borderColor: t.cardBorder, padding: space.cardPad + 2, gap: 12 }}>
        <Mono color={t.label}>Your projects</Mono>
        <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.textMuted, lineHeight: 21 }}>
          {list.projects.length
            ? "Every project is topped. Pick a new one in your next Project bouldering block."
            : "No projects yet. They show up here after your first Project bouldering block."}
        </Text>
      </View>
    )
  }

  return (
    <View onLayout={onLayout}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Mono color={t.label}>{`Your projects · ${cards.length}`}</Mono>
        {cards.length > 1 && <Mono color={t.label}>Swipe</Mono>}
      </View>
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardW + GAP}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
        onScroll={onScroll}
        scrollEventThrottle={32}
        style={{ marginTop: 10, marginHorizontal: -space.gutter }}
        contentContainerStyle={{ paddingHorizontal: space.gutter, gap: GAP }}
      >
        {cards.map((c) => <ProjectCardView key={c.id} card={c} width={cardW} />)}
      </ScrollView>
      {cards.length > 1 && (
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 14 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {cards.map((c, i) => (
            <View key={c.id} style={{ width: i === index ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === index ? t.textMuted : hexAlpha(t.ink, 0.2) }} />
          ))}
        </View>
      )}
    </View>
  )
}

function ProjectCardView({ card, width }: { card: ProjectCard; width: number }) {
  const t = usePaper()
  const next = `${card.next.pre}${card.next.hi}${card.next.post}`
  return (
    <View
      accessible
      accessibilityLabel={[`Project ${card.name}`, card.chip, next, card.keys ? `Keys: ${card.keys}` : ""].filter(Boolean).join(". ")}
      style={{ width, padding: 20, borderRadius: 28, backgroundColor: t.card, borderWidth: 1, borderColor: t.cardBorder }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <ColourDot hex={card.hex} size={16} />
        <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.body, fontSize: 26, lineHeight: 32, color: t.ink }}>{card.name}</Text>
      </View>
      <View style={{ alignSelf: "flex-start", marginTop: 8, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: t.inputFill, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <WallDrawing wall={card.wall} width={18} hold={false} stroke={6} />
        <Text style={{ fontFamily: font.body, fontSize: 13, color: t.ink }}>{card.chip}</Text>
      </View>
      <HiSentence s={card.next} size={30} lineHeight={36} style={{ marginTop: 18 }} />
      {!!card.keys && (
        <Text style={{ marginTop: 14, fontFamily: font.body, fontSize: 18, lineHeight: 26, color: t.textMuted }}>
          {"Keys: "}
          <Text style={{ fontFamily: font.bodyBold, color: t.ink }}>{card.keys}</Text>
        </Text>
      )}
    </View>
  )
}
