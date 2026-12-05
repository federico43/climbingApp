import { ExplorationDetail, colourOf, shortDay } from "@/components/home/ExplorationDetail"
import { Mono, usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import { colourLabel } from "@/utils/boulderColours"
import { explorationDays, hardestTop, pointsDelta, wallsTopped, type ExplorationDay } from "@/utils/explorationStats"
import { formatPoints, WALLS } from "@/utils/routeExploration"
import type { SessionRow } from "@/services/BoulderGraphService"
import { font, radius, space } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { useMemo, useState } from "react"
import { Pressable, Text, View } from "react-native"

// Route exploration on the athlete's home. Federico picked option B of the
// options board on 2026-12-05 (https://claude.ai/artifact/VHqo2shdeQXxmVTRL7JCzo):
// one number (the last session's points) and how it moved, the points of each
// session as plain bars with the latest in mint, and three facts about the
// last session: tops, hardest colour, walls. One chart answers one question;
// a colour here only ever means a route colour. "See colours and walls" opens
// the colour pyramid and the walls grid (ExplorationDetail).

const BAR_MAX = 96

const ptsLabel = (n: number) => `${formatPoints(n)} pt${n === 1 ? "" : "s"}`

export function ExplorationCard({ sessions }: { sessions: SessionRow[] }) {
  const t = usePaper()
  const days = useMemo(() => explorationDays(sessions), [sessions])
  const last = days.length ? days[days.length - 1] : null
  const [open, setOpen] = useState(false)

  return (
    <View style={{ backgroundColor: t.card, borderRadius: radius.card, borderWidth: 1, borderColor: t.cardBorder, padding: space.cardPad + 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Mono color={t.label}>Route exploration</Mono>
        {last && <Mono color={t.label} numberOfLines={1}>{`Last session · ${shortDay(last.day)}`}</Mono>}
      </View>

      {!last ? (
        <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.textMuted, marginTop: 14, lineHeight: 21 }}>
          No route exploration yet. Your points will show up here after your first one.
        </Text>
      ) : (
        <>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 12 }}>
            <Text style={{ fontFamily: font.title, fontSize: 64, lineHeight: 68, letterSpacing: -1, color: t.ink }}>{formatPoints(last.points)}</Text>
            <Text style={{ fontFamily: font.bold, fontSize: 20, color: t.ink }}>{last.points === 1 ? "point" : "points"}</Text>
          </View>
          <DeltaChip delta={pointsDelta(days)} />
          {days.length > 1 && <PointsBars days={days} />}
          <Facts day={last} />
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            style={({ pressed }) => ({
              marginTop: 16,
              height: 44,
              paddingHorizontal: 14,
              borderRadius: radius.input,
              borderWidth: 1.5,
              borderColor: t.ghostBorder,
              backgroundColor: pressed ? t.inputFill : "transparent",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            })}
          >
            <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>See colours and walls</Text>
            <Ionicons name="chevron-forward" size={18} color={t.ink} />
          </Pressable>
          <ExplorationDetail days={days} visible={open} onClose={() => setOpen(false)} />
        </>
      )}
    </View>
  )
}

// Better: mint chip with a caret. Same or worse: a plain outlined chip (no red).
function DeltaChip({ delta }: { delta: number | null }) {
  const t = usePaper()
  if (delta == null) return null
  const up = delta > 0
  const text = delta === 0 ? "Same as last time" : `${ptsLabel(Math.abs(delta))} vs last time`
  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        marginTop: 8,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
        backgroundColor: up ? hexAlpha(t.mint, t.mode === "dark" ? 0.25 : 0.45) : "transparent",
        borderWidth: up ? 0 : 1,
        borderColor: t.ghostBorder,
      }}
    >
      {delta !== 0 && <Ionicons name={up ? "caret-up" : "caret-down"} size={11} color={up ? t.mintText : t.label} />}
      <Mono color={up ? t.mintText : t.label} size={10.5}>{text}</Mono>
    </View>
  )
}

// One plain bar per session, its points on top, the latest in mint.
function PointsBars({ days }: { days: ExplorationDay[] }) {
  const t = usePaper()
  const peak = Math.max(1, ...days.map((d) => d.points))
  const grey = hexAlpha(t.ink, t.mode === "dark" ? 0.22 : 0.16)
  return (
    <View style={{ marginTop: 18 }}>
      <Mono size={10} color={t.label}>Points per session</Mono>
      <View
        accessible
        accessibilityLabel={`Points per session: ${days.map((d) => `${shortDay(d.day)} ${formatPoints(d.points)}`).join(", ")}`}
        style={{ flexDirection: "row", alignItems: "flex-end", gap: 10, marginTop: 10, borderBottomWidth: 1, borderBottomColor: t.hairline }}
      >
        {days.map((d, i) => {
          const latest = i === days.length - 1
          const h = d.points > 0 ? Math.max(4, Math.round((d.points / peak) * BAR_MAX)) : 3
          return (
            <View key={d.day} style={{ flex: 1, alignItems: "center", gap: 4 }}>
              <Text style={{ fontFamily: latest ? font.bold : font.bodyBold, fontSize: latest ? 13 : 12, color: latest ? t.mintText : t.textMuted }}>
                {formatPoints(d.points)}
              </Text>
              <View style={{ width: "72%", maxWidth: 40, height: h, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: latest ? t.mint : grey }} />
            </View>
          )
        })}
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
        {days.map((d, i) => (
          <Mono key={d.day} size={9.5} color={i === days.length - 1 ? t.ink : t.label} numberOfLines={1} style={{ flex: 1, textAlign: "center", letterSpacing: 0.6 }}>
            {shortDay(d.day)}
          </Mono>
        ))}
      </View>
    </View>
  )
}

// The last session in three plain facts.
function Facts({ day }: { day: ExplorationDay }) {
  const t = usePaper()
  const hardest = hardestTop(day)
  const cell = (first: boolean) => ({ flex: 1, gap: 4, paddingLeft: first ? 0 : 12, borderLeftWidth: first ? 0 : 1, borderLeftColor: t.hairline })
  const big = { fontFamily: font.title, fontSize: 28, lineHeight: 32, color: t.ink }
  return (
    <View style={{ flexDirection: "row", marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline }}>
      <View style={cell(true)}>
        <Text style={big}>{day.tops}</Text>
        <Mono size={9.5} color={t.label}>{day.tops === 1 ? "Top" : "Tops"}</Mono>
      </View>
      <View style={cell(false)}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7, height: 32 }}>
          {hardest ? (
            <>
              <View style={{ width: 16, height: 16, borderRadius: 5, backgroundColor: colourOf(t, hardest), borderWidth: 1.5, borderColor: t.ink }} />
              <Text style={{ fontFamily: font.bold, fontSize: 18, color: t.ink }} numberOfLines={1}>{colourLabel(hardest)}</Text>
            </>
          ) : (
            <Text style={big}>–</Text>
          )}
        </View>
        <Mono size={9.5} color={t.label}>Hardest top</Mono>
      </View>
      <View style={cell(false)}>
        <Text style={big}>{`${wallsTopped(day)} of ${WALLS.length}`}</Text>
        <Mono size={9.5} color={t.label}>Walls</Mono>
      </View>
    </View>
  )
}
