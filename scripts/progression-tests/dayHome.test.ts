// Tests for the words on the athlete Home (utils/dayHome.ts), checked against
// the canvas boards Home1–Home6. Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/dayHome.test.ts

import assert from "node:assert/strict"
import {
  alsoRows, columnParts, comingUpModel, dateBlock, nextLine, sheetLine, todayModel, type InfoOf,
} from "@/utils/dayHome"
import { dayItems, todayView, weekView, type AthleteClass, type PlanWorkout } from "@/utils/dayPlan"
import { summarizeColumn } from "@/utils/workoutSummary"

type W = PlanWorkout
const row = ($id: string, extra: Partial<W> = {}): W => ({
  $id, $createdAt: "2026-12-01T12:00:00.000Z", name: $id, source: "coach", ...extra,
})
const localDay = (iso: string) => iso.slice(0, 10)
const items = (workouts: W[], classes: AthleteClass[] = [], done: string[] = []) =>
  dayItems({ workouts, classes, doneIds: new Set(done), localDay })
const INFO: Record<string, { blocks: number; minutes: number }> = {
  "Workout 12": { blocks: 3, minutes: 110 },
  "Jump rope": { blocks: 3, minutes: 20 },
  "Starter class": { blocks: 3, minutes: 90 },
  "S&C 12": { blocks: 1, minutes: 18 },
}
const info: InfoOf = (w) => INFO[w.name] ?? { blocks: 1, minutes: 0 }

const THU = "2026-12-10"
function cls(id: string, date: string, start: number): AthleteClass {
  return { id, date, start, pending: false }
}

// Home1: a class day.
{
  const ws = [row("Starter class", { plannedDate: THU, plannedClassStart: 8 })]
  const m = todayModel(todayView(items(ws, [cls("c1", THU, 8)]), THU), info)
  assert.equal(m.kind, "class")
  assert.equal(m.hero, "Starter class")
  assert.equal(m.line2, "8:00 AM · Trepa")
  assert.deepEqual(m.start, { label: "Start class", sub: "8:00 AM · Trepa" })
}

// Home2: a workout on their own time at the gym.
{
  const ws = [row("Workout 12", { plannedDate: THU, place: "gym" })]
  const m = todayModel(todayView(items(ws), THU), info)
  assert.equal(m.kind, "workout")
  assert.equal(m.line2, "Today · Trepa")
  assert.deepEqual(m.start, { label: "Start workout", sub: "3 blocks · Trepa" })
  // No place given: minutes instead.
  const bare = todayModel(todayView(items([row("Workout 12", { plannedDate: THU })]), THU), info)
  assert.equal(bare.line2, "Today")
  assert.equal(bare.start!.sub, "3 blocks · 110 min")
}

// The old rule (nothing dated yet): the newest workout, every day.
{
  const legacy = row("Workout 12")
  const m = todayModel(todayView(items([legacy]), THU, legacy), info)
  assert.equal(m.kind, "workout")
  assert.equal(m.line2, "Your next workout")
  // On a class day it sits on the class.
  const onClass = todayModel(todayView(items([legacy], [cls("c1", THU, 18.5)]), THU, legacy), info)
  assert.equal(onClass.kind, "class")
  assert.equal(onClass.line2, "6:30 PM · Trepa")
}

// A class with no workout yet: no Start.
{
  const m = todayModel(todayView(items([row("Other", { plannedDate: "2026-12-11" })], [cls("c1", THU, 8)]), THU), info)
  assert.equal(m.kind, "classNoWorkout")
  assert.equal(m.hero, "Class")
  assert.equal(m.start, null)
  assert.ok(m.note)
}

// Done, rest, paused; and the Rest page's next row (Home3).
{
  const ws = [row("Workout 12", { plannedDate: THU, place: "gym" }), row("Benchmark", { plannedDate: "2026-12-11", place: "gym" })]
  const done = todayModel(todayView(items(ws, [], ["Workout 12"]), THU), info)
  assert.equal(done.kind, "done")
  assert.equal(done.hero, "Done")
  assert.equal(done.line2, "Workout 12 · done")
  const rest = todayModel(todayView(items([ws[1]]), THU), info)
  assert.equal(rest.kind, "rest")
  assert.equal(rest.hero, "Rest")
  assert.equal(rest.line2, "Nothing planned today")
  assert.equal(rest.next!.workout!.name, "Benchmark")
  assert.equal(nextLine(rest.next!, THU), "Tomorrow · From your coach · Trepa")
  assert.deepEqual(dateBlock("2026-12-11"), { day: "11", weekday: "Fri" })
  const paused = todayModel(todayView(items([]), THU), info, { back: "Dec 21", reason: "Holidays" })
  assert.equal(paused.kind, "paused")
  assert.equal(paused.line2, "Back on Dec 21")
  assert.equal(paused.note, "Holidays")
  // A pause doesn't hide a workout the coach dated anyway.
  assert.equal(todayModel(todayView(items([ws[0]]), THU), info, { back: "Dec 21", reason: null }).kind, "workout")
}

// Also today: the S&C part first, then the day's other workouts.
{
  const ws = [
    row("Workout 12", { plannedDate: THU, plannedClassStart: 8, planId: "p", planIndex: 12 }),
    row("S&C 12", { planId: "p", planIndex: 12, planPart: "sc" }),
    row("Jump rope", { plannedDate: THU, place: "home" }),
  ]
  const rows = alsoRows(todayView(items(ws, [cls("c1", THU, 8)]), THU), info)
  assert.deepEqual(rows.map((r) => [r.name, r.line]), [
    ["S&C 12", "S&C · 18 min"],
    ["Jump rope", "Home · 20 min"],
  ])
}

// Coming up (Home5b): today, a class in 2 days, a home workout in 4, empty days between.
{
  const ws = [
    row("Workout 12", { plannedDate: THU, place: "gym" }),
    row("Starter class", { plannedDate: "2026-12-12", plannedClassStart: 8 }),
    row("Jump rope", { plannedDate: "2026-12-14", place: "home" }),
    row("Done Monday", { plannedDate: "2026-12-07", place: "gym" }),
  ]
  const its = items(ws, [cls("sat", "2026-12-12", 8)], ["Done Monday"])
  const m = comingUpModel(weekView(its, THU), THU, info)
  assert.equal(m.head, "This week · 1 of 3 done")
  assert.equal(m.when, "In 2 days")
  assert.equal(m.hero, "Starter class")
  assert.equal(m.line2, "8:00 AM · Trepa")
  assert.deepEqual(m.rows.map((r) => [r.role, r.name, r.line]), [
    ["today", "Workout 12", "Today · Trepa"],
    ["later", "", ""],
    ["next", "Starter class", "In 2 days · 8:00 AM"],
    ["later", "", ""],
  ])
  // Monday (the 14th) is next week: the rail stops at Sunday; the card line.
  assert.equal(sheetLine(its.find((i) => i.workout?.name === "Jump rope")!, THU), "In 4 days · Home")
  // Nothing after today.
  const empty = comingUpModel(weekView(items([ws[0]]), THU), THU, info)
  assert.equal(empty.when, null)
  assert.equal(empty.hero, "Rest")
  // An own-time next thing: place and minutes.
  const home = comingUpModel(weekView(items([ws[2]]), "2026-12-12"), "2026-12-12", info)
  assert.equal(home.when, "In 2 days")
  assert.equal(home.line2, "Home · 20 min")
}

// The column: one part per main block; the first says what's in it.
{
  const blocks = [
    { type: "constraint_warmup", blockName: "Silent feet", timeLimit: 5 },
    { type: "constraint_warmup", blockName: "Straight arms", timeLimit: 5 },
    { type: "project_bouldering", blockName: "Project bouldering", timeLimit: 20, grade: "" },
    { type: "four_by_four", blockName: "Base 1", sets: 4, bouldersPerSet: 4 },
  ]
  const parts = columnParts(summarizeColumn(blocks, new Map()))
  assert.deepEqual(parts.map((p) => p.title), ["Warm-up", "Project bouldering", "Base 1"])
  assert.equal(parts[0].detail, "2 constraints")
  assert.match(parts[1].detail, /^\d+ min$/)
}

console.log("dayHome: all tests passed")
