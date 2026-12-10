// The coach puts a workout on a day (Federico, 2026-12-10): on one of the
// athlete's classes, or on their own on a date at a place (Home / Trepa).
// The data is the Home thread's (utils/dayPlan.ts): protocol.plannedDate,
// plannedClassStart, place. This file is the coach side's pure part: which
// days and classes the panel offers, what a pick means, and what it would
// replace. No React Native imports. Tests: scripts/progression-tests/assignWorkout.test.ts.

import { GYM_NAME, addDays, clockLabel, daysFrom, placeLabel, weekdayShort, mondayOfDate, type Place } from "@/utils/dayPlan"

// What gets saved on the workout. `place` is "gym" for a class too.
export interface Planned {
  plannedDate: string
  plannedClassStart: number | null
  place: Place
  // The class row (weekly calendar) it's for; null = on their own. The
  // workout follows the class when the coach or the athlete moves it.
  classId: string | null
}

// A class of the athlete's, on its date (the coach's weekly calendar).
export interface ClassSlot { id: string; date: string; start: number }

// A workout already on a day, for "Replace Workout 3?" and the day's tags.
export interface DatedWorkout {
  $id: string
  name: string
  plannedDate?: string | null
  plannedClassStart?: number | null
  place?: string | null
  classId?: string | null
}

// On this class: by its id when the workout has one, else by date + start.
const onClass = (w: DatedWorkout, c: ClassSlot) =>
  w.classId ? w.classId === c.id : w.plannedDate === c.date && w.plannedClassStart === c.start

export interface DayOption {
  date: string
  classes: { id: string; start: number; workout: DatedWorkout | null }[]
  own: DatedWorkout[]     // workouts on their own that day
}

// Seven days from `from`, each with the athlete's classes and what's on it.
export function dayOptions(from: string, days: number, classes: ClassSlot[], dated: DatedWorkout[]): DayOption[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i)
    const cls = classes
      .filter((c) => c.date === date)
      .sort((a, b) => a.start - b.start)
      .map((c) => ({ id: c.id, start: c.start, workout: dated.find((w) => onClass(w, c)) ?? null }))
    const own = dated.filter((w) => w.plannedDate === date && w.plannedClassStart == null && !w.classId)
    return { date, classes: cls, own }
  })
}

// A class workout, or one on their own (default place: Home).
// A class workout (with its class row) or one on their own (default place: Home).
export function plannedOf(date: string, cls: { id: string; start: number } | null, place: Place = "home"): Planned {
  return cls == null
    ? { plannedDate: date, plannedClassStart: null, place, classId: null }
    : { plannedDate: date, plannedClassStart: cls.start, place: "gym", classId: cls.id }
}

export function plannedFromRow(w: DatedWorkout): Planned | null {
  if (!w.plannedDate) return null
  if (w.plannedClassStart != null) {
    return { plannedDate: w.plannedDate, plannedClassStart: w.plannedClassStart, place: "gym", classId: w.classId ?? null }
  }
  return plannedOf(w.plannedDate, null, w.place === "gym" ? "gym" : "home")
}

// The workout a pick would push off its day: same class, or on their own the
// same date and place. `exceptId` = the workout being moved (not a conflict).
export function conflictOf(p: Planned, dated: DatedWorkout[], exceptId?: string): DatedWorkout | null {
  return dated.find((w) => {
    if (w.$id === exceptId || w.plannedDate !== p.plannedDate) return false
    if (p.plannedClassStart != null) {
      return p.classId && w.classId ? w.classId === p.classId : w.plannedClassStart === p.plannedClassStart
    }
    return w.plannedClassStart == null && (w.place === "gym" ? "gym" : "home") === p.place
  }) ?? null
}

// "Fri 11 Dec · 8:00 AM class at Trepa", "Sat 12 Dec · Home".
export function plannedLabel(p: Planned): string {
  const [, m, d] = p.plannedDate.split("-").map(Number)
  const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  const day = `${weekdayShort(p.plannedDate)} ${d} ${MONTH[m - 1]}`
  return p.plannedClassStart != null
    ? `${day} · ${clockLabel(p.plannedClassStart)} class at ${GYM_NAME}`
    : `${day} · ${placeLabel(p.place)}`
}

// Short: "Fri 11 · 8:00 AM class" / "Sat 12 · Home" (for a day button).
export function shortPlannedLabel(p: Planned): string {
  const d = Number(p.plannedDate.slice(8))
  const day = `${weekdayShort(p.plannedDate)} ${d}`
  return p.plannedClassStart != null ? `${day} · ${clockLabel(p.plannedClassStart)} class` : `${day} · ${placeLabel(p.place)}`
}

// Mondays (week keys on the server) a window of `days` from `from` touches.
export function weekStartsFor(from: string, days: number): string[] {
  const out: string[] = []
  for (let i = 0; i < days; i += 1) {
    const m = mondayOfDate(addDays(from, i))
    if (!out.includes(m)) out.push(m)
  }
  return out
}

// A class of a week row (day 0 = Monday) as a dated slot.
export function slotsOfWeek(weekStart: string, classes: { id: string; day: number; start: number; roster: string[] }[], athleteId: string): ClassSlot[] {
  return classes
    .filter((c) => c.roster.includes(athleteId))
    .map((c) => ({ id: c.id, date: addDays(weekStart, c.day), start: c.start }))
}

// The others signed up to the class (not the athlete), for "Also for the others".
export function othersOnClass(roster: string[], athleteId: string): string[] {
  return roster.filter((id) => id !== athleteId)
}

// Only today on is worth planning; a past day can't be picked.
export const canPlanOn = (date: string, today: string) => daysFrom(today, date) >= 0
