// Tests for the coach's "Workout completed" push and where a tap on it goes
// (functions/aiProtocol/src/workoutPush.js, utils/workoutPush.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/workoutPush.test.ts

import assert from "node:assert/strict"
import { workoutPushMessage } from "@/functions/aiProtocol/src/workoutPush.js"
import { workoutReviewParams } from "@/utils/workoutPush"

const AT = 1766700000000

// The push of today's app, tapped: straight to that session, on both phones' dates.
{
  const m = workoutPushMessage({ athleteId: "a1", athleteName: "Ana", protocolName: " Workout 12 ", sessionId: "68f0c1d2000a1b2c3d4e" })
  assert.equal(m.body, 'Ana finished "Workout 12". Tap to review.')
  const want = { athleteId: "a1", at: String(AT), sessionId: "68f0c1d2000a1b2c3d4e", athleteName: "Ana", workoutName: "Workout 12" }
  assert.deepEqual(workoutReviewParams(m.data, AT), want)         // Android: ms
  assert.deepEqual(workoutReviewParams(m.data, AT / 1000), want)  // iOS: seconds
}

// An older athlete app sends no session id: athlete and time are left to find it.
{
  const m = workoutPushMessage({ athleteId: "a1", athleteName: null, protocolName: undefined, sessionId: undefined })
  assert.equal(m.body, "An athlete finished a workout. Tap to review.")
  assert.deepEqual(workoutReviewParams(m.data, AT), { athleteId: "a1", at: String(AT) })
}

// Something that isn't a row id isn't passed on.
for (const bad of ["../users/1", "", "x".repeat(37), 12, { a: 1 }]) {
  assert.equal(workoutPushMessage({ athleteId: "a1", athleteName: "Ana", protocolName: "", sessionId: bad as any }).data.sessionId, null)
}

// Other pushes, and one without an athlete, aren't ours.
assert.equal(workoutReviewParams({ type: "video_uploaded", athleteId: "a1" }, AT), null)
assert.equal(workoutReviewParams({ type: "workout_completed" }, AT), null)
assert.equal(workoutReviewParams(undefined, AT), null)

console.log("workoutPush: ok")
