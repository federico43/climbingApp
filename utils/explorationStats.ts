// "Route exploration · tops" card on the athlete's home: one bar per
// exploration session (tops = routes sent), split by colour or by wall.
// Pure: no React Native imports.

import { EXPLORATION_BLOCK_TYPE, routePoints, WALLS } from "@/utils/routeExploration"
import { colourIndex } from "@/utils/boulderColours"

export interface ExplorationSessionInput {
  $createdAt: string
  attempts: string
}

export interface ExplorationDay {
  day: string // local "YYYY-MM-DD"
  tops: number
  byColour: Record<string, number>
  byWall: Record<string, number>
  // Goes it took, summed per colour, over the routes sent.
  triesByColour: Record<string, { sent: number; goes: number }>
  // Colours tried (sent or not) that day.
  triedColours: string[]
  // Every route sent, easiest colour first, then by wall (one square each on the chart).
  sent: { colour: string; wall: string; tries: number }[]
  // The day's points (routePoints: colour points × the go it went on).
  points: number
}

const pad = (n: number) => String(n).padStart(2, "0")

function localDay(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Exploration sessions, oldest first (several saved the same day are merged),
// keeping the last `limit`.
export function explorationDays(sessions: ExplorationSessionInput[], limit = 6): ExplorationDay[] {
  const days = new Map<string, ExplorationDay>()
  for (const s of sessions) {
    let arr: any[] = []
    try { arr = JSON.parse(s.attempts || "[]") } catch { continue }
    if (!Array.isArray(arr)) continue
    const routes = arr.filter((a) => a?.type === EXPLORATION_BLOCK_TYPE && a.part !== 2)
    if (routes.length === 0) continue
    const first = routes.find((a) => typeof a.timestamp === "number")
    const day = first ? localDay(first.timestamp) : localDay(new Date(s.$createdAt).getTime())
    const d = days.get(day) ?? { day, tops: 0, byColour: {}, byWall: {}, triesByColour: {}, triedColours: [], sent: [], points: 0 }
    for (const r of routes) {
      const colour = String(r.level ?? "")
      if (colour && !d.triedColours.includes(colour)) d.triedColours.push(colour)
      if (!r.success) continue
      d.tops++
      d.byColour[colour] = (d.byColour[colour] ?? 0) + 1
      const wall = String(r.wall ?? "")
      d.byWall[wall] = (d.byWall[wall] ?? 0) + 1
      const t = d.triesByColour[colour] ?? { sent: 0, goes: 0 }
      t.sent++
      t.goes += Math.max(1, Number(r.tries) || 1)
      d.triesByColour[colour] = t
      const tries = Math.max(1, Number(r.tries) || 1)
      d.sent.push({ colour, wall, tries })
      d.points = Math.round((d.points + routePoints({ colour, tries, sent: true })) * 10) / 10
    }
    days.set(day, d)
  }
  const out = [...days.values()].sort((a, b) => a.day.localeCompare(b.day))
  const wallOrder = (w: string) => { const i = WALLS.findIndex((x) => x.key === w); return i < 0 ? WALLS.length : i }
  for (const d of out) {
    d.triedColours.sort((a, b) => colourIndex(a) - colourIndex(b))
    d.sent.sort((a, b) => colourIndex(a.colour) - colourIndex(b.colour) || wallOrder(a.wall) - wallOrder(b.wall))
  }
  return out.slice(-limit)
}

// Tops of the newest day against the one before it (null with a single day).
export function topsDelta(days: ExplorationDay[]): number | null {
  if (days.length < 2) return null
  return days[days.length - 1].tops - days[days.length - 2].tops
}

// Points of the newest day against the one before it (null with a single day).
export function pointsDelta(days: ExplorationDay[]): number | null {
  if (days.length < 2) return null
  return Math.round((days[days.length - 1].points - days[days.length - 2].points) * 10) / 10
}

// A bar's segments, bottom to top: colours easiest first, walls in WALLS order.
export function segmentsOf(d: ExplorationDay, by: "colour" | "wall"): { key: string; count: number }[] {
  if (by === "colour") {
    return Object.entries(d.byColour)
      .sort((a, b) => colourIndex(a[0]) - colourIndex(b[0]))
      .map(([key, count]) => ({ key, count }))
  }
  const order = (w: string) => { const i = WALLS.findIndex((x) => x.key === w); return i < 0 ? WALLS.length : i }
  return Object.entries(d.byWall)
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([key, count]) => ({ key, count }))
}

// "1.5" / "3": average goes per sent route.
export function avgTries(t: { sent: number; goes: number }): string {
  const v = Math.round((t.goes / t.sent) * 10) / 10
  return v % 1 === 0 ? String(v) : v.toFixed(1)
}
