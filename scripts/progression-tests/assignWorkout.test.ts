// Tests for the coach's assign-a-workout logic (utils/assignWorkout.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/assignWorkout.test.ts

import assert from "node:assert/strict"
import {
  canPlanOn, conflictOf, dayOptions, othersOnClass, plannedFromRow, plannedLabel, plannedOf,
  shortPlannedLabel, slotsOfWeek, weekStartsFor, type DatedWorkout,
} from "@/utils/assignWorkout"

const THU = "2026-12-10"

// A class pick vs an own-time pick.
assert.deepEqual(plannedOf("2026-12-11", 8), { plannedDate: "2026-12-11", plannedClassStart: 8, place: "gym" })
assert.deepEqual(plannedOf("2026-12-12", null), { plannedDate: "2026-12-12", plannedClassStart: null, place: "home" })
assert.deepEqual(plannedOf("2026-12-12", null, "gym"), { plannedDate: "2026-12-12", plannedClassStart: null, place: "gym" })

// Labels.
assert.equal(plannedLabel(plannedOf("2026-12-11", 8)), "Fri 11 Dec · 8:00 AM class at Trepa")
assert.equal(plannedLabel(plannedOf("2026-12-12", null)), "Sat 12 Dec · Home")
assert.equal(shortPlannedLabel(plannedOf("2026-12-15", 18)), "Tue 15 · 6:00 PM class")
assert.equal(shortPlannedLabel(plannedOf("2026-12-12", null, "gym")), "Sat 12 · Trepa")

// A row back to what it was planned as.
assert.equal(plannedFromRow({ $id: "a", name: "A" }), null)
assert.deepEqual(plannedFromRow({ $id: "a", name: "A", plannedDate: "2026-12-12", place: "gym" }), plannedOf("2026-12-12", null, "gym"))
assert.deepEqual(plannedFromRow({ $id: "a", name: "A", plannedDate: "2026-12-11", plannedClassStart: 8, place: "gym" }), plannedOf("2026-12-11", 8))

// Weeks a window touches: Thu 10 Dec + 7 days = this week and next.
assert.deepEqual(weekStartsFor(THU, 7), ["2026-12-07", "2026-12-14"])
assert.deepEqual(weekStartsFor("2026-12-07", 7), ["2026-12-07"])

// The athlete's classes of a week, with dates (Fri = day 4).
const classes = [
  { day: 4, start: 8, roster: ["p1", "p2"] },
  { day: 1, start: 18, roster: ["p1"] },
  { day: 2, start: 9.5, roster: ["p3"] },
]
assert.deepEqual(slotsOfWeek("2026-12-07", classes, "p1"), [
  { date: "2026-12-11", start: 8 },
  { date: "2026-12-08", start: 18 },
])
assert.deepEqual(othersOnClass(["p1", "p2"], "p1"), ["p2"])

// Days of the panel with classes and what's already on them.
const dated: DatedWorkout[] = [
  { $id: "w3", name: "Workout 3", plannedDate: "2026-12-11", plannedClassStart: 8, place: "gym" },
  { $id: "h1", name: "Jump rope", plannedDate: "2026-12-12", place: "home" },
]
const days = dayOptions(THU, 7, [{ date: "2026-12-11", start: 8 }, { date: "2026-12-15", start: 18 }], dated)
assert.equal(days.length, 7)
assert.equal(days[0].date, THU)
assert.deepEqual(days[1].classes.map((c) => [c.start, c.workout?.$id]), [[8, "w3"]])
assert.deepEqual(days[2].own.map((w) => w.$id), ["h1"])
assert.deepEqual(days[5].classes.map((c) => [c.start, c.workout]), [[18, null]])
assert.equal(days[0].classes.length, 0)

// Conflicts: same class; own time = same date and place; moving itself is fine.
assert.equal(conflictOf(plannedOf("2026-12-11", 8), dated)?.$id, "w3")
assert.equal(conflictOf(plannedOf("2026-12-11", 8), dated, "w3"), null)
assert.equal(conflictOf(plannedOf("2026-12-11", 9.5), dated), null)
assert.equal(conflictOf(plannedOf("2026-12-12", null), dated)?.$id, "h1")
assert.equal(conflictOf(plannedOf("2026-12-12", null, "gym"), dated), null)
// An own-time pick never collides with a class on that date.
assert.equal(conflictOf(plannedOf("2026-12-11", null), dated), null)

assert.ok(canPlanOn(THU, THU))
assert.ok(!canPlanOn("2026-12-09", THU))

console.log("assignWorkout: all tests passed")
