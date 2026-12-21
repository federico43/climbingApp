// What the Home's "Coach feedback" page shows (Federico 2026-12-21: when the
// coach leaves feedback, a third Home page shows the feedback videos, to
// watch them). Pure: no React Native imports. Tested in
// scripts/progression-tests/feedbackHome.test.ts.
//
// The page is there while there is feedback not watched yet, or feedback
// from the last SHOW_DAYS days; otherwise the Home keeps its two pages.

export const SHOW_DAYS = 14
export const MAX_ITEMS = 8

export interface FeedbackItemLike {
  $id: string
  $createdAt: string
  videoId: string
  viewed: boolean
}

export interface ClipLike {
  $id: string
}

export interface FeedbackHomeItem<F, V> {
  feedback: F
  video: V
}

// Unwatched first (newest first), then the watched ones still in the window.
// Feedback whose clip is gone (deleted) is left out: there is nothing to replay.
export function feedbackForHome<F extends FeedbackItemLike, V extends ClipLike>(
  feedback: F[],
  videos: V[],
  now: Date,
): FeedbackHomeItem<F, V>[] {
  const byId = new Map(videos.map((v) => [v.$id, v]))
  const since = now.getTime() - SHOW_DAYS * 86_400_000
  const newestFirst = (a: F, b: F) => (a.$createdAt < b.$createdAt ? 1 : a.$createdAt > b.$createdAt ? -1 : 0)
  const keep = feedback.filter((f) => byId.has(f.videoId) && (!f.viewed || Date.parse(f.$createdAt) >= since))
  const unseen = keep.filter((f) => !f.viewed).sort(newestFirst)
  const seen = keep.filter((f) => f.viewed).sort(newestFirst)
  return [...unseen, ...seen].slice(0, MAX_ITEMS).map((f) => ({ feedback: f, video: byId.get(f.videoId)! }))
}

// The line under the page's name: "2 new videos", "1 new video", "All watched".
export function feedbackLine(items: { feedback: FeedbackItemLike }[]): string {
  const fresh = items.filter((i) => !i.feedback.viewed).length
  if (fresh === 0) return "All watched"
  return fresh === 1 ? "1 new video" : `${fresh} new videos`
}
