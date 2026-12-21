import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { Text, View, type StyleProp, type ViewStyle } from "react-native"

// The attempts as numbered boxes (restyle canvas, spray wall and sequence,
// Federico 2026-12-12: "the attempts are the focus"): a Top is mint, a Fell
// outlined, the one now has an ink edge, the ones to come are dashed. Each
// box: its number in mono, the word under it.
export function AttemptBoxes({ results, total, now = true, height = 52, style }: {
  /** Logged attempts in order: true = Top, false = Fell. */
  results: boolean[]
  total: number
  /** Mark the next box as the one now. */
  now?: boolean
  height?: number
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  const n = Math.max(total, results.length)
  const faint = t.mode === "dark" ? "rgba(241,236,228,0.22)" : "rgba(29,20,48,0.2)"
  const tops = results.filter(Boolean).length
  return (
    <View
      accessible
      accessibilityLabel={`${tops} top${tops === 1 ? "" : "s"} in ${results.length} of ${n} attempts`}
      style={[{ flexDirection: "row", gap: n > 8 ? 4 : 6 }, style]}
    >
      {Array.from({ length: n }, (_, i) => {
        const r = i < results.length ? (results[i] ? "top" : "fell") : null
        const isNow = now && i === results.length
        const word = r === "top" ? "Top" : r === "fell" ? "Fell" : isNow ? "Now" : ""
        return (
          <View
            key={i}
            style={{
              flex: 1, minWidth: 0, height, borderRadius: 14,
              borderWidth: isNow ? 2 : 1.5,
              borderStyle: r || isNow ? "solid" : "dashed",
              borderColor: r === "top" ? t.mintDeep : isNow ? t.ink : r === "fell" ? t.outline : faint,
              backgroundColor: r === "top" ? "rgba(138,214,162,0.45)" : "transparent",
              alignItems: "center", justifyContent: "center", gap: 1,
            }}
          >
            <Text style={{ fontFamily: font.mono, fontSize: 9, letterSpacing: 1, color: r === "fell" ? t.muted : t.ink }}>{i + 1}</Text>
            {height >= 44 && n <= 8 && (
              <Text numberOfLines={1} style={{ minHeight: 17, fontFamily: font.bold, fontSize: 14, color: r === "fell" || !word ? t.muted : t.ink }}>{word}</Text>
            )}
          </View>
        )
      })}
    </View>
  )
}
