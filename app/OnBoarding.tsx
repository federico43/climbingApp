import { PaperBackground, StartBar } from "@/components/paper"
import { HeroMelt } from "@/components/home/day/HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "@/components/home/day/HeroName"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { fitHero } from "@/utils/heroFit"
import { curtainMelt } from "@/utils/meltShape"
import { StatusBar } from "expo-status-bar"
import { useRouter } from "expo-router"
import { ScrollView, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { setSeenOnboarding } from "../hooks/onBoardingHook"

// First open after signing up (restyle batch 5): Today's layout, the name
// centred with the curtain melt falling on it, a few centred lines, and the
// ink bar at the bottom.
const SIDE = 24

export default function Onboarding() {
  const t = usePaper()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()

  const fit = fitHero("Hi there!", { maxWidth: Math.min(345, width - SIDE * 2), max: 96 })
  // The name's last line ends where Today's does (TodayPage.tsx).
  const heroBottom = insets.top + Math.round(Math.min(239, Math.max(180, height * 0.28)))
  const heroTop = heroBottom - fit.lines.length * fit.lineHeight - HERO_PAD
  const capTop = heroTop + heroCapOffset(fit)
  const w0 = fit.widths[0]
  const meltH = Math.round(capTop + 60)

  async function handleContinue() {
    await setSeenOnboarding()
    router.replace("/")
  }

  return (
    <PaperBackground>
      <StatusBar style="light" />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height: meltH }}>
        <HeroMelt
          paths={curtainMelt({ width, top: capTop, left: (width - w0) / 2, right: (width + w0) / 2 })}
          width={width}
          height={meltH}
        />
      </View>
      <ScrollView contentContainerStyle={{ paddingTop: heroTop, paddingBottom: insets.bottom + 110 }}>
        <HeroName fit={fit} align="center" style={{ marginHorizontal: SIDE - HERO_PAD }} />
        <View style={{ paddingHorizontal: SIDE, marginTop: 44, alignItems: "center" }}>
          <Text style={{ fontFamily: font.bold, fontSize: 21, lineHeight: 26, color: t.ink, textAlign: "center" }}>
            Welcome to the first version of this app
          </Text>
          <Text style={{ marginTop: 16, fontFamily: font.light, fontSize: 18, lineHeight: 26, color: t.ink, textAlign: "center", maxWidth: 340 }}>
            This app is meant to help us on the journey of{" "}
            <Text style={{ fontFamily: font.black }}>becoming better climbers</Text>
            {" "}and see the progress we make week by week.
          </Text>
          <Text style={{ marginTop: 18, fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: t.muted }}>
            Hope you like it!
          </Text>
        </View>
      </ScrollView>
      <View style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 8 }}>
        <StartBar label="Let's start" icon="arrow-forward" onPress={handleContinue} />
      </View>
    </PaperBackground>
  )
}
