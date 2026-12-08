import { parseVideoThumb } from "@/utils/videoThumb"
import * as VideoThumbnails from "expo-video-thumbnails"

export interface VideoAspectSize { w: number; h: number }

export interface AspectClip {
  $id: string
  url: string
  thumb?: string | null
}

// expo-video's player.videoTrack.size reports raw encoded dimensions, which
// don't account for the rotation transform phone-recorded portrait clips
// carry — a thumbnail's width/height reflect the actual visual frame instead
// (rotation already applied), and is the only reliable source for a clip's
// true displayed aspect ratio. New clips carry that size from upload
// (`videos.thumb`, utils/videoThumb.ts), so there's nothing to read; older
// ones need a frame, from a copy on the phone when there is one, else from
// R2. Cached per video id since both CoachFeedbackRecorder and FeedbackViewer
// need it for the same clip, and in-flight requests are deduped so mounting
// both at once doesn't fetch twice.
const cache = new Map<string, VideoAspectSize>()
const inflight = new Map<string, Promise<VideoAspectSize | null>>()

export function getCachedVideoAspect(clip: AspectClip): VideoAspectSize | null {
  const cached = cache.get(clip.$id)
  if (cached) return cached
  const thumb = parseVideoThumb(clip.thumb)
  if (!thumb) return null
  const size = { w: thumb.width, h: thumb.height }
  cache.set(clip.$id, size)
  return size
}

// `localUri`: a whole copy of the clip on the phone, read instead of R2.
export function loadVideoAspect(clip: AspectClip, localUri?: string | null): Promise<VideoAspectSize | null> {
  const known = getCachedVideoAspect(clip)
  if (known) return Promise.resolve(known)
  const existing = inflight.get(clip.$id)
  if (existing) return existing
  const promise = VideoThumbnails.getThumbnailAsync(localUri || clip.url, { time: 0, quality: 0.01 })
    .then((result) => {
      const size = { w: result.width, h: result.height }
      cache.set(clip.$id, size)
      return size
    })
    .catch((e: any) => {
      console.warn("[feedback] aspect lookup failed for", clip.$id, e?.message ?? e)
      return null
    })
    .finally(() => { inflight.delete(clip.$id) })
  inflight.set(clip.$id, promise)
  return promise
}
