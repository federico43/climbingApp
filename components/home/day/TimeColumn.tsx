import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { BAR_GAP, columnBars, type ColumnPart } from "@/utils/timeColumn"
import { Text, View } from "react-native"

// The session as one column split by time (canvas Home1/Home2/Home5b,
// docs/design-system.md §6): a bar per part, as tall as its minutes, its
// name at the foot of the bar, what's in it on the right edge. The first
// part (what comes now) is dark and named in level 3 "now" (21, ink); the
// rest are light and named in level 3 "rest" (17, muted).

const BAR_W = 14

// `detailWidth`: the day card gives the details more room (each says what's in
// the part and its minutes).
export function TimeColumn({ parts, height, detailWidth = 150 }: { parts: ColumnPart[]; height: number; detailWidth?: number }) {
  const t = usePaper()
  const bars = columnBars(parts, height, t.mode === "dark")
  if (!bars.length) return null
  return (
    <View
      accessible
      accessibilityLabel={parts.map((p) => `${p.title}, ${p.minutes} minutes`).join(". ")}
      style={{ gap: BAR_GAP }}
    >
      {bars.map((b, i) => (
        <View key={i} style={{ height: b.height, flexDirection: "row" }}>
          <View style={{ width: BAR_W, marginLeft: 4, borderRadius: BAR_W / 2, backgroundColor: b.tone }} />
          <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, paddingLeft: 16 }}>
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                fontFamily: font.bold,
                fontSize: b.now ? 21 : 17,
                lineHeight: b.now ? 24 : 20,
                color: b.now ? t.ink : t.muted,
              }}
            >
              {b.title}
            </Text>
            {!!b.detail && (
              <Text
                numberOfLines={2}
                style={{
                  maxWidth: detailWidth, paddingBottom: 2, textAlign: "right",
                  fontFamily: font.mono, fontSize: 10, lineHeight: 13, letterSpacing: 1.2, textTransform: "uppercase", color: t.muted,
                }}
              >
                {b.detail}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  )
}
