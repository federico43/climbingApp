// What the Videos screen leads with (restyle canvas, board "Videos",
// 2026-12-12): the clip with the coach's newest feedback is the big name,
// "Coach feedback · 7 Dec" under it and the clip big; the rest are tiles.
// Pure: no React Native imports. Tested in scripts/progression-tests/videoScreen.test.ts.

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export interface FeedbackLike {
  $createdAt: string
  videoId: string
  viewed: boolean
}

// The feedback to lead with: the newest one not watched yet, else the newest.
export function leadFeedback<F extends FeedbackLike>(byVideo: Record<string, F>, videoIds: Set<string>): F | null {
  const all = Object.values(byVideo).filter((f) => videoIds.has(f.videoId))
  if (!all.length) return null
  const newest = (list: F[]) => list.reduce((a, b) => (b.$createdAt > a.$createdAt ? b : a))
  const unseen = all.filter((f) => !f.viewed)
  return newest(unseen.length ? unseen : all)
}

// "7 Dec", in the phone's time zone.
export function dayMonth(iso: string): string {
  const d = new Date(iso)
  return `${d.getDate()} ${MONTH[d.getMonth()]}`
}

// "1:12" for a clip or the coach's bubble; null when unknown.
export function clipClock(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}
