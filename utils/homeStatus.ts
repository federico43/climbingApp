// The short rotating messages at the top of the athlete's home (Federico's
// mock-up 2026-12-05): when they last climbed, "you're training right now",
// a nudge after a few days off, and the coach's notes from Project bouldering
// (utils/projects.ts projectMessages, his design 2026-12-08). Also which card
// Home opens on under them (homeFocus). Pure: no React Native imports.
//
// Words wrapped in *asterisks* are highlighted (green marker).

// Who reads a sentence: the athlete about themselves ("You last climbed…"),
// or their coach about them ("Last climbed…", coach Stats tab).
export type Voice = "athlete" | "coach"

export interface StatusSession {
  $createdAt: string
  protocol: string        // JSON array of the session's blocks
  attempts: string        // JSON array of the session's attempts
  blockDurations?: string // JSON { blockIndex: seconds }
}

export interface StatusInput {
  today: string                       // local "YYYY-MM-DD"
  sessions: StatusSession[]           // any order
  workoutInProgress: boolean          // started, then minimized (left to do something else)
  workoutsDoneThisWeek?: number | null  // null = no plan
  workoutsPerWeek?: number
  // The coach's notes ("You often climb without noticing your body. *Step
  // back more often.*"): after the nudge, before "You last climbed…".
  coachNotes?: StatusMessage[]
}

// From this many days without climbing, the nudge leads the rotation.
export const NUDGE_AFTER_DAYS = 5

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

export const dayName = (dateStr: string) => DAY_NAMES[dayOfWeek(dateStr)]

function dayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

function dayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86400000)
}

export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from)
}

const pad = (n: number) => String(n).padStart(2, "0")
const localDay = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// The day a session was trained (local): its first attempt, else when it was saved.
export function sessionDay(s: StatusSession): string {
  try {
    const a = JSON.parse(s.attempts)
    const ts = Array.isArray(a) ? a.find((x) => typeof x?.timestamp === "number")?.timestamp : null
    if (ts) return localDay(ts)
  } catch {}
  return localDay(new Date(s.$createdAt).getTime())
}

// "1h 20m", "45m", "1h".
export function durationLabel(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60))
  if (min < 60) return `${min}m`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

export interface LastClimb {
  day: string
  seconds: number | null    // total time spent on the blocks, when recorded
  mostly: string | null     // the block that took the most time
}

// The newest session by training day, with how long it was and what it was mostly.
export function lastClimb(sessions: StatusSession[]): LastClimb | null {
  let best: { s: StatusSession; day: string } | null = null
  for (const s of sessions) {
    const day = sessionDay(s)
    if (!best || day > best.day || (day === best.day && s.$createdAt > best.s.$createdAt)) best = { s, day }
  }
  if (!best) return null
  let seconds: number | null = null
  let mostly: string | null = null
  try {
    const durations: Record<string, number> = JSON.parse(best.s.blockDurations ?? "{}")
    const blocks: any[] = JSON.parse(best.s.protocol || "[]")
    let top = 0
    let total = 0
    for (const [i, secs] of Object.entries(durations)) {
      if (typeof secs !== "number" || secs <= 0) continue
      total += secs
      const b = blocks[Number(i)]
      const name = (b?.blockName || "").trim()
      if (secs > top && name) { top = secs; mostly = name.toLowerCase() }
    }
    seconds = total >= 60 ? total : null
  } catch {}
  return { day: best.day, seconds, mostly }
}

export interface StatusMessage {
  key: string
  text: string // *highlighted* words
}

// "You last climbed *2 days ago*, on Monday. *1h 20m*, mostly *route
// exploration*." For the coach: "Last climbed *2 days ago*, on Monday. …"
function lastText(last: LastClimb, ago: number, voice: Voice): string {
  const detail = [last.seconds ? `*${durationLabel(last.seconds)}*` : null, last.mostly ? `mostly *${last.mostly}*` : null]
    .filter(Boolean).join(", ")
  const tail = detail ? ` ${detail[0].toUpperCase()}${detail.slice(1)}.` : ""
  if (voice === "coach") {
    return ago === 0 ? `Climbed *today*.${tail}`
      : ago === 1 ? `Last climbed *yesterday*.${tail}`
      : `Last climbed *${ago} days ago*, on ${dayName(last.day)}.${tail}`
  }
  return ago === 0 ? `You climbed *today*.${tail}`
    : ago === 1 ? `You last climbed *yesterday*.${tail}`
    : `You last climbed *${ago} days ago*, on ${dayName(last.day)}.${tail}`
}

// Just the "last climbed" sentence; null before the first session.
export function lastClimbLine(sessions: StatusSession[], today: string, voice: Voice = "athlete"): string | null {
  const last = lastClimb(sessions)
  return last ? lastText(last, Math.max(0, daysBetween(last.day, today)), voice) : null
}

export function buildStatusMessages(input: StatusInput): StatusMessage[] {
  if (input.workoutInProgress) {
    return [{ key: "training", text: "You're *training right now*. Your workout is still open, tap to go back to it." }]
  }
  const last = lastClimb(input.sessions)
  if (!last) {
    return [{ key: "first", text: "Your *first workout* is waiting. Start it from the next slide." }]
  }
  const ago = Math.max(0, daysBetween(last.day, input.today))
  const out: StatusMessage[] = [...(input.coachNotes ?? []), { key: "last", text: lastText(last, ago, "athlete") }]
  if (ago >= NUDGE_AFTER_DAYS) {
    out.unshift({ key: "nudge", text: `*${ago} days* without climbing. Your next session is waiting for you.` })
  }
  if (input.workoutsDoneThisWeek != null && input.workoutsPerWeek) {
    const done = input.workoutsDoneThisWeek
    out.push({
      key: "week",
      text: done >= input.workoutsPerWeek
        ? `All *${input.workoutsPerWeek} workouts* of the week done. Nice work.`
        : `*${done} of ${input.workoutsPerWeek}* workouts done this week.`,
    })
  }
  return out
}

// ─── Which card Home opens on ─────────────────────────────────────────────────

export type HomeFocus = "project" | "exploration"

const FOCUS_OF: Record<string, HomeFocus> = { project_bouldering: "project", route_exploration: "exploration" }

// Home shows Project bouldering or Route exploration, with a toggle; it opens
// on the one the last session had (Federico 2026-12-08). With both in one
// session, the one done last; with neither, the session before; null when no
// session had either.
export function homeFocus(sessions: StatusSession[]): HomeFocus | null {
  const newestFirst = sessions
    .map((s) => ({ s, day: sessionDay(s) }))
    .sort((a, b) => b.day.localeCompare(a.day) || b.s.$createdAt.localeCompare(a.s.$createdAt))
  for (const { s } of newestFirst) {
    let attempts: unknown
    try { attempts = JSON.parse(s.attempts || "[]") } catch { continue }
    if (!Array.isArray(attempts)) continue
    // Attempts are saved in the order they were logged.
    for (let i = attempts.length - 1; i >= 0; i--) {
      const focus = FOCUS_OF[attempts[i]?.type]
      if (focus) return focus
    }
  }
  return null
}

// Splits "a *b* c" into plain and highlighted parts.
export function highlightParts(text: string): { text: string; hl: boolean }[] {
  return text.split(/(\*[^*]+\*)/).filter(Boolean).map((p) =>
    p.startsWith("*") && p.endsWith("*") ? { text: p.slice(1, -1), hl: true } : { text: p, hl: false })
}
