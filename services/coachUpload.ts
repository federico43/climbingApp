import { makeUploadThumb } from "@/services/clipThumbs"
import { markClipOpened } from "@/services/clipCache"
import { createVideoRow, deleteVideo, deleteVideoObject, getVideoById, putVideoObject, type VideoRow } from "@/services/videoStorage"
import type { ClipName } from "@/utils/coachClips"
import { ID } from "appwrite"
import { useSyncExternalStore } from "react"

// Videos a coach is adding for an athlete ("Add a video" on the athlete's
// Videos tab). The clip uploads while the coach already records feedback
// over the file on their phone, so the clip's id is picked up front and the
// feedback waits for its row (waitForCoachUpload).
//
// Kept in memory only, unlike the athletes' queue (videoUploadQueue.ts): the
// picked file stays in the coach's photo library, so if the app is closed
// mid-upload they pick it again. The athlete isn't told about the upload;
// they get one push, once the feedback is sent.

export type CoachUploadStatus = "uploading" | "uploaded" | "failed"

export interface CoachUpload {
  id: string
  // The clip as it will be saved; url and key are empty until it is.
  clip: VideoRow
  localUri: string
  // A frame of the clip for its tile, made when it was picked.
  picture: string | null
  status: CoachUploadStatus
  // 0-1.
  progress: number
}

let uploads: CoachUpload[] = []
const listeners = new Set<() => void>()
const running = new Map<string, Promise<VideoRow>>()
// Sent files whose row couldn't be saved: a retry only saves the row.
const sentFiles = new Map<string, { url: string; key: string; thumb: string | null }>()

function set(next: CoachUpload[]) {
  uploads = next
  listeners.forEach((l) => l())
}

function patch(id: string, change: Partial<CoachUpload>) {
  set(uploads.map((u) => (u.id === id ? { ...u, ...change } : u)))
}

const find = (id: string) => uploads.find((u) => u.id === id) ?? null

function run(id: string): Promise<VideoRow> {
  const existing = running.get(id)
  if (existing) return existing
  const upload = find(id)
  if (!upload) return Promise.reject(new Error("This video was removed."))
  if (upload.status === "uploaded") return Promise.resolve(upload.clip)
  patch(id, { status: "uploading", progress: sentFiles.has(id) ? 1 : 0 })
  const promise = (async () => {
    const { clip, localUri } = upload
    let sent = sentFiles.get(id)
    if (!sent) {
      let shown = 0
      const file = await putVideoObject(localUri, (fraction) => {
        // One update per percent, not per chunk.
        if (fraction - shown < 0.01) return
        shown = fraction
        patch(id, { progress: fraction })
      })
      sent = { ...file, thumb: await makeUploadThumb(localUri) }
      sentFiles.set(id, sent)
    }
    if (!find(id)) {
      // Removed while it was uploading.
      deleteVideoObject(sent.key).catch(() => {})
      throw new Error("This video was removed.")
    }
    const row = await createVideoRow(sent.url, sent.key, {
      rowId: id,
      athleteId: clip.userId,
      projectId: clip.projectId,
      projectName: clip.projectName,
      grade: clip.grade,
      durationSec: clip.durationSec,
      imported: true,
    }, sent.thumb).catch(async (e: any) => {
      // An earlier try saved the row but its answer never arrived.
      const saved = e?.code === 409 ? await getVideoById(id) : null
      if (!saved) throw e
      return saved
    })
    if (!find(id)) {
      deleteVideo(row).catch(() => {})
      throw new Error("This video was removed.")
    }
    patch(id, { status: "uploaded", progress: 1, clip: row })
    return row
  })()
    .catch((e: any) => {
      console.warn("[coachUpload] upload failed:", e?.message ?? e)
      patch(id, { status: "failed" })
      throw e
    })
    .finally(() => {
      running.delete(id)
      if (find(id)?.status !== "failed") sentFiles.delete(id)
    })
  running.set(id, promise)
  return promise
}

export function startCoachUpload(params: {
  athleteId: string
  localUri: string
  picture: string | null
  durationSec: number | null
  name: ClipName
}): CoachUpload {
  const id = ID.unique()
  const upload: CoachUpload = {
    id,
    clip: {
      $id: id, $createdAt: new Date().toISOString(), userId: params.athleteId, url: "", key: "",
      ...params.name,
      ...(params.durationSec != null ? { durationSec: params.durationSec } : {}),
      imported: true,
    },
    localUri: params.localUri,
    picture: params.picture,
    status: "uploading",
    progress: 0,
  }
  set([upload, ...uploads])
  // It's already on this phone: no background download for it.
  markClipOpened(id).catch(() => {})
  run(id).catch(() => {})
  return upload
}

export function retryCoachUpload(id: string): void {
  run(id).catch(() => {})
}

// The saved clip, once it's up. A failed upload is tried once more here.
export function waitForCoachUpload(id: string): Promise<VideoRow> {
  return run(id)
}

// Drops it from this phone's list. One still uploading is cleaned up when it
// ends; an uploaded clip's row is the caller's to delete.
export function forgetCoachUpload(id: string): void {
  const sent = sentFiles.get(id)
  if (sent && !running.has(id)) {
    sentFiles.delete(id)
    deleteVideoObject(sent.key).catch(() => {})
  }
  set(uploads.filter((u) => u.id !== id))
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
const snapshot = () => uploads

export function useCoachUploads(): CoachUpload[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
