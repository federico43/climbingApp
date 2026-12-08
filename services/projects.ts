// The athlete's projects (utils/projects.ts) on the phone and on their
// `users` row (TEXT column `project`, scripts/project-guide/create-column.mjs).
// Same pattern as the next-session tasks (services/sessionTasks.ts): the
// phone copy is written first, so it works offline and before the column
// exists; the newer copy wins on load; saves run one after another.
//
// Reads: Home already reads the athlete's row and hands the column over
// (takeServerProjects), so the project block and the Home cards usually
// need no read of their own; otherwise one row read per sign-in.
// Best effort: never throws.

import { tablesDB } from "@/components/AppWrite"
import { DATABASE_ID, USERS_TABLE } from "@/services/BoulderGraphService"
import { isCoachBlock, type CoachEvent } from "@/utils/projectCoach"
import {
  coachRun, EMPTY_LIST, listAfterRuns, newerList, parseProjectList, serializeProjectList, type CoachRun, type ProjectList,
} from "@/utils/projects"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useEffect, useSyncExternalStore } from "react"

const key = (userId: string) => `projects.${userId}`

interface Snapshot {
  userId: string | null
  list: ProjectList
  ready: boolean           // the server's copy has been read (or failed)
}

let snap: Snapshot = { userId: null, list: EMPTY_LIST, ready: false }
let loading: Promise<void> | null = null
let serverSeen = false
const listeners = new Set<() => void>()

function set(next: Partial<Snapshot>) {
  snap = { ...snap, ...next }
  listeners.forEach((l) => l())
}

async function loadLocal(userId: string): Promise<ProjectList> {
  try {
    return parseProjectList(await AsyncStorage.getItem(key(userId)))
  } catch {
    return EMPTY_LIST
  }
}

async function saveLocal(userId: string, l: ProjectList): Promise<void> {
  try {
    await AsyncStorage.setItem(key(userId), serializeProjectList(l))
  } catch { /* best effort */ }
}

async function saveServer(userId: string, l: ProjectList): Promise<void> {
  try {
    await tablesDB.updateRow({
      databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId,
      data: { project: serializeProjectList(l) },
    })
  } catch (e) {
    // No connection, or the column isn't there yet: the phone copy stays,
    // and the next load pushes it up.
    console.log("projects: server save failed", e)
  }
}

let chain: Promise<void> = Promise.resolve()
function queue(job: () => Promise<void>): Promise<void> {
  chain = chain.then(job, job)
  return chain
}

function switchUser(userId: string) {
  if (snap.userId === userId) return
  loading = null
  serverSeen = false
  set({ userId, list: EMPTY_LIST, ready: false })
}

// The server's copy against what we have: the newer wins, and the other
// side is brought up to date.
function reconcile(userId: string, server: ProjectList) {
  serverSeen = true
  const best = newerList(snap.list, server)
  if (best === snap.list && snap.list.updatedAt > server.updatedAt) queue(() => saveServer(userId, snap.list))
  else if (best === server && server.updatedAt > snap.list.updatedAt) queue(() => saveLocal(userId, server))
  set({ list: best, ready: true })
}

// Load once per user per app run: the phone copy, then (unless Home has
// handed the row over) the row.
export function ensureProjects(userId: string): Promise<void> {
  switchUser(userId)
  if (loading) return loading
  loading = (async () => {
    const local = await loadLocal(userId)
    if (snap.userId !== userId) return
    set({ list: newerList(snap.list, local) })
    if (serverSeen) { set({ ready: true }); return }
    try {
      const row: any = await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId })
      if (snap.userId !== userId) return
      reconcile(userId, parseProjectList(row?.project))
    } catch {
      if (snap.userId === userId) set({ ready: true })
    }
  })()
  return loading
}

// Home read the athlete's row anyway: take its `project` column from there.
export function takeServerProjects(userId: string, raw: unknown) {
  switchUser(userId)
  const server = parseProjectList(raw)
  const apply = () => { if (snap.userId === userId) reconcile(userId, server) }
  // After the phone copy, so an offline change on the phone isn't lost.
  if (loading) loading.then(apply)
  else {
    loading = (async () => {
      const local = await loadLocal(userId)
      if (snap.userId !== userId) return
      set({ list: newerList(snap.list, local) })
    })()
    loading.then(apply)
  }
}

export function saveProjects(userId: string, l: ProjectList): Promise<void> {
  if (snap.userId === userId) set({ list: l })
  return queue(async () => {
    await saveLocal(userId, l)
    await saveServer(userId, l)
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
const getSnap = () => snap

// The signed-in athlete's projects, loading them the first time.
export function useProjects(userId: string | null): Snapshot {
  const s = useSyncExternalStore(subscribe, getSnap, getSnap)
  useEffect(() => {
    if (userId) ensureProjects(userId)
  }, [userId])
  return s.userId === userId ? s : { userId, list: EMPTY_LIST, ready: false }
}

// A saved workout (WorkoutContext): each Project block worked on a project
// (two blocks = two projects, Federico 2026-12-08); each one moves on with
// what its block ended on. A cancelled workout changes nothing.
export async function saveProjectsAfterSession(
  userId: string | null, protocol: any[],
  attempts: { blockIndex: number; pe?: CoachEvent; videoId?: string; timestamp?: number }[],
  skipped: Set<number>,
): Promise<void> {
  if (!userId) return
  const runs = protocol
    .map((b, i) => (!skipped.has(i) && isCoachBlock(b) ? coachRun(attempts, i) : null))
    .filter((r): r is CoachRun => !!r)
  if (!runs.length) return
  await ensureProjects(userId)
  await saveProjects(userId, listAfterRuns(snap.list, runs, Date.now()))
}
