// Tests for utils/feedbackHome.ts (the Home's Coach feedback page). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/feedbackHome.test.ts

import assert from "node:assert/strict"
import { feedbackForHome, feedbackLine, MAX_ITEMS } from "@/utils/feedbackHome"

const now = new Date("2026-12-21T15:00:00Z")
const fb = (id: string, at: string, videoId: string, viewed = false) => ({ $id: id, $createdAt: at, videoId, viewed })
const videos = [{ $id: "v1" }, { $id: "v2" }, { $id: "v3" }]

// Nothing → no page
assert.deepEqual(feedbackForHome([], videos, now), [])

// Unwatched first (newest first), then watched in the window; old watched and deleted clips out
{
  const items = feedbackForHome([
    fb("a", "2026-12-20T10:00:00Z", "v1", true),
    fb("b", "2026-12-18T10:00:00Z", "v2"),
    fb("c", "2026-12-19T10:00:00Z", "v3"),
    fb("d", "2026-11-01T10:00:00Z", "v1", true),  // watched, too old
    fb("e", "2026-12-21T10:00:00Z", "gone"),      // clip deleted
    fb("f", "2026-10-01T10:00:00Z", "v2"),        // old but never watched: stays
  ], videos, now)
  assert.deepEqual(items.map((i) => i.feedback.$id), ["c", "b", "f", "a"])
  assert.equal(items[0].video.$id, "v3")
  assert.equal(feedbackLine(items), "3 new videos")
}

// All watched and old → no page
assert.deepEqual(feedbackForHome([fb("a", "2026-12-01T10:00:00Z", "v1", true)], videos, now), [])

// Capped
{
  const many = Array.from({ length: 20 }, (_, i) => fb(`x${i}`, `2026-12-${String(i + 1).padStart(2, "0")}T10:00:00Z`, "v1"))
  assert.equal(feedbackForHome(many, videos, now).length, MAX_ITEMS)
}

assert.equal(feedbackLine([{ feedback: fb("a", "2026-12-20T10:00:00Z", "v1") }]), "1 new video")
assert.equal(feedbackLine([{ feedback: fb("a", "2026-12-20T10:00:00Z", "v1", true) }]), "All watched")

console.log("feedbackHome tests passed")
