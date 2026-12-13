// What the athlete Home says (canvas "Athlete Plan Screen", boards Home1–Home8,
// Federico 2026-12-10): the words of the Today page, the day card's line and
// the parts of the time column, from the day plan (utils/dayPlan.ts). The
// second page, Upcoming Workouts, is utils/upcoming.ts. The components only
// lay them out. Words are in sentence case here; level 2 and the mono lines
// are shown in capitals.
// Pure: no React Native imports. Tested in scripts/progression-tests/dayHome.test.ts.

import { ADAPTATION_COLOR } from "@/utils/adaptations"
import {
  asPlace,
  clockLabel,
  GYM_NAME,
  placeLabel,
  relativeDay,
  weekdayShort,
  type DayItem,
  type PlanWorkout,
  type TodayView,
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
  | "cardio"         // a jump rope day with nothing else left to do (Upcoming Workouts board 7)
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

// A jump rope day: it's Today's name, with Start (the old cardio card is gone).
export function cardioTodayModel(minutes: number, place: string, next: DayItem | null): TodayModel {
  return {
    kind: "cardio",
    hero: "Jump rope",
    line2: `Today · ${place}`,
    note: null,
    start: { label: "Start jump rope", sub: `${minutes} min · ${place}` },
    next,
  }
}

// Jump rope on Today (Upcoming Workouts, 2026-12-12). Still to do today
// (`rope`): it's Today when nothing else is left (a rest day, or the workout
// done); else a row under "Also today" (gone once they said they can't).
// Done, on a day with nothing else planned: "Done".
export function todayWithCardio(
  model: TodayModel,
  rope: { minutes: number; place: string; status: "cant" | "short" | null } | null,
  ropeDone: boolean,
): { model: TodayModel; also: AlsoRow | null } {
  if (rope) {
    if (model.kind === "rest" || model.kind === "done") {
      return { model: cardioTodayModel(rope.minutes, rope.place, model.next), also: null }
    }
    if (rope.status === "cant") return { model, also: null }
    const line = `${rope.status === "short" ? "Short · " : ""}${rope.minutes} min · ${rope.place}`
    return { model, also: { key: "cardio", workout: null, name: "Jump rope", line } }
  }
  if (ropeDone && model.kind === "rest") {
    return { model: { kind: "done", hero: "Done", line2: "Jump rope · done", note: null, start: null, next: model.next }, also: null }
  }
  return { model, also: null }
}

// Jump rope on a day that isn't one of its days, when the plan allows it
// (not done, nothing yesterday, the week not full): an optional row, like
// the old cardio card's "Not a cardio day, but you can go".
export function optionalCardioRow(minutes: number, place: string): AlsoRow {
  return { key: "cardio", workout: null, name: "Jump rope", line: `Optional · ${minutes} min · ${place}` }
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

// "Also today": a split-off S&C part, then the day's other workouts (and
// jump rope, which has no workout row: `workout` null). A row with its day
// item opens that day's card, like a card on Upcoming workouts.
export interface AlsoRow {
  key: string
  workout: PlanWorkout | null
  name: string
  line: string
  item?: DayItem<PlanWorkout>
  cant?: boolean // they told their coach they can't: no Start
}

export function alsoRows(view: TodayView<PlanWorkout>, info: InfoOf): AlsoRow[] {
  const rows: AlsoRow[] = []
  const sc = view.state === "planned" ? view.main?.scPart : null
  if (sc) rows.push({ key: `sc:${sc.$id}`, workout: sc, name: sc.name, line: minutesLine(["S&C"], info(sc)) })
  for (const i of view.also) {
    if (!i.workout) continue
    rows.push({ key: i.key, workout: i.workout, name: itemName(i), line: minutesLine([i.homework ? "Homework" : null, itemWhere(i)], info(i.workout)), item: i })
  }
  return rows
}

// What the athlete told their coach about a row's workout today
// (users.dayStatus): "Can't go" (no Start), or the short version's minutes.
export function alsoWithStatus(row: AlsoRow, status: { kind: "cant" } | { kind: "short"; minutes: number } | null): AlsoRow {
  if (!status) return row
  if (status.kind === "cant") return { ...row, line: "Can't go · your coach knows", cant: true }
  return { ...row, line: `Short · ${status.minutes} min` }
}

function minutesLine(parts: (string | null)[], w: WorkoutInfo): string {
  return [...parts, w.minutes ? `${w.minutes} min` : null].filter(Boolean).join(" · ")
}

// My workouts' level 2 (restyle canvas, board My workouts): when and where
// the coach planned a workout, "Today · 8:00 AM · Trepa" / "Tomorrow · Home";
// null when it has no day.
export function plannedLine(w: PlanWorkout, today: string): string | null {
  if (!w.plannedDate || !/^\d{4}-\d{2}-\d{2}$/.test(w.plannedDate)) return null
  const day = relativeDay(w.plannedDate, today)
  if (w.plannedClassStart != null) return `${day} · ${clockLabel(w.plannedClassStart)} · ${GYM_NAME}`
  const place = placeLabel(asPlace(w.place))
  return place ? `${day} · ${place}` : day
}

// "3 blocks · 72 min" under a Start bar.
export function blocksLine(w: WorkoutInfo): string {
  return [plural(w.blocks, "block"), w.minutes ? `${w.minutes} min` : null].filter(Boolean).join(" · ")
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
