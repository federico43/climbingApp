import { Mono, posterSize, usePaper } from "@/components/paper"
import { font, space, type } from "@/theme/paper/tokens"
import { Text, useWindowDimensions, View, Pressable } from "react-native"
import { useRouter } from "expo-router"

// The home's fixed top row (Federico's mock-up 2026-12-05): the weekday as the
// poster headline, the plan week in an outlined pill, and the athlete's
// initial where the settings gear used to be (tap = Settings).
// The paper-coloured SafeAreaView in PaperScreen keeps all of it below the
// notch / Dynamic Island.

const AVATAR = 48

export function HomeHeader({ day, weekLabel, initial, inert }: { day: string; weekLabel: string | null; initial: string; inert?: boolean }) {
  const t = usePaper()
  const router = useRouter()
  const { width } = useWindowDimensions()
  // Room for the word: the row minus the pill, the avatar and the gaps.
  const pill = weekLabel ? 104 : 0
  const room = width - space.gutter * 2 - AVATAR - pill - 24
  const size = Math.min(72, Math.floor(room / (Math.max(day.length, 6) * 0.47)), posterSize(day, 82, width))
  const text = day.toUpperCase()
  const base = {
    ...type.poster,
    fontSize: size,
    lineHeight: Math.round(size * 0.9),
    letterSpacing: -0.02 * size,
    includeFontPadding: false,
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: space.gutter, paddingTop: 10, paddingBottom: 14, gap: 12 }}>
      {/* The chromatic offset of the poster headline, in one line. */}
      <View accessible accessibilityRole="header" accessibilityLabel={day}>
        <Text style={[base, { position: "absolute", color: t.chromaA, transform: [{ translateX: -3 }, { translateY: 1 }] }]} importantForAccessibility="no">{text}</Text>
        <Text style={[base, { position: "absolute", color: t.chromaB, transform: [{ translateX: 3 }, { translateY: -1 }] }]} importantForAccessibility="no">{text}</Text>
        <Text style={[base, { color: t.ink }]}>{text}</Text>
      </View>
      {weekLabel ? (
        <View style={{ borderWidth: 2, borderColor: t.ink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
          <Mono color={t.ink} size={12.5}>{weekLabel}</Mono>
        </View>
      ) : null}
      <View style={{ flex: 1 }} />
      <Pressable
        // inert: the coach's view of an athlete's home, nothing to open.
        disabled={inert}
        onPress={() => router.push("/(tabs)/(buttonTabs)/settings" as any)}
        accessibilityRole="button"
        accessibilityLabel="Settings"
        hitSlop={6}
      >
        {({ pressed }) => (
          <View style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, backgroundColor: t.mode === "dark" ? t.iconCircle : t.ink, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 }}>
            <Text style={{ fontFamily: font.title, fontSize: 24, color: t.mode === "dark" ? t.mint : t.paper, includeFontPadding: false }}>{initial}</Text>
          </View>
        )}
      </Pressable>
    </View>
  )
}
