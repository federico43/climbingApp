import { putThumbObject } from "@/services/videoStorage"
import { parseVideoThumb, serializeVideoThumb, thumbPictureSize } from "@/utils/videoThumb"
import * as FileSystem from "expo-file-system/legacy"
import { ImageManipulator, SaveFormat } from "expo-image-manipulator"
import * as VideoThumbnails from "expo-video-thumbnails"

// Clip thumbnails (option D of the "Faster athlete videos" doc).
//
// Making one: when a clip uploads, the athlete's phone takes a frame from
// its own file, shrinks it to a ~30 KB JPEG, puts it in R2 and saves its URL
// plus the clip's displayed size in `videos.thumb` (makeUploadThumb, called
// by services/videoUploadQueue.ts).
//
// Showing one (coach's Videos tab, athlete's Library): a clip with a saved
// picture shows it straight away (expo-image keeps it on disk). An older clip
// still needs a frame read from the clip in R2, as before, but now at most
// two at a time, so they don't crowd out the clip the coach taps, and the
// result is kept in the cache folder: each old clip is read once per phone
// instead of once per app session.

export interface ThumbClip {
  $id: string
  url: string
  thumb?: string | null
}

// ─── Making one at upload ────────────────────────────────────────────────────

// The `videos.thumb` value for a clip about to upload, or null when it can't
// be made (the clip still uploads without it).
export async function makeUploadThumb(localUri: string): Promise<string | null> {
  const temp: string[] = []
  try {
    // 1 s in skips a dark first frame; a clip shorter than that uses its start.
    const frame = await VideoThumbnails.getThumbnailAsync(localUri, { time: 1000, quality: 1 })
      .catch(() => VideoThumbnails.getThumbnailAsync(localUri, { time: 0, quality: 1 }))
    temp.push(frame.uri)
    const context = ImageManipulator.manipulate(frame.uri)
    context.resize(thumbPictureSize(frame.width, frame.height))
    const image = await context.renderAsync()
    const small = await image.saveAsync({ compress: 0.5, format: SaveFormat.JPEG })
    temp.push(small.uri)
    const url = await putThumbObject(small.uri)
    return serializeVideoThumb({ url, width: frame.width, height: frame.height })
  } catch (e: any) {
    console.warn("[thumbs] could not make the clip's picture:", e?.message ?? e)
    return null
  } finally {
    for (const uri of temp) FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {})
  }
}

// ─── Showing one on a card ───────────────────────────────────────────────────

const MAX_PARALLEL = 2
// A frame read from R2 that takes longer than this is given up on (the card
// keeps its play-icon placeholder).
const FRAME_TIMEOUT_MS = 8000

const made = new Map<string, string>()
const inflight = new Map<string, Promise<string | null>>()
let running = 0
const waiting: (() => void)[] = []

function thumbDir(): string | null {
  return FileSystem.cacheDirectory ? FileSystem.cacheDirectory + "clip-thumbs/" : null
}

async function withSlot<T>(work: () => Promise<T>): Promise<T> {
  // A full house waits for a slot to be handed over (running stays the same).
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve))
  else running++
  try {
    return await work()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

// The picture a card can show right now: the one saved with the clip, or one
// already made for it in this app session.
export function knownClipThumb(clip: ThumbClip): string | null {
  return parseVideoThumb(clip.thumb)?.url ?? made.get(clip.$id) ?? null
}

// A picture for the card: the saved one, else one made on this phone before,
// else a frame read from the clip in R2 (queued, two at a time). Null when
// none could be made.
export function loadClipThumb(clip: ThumbClip): Promise<string | null> {
  const known = knownClipThumb(clip)
  if (known) return Promise.resolve(known)
  const existing = inflight.get(clip.$id)
  if (existing) return existing
  const promise = (async () => {
    const dir = thumbDir()
    const file = dir ? `${dir}${clip.$id}.jpg` : null
    if (file && (await FileSystem.getInfoAsync(file).catch(() => null))?.exists) {
      made.set(clip.$id, file)
      return file
    }
    return withSlot(async () => {
      const frame = await Promise.race([
        VideoThumbnails.getThumbnailAsync(clip.url, { time: 1000, quality: 0.5 }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), FRAME_TIMEOUT_MS)),
      ])
      if (!frame) return null
      let uri = frame.uri
      if (dir && file) {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {})
        await FileSystem.moveAsync({ from: frame.uri, to: file })
          .then(() => { uri = file })
          .catch(() => {})
      }
      made.set(clip.$id, uri)
      return uri
    })
  })()
    .catch(() => null)
    .finally(() => { inflight.delete(clip.$id) })
  inflight.set(clip.$id, promise)
  return promise
}

// The clip was deleted: drop the picture made for it on this phone.
export function forgetClipThumb(id: string): void {
  made.delete(id)
  const dir = thumbDir()
  if (dir) FileSystem.deleteAsync(`${dir}${id}.jpg`, { idempotent: true }).catch(() => {})
}
