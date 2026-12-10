import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { HERO_CAP, type HeroFit } from "@/utils/heroFit"
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native"

// Level 1: the one big name on a page (docs/design-system.md §3). Archivo
// Black capitals at the size utils/heroFit.ts found, ink letters with a thin
// mint outline, a mint halo and a blue glow under them, where the melt runs
// in (canvas "MELT · la receta": stroke ~2.6px mint outside the letters,
// text-shadow 0 0 3px mint .7 and 0 3px ~9px rgba(70,56,240,.6)).
// React Native has no text stroke, so the outline is eight mint copies a
// hair off in each direction, under the ink.

// Archivo Black's ascent and descent, in em (hhea 878 / -210). A line is
// laid out like CSS: half the leading above, half below.
const ASCENT = 0.878
const DESCENT = 0.21

// Room around the letters so their glow isn't cut off.
export const HERO_PAD = 10

// The first line's cap top, below the component's top edge (the melt
// touches the letters there).
export function heroCapOffset(fit: HeroFit): number {
  return HERO_PAD + (fit.lineHeight - (ASCENT + DESCENT) * fit.size) / 2 + (ASCENT - HERO_CAP) * fit.size
}

// The component's height.
export const heroHeight = (fit: HeroFit) => fit.lines.length * fit.lineHeight + HERO_PAD * 2

const DIRECTIONS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]

export function HeroName({ fit, align = "left", style }: { fit: HeroFit; align?: "left" | "center"; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  const text = fit.lines.join("\n")
  const base: TextStyle = {
    fontFamily: font.black,
    fontSize: fit.size,
    lineHeight: fit.lineHeight,
    textAlign: align,
    includeFontPadding: false,
  }
  const outline = Math.max(1, fit.size * 0.021)
  const layer = [StyleSheet.absoluteFillObject, { padding: HERO_PAD }, base] as StyleProp<TextStyle>
  return (
    <View style={[{ padding: HERO_PAD }, style]} accessible accessibilityRole="header" accessibilityLabel={fit.lines.join(" ")}>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={StyleSheet.absoluteFill}>
        {/* Blue glow under everything */}
        <Text allowFontScaling={false} style={[layer, { color: t.meltRim, textShadowColor: "rgba(70,56,240,0.6)", textShadowOffset: { width: 0, height: 3 }, textShadowRadius: Math.round(fit.size * 0.14) }]}>{text}</Text>
        {/* The outline */}
        {DIRECTIONS.map(([dx, dy], i) => (
          <Text key={i} allowFontScaling={false} style={[layer, { color: t.meltRim, transform: [{ translateX: dx * outline }, { translateY: dy * outline }] }]}>{text}</Text>
        ))}
        {/* Mint halo */}
        <Text allowFontScaling={false} style={[layer, { color: t.meltRim, textShadowColor: "rgba(156,217,178,0.7)", textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 3 }]}>{text}</Text>
      </View>
      <Text allowFontScaling={false} style={[base, { color: t.heroInk }]}>{text}</Text>
    </View>
  )
}
