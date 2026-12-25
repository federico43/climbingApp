import { account, functions, tablesDB } from "@/components/AppWrite"
import { DATABASE_ID, deleteStorageFile, listAllRows } from "@/services/BoulderGraphService"
import { unknownColumn } from "@/utils/appwriteErrors"
import { parseVideoThumb } from "@/utils/videoThumb"
import { ExecutionMethod, ID, Query } from "appwrite"
import * as FileSystem from "expo-file-system/legacy"

// Deployed Appwrite Function ID for the R2 presign function (fill after deploy).
export const VIDEO_PRESIGN_FUNCTION_ID = "6a3ed6810015d04807b4"

// Appwrite table holding only metadata — the video bytes live in Cloudflare R2.
export const VIDEOS_TABLE = "videos"

export interface VideoRow {
  $id: string
  $createdAt: string
  userId: string
  url: string          // public R2 playback URL
  key: string          // R2 object key (for later deletion / pruning)
  blockType?: string
  projectId?: string
  projectName?: string
  grade?: string
  durationSec?: number
  // Pulled in from the camera roll rather than recorded live during a block.
  imported?: boolean
  // Small picture + displayed size, made on the athlete's phone at upload
  // (JSON, utils/videoThumb.ts). Unset on older clips.
  thumb?: string | null
}

export interface VideoMeta {
  // Row id to create the metadata row with, picked by the caller so it can
  // link the clip (e.g. from a project attempt) before the upload finishes.
  rowId?: string
  blockType?: string
  projectId?: string
  projectName?: string
  grade?: string
  durationSec?: number
  imported?: boolean
  // Whose clip it is, when a coach adds one for an athlete
  // (services/coachUpload.ts). Default: the signed-in user.
  athleteId?: string
}

interface PresignResult { uploadUrl: string; publicUrl: string; key: string; contentType: string }

export const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v"]

// Container extension of a clip uri, defaulting to mp4 when it has none we
// recognize. Shared by local saving and upload so both agree on the format.
export function videoExtOf(uri: string): string {
  const m = /\.([a-zA-Z0-9]+)(?:\?|$)/.exec(uri)
  const ext = (m?.[1] ?? "").toLowerCase()
  return VIDEO_EXTENSIONS.includes(ext) ? ext : "mp4"
}

// Ask the function for a short-lived presigned PUT URL + the final public URL.
// `image` puts the object under images/ with an image content type (a clip's
// thumbnail picture).
async function requestUploadUrl(ext: string, kind: "video" | "image" = "video"): Promise<PresignResult> {
  if (!VIDEO_PRESIGN_FUNCTION_ID) throw new Error("Video upload is not configured yet.")
  const startedAt = Date.now()
  const execution = await functions.createExecution({
    functionId: VIDEO_PRESIGN_FUNCTION_ID,
    body: JSON.stringify(kind === "image" ? { ext, kind } : { ext }),
    async: false,
    method: ExecutionMethod.POST,
  })
  console.log("[upload] presign execution returned after", Date.now() - startedAt, "ms, status:", execution.responseStatusCode)
  if (execution.responseStatusCode < 200 || execution.responseStatusCode >= 300) {
    const payload = execution.responseBody ? JSON.parse(execution.responseBody) : {}
    throw new Error(payload?.error ?? `Presign failed (status ${execution.responseStatusCode})`)
  }
  return JSON.parse(execution.responseBody) as PresignResult
}

// Save the metadata row (the bytes are already in R2). `thumb`: the clip's
// picture and size (utils/videoThumb.ts), when it could be made.
export async function createVideoRow(url: string, key: string, meta: VideoMeta, thumb?: string | null): Promise<VideoRow> {
  const userId = meta.athleteId ?? (await account.get()).$id
  const data: any = { userId, url, key }
  if (meta.blockType) data.blockType = meta.blockType
  if (meta.projectId) data.projectId = meta.projectId
  if (meta.projectName) data.projectName = meta.projectName
  if (meta.grade) data.grade = meta.grade
  if (meta.durationSec != null) data.durationSec = Math.round(meta.durationSec)
  if (meta.imported) data.imported = true
  if (thumb) data.thumb = thumb
  const rowId = meta.rowId ?? ID.unique()
  try {
    const row = await tablesDB.createRow({ databaseId: DATABASE_ID, tableId: VIDEOS_TABLE, rowId, data })
    return row as unknown as VideoRow
  } catch (e: any) {
    // No `thumb` column yet (scripts/video-thumbs/create-column.mjs): save
    // the clip without it, and drop the picture nobody will point to.
    if (!data.thumb || unknownColumn(e?.message) !== "thumb") throw e
    console.warn("[upload] videos.thumb column missing, saving the clip without its picture")
    const pictureUrl = parseVideoThumb(data.thumb)?.url
    if (pictureUrl) deleteStorageFile(pictureUrl).catch(() => {})
    delete data.thumb
    const row = await tablesDB.createRow({ databaseId: DATABASE_ID, tableId: VIDEOS_TABLE, rowId, data })
    return row as unknown as VideoRow
  }
}

// Presign → PUT the file straight to R2. Foreground session on purpose: a
// background URLSession (expo-file-system's iOS default) keeps uploading
// while JS is suspended, so the follow-up step (creating the row the coach
// sees) only ran whenever the athlete reopened the app — or never, if the
// app was killed. A foreground upload that gets cut off just fails, and the
// upload queue (services/videoUploadQueue.ts) retries it with a fresh URL.
// `onProgress` gets the share of the file sent so far (0-1).
export async function putVideoObject(localUri: string, onProgress?: (fraction: number) => void): Promise<{ url: string; key: string }> {
  const { uploadUrl, publicUrl, key, contentType } = await requestUploadUrl(videoExtOf(localUri))
  const startedAt = Date.now()
  const options: FileSystem.FileSystemUploadOptions = {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
    headers: { "Content-Type": contentType },
  }
  const result = onProgress
    ? await FileSystem.createUploadTask(uploadUrl, localUri, options, ({ totalBytesSent, totalBytesExpectedToSend }) => {
        if (totalBytesExpectedToSend > 0) onProgress(Math.min(1, totalBytesSent / totalBytesExpectedToSend))
      }).uploadAsync()
    : await FileSystem.uploadAsync(uploadUrl, localUri, options)
  if (!result) throw new Error("The upload was cancelled")
  console.log("[upload] R2 PUT returned after", Date.now() - startedAt, "ms, status:", result.status)
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`R2 upload failed (${result.status})`)
  }
  return { url: publicUrl, key }
}

// A clip's thumbnail picture (a small JPEG) to R2, next to project and
// exercise photos under images/. Foreground for the same reason as the clip.
export async function putThumbObject(localUri: string): Promise<string> {
  const { uploadUrl, publicUrl, contentType } = await requestUploadUrl("jpg", "image")
  const result = await FileSystem.uploadAsync(uploadUrl, localUri, {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
    headers: { "Content-Type": contentType },
  })
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`R2 thumbnail upload failed (${result.status})`)
  }
  return publicUrl
}

// Coach: list a given athlete's clips, newest first.
export async function getVideosByUserId(userId: string): Promise<VideoRow[]> {
  return listAllRows<VideoRow>(VIDEOS_TABLE, [Query.equal("userId", userId), Query.orderDesc("$createdAt")])
}

// One clip by row id (e.g. the videoId a project attempt links to); null
// when it doesn't exist — the upload may have failed or not finished yet.
export async function getVideoById(id: string): Promise<VideoRow | null> {
  try {
    const row = await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: VIDEOS_TABLE, rowId: id })
    return row as unknown as VideoRow
  } catch {
    return null
  }
}

// Athlete's own clips, including those their coach added for them. Screens
// the athlete sees hide those until there's feedback (utils/coachClips.ts).
export async function getMyVideos(): Promise<VideoRow[]> {
  const user = await account.get()
  return getVideosByUserId(user.$id)
}

export async function deleteVideoRow(id: string): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: VIDEOS_TABLE, rowId: id })
}

// Ask the function to delete the actual file from R2 (the device has no R2 keys).
export async function deleteVideoObject(key: string): Promise<void> {
  if (!VIDEO_PRESIGN_FUNCTION_ID || !key) return
  const execution = await functions.createExecution({
    functionId: VIDEO_PRESIGN_FUNCTION_ID,
    body: JSON.stringify({ action: "delete", key }),
    async: false,
    method: ExecutionMethod.POST,
  })
  if (execution.responseStatusCode < 200 || execution.responseStatusCode >= 300) {
    const payload = execution.responseBody ? JSON.parse(execution.responseBody) : {}
    throw new Error(payload?.error ?? `R2 delete failed (status ${execution.responseStatusCode})`)
  }
}

// Coach: fully remove a clip — the metadata row, the R2 object, its
// thumbnail picture, and any feedback left on it (rows + the coach's bubble
// recordings). The clip's row goes first (the user-visible part); the rest is
// best-effort so a transient failure can't block the delete or strand the row.
export async function deleteVideo(row: Pick<VideoRow, "$id" | "key" | "thumb">): Promise<void> {
  const feedback = await getFeedbackForVideo(row.$id).catch((e) => {
    console.warn("[video] could not load feedback to delete:", e?.message ?? e)
    return [] as VideoFeedbackRow[]
  })
  await deleteVideoRow(row.$id)
  const cleanup: Promise<void>[] = [deleteVideoObject(row.key)]
  const pictureUrl = parseVideoThumb(row.thumb)?.url
  if (pictureUrl) cleanup.push(deleteStorageFile(pictureUrl))
  for (const fb of feedback) {
    cleanup.push(tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: FEEDBACK_TABLE, rowId: fb.$id }).then(() => {}))
    cleanup.push(deleteVideoObject(fb.bubbleVideoKey))
  }
  Promise.allSettled(cleanup).then((results) => {
    for (const r of results) {
      if (r.status === "rejected") console.warn("[video] cleanup after delete failed:", r.reason?.message ?? r.reason)
    }
  })
}

// ─── Coach feedback on a clip ──────────────────────────────────────────────────
// A coach records a short narrated review: their camera+mic bubble records
// while they play/pause/seek the athlete's clip and draw over it. Every one
// of those actions is timestamped into a `timeline`, so the athlete's replay
// can drive the reference clip and the drawing overlay off the bubble
// recording's own clock instead of needing a single flattened video file.
// Strokes stay vector (fractional coordinates, like the spray-wall hold
// placement) so they redraw crisply at any screen size.

export const FEEDBACK_TABLE = "video_feedback"

export interface Stroke {
  color: string
  // Fractional (0-1) coordinates relative to the video frame, so the path
  // redraws correctly regardless of the viewer's screen size.
  points: { x: number; y: number }[]
}

// One coach action during the recording, timestamped relative to when the
// bubble recording started (`atMs`). `undo` is needed as its own verb (not
// reconstructible from stroke/clear alone) because DrawingCanvas reports the
// whole strokes array on every change, not a delta.
export type TimelineEvent =
  | { type: "play" | "pause" | "seek"; atMs: number; videoPositionMs: number }
  | { type: "stroke"; atMs: number; stroke: Stroke }
  | { type: "clear" | "undo"; atMs: number }

export interface VideoFeedbackRow {
  $id: string
  $createdAt: string
  videoId: string
  athleteId: string
  coachId: string
  bubbleVideoUrl: string
  bubbleVideoKey: string
  bubbleDurationMs: number
  timeline: TimelineEvent[]
  viewed: boolean
}

function parseFeedbackRow(row: any): VideoFeedbackRow {
  let timeline: TimelineEvent[] = []
  try { timeline = JSON.parse(row.timeline ?? "[]") } catch {}
  return { ...row, timeline, viewed: row.viewed === "true" } as VideoFeedbackRow
}

// Upload the coach's recorded bubble video to R2 (same presign pipeline as
// the athlete's clips).
export async function uploadBubbleVideo(localUri: string, onProgress?: (fraction: number) => void): Promise<{ url: string; key: string }> {
  console.log("[feedback] uploadBubbleVideo:", localUri)
  return putVideoObject(localUri, onProgress)
}

export async function createVideoFeedback(params: {
  video: Pick<VideoRow, "$id" | "userId">
  bubbleVideoUrl: string
  bubbleVideoKey: string
  bubbleDurationMs: number
  timeline: TimelineEvent[]
}): Promise<VideoFeedbackRow> {
  const coach = await account.get()
  const data = {
    videoId: params.video.$id,
    athleteId: params.video.userId,
    coachId: coach.$id,
    bubbleVideoUrl: params.bubbleVideoUrl,
    bubbleVideoKey: params.bubbleVideoKey,
    bubbleDurationMs: params.bubbleDurationMs,
    timeline: JSON.stringify(params.timeline),
    viewed: "false",
  }
  const startedAt = Date.now()
  const row = await tablesDB.createRow({
    databaseId: DATABASE_ID, tableId: FEEDBACK_TABLE, rowId: ID.unique(), data,
  })
  console.log("[feedback] createVideoFeedback: row created after", Date.now() - startedAt, "ms")
  return parseFeedbackRow(row)
}

// All feedback for one clip, newest first (usually just one).
export async function getFeedbackForVideo(videoId: string): Promise<VideoFeedbackRow[]> {
  const rows = await listAllRows<any>(FEEDBACK_TABLE, [Query.equal("videoId", videoId), Query.orderDesc("$createdAt")])
  return rows.map(parseFeedbackRow)
}

// Athlete: every piece of feedback left on any of their clips, newest first.
export async function getFeedbackForAthlete(athleteId: string): Promise<VideoFeedbackRow[]> {
  const rows = await listAllRows<any>(FEEDBACK_TABLE, [Query.equal("athleteId", athleteId), Query.orderDesc("$createdAt")])
  return rows.map(parseFeedbackRow)
}

export async function markFeedbackViewed(id: string): Promise<void> {
  await tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: FEEDBACK_TABLE, rowId: id, data: { viewed: "true" },
  })
}
