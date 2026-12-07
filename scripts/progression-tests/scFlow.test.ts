// Tests for utils/scFlow.ts (the S&C block's running flow). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/scFlow.test.ts

import assert from "node:assert/strict"
import { adjustRest, clockLabel, holdSteps, loggedText, nextAfter, scBlockFraction, workoutProgress } from "@/utils/scFlow"

// The workout bar: other blocks count as done while on screen (as before)…
assert.equal(workoutProgress(0, 3, null), 1 / 3)
assert.equal(workoutProgress(2, 3, null), 1)
assert.equal(workoutProgress(0, 0, null), 1)
// …an S&C block fills its share set by set.
assert.equal(workoutProgress(1, 3, 0), 1 / 3)
assert.equal(workoutProgress(1, 3, 0.5), 0.5)
assert.equal(workoutProgress(1, 3, 1), 2 / 3)
assert.equal(workoutProgress(1, 3, 7), 2 / 3)
assert.equal(workoutProgress(1, 3, -1), 1 / 3)

assert.equal(scBlockFraction(0, 3, 3), 0)
assert.equal(scBlockFraction(4, 3, 3), 4 / 9)
assert.equal(scBlockFraction(9, 3, 3), 1)
assert.equal(scBlockFraction(12, 3, 3), 1)
assert.equal(scBlockFraction(1, 0, 0), 1)

assert.equal(clockLabel(120), "2:00")
assert.equal(clockLabel(90), "1:30")
assert.equal(clockLabel(45), "0:45")
assert.equal(clockLabel(-3), "0:00")

// "Next · …"
const base = { exercises: 3, rounds: 3, restSecs: 120 }
assert.equal(nextAfter({ ...base, exerciseIndex: 0, round: 0, nextName: "Band-assisted pull-ups" }), "Band-assisted pull-ups")
assert.equal(nextAfter({ ...base, exerciseIndex: 2, round: 0 }), "rest 2:00 · round 2 of 3")
assert.equal(nextAfter({ ...base, exerciseIndex: 2, round: 1, restSecs: 0 }), "round 3 of 3")
assert.equal(nextAfter({ ...base, exerciseIndex: 2, round: 2 }), "review")
assert.equal(nextAfter({ ...base, exercises: 1, exerciseIndex: 0, round: 0 }), "rest 2:00 · round 2 of 3")

// "Logged · …"
assert.equal(loggedText({ timed: false, left: 10 }), "Logged · 10 reps")
assert.equal(loggedText({ timed: false, left: 10, right: 10 }), "Logged · 10 each side")
assert.equal(loggedText({ timed: false, left: 9, right: 10 }), "Logged · 9 left · 10 right")
assert.equal(loggedText({ timed: true, left: 30 }), "Logged · 30 s")
assert.equal(loggedText({ timed: true, left: 30, right: 30 }), "Logged · 30 s each side")
assert.equal(loggedText({ timed: true, left: 30, right: 24 }), "Logged · 30 s left · 24 s right")
assert.equal(loggedText({ timed: false, left: null }), "Logged")

// Timed holds: get ready, hold; both sides add the switch and the right side.
assert.deepEqual(holdSteps(30, false), [
  { kind: "prepare", side: "left", secs: 5 },
  { kind: "hold", side: "left", secs: 30 },
])
assert.deepEqual(holdSteps(45, true).map((s) => `${s.kind}:${s.side}:${s.secs}`), [
  "prepare:left:5", "hold:left:45", "switch:right:10", "hold:right:45",
])
assert.equal(holdSteps(0, false)[1].secs, 30)

// Rest −15 / +15 s.
const now = 1_000_000
assert.deepEqual(adjustRest(now + 60_000, now, 120, 15), { endsAt: now + 75_000, total: 135 })
assert.deepEqual(adjustRest(now + 60_000, now, 120, -15), { endsAt: now + 45_000, total: 105 })
// Never below 1 s left.
assert.deepEqual(adjustRest(now + 10_000, now, 120, -15), { endsAt: now + 1_000, total: 111 })

console.log("scFlow: all tests passed")
