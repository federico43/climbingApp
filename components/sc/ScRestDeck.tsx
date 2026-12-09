import { EffortPick, Kicker, NumberWheel, ScFooter, ScPhoto, ScTitle, useSheetColor } from "@/components/sc/ui"
import { Mono } from "@/components/paper"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import type { Effort } from "@/utils/scProgression"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useRef, useState } from "react"
import { Animated, Platform, StyleSheet, Text, useWindowDimensions, View } from "react-native"

type IconName = React.ComponentProps<typeof Ionicons>["name"]

// The rest between rounds (Federico's canvas "RestDeck", 2026-12-08): the
// time is the header's pill; the screen logs the round, one card per
// exercise — its photo, the number on a wheel (already on the target, or on
// what the hold measured) and an optional Easy / Solid / Max — swiped one
// to the next, the neighbours peeking in at the sides.

export interface DeckCard {
  key: string
  name: string
  photoUri?: string
  /** Right of the name: the load ("12 kg", "Green band"). */
  meta?: string
  values: number[]
  value: number
  /** Next to the wheel: "reps", "reps each side", "seconds". */
  unit: string
  effort: Effort | null
  /** Mobility and bodyweight-only exercises ask no effort. */
  askEffort: boolean
}

export function ScRestDeck({ kicker, title, cards, onChange, empty, footer }: {
  kicker: string
  title: string
  cards: DeckCard[]
  onChange: (key: string, patch: { value?: number; effort?: Effort | null }) => void
  /** Nothing to log this round: what's next instead. */
  empty?: React.ReactNode
  footer: { label: string; icon?: IconName; onPress: () => void }
}) {
  const t = usePaper()
  const { width, height } = useWindowDimensions()
  const cardW = Math.min(300, width - 90)
  const gap = 12
  const snap = cardW + gap
  const side = (width - cardW) / 2
  const small = height < 760
  const x = useRef(new Animated.Value(0)).current
  const [at, setAt] = useState(0)
  // The scroll handler is made once (a new one per render would re-attach
  // the native event); what it reads changes, so it reads it from here.
  const live = useRef({ at: 0, snap, count: cards.length })
  useEffect(() => { live.current.snap = snap; live.current.count = cards.length })
  const onScroll = useRef(Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
    useNativeDriver: Platform.OS !== "web",
    listener: (e: any) => {
      const { snap: w, count } = live.current
      const i = Math.max(0, Math.min(count - 1, Math.round(e.nativeEvent.contentOffset.x / w)))
      if (i !== live.current.at) {
        live.current.at = i
        setAt(i)
      }
    },
  })).current
  const seg = t.mode === "dark" ? "rgba(241,236,228,0.16)" : "rgba(18,16,20,0.14)"
  return (
    <View style={{ flex: 1 }}>
      <View style={styles.head}>
        <Kicker>{kicker}</Kicker>
        <ScTitle size={30} style={{ marginTop: 4 }}>{title}</ScTitle>
      </View>
      {cards.length === 0 ? (
        <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 12 }}>{empty}</View>
      ) : (
        <View style={{ flex: 1 }}>
          <Animated.ScrollView
            horizontal
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: side - gap / 2, paddingVertical: 10, alignItems: "stretch" }}
            showsHorizontalScrollIndicator={false}
            snapToInterval={snap}
            decelerationRate="fast"
            disableIntervalMomentum
            scrollEventThrottle={16}
            onScroll={onScroll}
          >
            {cards.map((c, i) => {
              const inputRange = [(i - 1) * snap, i * snap, (i + 1) * snap]
              return (
                <Animated.View
                  key={c.key}
                  style={{
                    width: cardW, marginHorizontal: gap / 2,
                    opacity: x.interpolate({ inputRange, outputRange: [0.5, 1, 0.5], extrapolate: "clamp" }),
                    transform: [{ scale: x.interpolate({ inputRange, outputRange: [0.9, 1, 0.9], extrapolate: "clamp" }) }],
                  }}
                >
                  <WheelCard card={c} small={small} fill onChange={(patch) => onChange(c.key, patch)} />
                </Animated.View>
              )
            })}
          </Animated.ScrollView>
          {cards.length > 1 && (
            <View style={styles.dots} accessible accessibilityLabel={`Exercise ${at + 1} of ${cards.length}. Swipe for the next one.`}>
              {cards.map((c, i) => (
                <View key={c.key} style={[styles.dot, i === at ? { width: 20, backgroundColor: t.ink } : { backgroundColor: seg }]} />
              ))}
              <Mono size={10} color={t.textMuted} style={{ marginLeft: 8 }}>Swipe for the next one</Mono>
            </View>
          )}
        </View>
      )}
      <ScFooter label={footer.label} icon={footer.icon ?? "play-skip-forward"} onPress={footer.onPress} />
    </View>
  )
}

/** One card: photo, name and load, the wheel, the effort (tests use it without the effort). */
export function WheelCard({ card, small, fill, onChange }: {
  card: DeckCard; small: boolean
  /** Take the room it's given: the photo grows (no empty space under the deck on a tall phone). */
  fill?: boolean
  onChange: (p: { value?: number; effort?: Effort | null }) => void
}) {
  const t = usePaper()
  const sheet = useSheetColor()
  const photoH = small ? 72 : 110
  return (
    <View style={[styles.card, fill && { flex: 1 }, { backgroundColor: sheet, borderColor: t.mode === "dark" ? "rgba(255,255,255,0.09)" : "rgba(18,16,20,0.10)" }]}>
      <ScPhoto uri={card.photoUri} style={[styles.photo, fill ? { flex: 1, minHeight: photoH } : { height: photoH }]} position="35% 40%" />
      <View style={styles.nameRow}>
        <Text style={[styles.name, { color: t.ink }]} numberOfLines={2}>{card.name}</Text>
        {!!card.meta && <Text style={[styles.meta, { color: t.textMuted }]} numberOfLines={1}>{card.meta}</Text>}
      </View>
      <NumberWheel
        values={card.values}
        value={card.value}
        onChange={(v) => onChange({ value: v })}
        unit={card.unit}
        rows={small ? 3 : 5}
        itemHeight={small ? 50 : 44}
        big={56}
      />
      {card.askEffort && (
        <View style={{ marginTop: 10 }}>
          <EffortPick value={card.effort} onChange={(e) => onChange({ effort: e })} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingTop: 12 },
  card: {
    padding: 12, borderRadius: 28, borderWidth: 1,
    shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 15, shadowOffset: { width: 0, height: 14 }, elevation: 4,
  },
  photo: { borderRadius: 18 },
  nameRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginTop: 10 },
  name: { flex: 1, fontFamily: font.title, fontSize: 20, lineHeight: 21, textTransform: "uppercase" },
  meta: { fontFamily: font.body, fontSize: 13, maxWidth: "45%" },
  dots: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
})
