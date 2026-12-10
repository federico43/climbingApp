// The athlete's days (Federico, 2026-12-10): Home shows what is planned for
// TODAY, and Coming up shows the rest of the week. A workout is planned on a
// day in one of two ways:
//   - for one of the athlete's classes: protocol.plannedDate + plannedClassStart
//     (the class start, in hours: 8, 9.5, 18.5). It follows the class when the
//     athlete moves it to another time that week.
//   - on their own: plannedDate + place ("gym" or "home"), no class start.
// A homework with a picked day (scheduledFor) is a workout of their own too.
// Any other day is a rest day. A planned workout whose day has gone by
// without a session simply leaves Home (the server tells the coach: see
// functions/aiProtocol/src/missedWorkouts.js).
//
// Until the coach plans a workout on a date for the athlete, Home keeps the
// old rule (the coach's pick for Home, else the newest workout), so nobody
// lands on REST the day this ships (Federico's yes, 2026-12-10).
//
// Pure: no React Native imports. Tested in scripts/progression-tests/dayPlan.test.ts.

import { athleteWeek, type ClassChange, type ExtraClass, type GymClass } from "@/utils/classSchedule"

export type Place = "gym" | "home"

// The gym the classes are at, as the canvas shows it ("8:00 AM · TREPA").
export const GYM_NAME = "Trepa"

export const PLACES: Place[] = ["gym", "home"]

export function asPlace(v: unknown): Place | null {
  return v === "gym" || v === "home" ? v : null
}

export function placeLabel(p: Place | null | undefined): string | null {
  return p === "home" ? "Home" : p === "gym" ? GYM_NAME : null
}

// The protocol fields this file reads (a ProtocolRow has them all).
export interface PlanWorkout {
  $id: string
  $createdAt: string
  name: string
  source?: string | null
  planId?: string | null
  planIndex?: number | null
  planPart?: "sc" | "homework" | null
  plannedDate?: string | null
  plannedClassStart?: number | null
  place?: string | null
  // The class row it's for (coach's "Add to a class"). When set, it's matched
  // by this, so it follows the class however it moves; else by date + start.
  classId?: string | null
  scheduledFor?: string | null
  homeworkStatus?: string | null
}

// One of the athlete's classes, on its date.
export interface AthleteClass {
  id: string
  date: string        // "YYYY-MM-DD"
  start: number       // hours from midnight
  pending: boolean    // a move or an extra class the coach hasn't answered yet
  // The class it replaces when the athlete moved it (its date and start), so
  // a workout planned for the old time follows it.
  from?: { id?: string; date: string; start: number }
}

export interface DayItem<W extends PlanWorkout = PlanWorkout> {
  key: string
  date: string          // "YYYY-MM-DD"
  start: number | null  // the class start; null = on their own
  atClass: boolean
  place: Place | null
  workout: W | null     // null = a class with no workout yet
  scPart: W | null      // the plan workout's S&C, split off ("Also today")
  homework: boolean
  done: boolean
}

// ─── Dates ─────────────────────────────────────────────────────────────────

function dayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86400000)
}

export function addDays(dateStr: string, days: number): string {
  return new Date((dayNumber(dateStr) + days) * 86400000).toISOString().slice(0, 10)
}

export const daysFrom = (from: string, to: string) => dayNumber(to) - dayNumber(from)

// 0 = Monday … 6 = Sunday.
export function weekdayOfDate(dateStr: string): number {
  return (new Date(dayNumber(dateStr) * 86400000).getUTCDay() + 6) % 7
}

export const mondayOfDate = (dateStr: string) => addDays(dateStr, -weekdayOfDate(dateStr))
export const sundayOfDate = (dateStr: string) => addDays(mondayOfDate(dateStr), 6)

export const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)

// "8:00 AM", "6:30 PM".
export function clockLabel(h: number): string {
  const H = Math.floor(h)
  const M = Math.round((h - H) * 60)
  const h12 = H % 12 === 0 ? 12 : H % 12
  return `${h12}:${String(M).padStart(2, "0")} ${H < 12 ? "AM" : "PM"}`
}

const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

// "Today", "Tomorrow", "In 3 days", "Mon 15 Dec" (past a week), "Yesterday".
export function relativeDay(date: string, today: string): string {
  const n = daysFrom(today, date)
  if (n === 0) return "Today"
  if (n === 1) return "Tomorrow"
  if (n === -1) return "Yesterday"
  if (n > 1 && n < 7) return `In ${n} days`
  const [, m, d] = date.split("-").map(Number)
  return `${WEEKDAY[weekdayOfDate(date)]} ${d} ${MONTH[m - 1]}`
}

export const weekdayShort = (date: string) => WEEKDAY[weekdayOfDate(date)]

// ─── Classes ─────────────────────────────────────────────────────────────────

export interface WeekInput {
  weekStart: string
  classes: GymClass[]
  mine: string[]
  changes: Record<string, ClassChange>
  extra: ExtraClass | null
}

// The athlete's classes of one week, with their dates. Skipped ones are left out.
export function classesOfWeek(week: WeekInput): AthleteClass[] {
  if (!isDate(week.weekStart)) return []
  const byId = new Map(week.classes.map((c) => [c.id, c]))
  return athleteWeek(week.classes, week.mine, week.changes, week.extra)
    .filter((e) => e.state !== "skip")
    .map((e) => {
      const old = e.from ? byId.get(e.from) : undefined
      return {
        id: e.cls.id,
        date: addDays(week.weekStart, e.cls.day),
        start: e.cls.start,
        pending: e.state === "pending",
        ...(old && old.id !== e.cls.id ? { from: { id: old.id, date: addDays(week.weekStart, old.day), start: old.start } } : {}),
      }
    })
}

// ─── Workouts on days ──────────────────────────────────────────────────────────

// A workout the coach built for the athlete (not one they saved from the library).
export const isCoachWorkout = (w: PlanWorkout) => w.source !== "library"

// The coach has planned at least one workout on a date: Home follows the days.
export function followsDays(workouts: PlanWorkout[]): boolean {
  return workouts.some((w) => isCoachWorkout(w) && w.planPart !== "sc" && w.planPart !== "homework" && isDate(w.plannedDate))
}

const sameStart = (a: number | null | undefined, b: number | null | undefined) =>
  a != null && b != null && Math.abs(a - b) < 0.01

// The S&C split off the same plan workout (same plan slot), if any.
export function scPartOf<W extends PlanWorkout>(w: W, workouts: W[]): W | null {
  if (!w.planId) return null
  return workouts.find((t) => t.planPart === "sc" && t.planId === w.planId && t.planIndex === w.planIndex) ?? null
}

export interface DayItemsInput<W extends PlanWorkout> {
  workouts: W[]                  // the athlete's protocol rows (any order)
  classes: AthleteClass[]        // their classes (any weeks)
  doneIds: Set<string>           // protocol ids with a session
  localDay: (iso: string) => string // an ISO time → its local "YYYY-MM-DD"
}

// Everything planned, on its day, sorted by date and time (classes first on
// a day, then what they do on their own).
export function dayItems<W extends PlanWorkout>({ workouts, classes, doneIds, localDay }: DayItemsInput<W>): DayItem<W>[] {
  const coach = workouts.filter(isCoachWorkout)
  const items: DayItem<W>[] = []
  const used = new Set<string>()
  const item = (w: W | null, date: string, start: number | null, atClass: boolean, place: Place | null, homework = false, key?: string): DayItem<W> => ({
    key: key ?? `${w?.$id ?? "class"}@${date}`,
    date,
    start,
    atClass,
    place,
    workout: w,
    scPart: w && !homework ? scPartOf(w, workouts) : null,
    homework,
    done: !!w && doneIds.has(w.$id),
  })

  const planned = coach
    .filter((w) => w.planPart !== "sc" && w.planPart !== "homework" && isDate(w.plannedDate))
    // The newest first, so it's the class's workout when two point at one class.
    .sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))

  // Their classes, each with the workout planned for it (or for the time it replaced).
  for (const c of classes) {
    const forThis = planned.filter((w) => !used.has(w.$id) && (w.classId
      ? w.classId === c.id || (!!c.from?.id && w.classId === c.from.id)
      : w.plannedClassStart != null && (
        (w.plannedDate === c.date && sameStart(w.plannedClassStart, c.start)) ||
        (!!c.from && w.plannedDate === c.from.date && sameStart(w.plannedClassStart, c.from.start))
      )))
    forThis.forEach((w) => used.add(w.$id))
    const [first, ...more] = forThis
    items.push(item(first ?? null, c.date, c.start, true, "gym", false, `class:${c.id}@${c.date}`))
    for (const w of more) items.push(item(w, c.date, c.start, true, "gym"))
  }

  // Planned for a class that isn't on their week (not published yet, or
  // they left it): still on its day, at its time.
  for (const w of planned) {
    if (used.has(w.$id)) continue
    used.add(w.$id)
    const atClass = w.plannedClassStart != null
    items.push(item(w, w.plannedDate!, atClass ? w.plannedClassStart! : null, atClass, asPlace(w.place) ?? (atClass ? "gym" : null)))
  }

  // Homework with a picked day: a workout of their own.
  for (const w of coach) {
    if (w.planPart !== "homework" || !w.scheduledFor || w.homeworkStatus === "cant_attend") continue
    const date = localDay(w.scheduledFor)
    if (!isDate(date)) continue
    items.push(item(w, date, null, false, asPlace(w.place), true))
  }

  // Stable: on the same day and time, the class's own workout stays first.
  return items.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? 99) - (b.start ?? 99))
}

// ─── Today ───────────────────────────────────────────────────────────────────

export type TodayState =
  | "planned"  // something to do today: `main` (and `also`)
  | "done"     // everything planned today is done: `main` is the last of it
  | "rest"     // nothing planned today

export interface TodayView<W extends PlanWorkout> {
  state: TodayState
  main: DayItem<W> | null
  also: DayItem<W>[]          // more for today, not done yet
  next: DayItem<W> | null     // the first thing after today
  legacy: boolean             // the old rule picked `main` (no dated workouts yet)
}

// `legacy`: the workout the old rule picks (the coach's Home pick, else the
// newest one), passed only while the coach hasn't dated any workout. It sits
// on today's class, or stands alone, every day, as Home always showed it.
// `legacySc`: its S&C part, split off ("Also today").
export function todayView<W extends PlanWorkout>(items: DayItem<W>[], today: string, legacy: W | null = null, legacySc: W | null = null): TodayView<W> {
  const todays = items.filter((i) => i.date === today)
  const next = items.find((i) => i.date > today && (i.workout ? !i.done : true)) ?? null
  if (legacy) {
    const cls = todays.find((i) => i.atClass && !i.workout)
    const main: DayItem<W> = cls
      ? { ...cls, workout: legacy, scPart: legacySc, done: false }
      : { key: `legacy:${legacy.$id}`, date: today, start: null, atClass: false, place: asPlace(legacy.place), workout: legacy, scPart: legacySc, homework: false, done: false }
    const also = todays.filter((i) => i !== cls && i.workout && !i.done)
    return { state: "planned", main, also, next, legacy: true }
  }
  const open = todays.filter((i) => !i.done)
  if (open.length) return { state: "planned", main: open[0], also: open.slice(1), next, legacy: false }
  if (todays.length) return { state: "done", main: todays[todays.length - 1], also: [], next, legacy: false }
  return { state: "rest", main: null, also: [], next, legacy: false }
}

// ─── Coming up ─────────────────────────────────────────────────────────────────

export interface WeekView<W extends PlanWorkout> {
  days: { date: string; items: DayItem<W>[] }[]  // today to Sunday, one per day (empty = nothing planned)
  next: DayItem<W> | null                        // the first thing after today (this week or later)
  done: number                                   // planned workouts done this week (Monday on)
  total: number                                  // planned workouts this week
}

// This week from today: one entry per day so the empty days show as gaps.
// Done or past items stay out; today's done ones stay so today reads right.
export function weekView<W extends PlanWorkout>(items: DayItem<W>[], today: string): WeekView<W> {
  const monday = mondayOfDate(today)
  const sunday = addDays(monday, 6)
  const days: WeekView<W>["days"] = []
  for (let d = today; d <= sunday; d = addDays(d, 1)) {
    days.push({ date: d, items: items.filter((i) => i.date === d && (d === today || !i.done)) })
  }
  const thisWeek = items.filter((i) => i.workout && i.date >= monday && i.date <= sunday)
  return {
    days,
    next: items.find((i) => i.date > today && !i.done) ?? null,
    done: thisWeek.filter((i) => i.done).length,
    total: thisWeek.length,
  }
}

// ─── Missed ────────────────────────────────────────────────────────────────────

// A workout planned on a day that has gone by with no session for it. The
// server runs the same rule to tell the coach (missedWorkouts.js).
export const isMissed = (i: DayItem, today: string) => !!i.workout && !i.done && i.date < today
