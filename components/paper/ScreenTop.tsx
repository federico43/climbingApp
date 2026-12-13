import { HeroMelt } from "@/components/home/day/HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "@/components/home/day/HeroName"
import { bandFor, sideMeltBox } from "@/components/home/day/ComingUpPage"
import { Level2, MonoText } from "@/components/home/day/parts"
import { useAppPaperMode, usePaper } from "@/theme/paper/PaperThemeProvider"
import { useWorkoutModalVisible } from "@/contexts/workoutOverlay"
import { fitHero } from "@/utils/heroFit"
import { sideMelt } from "@/utils/meltShape"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect } from "@react-navigation/native"
import { useRouter } from "expo-router"
import { setStatusBarStyle } from "expo-status-bar"
import React, { useCallback } from "react"
import { Pressable, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// The top of a screen in the Home style (canvas "App screens in the Home
// style", Federico 2026-12-12, https://claude.ai/artifact/N5xUDsihdQAaFNy2qCxeEF):
// a Back circle, the screen's name in mono beside it, an optional round
// action on the right, then level 1 (the screen's purpose: "the name should
// guide") with the side melt running into it from the top edge, and a thin
// level-2 line under it. Like Coming up (ComingUpPage.tsx).
//
// It sits where the old SubScreenHeader sat: inside a SafeAreaView with the
// top edge, so y 0 is just under the status bar. The melt is drawn in screen
// coordinates (it starts under the status bar), so it's shifted up by the
// inset. While the screen is focused the status bar text is light: the melt
// is under it.

const SIDE = 24
// How many screen tops are showing (focused): the status bar stays light
// while any of them is.
let lightTops = 0
// The canvas: Back at y 60 on a 54 pt inset, level 1's text at y 114.
const ROW_TOP = 6
const ROW_H = 40
const TEXT_TOP = 60

export type ScreenTopAction = {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  onPress: () => void
}

export function RoundButton({ icon, label, onPress, outlined = true, size = 40, style }: {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  onPress: () => void
  outlined?: boolean
  size?: number
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        {
          width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center",
          backgroundColor: pressed ? t.inputFill : t.paper,
          borderWidth: outlined ? 1.5 : 0, borderColor: t.outline,
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={Math.round(size / 2)} color={t.ink} />
    </Pressable>
  )
}

export function ScreenTop({
  name, hero, l2, l2Lines = 1, back = "back", onBack, action, right, max = 66, heroLines, onL2, style, width: paneWidth, maxWidth,
}: {
  /** The screen's name, in mono next to Back ("Settings · Videos"). */
  name?: string
  /** Level 1: what the screen is for, or its most important thing. */
  hero: string
  /** Level 2, thin capitals under it. A "\n" starts a second line. */
  l2?: string | null
  l2Lines?: number
  /** "close": a close circle on the right instead of Back; "none": no button. */
  back?: "back" | "close" | "none"
  onBack?: () => void
  /** A round button on the right (New sequence, Edit…). */
  action?: ScreenTopAction
  /** Anything else on the right of the top row (instead of `action`). */
  right?: React.ReactNode
  max?: number
  heroLines?: number
  /** Level 2 as a link (a chevron after it). */
  onL2?: () => void
  style?: StyleProp<ViewStyle>
  /** The pane it sits in, when narrower than the window (a Mac's detail pane). */
  width?: number
  /** Room for level 1 (default: a phone's 345). */
  maxWidth?: number
}) {
  const t = usePaper()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width: windowWidth } = useWindowDimensions()
  const width = paneWidth && paneWidth > 0 ? paneWidth : windowWidth
  const goBack = onBack ?? (() => router.back())

  const fit = fitHero(hero || " ", { maxWidth: Math.min(maxWidth ?? 345, width - SIDE * 2), max, lines: heroLines })
  const heroTop = TEXT_TOP - HERO_PAD
  const capTop = insets.top + heroTop + heroCapOffset(fit)
  const { box, touch } = sideMeltBox(fit, SIDE, capTop)

  // Going back to the app's own paper, not a forced one (the class calendar
  // is light paper in dark mode too). Under the workout overlay the overlay
  // sets the status bar; set it again when the overlay closes.
  const appMode = useAppPaperMode()
  const overlay = useWorkoutModalVisible()
  useFocusEffect(
    useCallback(() => {
      if (overlay) return
      lightTops++
      setStatusBarStyle("light", true)
      return () => {
        lightTops--
        // A sheet with its own top closing over a screen with one: keep light.
        if (lightTops === 0) setStatusBarStyle(appMode === "dark" ? "light" : "dark", true)
      }
    }, [appMode, overlay])
  )

  const nameLeft = back === "back" ? 16 + ROW_H + 12 : SIDE
  const level2 = l2 ? (
    onL2 ? (
      <Pressable
        onPress={onL2}
        accessibilityRole="button"
        hitSlop={8}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", opacity: pressed ? 0.6 : 1 })}
      >
        <Level2 lines={l2Lines} style={{ flexShrink: 1 }}>{l2}</Level2>
        <Ionicons name="chevron-forward" size={18} color={t.ink} />
      </Pressable>
    ) : (
      <Level2 lines={l2Lines}>{l2}</Level2>
    )
  ) : null

  return (
    <View style={[{ paddingBottom: 4 }, style]}>
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: -insets.top, width, height: Math.round(box.top + 60) }}>
        <HeroMelt paths={sideMelt({ ...box, width }, bandFor(insets.top), touch)} width={width} height={Math.round(box.top + 60)} />
      </View>
      <View style={{ height: ROW_H, marginTop: ROW_TOP, flexDirection: "row", alignItems: "center" }}>
        {back === "back" && <RoundButton icon="chevron-back" label="Back" onPress={goBack} style={{ position: "absolute", left: 16 }} />}
        {!!name && (
          <MonoText size={11} color={t.ink} lines={1} style={{ position: "absolute", left: nameLeft, right: 16 + ROW_H + 12 }}>
            {name}
          </MonoText>
        )}
        <View style={{ position: "absolute", right: 16, flexDirection: "row", alignItems: "center", gap: 8 }}>
          {right}
          {!right && action && <RoundButton icon={action.icon} label={action.label} onPress={action.onPress} outlined={false} />}
          {back === "close" && <RoundButton icon="close" label="Close" onPress={goBack} outlined={false} />}
        </View>
      </View>
      <HeroName fit={fit} style={{ marginTop: heroTop - ROW_TOP - ROW_H, marginLeft: SIDE - HERO_PAD, marginRight: SIDE - HERO_PAD }} />
      {level2 && <View style={{ marginTop: 2 - HERO_PAD, marginLeft: SIDE, marginRight: 16 }}>{level2}</View>}
    </View>
  )
}
