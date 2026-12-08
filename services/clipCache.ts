import AsyncStorage from "@react-native-async-storage/async-storage"
import { requireOptionalNativeModule } from "expo"
import * as FileSystem from "expo-file-system/legacy"
import { setVideoCacheSizeAsync, type VideoSource } from "expo-video"
import { Platform } from "react-native"
import { localCopyOfUpload } from "@/services/videoUploadQueue"
import {
  canCacheStream,
  clipFileName,
  pickPrefetch,
  planEviction,
  rememberOpened,
  type ClipRef,
} from "@/utils/clipCachePlan"

// How the app gets a clip on screen without the coach staring at
// "Downloading… %" first (docs: the "Faster athlete videos" options doc,
// options A and E):
//  - Watching streams the clip (streamSource): it starts after about a
//    second, and expo-video keeps what was watched in its own cache
//    (STREAM_CACHE_BYTES, least recently watched dropped first), so
//    reopening a clip is instant.
//  - A clip already on the phone plays from the file instead
//    (findClipOnPhone): one downloaded here before, or, for an athlete, their
//    own recording still in their library.
//  - Recording feedback needs the whole clip on the phone first, so it can't
//    pause mid-sentence for lack of network: downloadClip, with progress.
//  - prefetchClips downloads the newest clips the coach hasn't opened yet,
//    one at a time, while an athlete's Videos tab is open: on wifi only once
//    the app build can tell wifi from mobile data, on any connection until
//    then (see onWifi).
//    holdPrefetch pauses that while a clip is on screen, so a background
//    download never competes with the clip being watched.
// Files live in the cache folder (the OS may clear it when space runs low)
// and the oldest go once they pass MAX_CACHE_BYTES. All of it no-ops on web.
//
// Sizes: the coach mostly rewatches each athlete's 2-3 newest clips, and
// old clips are rarely opened again, so both caches stay small for phones
// with little free space. New clips are about 20 MB a minute.

export interface CacheableClip extends ClipRef {
  url: string
}

// Whole clips on the phone (feedback downloads and background ones).
const MAX_CACHE_BYTES = 200 * 1024 * 1024
// What expo-video keeps of streamed clips (its default is 1 GB).
const STREAM_CACHE_BYTES = 300 * 1024 * 1024
// The newest clips worth having ready when an athlete's Videos tab opens.
const PREFETCH_LIMIT = 3
// New clips (2.5 Mbps, see services/recordingQuality.ts) stay under this
// even at the 2-minute maximum. Older ones, recorded at the phone's default
// bitrate, can be 100+ MB: those are left for when the coach taps them.
const PREFETCH_MAX_BYTES = 45 * 1000 * 1000
const OPENED_KEY = "clipCache.opened.v1"

class DownloadCancelled extends Error {
  constructor() {
    super("Download cancelled")
  }
}

interface Download {
  clip: CacheableClip
  // Its own partial file, so a download that replaces a cancelled one of
  // the same clip never shares (or has deleted) the file it writes to.
  part: string
  resumable: FileSystem.DownloadResumable
  // Background (prefetch) downloads give way to the clip on screen and skip
  // big files; a feedback download (downloadClip) does neither.
  background: boolean
  cancelled: boolean
  listeners: Set<(fraction: number) => void>
  promise: Promise<string>
}

const downloads = new Map<string, Download>()
let queue: CacheableClip[] = []
// Too big or failed this app session: not tried again until the next launch.
const skipped = new Set<string>()
// Cache files played this app session: never trimmed while the app runs, so a
// clip on screen can't lose its file.
const played = new Set<string>()
let holds = 0
let pumping = false
let opened: string[] | null = null

function clipDir(): string | null {
  return FileSystem.cacheDirectory ? FileSystem.cacheDirectory + "clips/" : null
}

function clipFileUri(clip: CacheableClip): string | null {
  const dir = clipDir()
  return dir ? dir + clipFileName(clip.$id, clip.url) : null
}

// Caps expo-video's cache of streamed clips (the setting persists). It can
// only change while no video player exists, so this runs once at app start,
// before any screen renders (app/_layout.tsx).
export function limitStreamCache(): void {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return
  setVideoCacheSizeAsync(STREAM_CACHE_BYTES).catch((e: any) =>
    console.warn("[clipCache] could not set the video cache size:", e?.message ?? e)
  )
}

// What the player streams a remote clip from: expo-video's cache keeps the
// watched part on the phone (where the clip's format allows it, see
// canCacheStream).
export function streamSource(url: string): VideoSource {
  return canCacheStream(url) ? { uri: url, useCaching: true } : { uri: url }
}

// The clip's file when it's fully downloaded here, else null.
export async function getCachedClip(clip: CacheableClip): Promise<string | null> {
  const uri = clipFileUri(clip)
  if (!uri) return null
  const info = await FileSystem.getInfoAsync(uri).catch(() => null)
  return info?.exists ? uri : null
}

// A whole copy of the clip on this phone, if there is one: downloaded here
// (prefetch, earlier feedback), or the athlete's own recording that it was
// uploaded from.
export async function findClipOnPhone(clip: CacheableClip): Promise<string | null> {
  const cached = await getCachedClip(clip)
  if (cached) {
    played.add(clipFileName(clip.$id, clip.url))
    return cached
  }
  return localCopyOfUpload(clip.$id).catch(() => null)
}

async function loadOpened(): Promise<string[]> {
  if (opened) return opened
  try {
    const raw = await AsyncStorage.getItem(OPENED_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    opened = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []
  } catch {
    opened = []
  }
  return opened
}

// The coach opened this clip: it no longer needs a background download.
export async function markClipOpened(id: string): Promise<void> {
  queue = queue.filter((c) => c.$id !== id)
  const next = rememberOpened(await loadOpened(), id)
  opened = next
  await AsyncStorage.setItem(OPENED_KEY, JSON.stringify(next)).catch((e) =>
    console.warn("[clipCache] could not save opened clips:", e?.message ?? e),
  )
}

function startDownload(clip: CacheableClip, background: boolean): Download {
  const dir = clipDir()
  const uri = clipFileUri(clip)
  if (!dir || !uri) throw new Error("No cache folder on this platform")
  const part = `${uri}.${Date.now()}.part`
  let tooBig = false
  const download: Download = {
    clip,
    part,
    resumable: FileSystem.createDownloadResumable(clip.url, part, {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
      if (totalBytesExpectedToWrite <= 0) return
      if (download.background && totalBytesExpectedToWrite > PREFETCH_MAX_BYTES) {
        if (!tooBig) {
          tooBig = true
          download.cancelled = true
          download.resumable.cancelAsync().catch(() => {})
        }
        return
      }
      for (const listener of download.listeners) listener(totalBytesWritten / totalBytesExpectedToWrite)
    }),
    background,
    cancelled: false,
    listeners: new Set(),
    promise: Promise.resolve(""),
  }
  download.promise = (async () => {
    try {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {})
      const result = await download.resumable.downloadAsync()
      if (tooBig) skipped.add(clip.$id)
      // downloadAsync resolves with nothing when the download was cancelled.
      if (!result || download.cancelled) throw new DownloadCancelled()
      if (result.status < 200 || result.status >= 300) throw new Error(`Download failed (${result.status})`)
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {})
      await FileSystem.moveAsync({ from: part, to: uri })
      if (!download.background) played.add(clipFileName(clip.$id, clip.url))
      trimCache().catch((e) => console.warn("[clipCache] trim failed:", e?.message ?? e))
      return uri
    } catch (e) {
      FileSystem.deleteAsync(part, { idempotent: true }).catch(() => {})
      throw download.cancelled ? new DownloadCancelled() : e
    } finally {
      if (downloads.get(clip.$id) === download) downloads.delete(clip.$id)
    }
  })()
  downloads.set(clip.$id, download)
  return download
}

// The whole clip onto the phone now (the coach is about to record feedback
// over it). Takes over a background download of the same clip instead of
// starting a second one. `cancel` stops it, e.g. when the player closes.
export function downloadClip(
  clip: CacheableClip,
  onProgress?: (fraction: number) => void,
): { promise: Promise<string>; cancel: () => void } {
  let download: Download
  try {
    const running = downloads.get(clip.$id)
    if (running && !running.cancelled) {
      running.background = false
      download = running
    } else {
      download = startDownload(clip, false)
    }
  } catch (e) {
    return { promise: Promise.reject(e), cancel: () => {} }
  }
  if (onProgress) download.listeners.add(onProgress)
  return {
    promise: download.promise,
    cancel: () => {
      if (onProgress) download.listeners.delete(onProgress)
      if (download.cancelled) return
      download.cancelled = true
      download.resumable.cancelAsync().catch(() => {})
    },
  }
}

// ─── Background downloads (option E) ───────────────────────────────────────────

interface NetworkModule {
  getNetworkStateAsync(): Promise<{ type?: string }>
}

// What background downloads do on an app build that can't tell wifi from
// mobile data (see onWifi). Federico's pick (2026-12-08): run on any
// connection until a build can (the caps above keep it to 3 clips under
// 45 MB each per athlete); false = wait for that build.
const PREFETCH_WITHOUT_WIFI_CHECK = true

// Background downloads only run on wifi (or a cable). Telling wifi from
// mobile data needs the expo-network native module, which the current app
// builds don't have: until one does (npx expo install expo-network before the
// next eas build), PREFETCH_WITHOUT_WIFI_CHECK decides.
async function onWifi(): Promise<boolean> {
  const network = requireOptionalNativeModule<NetworkModule>("ExpoNetwork")
  if (!network) return PREFETCH_WITHOUT_WIFI_CHECK
  try {
    const { type } = await network.getNetworkStateAsync()
    return type === "WIFI" || type === "ETHERNET"
  } catch {
    return false
  }
}

async function cachedIds(clips: CacheableClip[]): Promise<Set<string>> {
  const ids = new Set<string>()
  await Promise.all(
    clips.map(async (c) => {
      if (await getCachedClip(c)) ids.add(c.$id)
    }),
  )
  return ids
}

// Queue the newest clips the coach hasn't opened (see pickPrefetch) for a
// background download. Safe to call on every visit to a Videos tab.
export async function prefetchClips(clips: CacheableClip[]): Promise<void> {
  if (!clipDir() || clips.length === 0) return
  if (!(await onWifi())) {
    if (__DEV__) console.log("[clipCache] not on wifi: no background downloads")
    return
  }
  const [openedIds, cached] = await Promise.all([loadOpened(), cachedIds(clips)])
  const ids = pickPrefetch(clips, { opened: new Set(openedIds), cached, skipped, limit: PREFETCH_LIMIT })
  const byId = new Map(clips.map((c) => [c.$id, c]))
  for (const id of ids) {
    if (downloads.has(id) || queue.some((c) => c.$id === id)) continue
    const clip = byId.get(id)
    if (clip) queue.push(clip)
  }
  pump()
}

async function pump(): Promise<void> {
  if (pumping) return
  pumping = true
  try {
    while (holds === 0 && queue.length > 0) {
      const clip = queue.shift()!
      if ((await loadOpened()).includes(clip.$id) || downloads.has(clip.$id) || (await getCachedClip(clip))) continue
      // The coach may have left wifi since the clip was queued.
      if (!(await onWifi())) {
        queue = []
        break
      }
      try {
        await startDownload(clip, true).promise
        console.log("[clipCache] ready ahead of time:", clip.$id)
      } catch (e: any) {
        if (!(e instanceof DownloadCancelled)) {
          skipped.add(clip.$id)
          console.warn("[clipCache] background download failed:", clip.$id, e?.message ?? e)
        }
      }
    }
  } finally {
    pumping = false
  }
}

// While a clip is on screen, background downloads wait: the one in flight is
// dropped and queued again. Returns the release; the queue resumes when the
// last hold is released.
export function holdPrefetch(): () => void {
  holds++
  for (const download of downloads.values()) {
    if (!download.background || download.cancelled) continue
    download.cancelled = true
    download.resumable.cancelAsync().catch(() => {})
    if (!skipped.has(download.clip.$id)) queue.unshift(download.clip)
  }
  let released = false
  return () => {
    if (released) return
    released = true
    holds = Math.max(0, holds - 1)
    if (holds === 0) pump()
  }
}

// The clip was deleted: drop its file too.
export async function removeCachedClip(clip: CacheableClip): Promise<void> {
  queue = queue.filter((c) => c.$id !== clip.$id)
  const uri = clipFileUri(clip)
  if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {})
}

async function trimCache(): Promise<void> {
  const dir = clipDir()
  if (!dir) return
  const names = await FileSystem.readDirectoryAsync(dir)
  const files = (
    await Promise.all(
      names.map(async (name) => {
        const info = await FileSystem.getInfoAsync(dir + name).catch(() => null)
        if (!info?.exists || info.isDirectory) return null
        return { name, size: info.size ?? 0, modifiedAt: info.modificationTime ?? 0 }
      }),
    )
  ).filter((f): f is { name: string; size: number; modifiedAt: number } => f !== null)
  // Downloads still running keep their partial file (a partial file left by
  // an app that was killed mid-download goes like any other old file), and
  // clips played this session keep theirs.
  const keep = new Set([...played, ...[...downloads.values()].map((d) => d.part.slice(dir.length))])
  for (const name of planEviction(files, MAX_CACHE_BYTES, keep)) {
    await FileSystem.deleteAsync(dir + name, { idempotent: true }).catch(() => {})
  }
}
