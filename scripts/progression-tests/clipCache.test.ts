// Tests for the coach's clip cache decisions (utils/clipCachePlan.ts) and the
// `videos.thumb` value (utils/videoThumb.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/clipCache.test.ts
import assert from "node:assert/strict"
import {
  canCacheStream,
  clipFileName,
  isFullyBuffered,
  pickPrefetch,
  planEviction,
  rememberOpened,
} from "@/utils/clipCachePlan"
import { parseVideoThumb, serializeVideoThumb, thumbPictureSize } from "@/utils/videoThumb"

const none = new Set<string>()
const clip = (id: string, day: number) => ({ $id: id, $createdAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000+00:00` })

// ─── pickPrefetch ─────────────────────────────────────────────────────────────
{
  const clips = [clip("a", 1), clip("d", 4), clip("b", 2), clip("c", 3), clip("e", 5)]
  // Newest first, at most `limit`.
  assert.deepEqual(pickPrefetch(clips, { opened: none, cached: none, skipped: none, limit: 3 }), ["e", "d", "c"])
  // Opened clips don't count towards the limit: the next newest unopened one goes in.
  assert.deepEqual(pickPrefetch(clips, { opened: new Set(["e"]), cached: none, skipped: none, limit: 3 }), ["d", "c", "b"])
  // Already on the phone or skipped: still among the newest 3, just not downloaded again.
  assert.deepEqual(pickPrefetch(clips, { opened: none, cached: new Set(["e"]), skipped: new Set(["d"]), limit: 3 }), ["c"])
  assert.deepEqual(pickPrefetch(clips, { opened: none, cached: none, skipped: none, limit: 0 }), [])
  assert.deepEqual(pickPrefetch([], { opened: none, cached: none, skipped: none, limit: 3 }), [])
  // The input order is left alone.
  assert.deepEqual(clips.map((c) => c.$id), ["a", "d", "b", "c", "e"])
}

// ─── planEviction ─────────────────────────────────────────────────────────────
{
  const files = [
    { name: "new.mp4", size: 40, modifiedAt: 300 },
    { name: "old.mov", size: 50, modifiedAt: 100 },
    { name: "mid.mp4", size: 30, modifiedAt: 200 },
  ]
  assert.deepEqual(planEviction(files, 200), [])
  assert.deepEqual(planEviction(files, 120), [])
  assert.deepEqual(planEviction(files, 119), ["old.mov"])
  assert.deepEqual(planEviction(files, 60), ["old.mov", "mid.mp4"])
  // A kept file (download in progress) is never removed; the next oldest goes instead.
  assert.deepEqual(planEviction(files, 60, new Set(["old.mov"])), ["mid.mp4", "new.mp4"])
  assert.deepEqual(planEviction([], 0), [])
}

// ─── clipFileName / canCacheStream ────────────────────────────────────────────
{
  assert.equal(clipFileName("v1", "https://pub-x.r2.dev/videos/u/1-ab.MOV"), "v1.mov")
  assert.equal(clipFileName("v1", "https://pub-x.r2.dev/videos/u/1-ab.mp4?x=1"), "v1.mp4")
  assert.equal(clipFileName("v1", "https://pub-x.r2.dev/videos/u/1-ab.m4v#t=2"), "v1.m4v")
  assert.equal(clipFileName("v1", "https://cloud.appwrite.io/v1/storage/buckets/b/files/f/view?project=p"), "v1.mp4")

  assert.equal(canCacheStream("https://pub-x.r2.dev/videos/u/1-ab.mov"), true)
  assert.equal(canCacheStream("https://pub-x.r2.dev/videos/u/1-ab.mp4"), true)
  // Not served as video/* (an old voice note, a storage link without an extension) or not https.
  assert.equal(canCacheStream("https://pub-x.r2.dev/videos/u/1-ab.m4a"), false)
  assert.equal(canCacheStream("https://cloud.appwrite.io/v1/storage/buckets/b/files/f/view?project=p"), false)
  assert.equal(canCacheStream("http://pub-x.r2.dev/videos/u/1-ab.mp4"), false)
  assert.equal(canCacheStream("file:///var/mobile/clip.mov"), false)
}

// ─── isFullyBuffered ──────────────────────────────────────────────────────────
{
  assert.equal(isFullyBuffered(59.8, 60), true)
  assert.equal(isFullyBuffered(60, 60), true)
  assert.equal(isFullyBuffered(42, 60), false)
  // Unknown duration (not loaded yet) or no buffer info.
  assert.equal(isFullyBuffered(0, 0), false)
  assert.equal(isFullyBuffered(-1, 60), false)
}

// ─── rememberOpened ───────────────────────────────────────────────────────────
{
  assert.deepEqual(rememberOpened([], "a"), ["a"])
  // Opening again moves it to the end instead of repeating it.
  assert.deepEqual(rememberOpened(["a", "b"], "a"), ["b", "a"])
  // Capped: the oldest drop off.
  assert.deepEqual(rememberOpened(["a", "b", "c"], "d", 3), ["b", "c", "d"])
}

// ─── videos.thumb ─────────────────────────────────────────────────────────────
{
  const thumb = { url: "https://pub-x.r2.dev/images/u/1-ab.jpg", width: 720, height: 1280 }
  const raw = serializeVideoThumb(thumb)
  assert.equal(raw, '{"url":"https://pub-x.r2.dev/images/u/1-ab.jpg","w":720,"h":1280}')
  assert.deepEqual(parseVideoThumb(raw), thumb)
  assert.deepEqual(parseVideoThumb('{"url":"https://a.dev/x.jpg","w":"360.4","h":640}'), { url: "https://a.dev/x.jpg", width: 360, height: 640 })
  assert.equal(parseVideoThumb(undefined), null)
  assert.equal(parseVideoThumb(null), null)
  assert.equal(parseVideoThumb(""), null)
  assert.equal(parseVideoThumb("not json"), null)
  assert.equal(parseVideoThumb('{"url":"file:///x.jpg","w":1,"h":1}'), null)
  assert.equal(parseVideoThumb('{"url":"https://a.dev/x.jpg","w":0,"h":640}'), null)
  assert.equal(parseVideoThumb('{"url":"https://a.dev/x.jpg"}'), null)

  // Longer side at most 640, shape kept, never enlarged.
  assert.deepEqual(thumbPictureSize(720, 1280), { width: 360, height: 640 })
  assert.deepEqual(thumbPictureSize(1920, 1080), { width: 640, height: 360 })
  assert.deepEqual(thumbPictureSize(320, 240), { width: 320, height: 240 })
  assert.deepEqual(thumbPictureSize(1080, 1920, 480), { width: 270, height: 480 })
}

console.log("clipCache: ok")
