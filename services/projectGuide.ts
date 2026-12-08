// The athlete's projects (utils/projectGuide.ts) on the phone and on their
// `users` row (TEXT column `project`, scripts/project-guide/create-column.mjs).
// Same pattern as the next-session tasks (services/sessionTasks.ts): the
// phone copy is written first, so it works offline and before the column
// exists; the newer copy wins on load; saves run one after another.
//
// Reads: one users-row read per sign-in, the first time a project block
// opens (the same read also gives the flash level for the colour picker).
// Best effort: never throws.

import { tablesDB } from "@/components/AppWrite"
import { DATABASE_ID, USERS_TABLE } from "@/services/BoulderGraphService"
import {
  EMPTY_RECORD, guideGoes, isGuideBlock, newerRecord, parseProjectRecord, recordAfterSession, serializeProjectRecord,
  type BlockGuide, type GoLike, type ProjectRecord,
} from "@/utils/projectGuide"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useEffect, useSyncExternalStore } from "react"

const key = (userId: string) => `projectGuide.${userId}`

interface Snapshot {
  userId: string | null
  record: ProjectRecord
  flash: string | null     // users.flashLevel, from the same read
  ready: boolean           // the server's copy has been read (or failed)
}

let snap: Snapshot = { userId: null, record: EMPTY_RECORD, flash: null, ready: false }
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

function set(next: Partial<Snapshot>) {
  snap = { ...snap, ...next }
  listeners.forEach((l) => l())
}

async function loadLocal(userId: string): Promise<ProjectRecord> {
  try {
    return parseProjectRecord(await AsyncStorage.getItem(key(userId)))
  } catch {
    return EMPTY_RECORD
  }
}

async function saveLocal(userId: string, r: ProjectRecord): Promise<void> {
  try {
    await AsyncStorage.setItem(key(userId), serializeProjectRecord(r))
  } catch { /* best effort */ }
}

async function saveServer(userId: string, r: ProjectRecord): Promise<void> {
  try {
    await tablesDB.updateRow({
      databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId,
      data: { project: serializeProjectRecord(r) },
    })
  } catch (e) {
    // No connection, or the column isn't there yet: the phone copy stays,
    // and the next load pushes it up.
    console.log("projectGuide: server save failed", e)
  }
}

let chain: Promise<void> = Promise.resolve()
function queue(job: () => Promise<void>): Promise<void> {
  chain = chain.then(job, job)
  return chain
}

// Load once per user per app run: the phone copy, then the row.
export function ensureProjectRecord(userId: string): Promise<void> {
  if (snap.userId === userId && loading) return loading
  set({ userId, record: EMPTY_RECORD, flash: null, ready: false })
  loading = (async () => {
    const local = await loadLocal(userId)
    if (snap.userId !== userId) return
    set({ record: newerRecord(snap.record, local) })
    try {
      const row: any = await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId })
      if (snap.userId !== userId) return
      const server = parseProjectRecord(row?.project)
      const best = newerRecord(snap.record, server)
      if (best === snap.record && snap.record.updatedAt > server.updatedAt) queue(() => saveServer(userId, snap.record))
      else if (best === server && server.updatedAt > snap.record.updatedAt) queue(() => saveLocal(userId, server))
      set({ record: best, flash: typeof row?.flashLevel === "string" ? row.flashLevel : null, ready: true })
    } catch {
      if (snap.userId === userId) set({ ready: true })
    }
  })()
  return loading
}

export function saveProjectRecord(userId: string, r: ProjectRecord): Promise<void> {
  if (snap.userId === userId) set({ record: r })
  return queue(async () => {
    await saveLocal(userId, r)
    await saveServer(userId, r)
  })
}

export function currentProjectRecord(): ProjectRecord {
  return snap.record
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
const getSnap = () => snap

// The signed-in athlete's projects, loading them the first time.
export function useProjectRecord(userId: string | null): Snapshot {
  const s = useSyncExternalStore(subscribe, getSnap, getSnap)
  useEffect(() => {
    if (userId) ensureProjectRecord(userId)
  }, [userId])
  return s.userId === userId ? s : { userId, record: EMPTY_RECORD, flash: null, ready: false }
}

// A finished workout (WorkoutContext): the project moves on with this
// session's goes and answers. Nothing to do when the workout had no guided
// project block, or none was set up.
export async function saveProjectAfterSession(
  userId: string | null, protocol: any[], attempts: (GoLike & { type?: string; blockIndex: number })[], skipped: Set<number>,
): Promise<void> {
  if (!userId) return
  let guide: BlockGuide | null = null
  protocol.forEach((b, i) => {
    if (!skipped.has(i) && isGuideBlock(b) && b.guide?.project) guide = b.guide
  })
  if (!guide) return
  const goes = guideGoes(attempts.filter((a) => !skipped.has(a.blockIndex)))
  await ensureProjectRecord(userId)
  await saveProjectRecord(userId, recordAfterSession(snap.record, guide, goes, Date.now()))
}
