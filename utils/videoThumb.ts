// The `videos.thumb` column (text, optional): a small picture of the clip
// plus the clip's displayed width and height, made on the athlete's phone
// when the clip uploads (services/videoUploadQueue.ts), so the coach's
// Videos tab and the feedback screens don't read every clip from R2 just to
// show a frame or learn its shape. Stored as JSON:
//   {"url":"https://…/images/<user>/….jpg","w":720,"h":1280}
// Clips uploaded before the column existed have none. Pure, so it runs under
// the plain-node tests (scripts/progression-tests/clipCache.test.ts).

export interface VideoThumb {
  url: string
  // The clip's size as it displays (rotation applied), not the picture's.
  width: number
  height: number
}

export function parseVideoThumb(raw: unknown): VideoThumb | null {
  if (typeof raw !== "string" || raw === "") return null
  try {
    const value = JSON.parse(raw)
    if (typeof value?.url !== "string" || !/^https?:\/\//i.test(value.url)) return null
    const width = Number(value.w)
    const height = Number(value.h)
    if (!(width > 0) || !(height > 0)) return null
    return { url: value.url, width: Math.round(width), height: Math.round(height) }
  } catch {
    return null
  }
}

export function serializeVideoThumb(thumb: VideoThumb): string {
  return JSON.stringify({ url: thumb.url, w: Math.round(thumb.width), h: Math.round(thumb.height) })
}

// The thumbnail picture's size: the clip frame shrunk so its longer side is
// at most `maxSide` pixels, shape kept, never enlarged.
export function thumbPictureSize(width: number, height: number, maxSide = 640): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height, 1))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}
