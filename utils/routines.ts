// Routines (docs/routines.md): homework that repeats — mobility every other
// day, a short conditioning session on their own. The coach gives it once
// (a row of the `routines` table); the athlete makes a deal with the app (three
// promises and a reminder time); then on every due day they do it, do the easy
// version, or tell their coach they can't. The coach sees in one list who did
// it (app/(tabs)/(buttonTabs)/routines.tsx).
//
// Whether a day was done comes from the athlete's sessions, never from a
// second write: a workout started from the routine saves its session with
// protocolId = the routine's $id (the easy version: its easyId), the same
// link homework uses. Pure — no React, no Appwrite.

import { addDays, localDateStr } from "@/utils/planRotation"
import { sessionLocalDate, type ProgressSession } from "@/utils/planProgress"
import { weekStartOf } from "@/utils/coachRoster"
import { workoutMinutes } from "@/utils/builderSpine"

// ─── The row ──────────────────────────────────────────────────────────────────

export type RoutineEvery = "every_other_day" | "three_a_week" | "daily"
// mobility / conditioning: made by the app; workout: a library or athlete workout.
export type RoutineKind = "mobility" | "conditioning" | "workout"
export type CantReason = "no_time" | "sick" | "sore" | "travel" | "other"

export const EVERY_OPTIONS: RoutineEvery[] = ["every_other_day", "three_a_week", "daily"]
export const EVERY_LABEL: Record<RoutineEvery, string> = {
  every_other_day: "Every other day",
  three_a_week: "3 a week",
  daily: "Every day",
}
export const CANT_REASONS: CantReason[] = ["no_time", "sick", "sore", "travel", "other"]
export const CANT_REASON_LABEL: Record<CantReason, string> = {
  no_time: "No time",
  sick: "Sick",
  sore: "Sore or injured",
  travel: "Travelling",
  other: "Other",
}

// The athlete's side of the deal: when they made it and their reminder time.
export interface RoutineDeal {
  at: string     // ISO — the day it was made is the routine's day one
  remind: string // "HH:MM", local
}

// "I can't today", with why — shown to the coach on the board only (no push,
// Federico's call 2026-12-07). One per day.
export interface CantDay {
  day: string // "YYYY-MM-DD", local
  reason: CantReason
}

export interface RoutineRow {
  $id: string
  $createdAt: string
  $updatedAt?: string
  athleteId: string
  coachId?: string | null
  name: string
  kind?: string | null
  every?: string | null
  until?: string | null       // "YYYY-MM-DD", the last day; null = no end
  blocks?: string | null      // JSON: the full version's blocks
  easyBlocks?: string | null  // JSON: the easy version's blocks
  easyId?: string | null      // the easy version's session link (protocolId)
  deal?: string | null        // JSON RoutineDeal — written by the athlete
  cantDays?: string | null    // JSON CantDay[] — written by the athlete
  nudgedAt?: string | null    // ISO — the coach's last nudge (the function writes it)
}

// Columns sizes (scripts/routines/create-table.mjs).
export const NAME_MAX = 80
// Can't days older than this are dropped when a new one is added, so the
// JSON stays small (the board only looks 14 days back).
export const CANT_KEEP_DAYS = 90

export function everyOf(r: Pick<RoutineRow, "every">): RoutineEvery {
  return EVERY_OPTIONS.includes(r.every as RoutineEvery) ? (r.every as RoutineEvery) : "every_other_day"
}

export function kindOf(r: Pick<RoutineRow, "kind">): RoutineKind {
  return r.kind === "mobility" || r.kind === "conditioning" ? r.kind : "workout"
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try { return JSON.parse(raw) as T } catch { return fallback }
}

export function blocksOf(raw: string | null | undefined): any[] {
  const b = parseJson<unknown>(raw, [])
  return Array.isArray(b) ? b : []
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function dealOf(r: Pick<RoutineRow, "deal">): RoutineDeal | null {
  const d = parseJson<Partial<RoutineDeal> | null>(r.deal, null)
  if (!d || typeof d.at !== "string" || isNaN(new Date(d.at).getTime())) return null
  return { at: d.at, remind: typeof d.remind === "string" && TIME_RE.test(d.remind) ? d.remind : DEFAULT_REMIND }
}

export function cantDaysOf(r: Pick<RoutineRow, "cantDays">): CantDay[] {
  const list = parseJson<unknown>(r.cantDays, [])
  if (!Array.isArray(list)) return []
  return list.filter((c): c is CantDay =>
    !!c && typeof c.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.day) && CANT_REASONS.includes(c.reason))
}

// The list with today's "can't" (replacing one already there for that day),
// older ones dropped.
export function withCantDay(list: CantDay[], day: string, reason: CantReason): CantDay[] {
  const keepFrom = addDays(day, -CANT_KEEP_DAYS)
  return [...list.filter((c) => c.day !== day && c.day >= keepFrom), { day, reason }]
    .sort((a, b) => a.day.localeCompare(b.day))
}

// The list without that day's "can't" (the athlete changed their mind).
export function withoutCantDay(list: CantDay[], day: string): CantDay[] {
  return list.filter((c) => c.day !== day)
}

// Running = not past its last day.
export function isRunning(r: Pick<RoutineRow, "until">, today: string): boolean {
  return !r.until || r.until >= today
}

// ─── Reminder times ───────────────────────────────────────────────────────────

export const DEFAULT_REMIND = "18:00"
export const REMIND_OPTIONS = ["07:00", "12:00", "18:00", "20:00"]
// Evening nudge on a due day with nothing done yet — only when the reminder
// is early enough to leave a couple of hours in between.
export const EVENING_NUDGE = "20:30"
export const EVENING_NUDGE_LATEST_REMIND = "18:30"

// "6 PM", "7:30 AM".
export function timeLabel12(hhmm: string): string {
  const m = TIME_RE.exec(hhmm)
  if (!m) return hhmm
  const h = Number(m[1])
  const min = m[2]
  return `${h % 12 || 12}${min === "00" ? "" : `:${min}`} ${h < 12 ? "AM" : "PM"}`
}

// ─── What happened each day ───────────────────────────────────────────────────

// done = the routine; easy = its easy version; gym = a conditioning routine
// counted by another workout with S&C that day (accepted default 2026-12-07:
// a gym day with S&C counts as that day's conditioning).
export type DoneKind = "done" | "easy" | "gym"
const DONE_RANK: Record<DoneKind, number> = { done: 3, easy: 2, gym: 1 }

// A session with real S&C logged (not just mobility): an S&C attempt with a
// focus. Read from the attempts, which the coach's roster loads too (it
// skips the protocol JSON).
export function sessionHasStrength(s: Pick<ProgressSession, "attempts">): boolean {
  const attempts = parseJson<unknown>(s.attempts, [])
  if (!Array.isArray(attempts)) return false
  return attempts.some((a: any) => a?.type === "strength_conditioning" && !!a?.scData?.focus)
}

// Day → the best thing done that day.
export function doneDays(r: Pick<RoutineRow, "$id" | "easyId" | "kind">, sessions: ProgressSession[]): Map<string, DoneKind> {
  const out = new Map<string, DoneKind>()
  const conditioning = kindOf(r) === "conditioning"
  for (const s of sessions) {
    const kind: DoneKind | null = s.protocolId && s.protocolId === r.$id ? "done"
      : s.protocolId && r.easyId && s.protocolId === r.easyId ? "easy"
      : conditioning && sessionHasStrength(s) ? "gym"
      : null
    if (!kind) continue
    const day = sessionLocalDate(s)
    const prev = out.get(day)
    if (!prev || DONE_RANK[kind] > DONE_RANK[prev]) out.set(day, kind)
  }
  return out
}

// off    = before the deal (or before the routine existed), or after its end
// rest   = not due
// due    = today, due and nothing yet
// missed = was due, nothing done and nothing said
// cant   = was due, the athlete said they can't (moves it to the next day)
// paused = the coach paused the plan
export type DayStatus = DoneKind | "cant" | "missed" | "due" | "rest" | "paused" | "off"

export const isDoneStatus = (s: DayStatus): s is DoneKind => s === "done" || s === "easy" || s === "gym"

export interface RoutineDay {
  day: string
  status: DayStatus
}

export interface RoutineState {
  // From the day the routine was made (at most HISTORY_DAYS back) to today.
  days: RoutineDay[]
  dealDay: string | null
  // The next day it's due: today when it's due now; null with no deal or
  // once it has ended.
  nextDue: string | null
  today: RoutineDay | null
  // Missed due days in a row up to yesterday (today still counts as open).
  missedStreak: number
  lastDone: string | null
  ended: boolean
}

// How far back a routine's days are worked out.
export const HISTORY_DAYS = 120

// The rule for when it's due again (Federico's pick 2026-12-07: rolling).
// Every other day: due 2 days after the last one done; a missed day doesn't
// pile up, it just stays due until it's done. 3 a week: the same, but once 3
// are done in a week (Mon–Sun) the next is due on Monday. Every day: the
// next day. "Can't today" moves it to the next day.
function nextAfterDone(day: string, every: RoutineEvery, doneInWeek: number): string {
  const next = addDays(day, every === "daily" ? 1 : 2)
  if (every !== "three_a_week" || doneInWeek < 3) return next
  const monday = addDays(weekStartOf(day), 7)
  return next > monday ? next : monday
}

export interface StateOpts {
  // The plan is paused that day (the coach's pause): nothing is due.
  paused?: (day: string) => boolean
  // The first day the sessions passed in cover (the coach's roster reads 60
  // days): days before it aren't worked out.
  since?: string
}

export function routineState(
  r: RoutineRow,
  sessions: ProgressSession[],
  today: string,
  opts?: StateOpts,
): RoutineState {
  const every = everyOf(r)
  const deal = dealOf(r)
  const dealDay = deal ? localDateStr(new Date(deal.at)) : null
  const made = localDateStr(new Date(r.$createdAt))
  const start = dealDay && dealDay < made ? dealDay : made
  let floor = addDays(today, -HISTORY_DAYS)
  if (opts?.since && opts.since > floor) floor = opts.since
  const from = start < floor ? floor : start
  const end = r.until || null
  const done = doneDays(r, sessions)
  const cant = new Map(cantDaysOf(r).map((c) => [c.day, c.reason]))
  const paused = opts?.paused

  const days: RoutineDay[] = []
  // Due from the deal's day on; null = nothing due (no deal).
  let nextDue: string | null = dealDay && dealDay < from ? from : dealDay
  let lastDone: string | null = null
  const weekCount = new Map<string, number>()

  for (let d = from; d <= today; d = addDays(d, 1)) {
    const kind = done.get(d)
    const live = !!dealDay && d >= dealDay && (!end || d <= end)
    // A gym day only counts while the routine runs (before the deal it's
    // just a gym day).
    if (kind && (live || kind !== "gym")) {
      days.push({ day: d, status: kind })
      if (live) {
        lastDone = d
        const wk = weekStartOf(d)
        const n = (weekCount.get(wk) ?? 0) + 1
        weekCount.set(wk, n)
        nextDue = nextAfterDone(d, every, n)
      }
      continue
    }
    if (!live || !nextDue) {
      days.push({ day: d, status: "off" })
      continue
    }
    if (paused?.(d)) {
      days.push({ day: d, status: "paused" })
      if (nextDue <= d) nextDue = addDays(d, 1)
      continue
    }
    if (d < nextDue) {
      days.push({ day: d, status: "rest" })
      continue
    }
    if (cant.has(d)) {
      days.push({ day: d, status: "cant" })
      nextDue = addDays(d, 1)
    } else if (d === today) {
      days.push({ day: d, status: "due" })
    } else if (d === dealDay) {
      // Day one is never missed: the deal may have been made late at night.
      days.push({ day: d, status: "rest" })
      nextDue = addDays(d, 1)
    } else {
      days.push({ day: d, status: "missed" }) // still due tomorrow
    }
  }

  const ended = !!end && end < today
  let next: string | null = ended || !dealDay ? null : nextDue
  if (next && next < today) next = today
  if (next && end && next > end) next = null

  let missedStreak = 0
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].day === today) continue
    if (days[i].status !== "missed") break
    missedStreak++
  }

  return {
    days,
    dealDay,
    nextDue: next,
    today: days.find((x) => x.day === today) ?? null,
    missedStreak,
    lastDone,
    ended,
  }
}

// The last `n` days (today last), "off" where the routine didn't run.
export function lastDays(state: RoutineState, today: string, n: number): RoutineDay[] {
  const byDay = new Map(state.days.map((x) => [x.day, x.status]))
  const out: RoutineDay[] = []
  for (let i = n - 1; i >= 0; i--) {
    const day = addDays(today, -i)
    out.push({ day, status: byDay.get(day) ?? "off" })
  }
  return out
}

// "5 of 6 done" over those days (the canvas): done (any kind) of the times
// it was due — done, can't, missed. Rolling, a missed day stays due the next
// day, so a run of missed days is one session owed per interval (every
// other day: 3 days in a row = 2 sessions), not one per day. Today, still
// open, isn't counted.
export function tally(days: RoutineDay[], every: RoutineEvery = "every_other_day"): { done: number; due: number; missed: number; cant: number } {
  const interval = every === "daily" ? 1 : 2
  let done = 0, missed = 0, cant = 0, run = 0
  const endRun = () => { missed += Math.ceil(run / interval); run = 0 }
  for (const d of days) {
    if (d.status === "missed") { run++; continue }
    endRun()
    if (isDoneStatus(d.status)) done++
    else if (d.status === "cant") cant++
  }
  endRun()
  return { done, due: done + cant + missed, missed, cant }
}

// "Today", "Tomorrow", "Yesterday", "Thu" (within a week either way),
// "Thu 18" further off.
export function dayWord(day: string, today: string): string {
  if (day === today) return "Today"
  if (day === addDays(today, 1)) return "Tomorrow"
  if (day === addDays(today, -1)) return "Yesterday"
  const [y, m, d] = day.split("-").map(Number)
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return day <= addDays(today, 6) && day >= addDays(today, -6) ? wd : `${wd} ${d}`
}

// dayWord in the middle of a line: "since yesterday", "since Sat".
export function inlineDay(day: string, today: string): string {
  const w = dayWord(day, today)
  return w === "Today" || w === "Tomorrow" || w === "Yesterday" ? w.toLowerCase() : w
}

// "Jan 18" — the routine's last day.
export function monthDay(day: string): string {
  const [, m, d] = day.split("-").map(Number)
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${d}`
}

// ─── Minutes ──────────────────────────────────────────────────────────────────

// Estimated minutes of a version (from its blocks' settings).
export function versionMinutes(raw: string | null | undefined): number {
  const blocks = blocksOf(raw)
  return blocks.length ? workoutMinutes(blocks) : 0
}

// ─── The easy version ─────────────────────────────────────────────────────────

// The app makes it (accepted default 2026-12-07): about a third of the time.
// S&C: 1 round of the first 3 exercises. Intervals: a third of the series.
// Anything with a time limit: a third of it (3 min at least). Anything
// counted in attempts: a third of them. The coach can change it.
export const EASY_MAX_EXERCISES = 3

const third = (n: unknown, min = 1) => Math.max(min, Math.round((typeof n === "number" && n > 0 ? n : 0) / 3))

export function makeEasyBlocks(blocks: any[]): any[] {
  return blocks.map((b) => {
    if (!b || typeof b !== "object") return b
    const out: any = { ...b }
    if (b.type === "strength_conditioning") {
      out.rounds = 1
      if (Array.isArray(b.exercises) && b.exercises.length > EASY_MAX_EXERCISES) out.exercises = b.exercises.slice(0, EASY_MAX_EXERCISES)
      return out
    }
    if (b.type === "intervals" && typeof b.series === "number") out.series = third(b.series)
    if (typeof b.timeLimit === "number" && b.timeLimit > 0) out.timeLimit = third(b.timeLimit, 3)
    if (typeof b.targetAttempts === "number" && b.targetAttempts > 0) out.targetAttempts = third(b.targetAttempts)
    return out
  })
}

// "1 round · 3 exercises", "4 series", "10 min" — the easy version in a line.
export function easySummary(blocks: any[]): string {
  const parts: string[] = []
  for (const b of blocks) {
    if (!b || typeof b !== "object") continue
    if (b.type === "strength_conditioning") {
      const n = Array.isArray(b.exercises) ? b.exercises.length : 0
      parts.push(`${b.rounds ?? 1} round${(b.rounds ?? 1) === 1 ? "" : "s"} · ${n} exercise${n === 1 ? "" : "s"}`)
    } else if (b.type === "intervals" && typeof b.series === "number") {
      parts.push(`${b.series} series`)
    } else if (typeof b.timeLimit === "number") {
      parts.push(`${b.timeLimit} min`)
    }
  }
  return parts.join(" + ")
}

// ─── Reminders (this phone's local notifications) ─────────────────────────────

export interface RoutineReminder {
  routineId: string
  day: string
  kind: "remind" | "evening"
  at: Date
  title: string
  body: string
}

// How many days ahead reminders are set. If the athlete doesn't open the app,
// nothing gets done (a routine runs in the app), so every day from the next
// due one on is due: each gets one. Opening the app rebuilds them.
export const REMINDER_DAYS = 6

const atLocalTime = (day: string, hhmm: string): Date => {
  const [y, m, d] = day.split("-").map(Number)
  const [hh, mm] = hhmm.split(":").map(Number)
  return new Date(y, m - 1, d, hh, mm)
}

export function routineReminders(
  r: RoutineRow,
  state: RoutineState,
  now: Date,
  opts?: StateOpts,
): RoutineReminder[] {
  const deal = dealOf(r)
  if (!deal || !state.nextDue) return []
  const today = localDateStr(now)
  const full = versionMinutes(r.blocks)
  const easy = versionMinutes(r.easyBlocks)
  const name = r.name.trim() || "Your routine"
  const out: RoutineReminder[] = []
  const add = (x: Omit<RoutineReminder, "routineId">) => { if (x.at > now) out.push({ routineId: r.$id, ...x }) }
  for (let i = 0, d = state.nextDue; i < REMINDER_DAYS; i++, d = addDays(d, 1)) {
    if (r.until && d > r.until) break
    if (opts?.paused?.(d)) continue
    // Today, once it's done or they said they can't, nothing rings.
    if (d === today && state.today && state.today.status !== "due") continue
    add({
      day: d, kind: "remind", at: atLocalTime(d, deal.remind),
      title: `${name} today`,
      body: full && easy ? `${full} min, or the ${easy} min version. Tap to start.` : "Tap to start.",
    })
    if (deal.remind <= EVENING_NUDGE_LATEST_REMIND) {
      add({
        day: d, kind: "evening", at: atLocalTime(d, EVENING_NUDGE),
        title: `Still time for ${name.toLowerCase()}`,
        body: easy ? `Even the ${easy} min version counts.` : "Even a short one counts.",
      })
    }
  }
  return out
}

// ─── The coach's board ────────────────────────────────────────────────────────

// nudge = missed without a word (or never made the deal); cant = told the
// coach they can't, today or yesterday; track = everything else.
export type BoardGroup = "nudge" | "cant" | "track"

export const BOARD_DAYS = 14

export interface BoardItem {
  routine: RoutineRow
  athleteName: string
  group: BoardGroup
  line: string        // why it's in its group
  days: RoutineDay[]  // the last BOARD_DAYS, today last
  done: number
  due: number
  noDeal: boolean
  streak: number
  cantReason: CantReason | null
}

export function boardItem(
  r: RoutineRow,
  athleteName: string,
  sessions: ProgressSession[],
  today: string,
  opts?: StateOpts,
): BoardItem {
  const state = routineState(r, sessions, today, opts)
  const days = lastDays(state, today, BOARD_DAYS)
  const { done, due } = tally(days, everyOf(r))
  const base = { routine: r, athleteName, days, done, due, streak: state.missedStreak, noDeal: !state.dealDay, cantReason: null }
  const made = localDateStr(new Date(r.$createdAt))
  const yesterday = addDays(today, -1)

  if (!state.dealDay) {
    return made < today
      ? { ...base, group: "nudge", line: "Hasn't made the deal yet" }
      : { ...base, group: "track", line: "Sent today · no deal yet" }
  }

  // Told the coach they can't: today, or yesterday with nothing done since.
  const cant = new Map(cantDaysOf(r).map((c) => [c.day, c.reason]))
  const todayStatus = state.today?.status
  const cantDay = cant.has(today) ? today
    : cant.has(yesterday) && todayStatus !== undefined && !isDoneStatus(todayStatus) ? yesterday
    : null
  if (cantDay) {
    // "Sick since Sat": back to the first of the run of can't days.
    const reason = cant.get(cantDay)!
    let first = cantDay
    while (cant.get(addDays(first, -1)) === reason) first = addDays(first, -1)
    const when = first === today ? "today" : `since ${inlineDay(first, today)}`
    return { ...base, group: "cant", cantReason: reason, line: `${CANT_REASON_LABEL[reason]} ${when}` }
  }

  // Rolling: after a miss every day stays due, so a run of misses is one
  // session overdue since its first day.
  if (state.missedStreak > 0) {
    const firstMissed = addDays(today, -state.missedStreak)
    const line = state.missedStreak === 1
      ? "Missed yesterday, nothing said"
      : `Missed ${dayWord(firstMissed, today)}, nothing since`
    return { ...base, group: "nudge", line }
  }

  const line = todayStatus && isDoneStatus(todayStatus) ? (todayStatus === "easy" ? "Easy version today" : "Done today")
    : todayStatus === "due" ? "Due today"
    : state.nextDue ? `Next: ${inlineDay(state.nextDue, today)}`
    : "Ended"
  return { ...base, group: "track", line }
}

// Needs a nudge first (longest run of misses on top, no deal after), then
// can't, then on track; by name within a group.
export function sortBoard(items: BoardItem[]): BoardItem[] {
  const rank: Record<BoardGroup, number> = { nudge: 0, cant: 1, track: 2 }
  return [...items].sort((a, b) =>
    rank[a.group] - rank[b.group]
    || (a.group === "nudge" ? (b.streak - a.streak) || Number(a.noDeal) - Number(b.noDeal) : 0)
    || a.athleteName.localeCompare(b.athleteName)
    || a.routine.name.localeCompare(b.routine.name))
}

// ─── Ready messages ───────────────────────────────────────────────────────────

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name.trim()
}

// The coach's nudge, ready to send or edit.
export function nudgeMessage(item: Pick<BoardItem, "group" | "noDeal" | "athleteName" | "routine">): string {
  const who = firstName(item.athleteName)
  const what = item.routine.name.trim().toLowerCase() || "routine"
  const easy = versionMinutes(item.routine.easyBlocks)
  if (item.noDeal) return `Hey ${who}, I sent you a ${what} routine. Open the app and make the deal, it takes a minute.`
  if (item.group === "cant") return `Thanks for telling me, ${who}. Take care, and pick your ${what} up again when you can.`
  return easy
    ? `Hey ${who}, your ${what} is waiting. Even the ${easy} min version counts.`
    : `Hey ${who}, your ${what} is waiting. Even a short one counts.`
}

export const NUDGE_MAX = 200
