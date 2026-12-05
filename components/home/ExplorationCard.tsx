import { Mono, usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import { BoulderLevelOptions, colourIndex, colourLabel } from "@/utils/boulderColours"
import { explorationDays, pointsDelta, type ExplorationDay } from "@/utils/explorationStats"
import { colourPoints, formatPoints, wallLabel, WALLS } from "@/utils/routeExploration"
import type { SessionRow } from "@/services/BoulderGraphService"
import { font, radius, space, type PaperTheme } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { useMemo } from "react"
import { Text, View } from "react-native"

// "Route exploration": one chart (Federico 2026-12-05, after the colour/wall
// toggle didn't read). One column per exploration session; each square is a
// route sent, filled with the route's colour and marked with its wall's
// initial. Tops on top of each column, points under the date.

const PER_ROW = 2
const SQUARE_GAP = 3
export const WALL_INITIAL: Record<string, string> = { placa1: "P1", placa2: "P2", desplome: "D", slab: "S" }

function colourOf(t: PaperTheme, colour: string): string {
  const hex = BoulderLevelOptions.find((o) => o.value === colour)?.color ?? t.label
  // A black route disappears on the dark paper.
  return colour === "black" && t.mode === "dark" ? "#8A8A92" : hex
}

// Dark or light text, whichever reads on the swatch.
function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return "#121014"
  const n = parseInt(m[1], 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#121014" : "#FFFFFF"
}

const shortDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number)
  return `${d} ${new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short" })}`
}

const ptsLabel = (n: number) => `${formatPoints(n)} pt${n === 1 ? "" : "s"}`

export function ExplorationCard({ sessions }: { sessions: SessionRow[] }) {
  const t = usePaper()
  const days = useMemo(() => explorationDays(sessions), [sessions])
  const delta = pointsDelta(days)

  return (
    <View style={{ backgroundColor: t.card, borderRadius: radius.card, borderWidth: 1, borderColor: t.cardBorder, padding: space.cardPad + 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Mono color={t.label}>Route exploration</Mono>
        {delta != null && delta !== 0 && (
          <View style={{ backgroundColor: hexAlpha(t.mint, t.mode === "dark" ? 0.25 : 0.45), borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Ionicons name={delta > 0 ? "caret-up" : "caret-down"} size={11} color={t.mintText} />
            <Mono color={t.mintText} size={11}>{`${ptsLabel(Math.abs(delta))} vs last time`}</Mono>
          </View>
        )}
      </View>

      {days.length === 0 ? (
        <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.textMuted, marginTop: 14, lineHeight: 21 }}>
          No route exploration yet. Your tops will show up here after your first one.
        </Text>
      ) : (
        <>
          <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.ink, marginTop: 8, lineHeight: 20 }}>
            Each square is a route you sent. The colour is the route, the letters are the wall.
          </Text>

          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10, marginTop: 18 }}>
            {days.map((d, i) => (
              <Column key={d.day} day={d} latest={i === days.length - 1} />
            ))}
          </View>

          <View style={{ height: 1, backgroundColor: t.hairline, marginTop: 14, marginBottom: 12 }} />
          <Legend days={days} />
        </>
      )}
    </View>
  )
}

function Column({ day, latest }: { day: ExplorationDay; latest: boolean }) {
  const t = usePaper()
  // Rows of squares, first (easiest) route at the bottom.
  const chunks: ExplorationDay["sent"][] = []
  for (let i = 0; i < day.sent.length; i += PER_ROW) chunks.push(day.sent.slice(i, i + PER_ROW))
  return (
    <View
      style={{ flex: 1, alignItems: "center" }}
      accessible
      accessibilityLabel={`${shortDay(day.day)}: ${day.tops} tops, ${ptsLabel(day.points)}`}
    >
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3, marginBottom: 4 }}>
        <Text style={{ fontFamily: font.title, fontSize: 17, color: t.ink }}>{day.tops}</Text>
        <Mono size={8.5} color={t.label}>{day.tops === 1 ? "top" : "tops"}</Mono>
      </View>
      <View style={{ alignSelf: "stretch", padding: 3, borderRadius: 10, borderWidth: 2, borderColor: latest ? t.ink : "transparent" }}>
        <View style={{ flexDirection: "column-reverse", gap: SQUARE_GAP }}>
          {chunks.length === 0 && <View style={{ height: 6, borderRadius: 3, backgroundColor: t.hairline }} />}
          {chunks.map((row, r) => (
            <View key={r} style={{ flexDirection: "row", gap: SQUARE_GAP }}>
              {Array.from({ length: PER_ROW }, (_, k) => {
                const s = row[k]
                if (!s) return <View key={k} style={{ flex: 1 }} />
                const bg = colourOf(t, s.colour)
                return (
                  <View key={k} style={{ flex: 1, aspectRatio: 1, borderRadius: 5, backgroundColor: bg, alignItems: "center", justifyContent: "center", borderWidth: s.colour === "black" || s.colour === "white" ? 1 : 0, borderColor: t.hairline }}>
                    <Text style={{ fontFamily: font.mono, fontSize: 9, color: inkOn(bg) }} numberOfLines={1}>
                      {WALL_INITIAL[s.wall] ?? ""}
                    </Text>
                  </View>
                )
              })}
            </View>
          ))}
        </View>
      </View>
      <Mono size={9.5} color={latest ? t.ink : t.label} style={{ marginTop: 6 }} numberOfLines={1}>{shortDay(day.day)}</Mono>
      <Text style={{ fontFamily: font.bold, fontSize: 12, color: latest ? t.mintText : t.textMuted, marginTop: 2 }} numberOfLines={1}>
        {ptsLabel(day.points)}
      </Text>
    </View>
  )
}

// Under the chart: each route colour in the columns with what one top of it
// is worth, then the wall letters.
function Legend({ days }: { days: ExplorationDay[] }) {
  const t = usePaper()
  const colours = [...new Set(days.flatMap((d) => d.sent.map((s) => s.colour)))].sort((a, b) => colourIndex(a) - colourIndex(b))
  const walls = WALLS.map((w) => w.key as string).filter((k) => days.some((d) => d.sent.some((s) => s.wall === k)))
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 8 }}>
        {colours.map((c) => (
          <View key={c} style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <View style={{ width: 16, height: 16, borderRadius: 5, backgroundColor: colourOf(t, c), borderWidth: 1.5, borderColor: t.ink }} />
            <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>{colourLabel(c)}</Text>
            <Mono size={11} style={{ textTransform: "none", letterSpacing: 0.3 }}>{ptsLabel(colourPoints(c))}</Mono>
          </View>
        ))}
      </View>
      {walls.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 6 }}>
          {walls.map((w) => (
            <View key={w} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Mono size={11} color={t.ink}>{WALL_INITIAL[w]}</Mono>
              <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted }}>{wallLabel(w)}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted, lineHeight: 18 }}>
        A top on the 2nd go keeps 90% of its points, on the 3rd go 80%.
      </Text>
    </View>
  )
}
