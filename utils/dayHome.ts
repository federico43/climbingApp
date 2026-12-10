// What the athlete Home says (canvas "Athlete Plan Screen", boards Home1–Home8,
// Federico 2026-12-10): the words of the Today and Coming up pages and the
// parts of the time column, from the day plan (utils/dayPlan.ts). The
// components only lay them out. Words are in sentence case here; level 2
// and the mono lines are shown in capitals.
// Pure: no React Native imports. Tested in scripts/progression-tests/dayHome.test.ts.

import { ADAPTATION_COLOR } from "@/utils/adaptations"
import {
  clockLabel,
  GYM_NAME,
  placeLabel,
  relativeDay,
  weekdayShort,
  type DayItem,
  type PlanWorkout,
  type TodayView,
  type WeekView,
} from "@/utils/dayPlan"
import type { ColumnPart } from "@/utils/timeColumn"
import type { WorkoutSummary } from "@/utils/workoutSummary"

// A class the coach hasn't put a workout on yet.
export const CLASS_NAME = "Class"

// What a workout holds, for the words that count it ("3 blocks", "20 min").
export interface WorkoutInfo {
  blocks: number
  minutes: number
}
export type InfoOf = (w: PlanWorkout) => WorkoutInfo

export const itemName = (i: DayItem) => i.workout?.name?.trim() || CLASS_NAME

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

// "8:00 AM · Trepa" for a class, "Home" / "Trepa" on their own time.
export function itemWhere(i: DayItem): string | null {
  if (i.atClass && i.start != null) return `${clockLabel(i.start)} · ${GYM_NAME}`
  return placeLabel(i.place)
}

// ─── Today ───────────────────────────────────────────────────────────────────

export type TodayKind =
  | "class"          // a class with its workout (Home1)
  | "workout"        // a workout on their own time (Home2)
  | "classNoWorkout" // a class the coach hasn't filled yet
  | "done"           // all of today's done
  | "rest"           // nothing planned (Home3)
  | "paused"         // the plan is paused and nothing's planned

export interface TodayModel {
  kind: TodayKind
  hero: string                 // level 1
  line2: string                // level 2, under it
  note: string | null          // a sentence under level 2 (an empty class, a pause)
  start: { label: string; sub: string } | null
  next: DayItem | null         // rest / done / paused: what comes next
}

export function todayModel(
  view: TodayView<PlanWorkout>,
  info: InfoOf,
  pause: { back: string; reason: string | null } | null = null,
): TodayModel {
  const { main, next } = view
  if (view.state === "planned" && main) {
    const name = itemName(main)
    if (!main.workout) {
      return {
        kind: "classNoWorkout",
        hero: name,
        line2: itemWhere(main) ?? GYM_NAME,
        note: "Your coach will add the workout for this class.",
        start: null,
        next,
      }
    }
    const { blocks, minutes } = info(main.workout)
    if (main.atClass && main.start != null) {
      const when = `${clockLabel(main.start)} · ${GYM_NAME}`
      return { kind: "class", hero: name, line2: when, note: null, start: { label: "Start class", sub: when }, next }
    }
    const place = placeLabel(main.place)
    const count = plural(blocks, "block")
    return {
      kind: "workout",
      hero: name,
      // The old rule (no dated workouts yet) doesn't know the day.
      line2: view.legacy ? "Your next workout" : place ? `Today · ${place}` : "Today",
      note: null,
      start: { label: "Start workout", sub: place ? `${count} · ${place}` : minutes ? `${count} · ${minutes} min` : count },
      next,
    }
  }
  if (view.state === "done" && main) {
    return { kind: "done", hero: "Done", line2: `${itemName(main)} · done`, note: null, start: null, next }
  }
  if (pause) {
    return { kind: "paused", hero: "Paused", line2: `Back on ${pause.back}`, note: pause.reason, start: null, next }
  }
  return { kind: "rest", hero: "Rest", line2: "Nothing planned today", note: null, start: null, next }
}

// The next thing, on the Rest page: "Tomorrow · From your coach · Trepa".
export function nextLine(i: DayItem, today: string): string {
  return [
    relativeDay(i.date, today),
    i.homework ? "Homework" : i.workout ? "From your coach" : null,
    itemWhere(i),
  ].filter(Boolean).join(" · ")
}

// The date block beside it: "10" over "Thu".
export function dateBlock(date: string): { day: string; weekday: string } {
  return { day: String(Number(date.slice(8, 10))), weekday: weekdayShort(date) }
}

// "Also today": a split-off S&C part, then the day's other workouts.
export interface AlsoRow {
  key: string
  workout: PlanWorkout
  name: string
  line: string
}

export function alsoRows(view: TodayView<PlanWorkout>, info: InfoOf): AlsoRow[] {
  const rows: AlsoRow[] = []
  const sc = view.state === "planned" ? view.main?.scPart : null
  if (sc) rows.push({ key: `sc:${sc.$id}`, workout: sc, name: sc.name, line: minutesLine(["S&C"], info(sc)) })
  for (const i of view.also) {
    if (!i.workout) continue
    rows.push({ key: i.key, workout: i.workout, name: itemName(i), line: minutesLine([i.homework ? "Homework" : null, itemWhere(i)], info(i.workout)) })
  }
  return rows
}

function minutesLine(parts: (string | null)[], w: WorkoutInfo): string {
  return [...parts, w.minutes ? `${w.minutes} min` : null].filter(Boolean).join(" · ")
}

// ─── Coming up ───────────────────────────────────────────────────────────────

export type RailRole = "today" | "next" | "later"

export interface RailRow {
  key: string
  date: string
  item: DayItem | null   // null = a day with nothing planned (a small dot)
  role: RailRole
  name: string
  line: string
  done: boolean
}

export interface ComingUpModel {
  head: string            // "This week · 1 of 3 done"
  when: string | null     // "In 2 days", above the name
  hero: string            // the next thing's name
  line2: string           // "8:00 AM · Trepa", "Home · 20 min"
  next: DayItem | null
  rows: RailRow[]         // today to Sunday
}

// "In 2 days · 8:00 AM" for a class, "In 4 days · Home · 20 min" otherwise.
function railLine(i: DayItem, today: string, info: InfoOf): string {
  const day = relativeDay(i.date, today)
  if (i.date === today && i.done) return "Today · Done"
  if (i.atClass && i.start != null) return i.date === today ? `Today · ${clockLabel(i.start)}` : `${day} · ${clockLabel(i.start)}`
  const place = placeLabel(i.place)
  if (i.date === today) return place ? `Today · ${place}` : "Today"
  const minutes = i.workout ? info(i.workout).minutes : 0
  return [day, place, minutes ? `${minutes} min` : null].filter(Boolean).join(" · ")
}

export function comingUpModel(week: WeekView<PlanWorkout>, today: string, info: InfoOf): ComingUpModel {
  const next = week.next
  const rows: RailRow[] = []
  for (const d of week.days) {
    if (!d.items.length) {
      rows.push({ key: `empty:${d.date}`, date: d.date, item: null, role: "later", name: "", line: "", done: false })
      continue
    }
    for (const i of d.items) {
      rows.push({
        key: i.key,
        date: d.date,
        item: i,
        role: d.date === today ? "today" : next && i.key === next.key ? "next" : "later",
        name: itemName(i),
        line: railLine(i, today, info),
        done: i.done,
      })
    }
  }
  const head = week.total ? `This week · ${week.done} of ${week.total} done` : "This week"
  if (!next) return { head, when: null, hero: "Rest", line2: "Nothing else planned yet", next: null, rows }
  const minutes = next.workout ? info(next.workout).minutes : 0
  const line2 = next.atClass && next.start != null
    ? `${clockLabel(next.start)} · ${GYM_NAME}`
    : [placeLabel(next.place), minutes ? `${minutes} min` : null].filter(Boolean).join(" · ") || relativeDay(next.date, today)
  return { head, when: relativeDay(next.date, today), hero: itemName(next), line2, next, rows }
}

// The day card (canvas Home5b): its thin line, "In 4 days · Home".
export function sheetLine(i: DayItem, today: string): string {
  const day = relativeDay(i.date, today)
  if (i.atClass && i.start != null) return `${day} · ${clockLabel(i.start)} · ${GYM_NAME}`
  const place = placeLabel(i.place)
  return place ? `${day} · ${place}` : day
}

// ─── The time column ─────────────────────────────────────────────────────────

// One part per phase (each main block its own, utils/workoutSummary.ts
// summarizeColumn). The first part (what comes now) says what's in it, the
// rest their minutes. A warm-up of constraints is called "Warm-up".
export function columnParts(summary: WorkoutSummary): ColumnPart[] {
  return summary.phases.map((p, i) => {
    const constraints = p.key === "warmup" && / constraints?$/.test(p.title)
    const title = constraints ? "Warm-up" : p.title
    const what = constraints ? p.title : p.detail
    return {
      title,
      detail: i === 0 && what ? what : `${p.minutes} min`,
      minutes: p.minutes,
      color: ADAPTATION_COLOR[p.adaptation] ?? ADAPTATION_COLOR.general,
    }
  })
}
