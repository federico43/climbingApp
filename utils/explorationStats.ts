// Route exploration stats (the coach's Stats tab, and the old Home card):
// the points of each exploration session, plus the last one's tops, hardest
// colour and walls, and what the athlete noticed after part 1 (the chips of
// the two questions). Pure: no React Native imports.

import { EXPLORATION_BLOCK_TYPE, routePoints, wallLabel, WALLS, WENT_WELL } from "@/utils/routeExploration"
import { BoulderLevelOptions, colourIndex, colourLabel } from "@/utils/boulderColours"
import type { Voice } from "@/utils/homeStatus"
import { FALL_REASONS } from "@/utils/progression/projectBouldering"

export interface ExplorationSessionInput {
  $createdAt: string
  attempts: string
}

export interface ExplorationRoute {
  colour: string
  wall: string
  tries: number
}

export interface ExplorationDay {
  day: string // local "YYYY-MM-DD"
  tops: number
  // Every route sent, easiest colour first, then by wall.
  sent: ExplorationRoute[]
  // Routes tried but not sent, same order.
  missed: ExplorationRoute[]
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
    const d = days.get(day) ?? { day, tops: 0, sent: [], missed: [], points: 0 }
    for (const r of routes) {
      const colour = String(r.level ?? "")
      const wall = String(r.wall ?? "")
      const tries = Math.max(1, Number(r.tries) || 1)
      if (!r.success) {
        if (colour) d.missed.push({ colour, wall, tries })
        continue
      }
      d.tops++
      d.sent.push({ colour, wall, tries })
      d.points = Math.round((d.points + routePoints({ colour, tries, sent: true })) * 10) / 10
    }
    days.set(day, d)
  }
  const out = [...days.values()].sort((a, b) => a.day.localeCompare(b.day))
  const wallOrder = (w: string) => { const i = WALLS.findIndex((x) => x.key === w); return i < 0 ? WALLS.length : i }
  const byColourThenWall = (a: ExplorationRoute, b: ExplorationRoute) => colourIndex(a.colour) - colourIndex(b.colour) || wallOrder(a.wall) - wallOrder(b.wall)
  for (const d of out) {
    d.sent.sort(byColourThenWall)
    d.missed.sort(byColourThenWall)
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

// ── The detail behind the card: colour pyramid and walls × colours ──

// The colours worth a row, easiest first: every colour on the gym's scale
// from the easiest one touched (sent or tried) to the hardest one touched.
export function colourRange(days: ExplorationDay[]): string[] {
  const idx = days.flatMap((d) => [...d.sent, ...d.missed]).map((r) => colourIndex(r.colour)).filter((i) => i >= 0)
  if (!idx.length) return []
  const lo = Math.min(...idx)
  const hi = Math.max(...idx)
  return BoulderLevelOptions.slice(lo, hi + 1).map((o) => o.value)
}

export interface PyramidRow {
  colour: string
  tops: number
  // Goes spent on routes of this colour that weren't sent.
  missedGoes: number
}

// Tops per colour over these sessions, hardest colour first (a climber's grade pyramid).
export function colourPyramid(days: ExplorationDay[]): PyramidRow[] {
  return colourRange(days)
    .map((colour) => ({
      colour,
      tops: days.reduce((n, d) => n + d.sent.filter((r) => r.colour === colour).length, 0),
      missedGoes: days.reduce((n, d) => n + d.missed.filter((r) => r.colour === colour).reduce((g, r) => g + r.tries, 0), 0),
    }))
    .reverse()
}

// The hardest route sent over these sessions (the latest one on a tie).
export function hardestEver(days: ExplorationDay[]): { colour: string; wall: string; day: string } | null {
  let best: { colour: string; wall: string; day: string } | null = null
  for (const d of days) {
    for (const r of d.sent) {
      if (!best || colourIndex(r.colour) >= colourIndex(best.colour)) best = { colour: r.colour, wall: r.wall, day: d.day }
    }
  }
  return best
}

// The colour above the hardest top and the goes spent on it so far
// (null with no tops, or when the hardest top is already the top colour).
export function nextColour(days: ExplorationDay[]): { colour: string; goes: number } | null {
  const best = hardestEver(days)
  if (!best) return null
  const next = BoulderLevelOptions[colourIndex(best.colour) + 1]
  if (!next) return null
  const goes = days.reduce((n, d) => n + d.missed.filter((r) => r.colour === next.value).reduce((g, r) => g + r.tries, 0), 0)
  return { colour: next.value, goes }
}

export interface WallRow {
  wall: string
  tops: number
  byColour: Record<string, number>
  hardest: string | null
}

// One row per wall (gym order, walls with no tops included): tops per colour and the hardest.
export function wallGrid(days: ExplorationDay[]): WallRow[] {
  return WALLS.map((w) => {
    const sent = days.flatMap((d) => d.sent.filter((r) => r.wall === w.key))
    const byColour: Record<string, number> = {}
    for (const r of sent) byColour[r.colour] = (byColour[r.colour] ?? 0) + 1
    const hardest = sent.reduce<string | null>((h, r) => (h == null || colourIndex(r.colour) > colourIndex(h) ? r.colour : h), null)
    return { wall: w.key, tops: sent.length, byColour, hardest }
  })
}

const joinOr = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`)

// One or two plain sentences under the walls grid: the wall with no tops yet
// (or the one where the athlete stays lowest), then where the hardest top is.
// Voice "coach" talks about the athlete ("where they stay lowest").
export function wallInsight(rows: WallRow[], voice: Voice = "athlete"): string {
  const coach = voice === "coach"
  const out: string[] = []
  const withTops = rows.filter((r) => r.hardest != null)
  if (!withTops.length) return ""
  const empty = rows.filter((r) => r.tops === 0).map((r) => wallLabel(r.wall))
  const lowest = Math.min(...withTops.map((r) => colourIndex(r.hardest)))
  const highest = Math.max(...withTops.map((r) => colourIndex(r.hardest)))
  if (empty.length) out.push(`No tops on ${joinOr(empty)} yet.`)
  else if (lowest < highest) {
    const low = withTops.filter((r) => colourIndex(r.hardest) === lowest)
    if (low.length === 1) out.push(`${wallLabel(low[0].wall)} is where ${coach ? "they" : "you"} stay lowest: up to ${colourLabel(low[0].hardest)}.`)
  }
  const top = withTops.filter((r) => colourIndex(r.hardest) === highest)
  if (top.length === 1 && withTops.length > 1) out.push(`${coach ? "Their" : "Your"} hardest top is on ${wallLabel(top[0].wall)}.`)
  return out.join(" ")
}

// ── What they noticed after part 1 (coach Stats, Federico 2026-12-12) ──

export interface ChipCount {
  key: string
  count: number // sessions it was picked in
}

export interface AnswerNote {
  text: string
  day: string // local "YYYY-MM-DD"
}

export interface ExplorationAnswers {
  // Explorations with the questions answered (saved when part 2 ends), the
  // newest `limit`; several the same day count as one.
  sessions: number
  // Each chip picked at least once, with how many of those sessions it came
  // up in: most picked first, the questions' own order on a tie.
  wrong: ChipCount[]
  well: ChipCount[]
  // How many of those sessions were asked "what went well" (sessions from
  // before that question weren't), and the first of them when it's fewer
  // than `sessions`.
  wellSessions: number
  wellSince: string | null
  // The latest "Anything else?" note of each question, if any.
  wrongNote: AnswerNote | null
  wellNote: AnswerNote | null
}

interface AnsweredDay {
  day: string
  wrong: Set<string>
  well: Set<string> | null // null: not asked
  wrongNote: { text: string; at: number } | null
  wellNote: { text: string; at: number } | null
}

function countChips(sets: Set<string>[], order: readonly { key: string }[]): ChipCount[] {
  const counts = new Map<string, number>()
  for (const set of sets) for (const k of set) counts.set(k, (counts.get(k) ?? 0) + 1)
  const rank = (k: string) => { const i = order.findIndex((o) => o.key === k); return i < 0 ? order.length : i }
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || rank(a.key) - rank(b.key))
}

const keysOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((k): k is string => typeof k === "string" && !!k) : [])

// The chips the athlete picked after part 1 over their last `limit`
// answered explorations: what went wrong and what went well, counted once
// per session, plus their latest notes.
export function explorationAnswers(sessions: ExplorationSessionInput[], limit = 5): ExplorationAnswers {
  const days = new Map<string, AnsweredDay>()
  for (const s of sessions) {
    let arr: any[] = []
    try { arr = JSON.parse(s.attempts || "[]") } catch { continue }
    if (!Array.isArray(arr)) continue
    const ex = arr.filter((a) => a?.type === EXPLORATION_BLOCK_TYPE)
    const answer = ex.find((a) => a.part === 2)
    if (!answer) continue
    const first = ex.find((a) => typeof a.timestamp === "number")
    const at = typeof answer.timestamp === "number" ? answer.timestamp : first ? first.timestamp : new Date(s.$createdAt).getTime()
    const day = localDay(first ? first.timestamp : new Date(s.$createdAt).getTime())
    const d = days.get(day) ?? { day, wrong: new Set<string>(), well: null, wrongNote: null, wellNote: null }
    for (const k of keysOf(answer.fallReasons)) d.wrong.add(k)
    if (Array.isArray(answer.wentWell)) {
      d.well = d.well ?? new Set<string>()
      for (const k of keysOf(answer.wentWell)) d.well.add(k)
    }
    const note = typeof answer.notes === "string" ? answer.notes.trim() : ""
    if (note && (!d.wrongNote || at >= d.wrongNote.at)) d.wrongNote = { text: note, at }
    const wellNote = typeof answer.wellNotes === "string" ? answer.wellNotes.trim() : ""
    if (wellNote && (!d.wellNote || at >= d.wellNote.at)) d.wellNote = { text: wellNote, at }
    days.set(day, d)
  }
  const recent = [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-limit)
  const asked = recent.filter((d) => d.well != null)
  const latest = (pick: (d: AnsweredDay) => { text: string } | null): AnswerNote | null => {
    for (let i = recent.length - 1; i >= 0; i--) {
      const n = pick(recent[i])
      if (n) return { text: n.text, day: recent[i].day }
    }
    return null
  }
  return {
    sessions: recent.length,
    wrong: countChips(recent.map((d) => d.wrong), FALL_REASONS),
    well: countChips(asked.map((d) => d.well as Set<string>), WENT_WELL),
    wellSessions: asked.length,
    wellSince: asked.length > 0 && asked.length < recent.length ? asked[0].day : null,
    wrongNote: latest((d) => d.wrongNote),
    wellNote: latest((d) => d.wellNote),
  }
}
