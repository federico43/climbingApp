// "I can't today" and "Short on time" (Federico 2026-12-10): what the athlete
// told their coach about a workout on one day, and the shorter version of the
// workout. Pure: no React Native imports. The server side (who gets pushed,
// how it's saved) is functions/aiProtocol/src/dayStatus.js; entries live in
// users.dayStatus as JSON text.

import { estimateBlockSeconds, type DurationHistory } from "@/utils/workoutSummary"

export type DayStatusKind = "cant" | "short"

export interface DayStatusEntry {
  day: string          // "YYYY-MM-DD", the athlete's local day
  ref: string          // the workout's row id
  status: DayStatusKind
  name?: string
  note?: string        // why (can't)
  minutes?: number     // time the athlete has (short)
  kept?: number        // blocks kept (short)
  total?: number       // blocks in the full workout (short)
  at?: string
}

export function parseDayStatus(raw: unknown): DayStatusEntry[] {
  if (typeof raw !== "string" || !raw) return []
  try {
    const list = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    return list.filter(
      (e) => e && typeof e.day === "string" && typeof e.ref === "string" && (e.status === "cant" || e.status === "short"),
    )
  } catch {
    return []
  }
}

export function dayStatusFor(entries: DayStatusEntry[], day: string, ref: string): DayStatusEntry | null {
  return entries.find((e) => e.day === day && e.ref === ref) ?? null
}

// ─── The short version ───────────────────────────────────────────────────────

// What the athlete can pick from; only the ones that cut something are offered.
export const SHORT_MINUTES = [20, 30, 45, 60]

export interface ShortVersion {
  blocks: any[]       // what's left, in the original order
  dropped: any[]
  minutes: number     // estimate of what's left
  fullMinutes: number
}

const isWarmup = (b: any) =>
  b.type === "constraint_warmup" || b.type === "route_exploration" || (b.type === "intervals" && b.kind === "warmup")

// Higher = goes first. 0 = never dropped: the warm-up and the first main block.
function dropRank(b: any, index: number, firstMain: number): number {
  if (b.taskIntro === true || b.isTask === true) return 80
  if (isWarmup(b)) return 0
  if (b.type === "strength_conditioning") return 100
  if (b.type === "free_session") return 90
  if (b.type === "intervals") return 85
  if (index === firstMain) return 0
  return 50 + index // later main blocks go before earlier ones
}

const minutesOf = (secs: number) => Math.max(1, Math.round(secs / 60))

// The workout cut to about `minutes`: drop blocks by rank until it fits or only
// the protected ones are left (the warm-up and the first main block).
export function shortVersion(blocks: any[], history: DurationHistory, minutes: number): ShortVersion {
  const secs = blocks.map((b) => estimateBlockSeconds(b, history))
  const firstMain = blocks.findIndex((b) => !isWarmup(b) && b.type !== "strength_conditioning" && b.type !== "free_session")
  const ranks = blocks.map((b, i) => dropRank(b, i, firstMain))
  const keep = blocks.map(() => true)
  let total = secs.reduce((a, b) => a + b, 0)
  const fullMinutes = minutesOf(total)
  while (total > minutes * 60) {
    let worst = -1
    for (let i = 0; i < blocks.length; i++) {
      if (keep[i] && ranks[i] > 0 && (worst === -1 || ranks[i] > ranks[worst])) worst = i
    }
    if (worst === -1) break
    keep[worst] = false
    total -= secs[worst]
  }
  return {
    blocks: blocks.filter((_, i) => keep[i]),
    dropped: blocks.filter((_, i) => !keep[i]),
    minutes: minutesOf(total),
    fullMinutes,
  }
}

// The choices that actually shorten this workout, each with its result.
export function shortOptions(blocks: any[], history: DurationHistory): { minutes: number; version: ShortVersion }[] {
  const out: { minutes: number; version: ShortVersion }[] = []
  let lastKept = -1
  for (const m of SHORT_MINUTES) {
    const version = shortVersion(blocks, history, m)
    if (version.dropped.length === 0) continue
    // Two choices that leave the same blocks are one choice.
    if (version.blocks.length === lastKept) continue
    lastKept = version.blocks.length
    out.push({ minutes: m, version })
  }
  return out
}
