// Tests for the coach's assign-a-workout logic (utils/assignWorkout.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/assignWorkout.test.ts

import assert from "node:assert/strict"
import {
  canPlanOn, conflictOf, dayOptions, othersOnClass, plannedFromRow, plannedLabel, plannedOf,
  shortPlannedLabel, slotsOfWeek, weekStartsFor, type DatedWorkout,
} from "@/utils/assignWorkout"

const THU = "2026-12-10"

// A class pick vs an own-time pick.
const FRI8 = { id: "c-fri8", start: 8 }
assert.deepEqual(plannedOf("2026-12-11", FRI8), { plannedDate: "2026-12-11", plannedClassStart: 8, place: "gym", classId: "c-fri8" })
assert.deepEqual(plannedOf("2026-12-12", null), { plannedDate: "2026-12-12", plannedClassStart: null, place: "home", classId: null })
assert.deepEqual(plannedOf("2026-12-12", null, "gym"), { plannedDate: "2026-12-12", plannedClassStart: null, place: "gym", classId: null })

// Labels.
assert.equal(plannedLabel(plannedOf("2026-12-11", FRI8)), "Fri 11 Dec · 8:00 AM class at Trepa")
assert.equal(plannedLabel(plannedOf("2026-12-12", null)), "Sat 12 Dec · Home")
assert.equal(shortPlannedLabel(plannedOf("2026-12-15", { id: "c-tue", start: 18 })), "Tue 15 · 6:00 PM class")
assert.equal(shortPlannedLabel(plannedOf("2026-12-12", null, "gym")), "Sat 12 · Trepa")

// A row back to what it was planned as.
assert.equal(plannedFromRow({ $id: "a", name: "A" }), null)
assert.deepEqual(plannedFromRow({ $id: "a", name: "A", plannedDate: "2026-12-12", place: "gym" }), plannedOf("2026-12-12", null, "gym"))
assert.deepEqual(plannedFromRow({ $id: "a", name: "A", plannedDate: "2026-12-11", plannedClassStart: 8, place: "gym", classId: "c-fri8" }), plannedOf("2026-12-11", FRI8))
// Older rows (date + start only) keep a null class id.
assert.equal(plannedFromRow({ $id: "a", name: "A", plannedDate: "2026-12-11", plannedClassStart: 8 })?.classId, null)

// Weeks a window touches: Thu 10 Dec + 7 days = this week and next.
assert.deepEqual(weekStartsFor(THU, 7), ["2026-12-07", "2026-12-14"])
assert.deepEqual(weekStartsFor("2026-12-07", 7), ["2026-12-07"])

// The athlete's classes of a week, with dates (Fri = day 4).
const classes = [
  { id: "c-fri8", day: 4, start: 8, roster: ["p1", "p2"] },
  { id: "c-tue", day: 1, start: 18, roster: ["p1"] },
  { id: "c-wed", day: 2, start: 9.5, roster: ["p3"] },
]
assert.deepEqual(slotsOfWeek("2026-12-07", classes, "p1"), [
  { id: "c-fri8", date: "2026-12-11", start: 8 },
  { id: "c-tue", date: "2026-12-08", start: 18 },
])
assert.deepEqual(othersOnClass(["p1", "p2"], "p1"), ["p2"])

// Days of the panel with classes and what's already on them.
const dated: DatedWorkout[] = [
  { $id: "w3", name: "Workout 3", plannedDate: "2026-12-11", plannedClassStart: 8, place: "gym", classId: "c-fri8" },
  { $id: "h1", name: "Jump rope", plannedDate: "2026-12-12", place: "home" },
]
const days = dayOptions(THU, 7, [{ id: "c-fri8", date: "2026-12-11", start: 8 }, { id: "c-tue15", date: "2026-12-15", start: 18 }], dated)
assert.equal(days.length, 7)
assert.equal(days[0].date, THU)
assert.deepEqual(days[1].classes.map((c) => [c.start, c.workout?.$id]), [[8, "w3"]])
assert.deepEqual(days[2].own.map((w) => w.$id), ["h1"])
assert.deepEqual(days[5].classes.map((c) => [c.start, c.workout]), [[18, null]])
assert.equal(days[0].classes.length, 0)

// Conflicts: same class; own time = same date and place; moving itself is fine.
assert.equal(conflictOf(plannedOf("2026-12-11", FRI8), dated)?.$id, "w3")
assert.equal(conflictOf(plannedOf("2026-12-11", FRI8), dated, "w3"), null)
assert.equal(conflictOf(plannedOf("2026-12-11", { id: "c-fri930", start: 9.5 }), dated), null)
// Two classes at the same time that day: told apart by id.
assert.equal(conflictOf(plannedOf("2026-12-11", { id: "c-other8", start: 8 }), dated), null)
// A class workout saved before ids (date + start only) still conflicts by time.
assert.equal(conflictOf(plannedOf("2026-12-11", FRI8), [{ $id: "old", name: "Old", plannedDate: "2026-12-11", plannedClassStart: 8 }])?.$id, "old")
// A workout linked by id stays on its class in the panel.
assert.deepEqual(dayOptions("2026-12-11", 1, [{ id: "c-fri8", date: "2026-12-11", start: 9 }], dated)[0].classes.map((c) => c.workout?.$id), ["w3"])
assert.equal(conflictOf(plannedOf("2026-12-12", null), dated)?.$id, "h1")
assert.equal(conflictOf(plannedOf("2026-12-12", null, "gym"), dated), null)
// An own-time pick never collides with a class on that date.
assert.equal(conflictOf(plannedOf("2026-12-11", null), dated), null)

assert.ok(canPlanOn(THU, THU))
assert.ok(!canPlanOn("2026-12-09", THU))

console.log("assignWorkout: all tests passed")

// ── The class sheet in the coach's calendar (utils/classWorkouts.ts) ────────
{
  const { classWorkoutRows, libraryCopyPlan, pickableOwnWorkouts } = await import("@/utils/classWorkouts")
  const rows = [
    { $id: "a1", $createdAt: "2026-12-01", name: "Workout 3", athleteId: "ana", classId: "c1" },
    { $id: "a2", $createdAt: "2026-12-05", name: "Workout 4", athleteId: "ana", classId: "c1" },
    { $id: "x", $createdAt: "2026-12-05", name: "Other", athleteId: "zoe", classId: "c1" },
  ]
  const lines = classWorkoutRows(["ana", "bea"], ["Ana", "Bea"], rows)
  assert.deepEqual(lines.map((l) => [l.name, l.workout?.name ?? null]), [["Ana", "Workout 4"], ["Bea", null]])
  // Everyone gets a copy; only the class's own athletes' workouts are replaced.
  assert.deepEqual(libraryCopyPlan(["ana", "bea"], rows), { to: ["ana", "bea"], replace: ["a1", "a2"] })
  const own = pickableOwnWorkouts([
    { $id: "o1", $createdAt: "2026-12-01", name: "W1" },
    { $id: "o2", $createdAt: "2026-12-03", name: "W2", planPart: "homework" },
    { $id: "o3", $createdAt: "2026-12-04", name: "W3", source: "library" },
    { $id: "o4", $createdAt: "2026-12-06", name: "W4", classId: "c1" },
    { $id: "o5", $createdAt: "2026-12-07", name: "W5", classId: "c2" },
  ], "c1")
  assert.deepEqual(own.map((w) => w.$id), ["o5", "o1"])
  console.log("classWorkouts: all tests passed")
}
