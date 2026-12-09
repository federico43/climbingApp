// Tests for functions/aiProtocol/src/routinePush.js (athlete pushes for home routines). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/routinePush.test.ts

import assert from "node:assert/strict"
import { NUDGE_MAX, routineAssignedMessage, routineNudgeMessage } from "@/functions/aiProtocol/src/routinePush.js"
import { NUDGE_MAX as APP_NUDGE_MAX } from "@/utils/routines"

const row = { $id: "r1", name: "Mobility", every: "every_other_day" }

assert.deepEqual(routineAssignedMessage(row), {
  sound: "default",
  title: "New routine from your coach",
  body: "Mobility, every other day. Open it to make the deal.",
  data: { type: "routine_assigned", routineId: "r1" },
})
assert.equal(routineAssignedMessage({ ...row, every: "daily" }).body, "Mobility, every day. Open it to make the deal.")
assert.equal(routineAssignedMessage({ ...row, every: "three_a_week" }).body, "Mobility, 3 times a week. Open it to make the deal.")
assert.equal(routineAssignedMessage({ $id: "r2", name: "  ", every: "weird" }).body, "A routine, every other day. Open it to make the deal.")

const nudge = routineNudgeMessage(row, "  Hey Sam, your mobility is waiting.  ")
assert.equal(nudge.title, "From your coach")
assert.equal(nudge.body, "Hey Sam, your mobility is waiting.")
assert.deepEqual(nudge.data, { type: "routine_nudge", routineId: "r1" })
assert.equal(routineNudgeMessage(row, "x".repeat(500)).body.length, NUDGE_MAX)
assert.equal(routineNudgeMessage(row, 42).body, "")
// The app and the server cut the message at the same length.
assert.equal(NUDGE_MAX, APP_NUDGE_MAX)

console.log("routinePush tests passed")
