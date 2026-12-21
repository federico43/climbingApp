// Tests for the number under the timer (utils/countLeft.ts), checked
// against the canvas boards (jump rope series 4 of 10, intervals round 2 of 4). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/countLeft.test.ts

import assert from "node:assert/strict"
import { countModel } from "@/utils/countLeft"

// Jump rope, series 4 of 10 running: 6 more after this one, 3 done.
assert.deepEqual(countModel("work", 3, 10, "series"), { left: 6, words: ["more after", "this one"], done: 3, now: 3 })
// Resting after series 4: 6 series to go, 4 done, none running.
assert.deepEqual(countModel("rest", 3, 10, "series"), { left: 6, words: ["series", "to go"], done: 4, now: -1 })
// Intervals, round 2 of 4: 2 more after this one.
assert.equal(countModel("work", 1, 4, "rounds").left, 2)
// Getting ready: all of them to go.
assert.deepEqual(countModel("prepare", 0, 4, "rounds"), { left: 4, words: ["rounds", "to go"], done: 0, now: -1 })
// The last one: none after it.
assert.equal(countModel("work", 3, 4, "rounds").left, 0)

console.log("countLeft: all tests passed")
