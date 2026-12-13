import { IconButton, Mono, PaperBackground, usePaper } from "@/components/paper"
import { BoulderLevelOptions, colourLabel } from "@/utils/boulderColours"
import { colourPyramid, colourRange, hardestEver, nextColour, wallGrid, wallInsight, type ExplorationDay } from "@/utils/explorationStats"
import type { Voice } from "@/utils/homeStatus"
import { wallLabel } from "@/utils/routeExploration"
import { font, radius, space, type PaperTheme } from "@/theme/paper/tokens"
import { Modal, ScrollView, Text, View, type ViewStyle } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

// Opened from the Route exploration card ("See colours and walls"). Two cards,
// one question each (options C and D of the board Federico saw on 2026-12-05):
// what level do I send (colour pyramid) and where am I weaker (walls × colours).
// A colour here only ever means a route colour. The coach opens it from the
// athlete's Stats tab (voice "coach": "Their colour pyramid", "Where they send").

export function colourOf(t: PaperTheme, colour: string): string {
  const hex = BoulderLevelOptions.find((o) => o.value === colour)?.color ?? t.label
  // A black route disappears on the dark paper.
  return colour === "black" && t.mode === "dark" ? "#8A8A92" : hex
}

const inkOn = (colour: string) => BoulderLevelOptions.find((o) => o.value === colour)?.on ?? "#121014"

export const shortDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number)
  return `${d} ${new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short" })}`
}

const cardStyle = (t: PaperTheme): ViewStyle => ({
  backgroundColor: t.card,
  borderRadius: radius.card,
  borderWidth: 1,
  borderColor: t.cardBorder,
  padding: space.cardPad + 2,
})

export function ExplorationDetail({ days, visible, onClose, voice = "athlete" }: {
  days: ExplorationDay[]
  visible: boolean
  onClose: () => void
  voice?: Voice
}) {
  const t = usePaper()
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      {/* React Native's Modal sits outside the app's SafeAreaProvider: give it
          its own, or the insets read as zero and the header slides under the
          iOS status bar / notch. */}
      <SafeAreaProvider>
        <PaperBackground>
          <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: space.gutter, paddingTop: 8, paddingBottom: 14 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Mono color={t.label}>{`Route exploration · last ${days.length} session${days.length === 1 ? "" : "s"}`}</Mono>
                <Text style={{ fontFamily: font.title, fontSize: 30, color: t.ink }}>Colours and walls</Text>
              </View>
              <IconButton icon="close" label="Close" onPress={onClose} />
            </View>
            <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 32, gap: space.cardGap }}>
              <PyramidCard days={days} voice={voice} />
              <WallsCard days={days} voice={voice} />
            </ScrollView>
          </SafeAreaView>
        </PaperBackground>
      </SafeAreaProvider>
    </Modal>
  )
}

function CardHead({ title, sub }: { title: string; sub: string }) {
  const t = usePaper()
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontFamily: font.bold, fontSize: 20, color: t.ink }}>{title}</Text>
      <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted, lineHeight: 19 }}>{sub}</Text>
    </View>
  )
}

// C · Tops per colour over these sessions, hardest colour on top. A colour
// that was tried but never sent gets a dashed outline.
function PyramidCard({ days, voice }: { days: ExplorationDay[]; voice: Voice }) {
  const t = usePaper()
  const rows = colourPyramid(days)
  const max = Math.max(1, ...rows.map((r) => r.tops))
  const best = hardestEver(days)
  const next = nextColour(days)
  return (
    <View style={cardStyle(t)}>
      <CardHead title={voice === "coach" ? "Their colour pyramid" : "Your colour pyramid"} sub="Tops per colour, hardest on top." />
      <View style={{ gap: 8, marginTop: 14 }}>
        {rows.map((r) => (
          <View
            key={r.colour}
            accessible
            accessibilityLabel={`${colourLabel(r.colour)}: ${r.tops} top${r.tops === 1 ? "" : "s"}${r.tops === 0 && r.missedGoes > 0 ? ", tried" : ""}`}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 32 }}
          >
            <Text style={{ width: 62, fontFamily: font.bold, fontSize: 15, color: t.ink }}>{colourLabel(r.colour)}</Text>
            <View style={{ flex: 1, alignItems: "center" }}>
              {r.tops > 0 ? (
                <View style={{ width: `${Math.max(12, (r.tops / max) * 100)}%`, height: 28, borderRadius: 6, backgroundColor: colourOf(t, r.colour) }} />
              ) : (
                <View style={{ width: 36, height: 28, borderRadius: 6, borderWidth: 1.5, borderStyle: "dashed", borderColor: t.ghostBorder }} />
              )}
            </View>
            <View style={{ width: 62, alignItems: "flex-end" }}>
              {r.tops > 0 ? (
                <Text style={{ fontFamily: font.title, fontSize: 22, color: t.ink }}>{r.tops}</Text>
              ) : (
                <Mono size={9.5} color={t.label}>{r.missedGoes > 0 ? "0 · tried" : "0"}</Mono>
              )}
            </View>
          </View>
        ))}
      </View>
      {(best || next) && (
        <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline, gap: 6 }}>
          {best && (
            <Text style={{ fontFamily: font.body, fontSize: 15, color: t.ink, lineHeight: 21 }}>
              <Text style={{ fontFamily: font.bold }}>Hardest top: </Text>
              {`${colourLabel(best.colour)}${best.wall ? `, on ${wallLabel(best.wall)}` : ""} (${shortDay(best.day)})`}
            </Text>
          )}
          {next && (
            <Text style={{ fontFamily: font.body, fontSize: 15, color: t.ink, lineHeight: 21 }}>
              <Text style={{ fontFamily: font.bold }}>Next colour: </Text>
              {`${colourLabel(next.colour)}, ${next.goes > 0 ? "tried, not sent yet" : "not tried yet"}`}
            </Text>
          )}
        </View>
      )}
    </View>
  )
}

// D · One row per wall, one column per colour, the tops in each cell, and the
// hardest colour per wall on the right.
function WallsCard({ days, voice }: { days: ExplorationDay[]; voice: Voice }) {
  const t = usePaper()
  const rows = wallGrid(days)
  const cols = colourRange(days)
  const insight = wallInsight(rows, voice)
  const dot = cols.length > 5 ? 24 : 28
  return (
    <View style={cardStyle(t)}>
      <CardHead title={voice === "coach" ? "Where they send" : "Where you send"} sub="Tops on each wall, by route colour." />
      <View style={{ flexDirection: "row", alignItems: "flex-end", marginTop: 16, marginBottom: 6 }}>
        <View style={{ width: 76 }} />
        {cols.map((c) => (
          <View key={c} style={{ flex: 1, alignItems: "center", gap: 4 }}>
            <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: colourOf(t, c), borderWidth: 1.5, borderColor: t.ink }} />
            <Mono size={7.5} color={t.label} numberOfLines={1} style={{ letterSpacing: 0.3 }}>{colourLabel(c)}</Mono>
          </View>
        ))}
        <Mono size={8.5} color={t.label} style={{ width: 60, textAlign: "right" }}>Hardest</Mono>
      </View>
      {rows.map((r) => (
        <View
          key={r.wall}
          accessible
          accessibilityLabel={`${wallLabel(r.wall)}: ${r.tops ? cols.filter((c) => r.byColour[c]).map((c) => `${colourLabel(c)} ${r.byColour[c]}`).join(", ") : "no tops"}${r.hardest ? `. Hardest ${colourLabel(r.hardest)}` : ""}`}
          style={{ flexDirection: "row", alignItems: "center", minHeight: 42 }}
        >
          <Text style={{ width: 76, fontFamily: font.bold, fontSize: 15, color: t.ink }} numberOfLines={1}>{wallLabel(r.wall)}</Text>
          {cols.map((c) => {
            const n = r.byColour[c] ?? 0
            return (
              <View key={c} style={{ flex: 1, alignItems: "center" }}>
                {n > 0 ? (
                  <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: colourOf(t, c), alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontFamily: font.bold, fontSize: 13, color: inkOn(c) }}>{n}</Text>
                  </View>
                ) : (
                  <View style={{ width: dot, height: dot, borderRadius: dot / 2, borderWidth: 1.5, borderColor: t.hairline }} />
                )}
              </View>
            )
          })}
          <Text style={{ width: 60, textAlign: "right", fontFamily: font.bold, fontSize: 14, color: t.ink }} numberOfLines={1}>
            {r.hardest ? colourLabel(r.hardest) : "–"}
          </Text>
        </View>
      ))}
      {insight ? (
        <View style={{ marginTop: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline }}>
          <Text style={{ fontFamily: font.body, fontSize: 15, color: t.ink, lineHeight: 21 }}>{insight}</Text>
        </View>
      ) : null}
    </View>
  )
}
