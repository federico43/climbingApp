// Tests for the words on the athlete Home (utils/dayHome.ts), checked against
// the canvas boards Home1–Home6. Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/dayHome.test.ts

import assert from "node:assert/strict"
import {
  alsoRows, alsoWithStatus, blocksLine, cardioTodayModel, columnParts, dateBlock, nextLine, optionalCardioRow, plannedLine, sheetLine, todayModel, todayWithCardio,
  type InfoOf,
} from "@/utils/dayHome"
import { dayItems, todayView, type AthleteClass, type PlanWorkout } from "@/utils/dayPlan"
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
  // The day's other workouts open their day card (their item); the S&C part has none.
  assert.equal(rows[0].item, undefined)
  assert.equal(rows[1].item?.workout?.$id, "Jump rope")
  // What they told their coach: can't (no Start), or the short minutes.
  assert.deepEqual(alsoWithStatus(rows[1], { kind: "cant" }), { ...rows[1], line: "Can't go · your coach knows", cant: true })
  assert.equal(alsoWithStatus(rows[1], { kind: "short", minutes: 12 }).line, "Short · 12 min")
  assert.equal(alsoWithStatus(rows[1], { kind: "short", minutes: 12 }).cant, undefined)
  assert.equal(alsoWithStatus(rows[1], null), rows[1])
}

// The day card's line (Home5b): "In 4 days · Home", a class with its time.
{
  const ws = [
    row("Starter class", { plannedDate: "2026-12-12", plannedClassStart: 8 }),
    row("Jump rope", { plannedDate: "2026-12-14", place: "home" }),
  ]
  const its = items(ws, [cls("sat", "2026-12-12", 8)])
  assert.equal(sheetLine(its.find((i) => i.workout?.name === "Jump rope")!, THU), "In 4 days · Home")
  assert.equal(sheetLine(its.find((i) => i.workout?.name === "Starter class")!, THU), "In 2 days · 8:00 AM · Trepa")
}

// A jump rope day on Today (Upcoming Workouts board 7).
{
  const m = cardioTodayModel(11, "Home", null)
  assert.equal(m.kind, "cardio")
  assert.equal(m.hero, "Jump rope")
  assert.equal(m.line2, "Today · Home")
  assert.deepEqual(m.start, { label: "Start jump rope", sub: "11 min · Home" })

  // It's Today when nothing else is left; else a row under Also today.
  const rest = todayModel(todayView([], "2026-12-16"), info)
  const rope = { minutes: 11, place: "Home", status: null }
  assert.equal(todayWithCardio(rest, rope, false).model.kind, "cardio")
  assert.equal(todayWithCardio(rest, rope, false).also, null)
  const planned = todayModel(todayView(items([row("w1", { plannedDate: "2026-12-16" })]), "2026-12-16"), info)
  assert.equal(planned.kind, "workout")
  const withRow = todayWithCardio(planned, rope, false)
  assert.equal(withRow.model, planned)
  assert.deepEqual(withRow.also, { key: "cardio", workout: null, name: "Jump rope", line: "11 min · Home" })
  assert.equal(todayWithCardio(planned, { ...rope, minutes: 7, status: "short" }, false).also?.line, "Short · 7 min · Home")
  // Not a jump rope day but allowed: an optional row that starts it.
  assert.deepEqual(optionalCardioRow(12, "Home"), { key: "cardio", workout: null, name: "Jump rope", line: "Optional · 12 min · Home" })
  assert.equal(todayWithCardio(planned, { ...rope, status: "cant" }, false).also, null)
  // Said "I can't" on a rest day: still Today, with the answer and Undo.
  assert.equal(todayWithCardio(rest, { ...rope, status: "cant" }, false).model.kind, "cardio")
  // Done, nothing else planned.
  const done = todayWithCardio(rest, null, true).model
  assert.deepEqual([done.kind, done.hero, done.line2], ["done", "Done", "Jump rope · done"])
  assert.equal(todayWithCardio(planned, null, true).model, planned)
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

// My workouts (restyle canvas): when and where the coach planned it, and the Start bar's line.
{
  assert.equal(plannedLine(row("a", { plannedDate: THU, plannedClassStart: 8 }), THU), "Today · 8:00 AM · Trepa")
  assert.equal(plannedLine(row("b", { plannedDate: "2026-12-11", place: "home" }), THU), "Tomorrow · Home")
  assert.equal(plannedLine(row("c", { plannedDate: "2026-12-12" }), THU), "In 2 days")
  assert.equal(plannedLine(row("d"), THU), null)
  assert.equal(plannedLine(row("e", { plannedDate: "soon" }), THU), null)
  assert.equal(blocksLine({ blocks: 3, minutes: 72 }), "3 blocks · 72 min")
  assert.equal(blocksLine({ blocks: 1, minutes: 0 }), "1 block")
}

console.log("dayHome: all tests passed")
