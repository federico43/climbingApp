// Pure decisions behind the coach's clip cache (services/clipCache.ts): which
// clips to download ahead of time, what to delete when the cache is full,
// and when a streaming player already holds the whole clip. No React Native
// imports, so it runs under the plain-node tests
// (scripts/progression-tests/clipCache.test.ts).

export interface ClipRef {
  $id: string
  $createdAt: string
}

// The newest `limit` clips the coach hasn't opened yet, minus those already
// on the phone or skipped (too big, failed) — the ones worth downloading
// before they're tapped. Newest first, so the likeliest tap goes first.
export function pickPrefetch(
  clips: ClipRef[],
  opts: { opened: ReadonlySet<string>; cached: ReadonlySet<string>; skipped: ReadonlySet<string>; limit: number },
): string[] {
  return [...clips]
    .sort((a, b) => (a.$createdAt < b.$createdAt ? 1 : a.$createdAt > b.$createdAt ? -1 : 0))
    .filter((c) => !opts.opened.has(c.$id))
    .slice(0, Math.max(0, opts.limit))
    .filter((c) => !opts.cached.has(c.$id) && !opts.skipped.has(c.$id))
    .map((c) => c.$id)
}

export interface CachedFile {
  name: string
  size: number
  // Seconds or ms, as long as every file uses the same unit.
  modifiedAt: number
}

// Files to delete, oldest first, until the rest fits in `maxBytes`. Files in
// `keep` (the clip on screen, a download in progress) are never deleted.
export function planEviction(files: CachedFile[], maxBytes: number, keep: ReadonlySet<string> = new Set()): string[] {
  let total = files.reduce((sum, f) => sum + Math.max(0, f.size), 0)
  const out: string[] = []
  for (const f of [...files].sort((a, b) => a.modifiedAt - b.modifiedAt)) {
    if (total <= maxBytes) break
    if (keep.has(f.name)) continue
    out.push(f.name)
    total -= Math.max(0, f.size)
  }
  return out
}

const CLIP_EXTENSIONS = ["mp4", "mov", "m4v"]

function clipExtension(url: string): string | null {
  const m = /\.([a-zA-Z0-9]+)(?:[?#]|$)/.exec(url)
  const ext = (m?.[1] ?? "").toLowerCase()
  return CLIP_EXTENSIONS.includes(ext) ? ext : null
}

// Cache file name for a clip: its row id plus the container its URL ends in,
// so the player knows the format (mp4 when the URL has none we know).
export function clipFileName(id: string, url: string): string {
  return `${id}.${clipExtension(url) ?? "mp4"}`
}

// Whether a streamed clip may use expo-video's own cache. On iOS that cache
// refuses anything not served as video/*, and the clip then fails to play,
// so only https clips ending in .mp4/.mov/.m4v qualify: R2 serves those as
// video/mp4, video/quicktime and video/x-m4v (functions/videoPresign).
export function canCacheStream(url: string): boolean {
  return /^https:\/\//i.test(url) && clipExtension(url) !== null
}

// True once a streaming player has loaded the clip to (almost) its end, so
// playing, seeking and pausing over it need no more network — then recording
// feedback over it can't stall halfway through a sentence.
export function isFullyBuffered(bufferedPosition: number, duration: number): boolean {
  return duration > 0 && bufferedPosition >= duration - 0.5
}

// Ids of clips the coach has opened, newest last, capped so the stored list
// can't grow forever.
export function rememberOpened(list: readonly string[], id: string, cap = 500): string[] {
  const next = list.filter((x) => x !== id)
  next.push(id)
  return next.slice(-cap)
}
