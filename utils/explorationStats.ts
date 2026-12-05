// Route exploration card on the athlete's home: the points of each
// exploration session, plus the last one's tops, hardest colour and walls.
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
  // Every route sent, easiest colour first, then by wall.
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
    const d = days.get(day) ?? { day, tops: 0, sent: [], points: 0 }
    for (const r of routes) {
      if (!r.success) continue
      const colour = String(r.level ?? "")
      const wall = String(r.wall ?? "")
      const tries = Math.max(1, Number(r.tries) || 1)
      d.tops++
      d.sent.push({ colour, wall, tries })
      d.points = Math.round((d.points + routePoints({ colour, tries, sent: true })) * 10) / 10
    }
    days.set(day, d)
  }
  const out = [...days.values()].sort((a, b) => a.day.localeCompare(b.day))
  const wallOrder = (w: string) => { const i = WALLS.findIndex((x) => x.key === w); return i < 0 ? WALLS.length : i }
  for (const d of out) {
    d.sent.sort((a, b) => colourIndex(a.colour) - colourIndex(b.colour) || wallOrder(a.wall) - wallOrder(b.wall))
  }
  return out.slice(-limit)
}

// Points of the newest day against the one before it (null with a single day).
export function pointsDelta(days: ExplorationDay[]): number | null {
  if (days.length < 2) return null
  return Math.round((days[days.length - 1].points - days[days.length - 2].points) * 10) / 10
}

// The hardest colour topped that day (null when nothing was sent).
export function hardestTop(d: ExplorationDay): string | null {
  return d.sent.length ? d.sent[d.sent.length - 1].colour : null
}

// How many different walls the day's tops were on.
export function wallsTopped(d: ExplorationDay): number {
  return new Set(d.sent.map((r) => r.wall).filter(Boolean)).size
}
