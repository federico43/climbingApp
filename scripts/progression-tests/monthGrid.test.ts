// Tests for the paper calendar's weeks (utils/monthGrid.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/monthGrid.test.ts

import assert from "node:assert/strict"
import { dayKey, monthWeeks, shiftMonth } from "@/utils/monthGrid"

// December 2026 starts on a Tuesday (the canvas board).
const dec = monthWeeks(2026, 11)
assert.deepEqual(dec[0], [null, 1, 2, 3, 4, 5, 6])
assert.equal(dec.length, 5)
assert.deepEqual(dec[4], [28, 29, 30, 31, null, null, null])
// February 2027 starts on a Monday: no empty days in front.
assert.equal(monthWeeks(2027, 1)[0][0], 1)
assert.equal(dayKey(2026, 11, 3), "2026-12-03")
assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month: 0 })
assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month: 11 })

console.log("monthGrid: all tests passed")
