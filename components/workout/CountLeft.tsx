import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { Text, View, type StyleProp, type ViewStyle } from "react-native"

// "The number" under the dial (restyle canvas: jump rope and 1 on 1 off,
// Federico 2026-12-12 22:12: "a mix of the number and the timer in the
// middle"): how many are left after this one, big, with its words beside
// it ("6 · more after this one", "6 · series to go"), then a dot per series
// or round: done in mint, this one in ink, the rest open.
export function CountLeft({ left, words, total, done, now, style }: {
  left: number
  words: [string, string]
  total: number
  done: number
  /** The one running now (0-based); -1 when none (a rest). */
  now: number
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  const open = t.mode === "dark" ? "rgba(241,236,228,0.3)" : "rgba(29,20,48,0.3)"
  const small = total > 12
  return (
    <View style={style}>
      <View accessible accessibilityLabel={`${left} ${words.join(" ")}`} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 14 }}>
        <Text style={{ fontFamily: font.black, fontSize: 72, lineHeight: 74, color: t.ink, fontVariant: ["tabular-nums"] }}>{left}</Text>
        <View>
          {words.map((w) => (
            <Text key={w} style={{ fontFamily: font.mono, fontSize: 11, lineHeight: 17, letterSpacing: 1.4, textTransform: "uppercase", color: t.ink }}>{w}</Text>
          ))}
        </View>
      </View>
      <View
        accessible
        accessibilityLabel={`${done} of ${total} done`}
        style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: small ? 7 : 10, marginTop: 16 }}
      >
        {Array.from({ length: Math.max(0, total) }, (_, i) => {
          const d = i < done
          const n = i === now
          return (
            <View
              key={i}
              style={{
                width: small ? 11 : 14, height: small ? 11 : 14, borderRadius: 7, borderWidth: 1.5,
                backgroundColor: d ? t.mintDeep : n ? t.ink : "transparent",
                borderColor: d ? t.mintDeep : n ? t.ink : open,
              }}
            />
          )
        })}
      </View>
    </View>
  )
}

// The rest's arc on the dial: the paper's rest colour (never yellow).
export const restArc = (mode: "light" | "dark") => (mode === "dark" ? "#8E82A0" : "#4A3F56")
