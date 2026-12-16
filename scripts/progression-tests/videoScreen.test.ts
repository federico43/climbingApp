// Tests for what the Videos screen leads with (utils/videoScreen.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/videoScreen.test.ts

import assert from "node:assert/strict"
import { clipClock, dayMonth, leadFeedback } from "@/utils/videoScreen"

const fb = (videoId: string, at: string, viewed: boolean) => ({ videoId, $createdAt: at, viewed });
{
  const byVideo = {
    a: fb("a", "2026-12-05T10:00:00.000Z", true),
    b: fb("b", "2026-12-07T10:00:00.000Z", false),
    c: fb("c", "2026-12-09T10:00:00.000Z", true),
  }
  const ids = new Set(["a", "b", "c"])
  // The newest one not watched yet leads, even when a newer one was watched.
  assert.equal(leadFeedback(byVideo, ids)?.videoId, "b")
  // All watched: the newest.
  assert.equal(leadFeedback({ ...byVideo, b: { ...byVideo.b, viewed: true } }, ids)?.videoId, "c")
  // Feedback on a clip that isn't listed doesn't count.
  assert.equal(leadFeedback(byVideo, new Set(["a"]))?.videoId, "a")
  assert.equal(leadFeedback({}, ids), null)
}
{
  assert.equal(clipClock(72), "1:12")
  assert.equal(clipClock(18.4), "0:18")
  assert.equal(clipClock(0), null)
  assert.equal(clipClock(undefined), null)
  assert.match(dayMonth("2026-12-07T15:00:00.000Z"), /^\d{1,2} (Dec)$/)
}

console.log("videoScreen: all tests passed")
