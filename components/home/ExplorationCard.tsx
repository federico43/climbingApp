import { Mono, usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import { BoulderLevelOptions, colourIndex, colourLabel } from "@/utils/boulderColours"
import { explorationDays, pointsDelta, segmentsOf, type ExplorationDay } from "@/utils/explorationStats"
import { colourPoints, formatPoints, wallLabel, WALLS } from "@/utils/routeExploration"
import type { SessionRow } from "@/services/BoulderGraphService"
import { font, radius, space, type PaperTheme } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { useMemo, useState } from "react"
import { Pressable, Text, View } from "react-native"

// "Route exploration · tops": the stat that matters most, one bar per
// exploration session, split by colour or by wall (Federico's mock-up
// 2026-12-05). Colours are the gym's boulder colours; walls get the
// design system's mint, blue, violet and ink (no red or yellow chrome).

const BAR_MAX = 104
// Walls get shades of ink, never a colour: on this card a colour always
// means a route colour (Federico 2026-12-05). Each piece also carries the
// wall's initial.
const WALL_SHADE: Record<string, number> = { placa1: 1, placa2: 0.62, desplome: 0.36, slab: 0.16 }
const WALL_COLOUR = (t: PaperTheme): Record<string, string> =>
  Object.fromEntries(Object.entries(WALL_SHADE).map(([k, a]) => [k, hexAlpha(t.mode === "dark" ? "#F1ECE4" : "#121014", a)]))
export const WALL_INITIAL: Record<string, string> = { placa1: "P1", placa2: "P2", desplome: "D", slab: "S" }

function colourOf(t: PaperTheme, colour: string): string {
  const hex = BoulderLevelOptions.find((o) => o.value === colour)?.color ?? t.label
  // A black route disappears on the dark paper.
  return colour === "black" && t.mode === "dark" ? "#8A8A92" : hex
}

const ptsLabel = (n: number) => `${formatPoints(n)} pt${n === 1 ? "" : "s"}`

const shortDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number)
  return `${d} ${new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short" })}`
}

export function ExplorationCard({ sessions }: { sessions: SessionRow[] }) {
  const t = usePaper()
  const [by, setBy] = useState<"colour" | "wall">("colour")
  const days = useMemo(() => explorationDays(sessions), [sessions])
  const delta = pointsDelta(days)
  const peak = Math.max(1, ...days.map((d) => d.tops))
  const wallColours = WALL_COLOUR(t)
  const keyColour = (key: string) => (by === "colour" ? colourOf(t, key) : wallColours[key] ?? t.label)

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

      {days.length > 0 && (
        <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.ink, marginTop: 8, lineHeight: 20 }}>
          Routes you sent in each session
        </Text>
      )}

      {days.length === 0 ? (
        <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.textMuted, marginTop: 14, lineHeight: 21 }}>
          No route exploration yet. Your tops will show up here after your first one.
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: "row", borderWidth: 1.5, borderColor: t.ghostBorder, borderRadius: 999, padding: 4, marginTop: 14 }}>
            {(["colour", "wall"] as const).map((k) => {
              const on = by === k
              return (
                <Pressable key={k} onPress={() => setBy(k)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ flex: 1 }}>
                  <View style={{ height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: on ? (t.mode === "dark" ? t.mint : t.ink) : "transparent" }}>
                    <Text style={{ fontFamily: font.bold, fontSize: 15, color: on ? (t.mode === "dark" ? t.onMint : t.paper) : t.ink }}>
                      {k === "colour" ? "By colour" : "By wall"}
                    </Text>
                  </View>
                </Pressable>
              )
            })}
          </View>

          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10, marginTop: 18 }}>
            {days.map((d, i) => (
              <Bar key={d.day} day={d} by={by} peak={peak} latest={i === days.length - 1} colourFor={keyColour} />
            ))}
          </View>

          <View style={{ height: 1, backgroundColor: t.hairline, marginTop: 14, marginBottom: 12 }} />
          <Legend days={days} by={by} colourFor={keyColour} />
        </>
      )}
    </View>
  )
}

function Bar({ day, by, peak, latest, colourFor }: { day: ExplorationDay; by: "colour" | "wall"; peak: number; latest: boolean; colourFor: (key: string) => string }) {
  const t = usePaper()
  const segs = segmentsOf(day, by)
  const h = day.tops === 0 ? 6 : Math.max(18, Math.round((day.tops / peak) * BAR_MAX))
  return (
    <View style={{ flex: 1, alignItems: "center" }} accessible accessibilityLabel={`${shortDay(day.day)}: ${day.tops} tops, ${ptsLabel(day.points)}`}>
      <Text style={{ fontFamily: font.title, fontSize: 17, color: t.ink, marginBottom: 4 }}>{day.tops}</Text>
      <View style={[{ alignSelf: "stretch", padding: latest ? 3 : 0, borderRadius: 14, borderWidth: latest ? 2.5 : 0, borderColor: t.ink }]}>
        <View style={{ height: h, borderRadius: latest ? 9 : 11, overflow: "hidden", flexDirection: "column-reverse", backgroundColor: day.tops === 0 ? t.hairline : undefined }}>
          {segs.map((s) => {
            const pieceH = (h * s.count) / Math.max(day.tops, 1)
            const label = by === "wall" && pieceH >= 16 ? WALL_INITIAL[s.key] : null
            const darkPiece = by === "wall" && (WALL_SHADE[s.key] ?? 0) >= 0.5
            return (
              <View key={s.key} style={{ flex: s.count, backgroundColor: colourFor(s.key), borderTopWidth: 1.5, borderTopColor: t.mode === "dark" ? "rgba(0,0,0,0.5)" : "rgba(255,255,255,0.7)", alignItems: "center", justifyContent: "center" }}>
                {label && (
                  <Text style={{ fontFamily: font.mono, fontSize: 10, color: darkPiece ? t.paper : t.ink }}>{label}</Text>
                )}
              </View>
            )
          })}
        </View>
      </View>
      <Mono size={9.5} color={latest ? t.ink : t.label} style={{ marginTop: 6 }} numberOfLines={1}>{shortDay(day.day)}</Mono>
      <Text style={{ fontFamily: font.bold, fontSize: 12, color: latest ? t.mintText : t.textMuted, marginTop: 2 }} numberOfLines={1}>
        {ptsLabel(day.points)}
      </Text>
    </View>
  )
}

// Under the chart: every colour (or wall) that shows up in the bars, so each
// bar can be read. Per colour, what one top of it is worth ("Green 2 pts",
// Federico 2026-12-05: points, not tries); per wall, its tops over these sessions.
function Legend({ days, by, colourFor }: { days: ExplorationDay[]; by: "colour" | "wall"; colourFor: (key: string) => string }) {
  const t = usePaper()
  let items: { key: string; name: string; note: string }[]
  if (by === "colour") {
    items = [...new Set(days.flatMap((d) => Object.keys(d.byColour)))]
      .sort((a, b) => colourIndex(a) - colourIndex(b))
      .map((c) => ({ key: c, name: colourLabel(c), note: ptsLabel(colourPoints(c)) }))
  } else {
    const tops = new Map<string, number>()
    for (const d of days) for (const [w, n] of Object.entries(d.byWall)) tops.set(w, (tops.get(w) ?? 0) + n)
    items = [...WALLS.map((w) => w.key as string), ...[...tops.keys()].filter((k) => !WALLS.some((w) => w.key === k))]
      .filter((k) => tops.has(k))
      .map((k) => ({ key: k, name: WALL_INITIAL[k] ? `${WALL_INITIAL[k]} · ${wallLabel(k)}` : wallLabel(k), note: `${tops.get(k)} top${tops.get(k) === 1 ? "" : "s"}` }))
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 8 }}>
        {items.map((it) => (
          <View key={it.key} style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <View style={{ width: 16, height: 16, borderRadius: 5, backgroundColor: colourFor(it.key), borderWidth: 1.5, borderColor: t.ink }} />
            <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>{it.name}</Text>
            <Mono size={11} style={{ textTransform: "none", letterSpacing: 0.3 }}>{it.note}</Mono>
          </View>
        ))}
      </View>
      {by === "colour" && (
        <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted, lineHeight: 18 }}>
          A top on the 2nd go keeps 90% of its points, on the 3rd go 80%.
        </Text>
      )}
    </View>
  )
}
