import { bandFor, sideMeltBox } from "@/components/home/day/ComingUpPage"
import { usePageSize } from "@/components/home/day/pageSize"
import { HERO_PAD, heroCapOffset, HeroName } from "@/components/home/day/HeroName"
import { Level2 } from "@/components/home/day/parts"
import { fitHero, type HeroFit } from "@/utils/heroFit"
import { curtainMelt, sideMelt } from "@/utils/meltShape"
import React from "react"
import { View, type StyleProp, type ViewStyle } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useStage, useStageMelt } from "./WorkoutStage"

// The big name inside the workout (restyle canvas, batch 2; Federico's
// picks 2026-12-12):
//   IntroHero: a block starts. Today's layout: the name centred, the
//     curtain melt falling on it, level 2 under it.
//   PartHero: inside a block. What you do now, left-aligned with the side
//     melt, like a sub-screen; never more than two lines (a long name gets
//     smaller instead).
// Both are placed in screen coordinates (where Today and the sub-screens
// put them) and pushed down if the block's content starts lower.

const SIDE = 24

/** Never more than two lines: a long name gets smaller instead. */
export function twoLines(title: string, maxWidth: number, max: number): HeroFit {
  const fit = fitHero(title || " ", { maxWidth, max })
  return fit.lines.length > 2 ? fitHero(title || " ", { maxWidth, max, lines: 2 }) : fit
}

export function IntroHero({ title, l2, max = 96, style }: {
  title: string
  l2?: string | null
  max?: number
  style?: StyleProp<ViewStyle>
}) {
  const { contentTop } = useStage()
  const insets = useSafeAreaInsets()
  const { width, height } = usePageSize()
  const fit = twoLines(title, Math.min(345, width - SIDE * 2), max)
  // The name's last line ends where Today's does (TodayPage.tsx).
  const heroBottom = insets.top + Math.round(Math.min(239, Math.max(180, height * 0.28)))
  const heroTop = Math.max(contentTop + 4, heroBottom - fit.lines.length * fit.lineHeight - HERO_PAD)
  const capTop = heroTop + heroCapOffset(fit)
  const w0 = fit.widths[0]
  useStageMelt({
    key: `intro|${title}|${width}|${capTop}`,
    paths: curtainMelt({ width, top: capTop, left: (width - w0) / 2, right: (width + w0) / 2 }),
    height: Math.round(capTop + 60),
  })
  return (
    <View style={[{ marginTop: Math.max(0, heroTop - contentTop) }, style]}>
      <HeroName fit={fit} align="center" style={{ marginHorizontal: SIDE - HERO_PAD }} />
      {!!l2 && <Level2 align="center" style={{ marginTop: 7 - HERO_PAD, marginHorizontal: SIDE }}>{l2}</Level2>}
    </View>
  )
}

export function PartHero({ title, l2, l2Lines = 1, max = 66, style }: {
  title: string
  l2?: string | null
  l2Lines?: number
  max?: number
  style?: StyleProp<ViewStyle>
}) {
  const { contentTop } = useStage()
  const insets = useSafeAreaInsets()
  const { width } = usePageSize()
  const fit = twoLines(title, Math.min(345, width - SIDE * 2), max)
  // The canvas: the text at y 122 on a 54 pt inset, just under the top row.
  const heroTop = Math.max(contentTop, insets.top + 68 - HERO_PAD)
  const capTop = heroTop + heroCapOffset(fit)
  const { box, touch } = sideMeltBox(fit, SIDE, capTop)
  useStageMelt({
    key: `part|${title}|${width}|${capTop}`,
    paths: sideMelt({ ...box, width }, bandFor(insets.top), touch),
    height: Math.round(box.top + 60),
  })
  return (
    <View style={[{ marginTop: Math.max(0, heroTop - contentTop) }, style]}>
      <HeroName fit={fit} style={{ marginLeft: SIDE - HERO_PAD, marginRight: SIDE - HERO_PAD }} />
      {!!l2 && <Level2 lines={l2Lines} style={{ marginTop: 2 - HERO_PAD, marginHorizontal: SIDE }}>{l2}</Level2>}
    </View>
  )
}
