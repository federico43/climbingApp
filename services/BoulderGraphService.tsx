import { account, tablesDB, storage, functions } from "@/components/AppWrite"
import { ExecutionMethod, ID, Query } from "appwrite"
import * as FileSystem from "expo-file-system/legacy"
import { isNetworkError } from "@/utils/network"
import { FOCUSES, type Focus, type LevelStep } from "@/utils/scProgression"
import { DEFAULT_START_TYPE, localDateStr, MAIN_CYCLE, type MainType, type PlanFocus, type PlanKind, type ScPattern } from "@/utils/planRotation"
import { parsePauses, type PlanPause } from "@/utils/planPauses"
import { parseTraits, serializeTraits, type PlanTraits } from "@/utils/planTraits"
import { hasStructures, parseStructures, type SessionStructures } from "@/utils/sessionStructure"
import { parseMaxLog, withNewMax, type MaxSource } from "@/utils/edgeWarmup"
import type { SavedBands } from "@/utils/bands"
import { parseHangLog, withHangMax } from "@/utils/maxHangs"
import type { SavedPullupTest } from "@/utils/pullupAssessment"
import { unknownColumn } from "@/utils/appwriteErrors"
import { cachedRows, filtersOf, type Signature } from "@/utils/readCache"
import { currentGymId, inCurrentGym } from "@/utils/gymScope"

export const DATABASE_ID   = "68bd9dd7003c15f7147e"
export const MEDIA_BUCKET_ID = "6a19e3a8002f3a83e640"
export const BOULDER_TABLE = "boulders_realizados"
export const LEVEL_TABLE = "niveles_boulder"
export const USERS_TABLE = "users"
export const SESSION_TABLE = "workoutsession"
export const PROTOCOLS_TABLE = "protocol"
export const BLOCKS_TABLE = "blocks"
// Table must exist in Appwrite with columns: name (string), holds (string)
export const SPRAY_ROUTES_TABLE = "spray_routes"
// Table must exist in Appwrite with columns: name (string), imageUri (string)
export const SPRAY_WALLS_TABLE = "spray_walls"
// Table must exist in Appwrite with columns: userId (string), date (string,
// "YYYY-MM-DD"), restRating (integer, 1-5), ate (boolean)
export const CHECKIN_TABLE = "checkins"

// Cursor-paginate a table to fetch EVERY row. Appwrite caps a single request
// (default 25, max 100), so callers that expect the full collection must page
// through it — otherwise large libraries/histories get silently truncated.
// `baseQueries` must include the sort order (needed for stable cursoring) and
// any filters, but NOT a limit.
// Reads within a few minutes share one fetch; after that one row says
// whether the list changed, and only new or edited rows are read
// (utils/readCache.ts): every row returned is a billed Appwrite database read.
export function listAllRows<T>(tableId: string, baseQueries: any[] = []): Promise<T[]> {
  return cachedRows<T>(tableId, baseQueries, () => fetchAllRows<T>(tableId, baseQueries), {
    check: () => newestRow(tableId, baseQueries),
    delta: (since) => fetchAllRows<T>(tableId, [...baseQueries, Query.greaterThan("$updatedAt", since)]),
  })
}

// The same rows as `baseQueries`, in one: how many match and the newest
// $updatedAt among them (readCache's check).
async function newestRow(tableId: string, baseQueries: any[]): Promise<Signature> {
  const response = await tablesDB.listRows({
    databaseId: DATABASE_ID, tableId,
    queries: [...filtersOf(baseQueries), Query.orderDesc("$updatedAt"), Query.limit(1)],
  })
  return { count: response.total, newest: (response.rows[0] as any)?.$updatedAt ?? "" }
}

async function fetchAllRows<T>(tableId: string, baseQueries: any[]): Promise<T[]> {
  const all: T[] = []
  let cursor: string | undefined
  for (;;) {
    const queries = [...baseQueries, Query.limit(100)]
    if (cursor) queries.push(Query.cursorAfter(cursor))
    const response = await tablesDB.listRows({ databaseId: DATABASE_ID, tableId, queries })
    const rows = response.rows as unknown as T[]
    all.push(...rows)
    if (rows.length < 100) break
    cursor = (rows[rows.length - 1] as any).$id
  }
  return all
}

// ─── Storage helpers ──────────────────────────────────────────────────────────
// Photos (spray wall / project / exercise images) upload straight to Cloudflare
// R2 via a presigned URL — same pipeline and the same Appwrite Function as
// video (see services/videoStorage.ts), just with kind: "image". The bytes
// never pass through Appwrite, so they don't count against its bandwidth quota.

// Same Appwrite Function as VIDEO_PRESIGN_FUNCTION_ID in services/videoStorage.ts
// (kept as its own constant here to avoid a circular import — videoStorage.ts
// already imports DATABASE_ID from this file).
const PHOTO_PRESIGN_FUNCTION_ID = "6a3ed6810015d04807b4"

// Project cover photos and exercise demo photos uploaded before the R2 switch
// are still sitting in Appwrite Storage (spray wall photos are already fully
// migrated — see scripts/migrate-photos-to-r2). Rather than keep paying
// Appwrite bandwidth to serve those until they're migrated too, blank them
// out here so every screen's existing `photoUri ? <Image/> : <fallback>`
// check just renders the fallback instead.
function isAppwriteStorageUrl(url?: string): boolean {
  return typeof url === "string" && url.includes("/storage/buckets/")
}
function hideAppwriteHostedPhoto<T>(row: T, field: keyof T): T {
  const url = row[field] as unknown as string | undefined
  return isAppwriteStorageUrl(url) ? { ...row, [field]: undefined } : row
}

interface PhotoPresignResult { uploadUrl: string; publicUrl: string; contentType: string }

async function requestPhotoUploadUrl(ext: string): Promise<PhotoPresignResult> {
  const execution = await functions.createExecution({
    functionId: PHOTO_PRESIGN_FUNCTION_ID,
    body: JSON.stringify({ ext, kind: "image" }),
    async: false,
    method: ExecutionMethod.POST,
  })
  if (execution.responseStatusCode < 200 || execution.responseStatusCode >= 300) {
    const payload = execution.responseBody ? JSON.parse(execution.responseBody) : {}
    throw new Error(payload?.error ?? `Presign failed (status ${execution.responseStatusCode})`)
  }
  return JSON.parse(execution.responseBody) as PhotoPresignResult
}

/**
 * Upload a local image URI straight to R2 (presigned PUT) and return the
 * public playback URL. Replaces the old Appwrite Storage upload — same
 * signature, so every call site (sprayWall, projects, exercises) is unchanged.
 */
export async function uploadPhoto(localUri: string): Promise<string> {
  const m   = /\.([a-zA-Z0-9]+)(?:\?|$)/.exec(localUri)
  const ext = (m?.[1] ?? "jpg").toLowerCase()
  const { uploadUrl, publicUrl, contentType } = await requestPhotoUploadUrl(ext)

  const result = await FileSystem.uploadAsync(uploadUrl, localUri, {
    httpMethod: "PUT",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { "Content-Type": contentType },
  })
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`R2 upload failed (${result.status})`)
  }
  return publicUrl
}

/**
 * Delete an R2-hosted photo by its public URL. Photo tables only store the
 * URL (no separate key column like `videos` has), so the function derives
 * the R2 object key server-side from R2_PUBLIC_BASE. Best-effort — callers
 * already treat this as fire-and-forget cleanup.
 */
export async function deleteStorageFile(fileUrl: string): Promise<void> {
  if (!fileUrl) return
  const execution = await functions.createExecution({
    functionId: PHOTO_PRESIGN_FUNCTION_ID,
    body: JSON.stringify({ action: "delete", kind: "image", url: fileUrl }),
    async: false,
    method: ExecutionMethod.POST,
  })
  if (execution.responseStatusCode < 200 || execution.responseStatusCode >= 300) {
    const payload = execution.responseBody ? JSON.parse(execution.responseBody) : {}
    throw new Error(payload?.error ?? `Delete failed (status ${execution.responseStatusCode})`)
  }
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type UserRole = "coach" | "athlete"

export interface AppUser {
  $id: string
  $createdAt: string
  role: UserRole
  username: string
  assignedProtocolId: string | null
  assignedAt?: string | null   // YYYY-MM-DD the coach assigned the protocol
  pushToken?: string | null    // this device's Expo push token, see services/notifications.ts
  // Hardest gym colour (BoulderLevelOptions value) the athlete reliably
  // flashes — set by the coach. Constraint warmups pick their colour range
  // relative to it (see docs/progression-spec.md §3.5).
  flashLevel?: string | null
  // Edge Lifts max (kg) and every change to it, newest first (JSON text) —
  // set by the max test or the coach. See utils/edgeWarmup.ts.
  edgeLiftMax?: number | null
  edgeLiftMaxLog?: string | null
  // Max Hangs maxes, one per edge size, every change newest first (JSON
  // text) — set by the max test or the coach. See utils/maxHangs.ts.
  hangMaxLog?: string | null
  // The workout the coach picked for the athlete's Home (a protocol id).
  // Unset → the newest coach workout. See pickLatestWorkout.
  homeWorkoutId?: string | null
  // Which Home the athlete sees: "normal" (unset) or "online" (utils/homeType.ts).
  homeType?: string | null
  // An athlete's own gym (docs/own-gym.md, TEXT): the coach's switch ("on"
  // or empty) and the gym they picked ("soul" = Soul's colours and walls).
  gymAccess?: string | null
  gymId?: string | null
  // false → the coach deactivated the account; unset = active.
  active?: boolean | null
  [key: string]: any
}

export interface ProtocolRow {
  $id: string
  $createdAt: string
  name: string
  blocks: string
  athleteId?: string | null   // owner athlete — a "template" belongs to one athlete
  // Missing/undefined athleteId → a global library workout, browsable by any athlete.
  // On an athlete-owned row: "library" means the athlete saved it themselves from
  // the library (shown separately on Home, freely editable/deletable by them);
  // anything else (incl. missing, for pre-existing rows) means the coach assigned it.
  source?: "coach" | "library" | null
  // Set when the workout was built from a training plan: which plan, and its
  // position in the plan's rotation (utils/planRotation.ts). planPart "sc" =
  // the plan workout's S&C, split off into a workout of its own — it shares
  // its climbing workout's planIndex and doesn't advance the rotation.
  // planPart "homework" = block(s) the coach split off for the athlete to do
  // on a day of their own (utils/homework.ts); planId / planIndex only when
  // it came from a plan workout. Never advances the rotation either.
  planId?: string | null
  planIndex?: number | null
  planPart?: "sc" | "homework" | null
  dueBy?: string | null          // homework: "YYYY-MM-DD", last day to do it
  scheduledFor?: string | null   // homework: ISO date-time the athlete picked
  homeworkStatus?: "cant_attend" | null
  homeworkNote?: string | null   // homework: the athlete's "can't attend" message
  // The day it's for (utils/dayPlan.ts, docs/day-plan.md): "YYYY-MM-DD", the
  // class start in hours when it's for one of their classes (8, 18.5), else
  // the place they do it on their own ("gym" | "home").
  plannedDate?: string | null
  plannedClassStart?: number | null
  place?: string | null
  classId?: string | null        // the class row it's for (follows the class when it moves)
}

export interface BlockRow {
  $id: string
  $createdAt: string
  type: string
  name: string
  data: string // JSON stringified block config
}

// ─── Boulder ──────────────────────────────────────────────────────────────────

export async function getBoulderLogs() {
  const userID = await account.get()
  let allRows: any[] = []
  let offset = 0
  const limit = 100
  while (true) {
    const result = await tablesDB.listRows({
      databaseId: DATABASE_ID,
      tableId: BOULDER_TABLE,
      queries: [Query.equal("userID", userID.$id), Query.limit(limit), Query.offset(offset)],
    })
    allRows = [...allRows, ...result.rows]
    if (result.rows.length < limit) break
    offset += limit
  }
  return allRows
}

export async function getBoulderLevels() {
  const result = await tablesDB.listRows({ databaseId: DATABASE_ID, tableId: LEVEL_TABLE })
  return result.rows
}

export async function logRecord(table_id: string, data: any, rowID?: string) {
  if (!rowID) rowID = ID.unique()
  try {
    return await tablesDB.createRow({ databaseId: DATABASE_ID, tableId: table_id, rowId: rowID, data })
  } catch (error) { console.log(error); throw error }
}

// The signed-in user's `users` row, created (as an athlete) when it's
// missing — sign-up writes it before there's a session and never retried, so
// an account could end up without one and not show on the coach dashboard.
// Other errors (offline…) throw; nothing is created then.
export async function ensureOwnUserRow(userId: string, fallbackName: string): Promise<AppUser> {
  try {
    return await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId }) as unknown as AppUser
  } catch (e: any) {
    if (e?.code !== 404) throw e
  }
  return await tablesDB.createRow({
    databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId,
    data: { username: fallbackName, role: "athlete" },
  }) as unknown as AppUser
}

export async function useDeleteRow(table_id: string, rowID?: string) {
  if (!rowID) rowID = ID.unique()
  try {
    return await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: table_id, rowId: rowID })
  } catch (error) { console.log(error); throw error }
}

export async function getUsers(id: string) {
  try {
    const result = await tablesDB.listRows({
      databaseId: DATABASE_ID,
      tableId: USERS_TABLE,
      queries: [Query.equal("$id", id)],
    })
    return result.rows[0]
  } catch (error) { console.log(error) }
}

export interface SessionRow {
  $id: string
  $createdAt: string
  userId: string
  protocol: string   // JSON stringified blocks array
  attempts: string   // JSON stringified attempts array
  // JSON stringified Record<blockIndex, seconds>. Optional in the schema —
  // older sessions may not have it.
  blockDurations?: string
  // The workout this session was started from (SessionLink). Only on
  // sessions saved since 2026-10-04 — older ones are matched by date.
  protocolId?: string | null
  planId?: string | null
  planIndex?: number | null
}

// Which workout a session came from, so plan progress can count what the
// athlete actually did (not just what the coach built). A split-off S&C or
// homework workout shares its climbing workout's planIndex, so its sessions
// don't carry the plan link — a deleted one must never count as the slot.
// Tell them apart through protocolId → planPart.
export interface SessionLink {
  protocolId: string
  planId?: string
  planIndex?: number
}

export function sessionLinkFor(p: ProtocolRow): SessionLink {
  return {
    protocolId: p.$id,
    ...(p.planId && !p.planPart ? { planId: p.planId } : {}),
    ...(p.planIndex && !p.planPart ? { planIndex: p.planIndex } : {}),
  }
}

// `forUserId` lets a coach log a session on behalf of an athlete — omit it
// to save under the logged-in user (the normal self-logging path).
// Throws when the row can't be written (no connection, server error) so the
// caller can keep the session and retry — never swallow it, or the workout is
// lost (services/sessionSyncQueue.ts). `rowId` lets a retry reuse the same id:
// if an earlier try did reach the server, the retry fails with a 409 instead
// of saving the session twice.
export async function saveSession(data: any, forUserId?: string, rowId: string = ID.unique()) {
  const userId = forUserId ?? (await account.get()).$id
  const full = { ...data, userId }
  // Optional columns the schema may not have yet — on failure, retry
  // without the link columns, then without blockDurations too, so the
  // session still saves. Add the columns in Appwrite whenever.
  const { protocolId: _pid, planId: _plid, planIndex: _pidx, ...noLink } = full
  const { blockDurations: _bd, ...bare } = noLink
  const payloads = [full]
  if (Object.keys(noLink).length < Object.keys(full).length) payloads.push(noLink)
  if (noLink.blockDurations !== undefined) payloads.push(bare)
  let lastError: unknown
  for (const payload of payloads) {
    try {
      return await tablesDB.createRow({
        databaseId: DATABASE_ID,
        tableId: SESSION_TABLE,
        rowId,
        data: payload,
      })
    } catch (e) {
      lastError = e
      // Only a rejected row (400: e.g. unknown column) is worth retrying
      // smaller. Anything else — offline, already saved, a server hiccup —
      // a smaller payload won't fix, and saving it without its link would
      // leave the workout uncounted on the plan for good; the sync queue
      // retries the whole row instead.
      if (isNetworkError(e) || (e as { code?: number })?.code !== 400) break
    }
  }
  console.error("Failed to save session", lastError)
  throw lastError
}

export async function getSessionsByUserId(userId: string): Promise<SessionRow[]> {
  return listAllRows<SessionRow>(SESSION_TABLE, [Query.equal("userId", userId), Query.orderDesc("$createdAt")])
}

// One session (the coach's review opened from a push); null when it's gone.
export async function getSessionById(id: string): Promise<SessionRow | null> {
  try {
    return await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: SESSION_TABLE, rowId: id }) as unknown as SessionRow
  } catch (e: any) {
    if (e?.code === 404) return null
    throw e
  }
}

// The last session a user had saved by `atMs`; null when there's none. The
// push goes out right after the row is written; a minute covers the clocks.
export async function getSessionBefore(userId: string, atMs: number): Promise<SessionRow | null> {
  const result = await tablesDB.listRows({
    databaseId: DATABASE_ID,
    tableId: SESSION_TABLE,
    queries: [
      Query.equal("userId", userId),
      Query.lessThanEqual("$createdAt", new Date(atMs + 60_000).toISOString()),
      Query.orderDesc("$createdAt"),
      Query.limit(1),
    ],
  })
  return (result.rows[0] as unknown as SessionRow) ?? null
}

// Every user's sessions since `sinceIso` (coach dashboard), newest first.
// Skips the heavy `protocol` JSON (comes back as ""); `attempts` stays — it
// dates the session (sessionLocalDate).
export async function listRecentSessions(sinceIso: string): Promise<SessionRow[]> {
  const base = [Query.greaterThanEqual("$createdAt", sinceIso), Query.orderDesc("$createdAt")]
  // userId is a relationship: selecting it needs "userId.$id" and comes back
  // as an object — flattened to the id like an unselected read returns it.
  // $updatedAt lets the read cache check this list with one row.
  const columns = ["$id", "$createdAt", "$updatedAt", "userId.$id", "attempts", "protocolId", "planId", "planIndex"]
  try {
    const rows = await listAllRows<any>(SESSION_TABLE, [...base, Query.select(columns)])
    return rows.map((r) => ({ ...r, userId: r.userId?.$id ?? r.userId, protocol: r.protocol ?? "" }))
  } catch {
    // e.g. the link columns don't exist yet — select fails on unknown columns
    return listAllRows<SessionRow>(SESSION_TABLE, base)
  }
}

export async function getSessions(): Promise<SessionRow[]> {
  const user = await account.get()
  return listAllRows<SessionRow>(SESSION_TABLE, [Query.equal("userId", user.$id), Query.orderDesc("$createdAt")])
}

// ─── Daily check-in ───────────────────────────────────────────────────────────

export interface CheckinRow {
  $id: string
  $createdAt: string
  userId: string
  date: string        // "YYYY-MM-DD", local calendar day the check-in is for
  restRating: number  // 1 (exhausted) – 5 (fully rested)
  ate: boolean
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10)
}

// Null when the athlete hasn't checked in yet today (or the lookup fails —
// treated as "not checked in" so the prompt can still surface).
export async function getCheckinForToday(userId: string): Promise<CheckinRow | null> {
  try {
    const result = await tablesDB.listRows({
      databaseId: DATABASE_ID,
      tableId: CHECKIN_TABLE,
      queries: [Query.equal("userId", userId), Query.equal("date", todayStr()), Query.limit(1)],
    })
    const row = result.rows[0] as any
    if (!row) return null
    // restRating/ate are stored as strings in Appwrite (schema constraint) —
    // convert back to number/boolean at this boundary so callers get the
    // proper types.
    return { ...row, restRating: Number(row.restRating), ate: row.ate === "true" } as CheckinRow
  } catch (error) {
    console.error("Failed to load today's check-in", error)
    return null
  }
}

// Creates today's check-in, or updates it if the athlete already submitted
// one (e.g. filling it in later from Settings, then reopening to correct it).
export async function saveCheckin(restRating: number, ate: boolean): Promise<CheckinRow | undefined> {
  try {
    const user = await account.get()
    const existing = await getCheckinForToday(user.$id)
    const data = { userId: user.$id, date: todayStr(), restRating: String(restRating), ate: String(ate) }
    const row = existing
      ? await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: CHECKIN_TABLE, rowId: existing.$id, data })
      : await tablesDB.createRow({ databaseId: DATABASE_ID, tableId: CHECKIN_TABLE, rowId: ID.unique(), data })
    return { ...(row as any), restRating, ate } as CheckinRow
  } catch (error) {
    console.error("Failed to save check-in", error)
  }
}

// ─── Training plans ───────────────────────────────────────────────────────────
// One active training plan per athlete: a 6-week window, a focus (shapes the
// warm-ups) and, optionally, S&C — 4 movement patterns with up to 2 library
// exercises each (docs/training-plan.md §9). The workouts a plan generates
// follow a fixed rotation (utils/planRotation.ts); each one saved from the
// plan carries planId/planIndex on its protocol row.

export const TRAINING_PLANS_TABLE = "training_plans"
// Table must exist in Appwrite with columns: athleteId (string), name
// (string), windowStart (string, "YYYY-MM-DD"), windowEnd (string,
// "YYYY-MM-DD"), status (string: "active" | "archived"), focus (string,
// PlanFocus), hasSc (boolean), hasMobility (boolean), scPatterns (string,
// JSON ScPattern[]). movementTypeFocus (JSON string) is the pre-v2 S&C focus
// — still read for old plans, no longer written. startType (string, MainType,
// optional) is the main type of workout 1 — missing/null = strength; only
// written when a plan starts with something else (or had one already), so
// strength plans save even before the column exists. pauses (string, JSON
// PlanPause[], optional) are the weeks the coach paused the plan; written
// only by the climbingApp function (classPause), which also moves windowEnd.
// kind (string, PlanKind, optional): "conditioning" for a plan with no
// climbing (S&C only; focus is null) — missing/null = climbing; only written
// on conditioning plans (or ones that were), like startType. Column made by
// scripts/conditioning-plan/create-column.mjs.
// mobilityIds (string, JSON string[], optional) are the mobility exercises
// the coach chose for the athlete — empty = the app picks from the whole
// library; only written once a plan has some, so plans save before the
// column exists (scripts/plan-mobility/create-column.mjs).
// scFocuses (string, JSON Focus[], optional): the S&C focuses the coach left
// on (coach 2026-11-12); empty = all three. Only written when some are off
// (or were), like mobilityIds (scripts/sc-focuses/create-column.mjs).
// traits (string, JSON PlanTraits, optional): plans without a focus (coach
// 2026-12-10, utils/planTraits.ts) — the session cycle, main blocks, S&C
// place, warm-up constraints, Technique drill, route exploration, Mental.
// Written by every plan saved from this version; focus is then null. Old
// plans have none and are read from focus + startType (traitsFromLegacy).
// Column made by scripts/plan-traits/create-column.mjs.
// structures (text, JSON SessionStructures, optional): the coach's own blocks
// per session type (utils/sessionStructure.ts); a type without one runs the
// app's own session. Only written once a plan has some (or had), like
// mobilityIds (scripts/session-structures/create-column.mjs).

export interface TrainingPlanRow {
  $id: string
  $createdAt: string
  athleteId: string
  name: string
  windowStart: string
  windowEnd: string
  status: "active" | "archived"
  kind: PlanKind             // "climbing" unless the row says "conditioning"
  focus: PlanFocus | null   // null on plans made before v2, on conditioning plans and on plans with traits
  traits: PlanTraits | null // null on plans saved before traits (read via planTraits)
  structures: SessionStructures // {} = every session type is the app's own
  hasSc: boolean
  hasMobility: boolean
  scPatterns: ScPattern[]
  mobilityIds: string[]       // coach-chosen mobility exercises; empty = app picks
  scFocuses: Focus[]          // S&C focuses on; empty = all three
  startType: MainType | null  // null = strength (the default cycle)
  pauses: PlanPause[]         // utils/planPauses.ts; empty when never paused
  movementTypeFocus: string[] // pre-v2 only, see utils/movementTypes.ts
}

function parseJsonArray(raw: unknown): any[] {
  if (Array.isArray(raw)) return raw
  try {
    const parsed = JSON.parse(raw as string)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function toTrainingPlan(row: any): TrainingPlanRow {
  return {
    ...row,
    kind: row.kind === "conditioning" ? "conditioning" : "climbing",
    focus: row.focus ?? null,
    traits: parseTraits(row.traits),
    structures: parseStructures(row.structures),
    hasSc: !!row.hasSc,
    hasMobility: !!row.hasMobility,
    scPatterns: parseJsonArray(row.scPatterns),
    mobilityIds: parseJsonArray(row.mobilityIds).filter((id): id is string => typeof id === "string"),
    scFocuses: parseJsonArray(row.scFocuses).filter((f): f is Focus => (FOCUSES as string[]).includes(f)),
    startType: MAIN_CYCLE.includes(row.startType) ? row.startType : null,
    pauses: parsePauses(row.pauses),
    movementTypeFocus: parseJsonArray(row.movementTypeFocus),
  }
}

export async function getActiveTrainingPlan(athleteId: string): Promise<TrainingPlanRow | null> {
  const rows = await listAllRows<any>(TRAINING_PLANS_TABLE, [
    Query.equal("athleteId", athleteId),
    Query.equal("status", "active"),
    Query.orderDesc("$createdAt"),
  ])
  return rows[0] ? toTrainingPlan(rows[0]) : null
}

// Every athlete's active plan (coach dashboard), newest first per athlete.
export async function listActivePlans(): Promise<TrainingPlanRow[]> {
  const rows = await listAllRows<any>(TRAINING_PLANS_TABLE, [
    Query.equal("status", "active"),
    Query.orderDesc("$createdAt"),
  ])
  return rows.map(toTrainingPlan)
}

// Full history (active + archived), newest first.
export async function listTrainingPlans(athleteId: string): Promise<TrainingPlanRow[]> {
  const rows = await listAllRows<any>(TRAINING_PLANS_TABLE, [
    Query.equal("athleteId", athleteId),
    Query.orderDesc("$createdAt"),
  ])
  return rows.map(toTrainingPlan)
}

export interface TrainingPlanInput {
  name: string
  windowStart: string
  windowEnd: string
  kind?: PlanKind
  // Plans saved with traits have no focus (null); left out on an edit, the
  // row keeps whatever it had.
  focus?: PlanFocus | null
  traits?: PlanTraits
  structures?: SessionStructures
  hasSc: boolean
  hasMobility: boolean
  scPatterns: ScPattern[]
  mobilityIds?: string[]
  scFocuses?: Focus[]
  startType?: MainType | null
}

// `previous`: the plan being edited, if any. startType is left out when it's
// the default and the row never had one, so the column is only needed by
// plans that use it.
function planData(input: Partial<TrainingPlanInput>, previous?: TrainingPlanRow): Record<string, any> {
  const data: Record<string, any> = { ...input }
  if (input.scPatterns) data.scPatterns = JSON.stringify(input.scPatterns)
  if (input.traits) data.traits = serializeTraits(input.traits)
  if ("structures" in input) {
    if (hasStructures(input.structures) || hasStructures(previous?.structures)) data.structures = JSON.stringify(input.structures ?? {})
    else delete data.structures
  }
  if ("startType" in input) {
    const start = input.startType && input.startType !== DEFAULT_START_TYPE ? input.startType : null
    if (start || previous?.startType) data.startType = start
    else delete data.startType
  }
  // Same for kind: climbing plans don't need the column.
  if ("kind" in input) {
    const conditioning = input.kind === "conditioning"
    if (conditioning || previous?.kind === "conditioning") data.kind = conditioning ? "conditioning" : null
    else delete data.kind
  }
  if ("mobilityIds" in input) {
    const ids = input.mobilityIds ?? []
    if (ids.length > 0 || previous?.mobilityIds.length) data.mobilityIds = JSON.stringify(ids)
    else delete data.mobilityIds
  }
  if ("scFocuses" in input) {
    // All three on = the default: stored as nothing, so the column is only
    // needed once the coach turns one off.
    const on = FOCUSES.filter((f) => (input.scFocuses ?? []).includes(f))
    const all = on.length === 0 || on.length === FOCUSES.length
    if (!all || previous?.scFocuses.length) data.scFocuses = JSON.stringify(all ? [] : on)
    else delete data.scFocuses
  }
  return data
}

// Appwrite rejects a column it doesn't have; say which one to add instead
// of silently starting the plan with strength.
function planWriteError(e: unknown): unknown {
  if (/Unknown attribute:?\s*"?traits/i.test(String((e as any)?.message ?? ""))) {
    return new Error('Run scripts/plan-traits/create-column.mjs --apply: training_plans needs the "traits" column for plans without a focus.')
  }
  if (/Unknown attribute:?\s*"?structures/i.test(String((e as any)?.message ?? ""))) {
    return new Error('Run scripts/session-structures/create-column.mjs --apply: training_plans needs the "structures" column to customize a session.')
  }
  if (/Unknown attribute:?\s*"?startType/i.test(String((e as any)?.message ?? ""))) {
    return new Error('Add the optional string column "startType" to the training_plans table in Appwrite to start a plan with something other than strength.')
  }
  if (/Unknown attribute:?\s*"?kind/i.test(String((e as any)?.message ?? ""))) {
    return new Error('Run scripts/conditioning-plan/create-column.mjs --apply: training_plans needs the "kind" column for conditioning-only plans.')
  }
  if (/focus/i.test(String((e as any)?.message ?? "")) && /required/i.test(String((e as any)?.message ?? ""))) {
    return new Error('Run scripts/plan-traits/create-column.mjs --apply: training_plans.focus must be optional for plans without a focus.')
  }
  if (/Unknown attribute:?\s*"?scFocuses/i.test(String((e as any)?.message ?? ""))) {
    return new Error('Run scripts/sc-focuses/create-column.mjs --apply: training_plans needs the "scFocuses" column to turn S&C focuses off.')
  }
  if (/Unknown attribute:?\s*"?mobilityIds/i.test(String((e as any)?.message ?? ""))) {
    return new Error('Add the optional string column "mobilityIds" to the training_plans table in Appwrite (scripts/plan-mobility/create-column.mjs) to choose the mobility exercises.')
  }
  return e
}

// Starts a new plan: a training plan is a fresh period, not an edit of the
// old one, so every other active plan is archived — after the new one
// exists, so a failure never leaves the athlete without a plan.
export async function createTrainingPlan(athleteId: string, input: TrainingPlanInput): Promise<TrainingPlanRow> {
  const response = await tablesDB.createRow({
    databaseId: DATABASE_ID,
    tableId: TRAINING_PLANS_TABLE,
    rowId: ID.unique(),
    data: { athleteId, ...planData(input), status: "active" },
  }).catch((e) => { throw planWriteError(e) })
  const plan = toTrainingPlan(response)
  const active = await listAllRows<any>(TRAINING_PLANS_TABLE, [
    Query.equal("athleteId", athleteId),
    Query.equal("status", "active"),
  ])
  await Promise.all(
    active
      .filter((row) => row.$id !== plan.$id)
      .map((row) => tablesDB.updateRow({
        databaseId: DATABASE_ID, tableId: TRAINING_PLANS_TABLE, rowId: row.$id, data: { status: "archived" },
      })),
  )
  return plan
}

// Edits the current plan in place. Only workouts not built yet follow the
// change — already-saved workouts keep their blocks.
export async function updateTrainingPlan(plan: TrainingPlanRow, input: Partial<TrainingPlanInput>): Promise<TrainingPlanRow> {
  const response = await tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: TRAINING_PLANS_TABLE, rowId: plan.$id, data: planData(input, plan),
  }).catch((e) => { throw planWriteError(e) })
  return toTrainingPlan(response)
}

export async function deleteTrainingPlan(plan: TrainingPlanRow): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: TRAINING_PLANS_TABLE, rowId: plan.$id })
}

export interface ProjectSessionSummary {
  date: string         // most recent session $createdAt for this project
  durationSec: number  // how long that session spent on this project (0 if unknown)
  totalSessions: number// how many past sessions worked this project
  attempts: number     // attempts on this project in that last session
  sends: number        // how many of them were successful
  sent: boolean        // sent at least once that session
  notes: string[]      // all notes across sessions (oldest first) for the AI recap
}

// Recap of the project's history: the most recent session (when, how long,
// attempts/sends), how many sessions total, and every note ever left on it.
// Returns null if the project has never been worked.
export async function getLastProjectSession(projectId: string): Promise<ProjectSessionSummary | null> {
  const sessions = await getSessions() // already ordered newest first
  let totalSessions = 0
  let last: ProjectSessionSummary | null = null
  const notesNewestFirst: string[] = []

  for (const s of sessions) {
    let arr: any[] = []
    try { arr = JSON.parse(s.attempts || "[]") } catch { continue }
    const proj = arr.filter((a) => a?.projectId === projectId)
    if (proj.length === 0) continue
    totalSessions++
    for (const a of proj) {
      if (a?.notes && String(a.notes).trim()) notesNewestFirst.push(String(a.notes).trim())
    }

    if (!last) {
      // First match while iterating newest→oldest = the most recent session.
      const sends = proj.filter((a) => a?.success).length
      let durationSec = 0
      try {
        const bd = s.blockDurations ? JSON.parse(s.blockDurations) : null
        if (bd) {
          const idxs = new Set(proj.map((a) => a?.blockIndex).filter((i) => i != null))
          for (const i of idxs) durationSec += Number(bd[String(i)]) || 0
        }
      } catch { /* ignore */ }
      if (!durationSec) {
        const ts = proj.map((a) => a?.timestamp).filter((t) => typeof t === "number")
        if (ts.length >= 2) durationSec = Math.max(0, Math.round((Math.max(...ts) - Math.min(...ts)) / 1000))
      }
      last = { date: s.$createdAt, durationSec, totalSessions: 0, attempts: proj.length, sends, sent: sends > 0, notes: [] }
    }
  }

  if (!last) return null
  last.totalSessions = totalSessions
  last.notes = notesNewestFirst.reverse() // oldest first for the AI
  return last
}

export async function deleteSession(id: string): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: SESSION_TABLE, rowId: id })
}

export async function updateSession(id: string, data: { attempts?: string; protocol?: string; blockDurations?: string }): Promise<SessionRow> {
  const response = await tablesDB.updateRow({
    databaseId: DATABASE_ID,
    tableId: SESSION_TABLE,
    rowId: id,
    data,
  })
  return response as unknown as SessionRow
}

// ─── Users / roles ────────────────────────────────────────────────────────────

export async function setUserRole(userId: string, role: UserRole) {
  return tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { role } })
}

// The coach turns an account off/on (utils/coachRoster isAccountActive).
// Throws when the `active` column doesn't exist on `users` yet
// (scripts/user-active/create-column.mjs adds it).
export async function setUserActive(userId: string, active: boolean) {
  return tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { active } })
}

// Throws when the `flashLevel` column doesn't exist on `users` yet (it's
// added by hand in the Appwrite console) so the coach UI can say so, rather
// than silently dropping the value like savePushToken does.
export async function setFlashLevel(userId: string, flashLevel: string | null) {
  return tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { flashLevel } })
}

// The workout the athlete sees on Home (null → the newest one again).
// Throws when the `homeWorkoutId` column doesn't exist on `users` yet
// (scripts/class-tables/create-tables.mjs adds it).
export async function setHomeWorkout(userId: string, protocolId: string | null) {
  return tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { homeWorkoutId: protocolId } })
}

// Which Home the athlete sees (utils/homeType.ts). Throws when the
// `homeType` column doesn't exist on `users` yet (scripts/home-type/create-column.mjs).
export async function setHomeType(userId: string, homeType: string) {
  return tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { homeType } })
}

// A new coach workout goes on Home, as before there was a pick — best
// effort, so a missing column doesn't block saving the workout.
export async function clearHomeWorkout(userId: string) {
  await setHomeWorkout(userId, null).catch(() => {})
}

// Saves a new Edge Lifts max and adds it to the athlete's log. Throws when
// the `edgeLiftMax` / `edgeLiftMaxLog` columns don't exist on `users` yet
// (added by hand in the Appwrite console, like flashLevel).
export async function setEdgeLiftMax(userId: string, kg: number, source: MaxSource): Promise<AppUser> {
  const row: any = await getUsers(userId)
  const log = withNewMax(parseMaxLog(row?.edgeLiftMaxLog), { kg, date: localDateStr(new Date()), source })
  const updated = await tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId,
    data: { edgeLiftMax: kg, edgeLiftMaxLog: JSON.stringify(log) },
  })
  return updated as unknown as AppUser
}

// Band-assisted exercises: the athlete's band combo per focus, as JSON
// (utils/bands.ts). Throws when the `bandCombos` column doesn't exist on
// `users` yet (scripts/class-tables/create-tables.mjs adds it).
export async function setBandCombos(userId: string, saved: SavedBands): Promise<void> {
  await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { bandCombos: JSON.stringify(saved) } })
}

// Saves a new Max Hangs max for one edge (kg added, 0 = bodyweight) on top
// of the athlete's log. Throws when the `hangMaxLog` column doesn't exist on
// `users` yet (scripts/max-hangs/setup.mjs creates it).
export async function setHangMax(userId: string, edge: string, kg: number, source: MaxSource): Promise<AppUser> {
  const row: any = await getUsers(userId)
  const log = withHangMax(parseHangLog(row?.hangMaxLog), { edge, kg, date: localDateStr(new Date()), source })
  const updated = await tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId,
    data: { hangMaxLog: JSON.stringify(log) },
  })
  return updated as unknown as AppUser
}

// The athlete's last pull-up assessment, as JSON (utils/pullupAssessment.ts).
// Throws when the `pullupTest` column doesn't exist on `users` yet
// (scripts/class-tables/create-tables.mjs adds it).
export async function setPullupTest(userId: string, test: SavedPullupTest): Promise<void> {
  await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { pullupTest: JSON.stringify(test) } })
}

export async function deleteAthlete(userId: string): Promise<void> {
  // Removes the athlete's profile row. The Appwrite auth account itself
  // can only be deleted by an admin SDK / server function — handled
  // separately if/when needed.
  await tablesDB.deleteRow({
    databaseId: DATABASE_ID,
    tableId: USERS_TABLE,
    rowId: userId,
  })
}

// Every user (coaches train too, so no role filter), by name. Paginated —
// a single listRows stops at 25.
export async function getAthletes(): Promise<AppUser[]> {
  const rows = await listAllRows<AppUser>(USERS_TABLE)
  return rows.sort((a, b) => (a.username ?? "").localeCompare(b.username ?? ""))
}

export async function assignProtocol(userId: string, protocolId: string): Promise<void> {
  const today = new Date().toISOString().slice(0, 10) // YYYY-MM-DD
  try {
    await tablesDB.updateRow({
      databaseId: DATABASE_ID,
      tableId: USERS_TABLE,
      rowId: userId,
      data: { assignedProtocolId: protocolId, assignedAt: today },
    })
  } catch (e) {
    // `assignedAt` column may not exist yet — fall back to just the protocol id.
    await tablesDB.updateRow({
      databaseId: DATABASE_ID,
      tableId: USERS_TABLE,
      rowId: userId,
      data: { assignedProtocolId: protocolId },
    })
  }
}

export async function unassignProtocol(userId: string): Promise<void> {
  await tablesDB.updateRow({
    databaseId: DATABASE_ID,
    tableId: USERS_TABLE,
    rowId: userId,
    data: { assignedProtocolId: null },
  })
}

export async function getAssignedProtocol(userId: string): Promise<(ProtocolRow & { assignedAt?: string | null }) | null> {
  const user = await getUsers(userId) as unknown as AppUser
  if (!user?.assignedProtocolId) return null
  const protocol = await tablesDB.getRow({
    databaseId: DATABASE_ID,
    tableId: PROTOCOLS_TABLE,
    rowId: user.assignedProtocolId,
  })
  // Surface when the coach assigned it so the athlete sees that day.
  return { ...(protocol as unknown as ProtocolRow), assignedAt: user.assignedAt ?? null }
}

// ─── Protocols ────────────────────────────────────────────────────────────────

export async function listProtocols(): Promise<ProtocolRow[]> {
  return listAllRows<ProtocolRow>(PROTOCOLS_TABLE, [Query.orderDesc("$createdAt")])
}

// Global workout library: protocols a coach explicitly published (no owning
// athlete AND tagged source: "library"). Requiring the explicit tag — not
// just a missing athleteId — keeps any orphaned/untagged row (legacy data,
// a failed save, anything that isn't a deliberate publish) out of the
// athlete-facing library.
export async function listLibraryWorkouts(): Promise<ProtocolRow[]> {
  try {
    return await listAllRows<ProtocolRow>(PROTOCOLS_TABLE, [
      Query.equal("source", "library"),
      Query.isNull("athleteId"),
      Query.orderDesc("$createdAt"),
    ])
  } catch {
    // Query.isNull may be unsupported for this attribute — filter client-side.
    const all = await listProtocols()
    return all.filter((p) => p.source === "library" && !p.athleteId)
  }
}

export async function createProtocol(
  input: {
    name: string; blocks: any[]; athleteId?: string; source?: "coach" | "library"
    planId?: string; planIndex?: number; planPart?: "sc" | "homework"; dueBy?: string
    // The day it's for (utils/assignWorkout.ts); needs scripts/day-plan/create-columns.mjs.
    planned?: { plannedDate: string; plannedClassStart: number | null; place: string; classId: string | null }
  },
  rowId?: string,
): Promise<ProtocolRow> {
  const data: Record<string, any> = { name: input.name, blocks: JSON.stringify(input.blocks) }
  if (input.athleteId) data.athleteId = input.athleteId
  if (input.source) data.source = input.source
  if (input.planId) {
    data.planId = input.planId
    data.planIndex = input.planIndex
  }
  if (input.planPart) data.planPart = input.planPart
  if (input.dueBy) data.dueBy = input.dueBy
  if (input.planned) Object.assign(data, input.planned)
  const response = await tablesDB.createRow({
    databaseId: DATABASE_ID, tableId: PROTOCOLS_TABLE, rowId: rowId ?? ID.unique(), data,
  })
  return response as unknown as ProtocolRow
}

// Workouts built from a training plan (incl. split-off S&C ones), oldest first.
// Every athlete's homework (coach dashboard), newest first.
export async function listAllHomework(): Promise<ProtocolRow[]> {
  return listAllRows<ProtocolRow>(PROTOCOLS_TABLE, [
    Query.equal("planPart", "homework"),
    Query.orderDesc("$createdAt"),
  ])
}

export async function listPlanWorkouts(planId: string): Promise<ProtocolRow[]> {
  return listAllRows<ProtocolRow>(PROTOCOLS_TABLE, [Query.equal("planId", planId), Query.orderAsc("$createdAt")])
}

// Coach: move a homework's deadline. Clears a "can't attend" so the athlete
// picks a day again.
export async function setHomeworkDeadline(id: string, dueBy: string): Promise<ProtocolRow> {
  const response = await tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: PROTOCOLS_TABLE, rowId: id,
    data: { dueBy, homeworkStatus: null, homeworkNote: null },
  })
  return response as unknown as ProtocolRow
}

// An athlete's homework (planPart "homework"), newest first.
export async function listAthleteHomework(athleteId: string): Promise<ProtocolRow[]> {
  return listAllRows<ProtocolRow>(PROTOCOLS_TABLE, [
    Query.equal("athleteId", athleteId),
    Query.equal("planPart", "homework"),
    Query.orderDesc("$createdAt"),
  ])
}

// An athlete's templates: protocols tagged with their id. Lazily migrates the
// athlete's currently-assigned (legacy, untagged) protocol into the set, so
// existing assignments carry over the first time the coach opens the athlete.
export async function listAthleteTemplates(
  athleteId: string,
  opts?: { migrate?: boolean },
): Promise<ProtocolRow[]> {
  // The coach may tag a legacy assigned protocol on read (migrate); the athlete
  // app is read-only (it may lack write permission on protocols).
  const migrate = opts?.migrate ?? true
  let tagged: ProtocolRow[] = []
  try {
    tagged = await listAllRows<ProtocolRow>(PROTOCOLS_TABLE, [
      Query.equal("athleteId", athleteId),
      Query.orderAsc("$createdAt"),
    ])
  } catch {
    tagged = [] // athleteId column not present yet
  }

  try {
    const user = (await getUsers(athleteId)) as unknown as AppUser
    const assignedId = user?.assignedProtocolId
    if (assignedId && !tagged.some((p) => p.$id === assignedId)) {
      const proto = await tablesDB
        .getRow({ databaseId: DATABASE_ID, tableId: PROTOCOLS_TABLE, rowId: assignedId })
        .catch(() => null)
      if (proto) {
        if (migrate) {
          try {
            await tablesDB.updateRow({
              databaseId: DATABASE_ID, tableId: PROTOCOLS_TABLE, rowId: assignedId, data: { athleteId },
            })
          } catch { /* column missing / no write — show it anyway */ }
        }
        tagged = [{ ...(proto as unknown as ProtocolRow), athleteId }, ...tagged]
      }
    }
  } catch { /* ignore */ }

  return tagged
}

// Duplicate a protocol as a new template owned by another athlete.
export async function copyProtocolToAthlete(
  source: { name: string; blocks: string },
  targetAthleteId: string,
): Promise<ProtocolRow> {
  let blocks: any[] = []
  try { blocks = JSON.parse(source.blocks ?? "[]") } catch { blocks = [] }
  return createProtocol({ name: source.name, blocks, athleteId: targetAthleteId })
}

export async function updateProtocol(
  id: string,
  input: { name: string; blocks: any[]; source?: "coach" | "library" },
): Promise<ProtocolRow> {
  const data: Record<string, any> = { name: input.name, blocks: JSON.stringify(input.blocks) }
  if (input.source) data.source = input.source
  const response = await tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: PROTOCOLS_TABLE, rowId: id, data,
  })
  return response as unknown as ProtocolRow
}

// Puts a workout on a day (a class, or on their own at a place), or takes
// it off (null). The columns come from scripts/day-plan/create-columns.mjs.
export async function setProtocolPlanned(
  id: string,
  planned: { plannedDate: string; plannedClassStart: number | null; place: string; classId: string | null } | null,
): Promise<ProtocolRow> {
  const data = planned ?? { plannedDate: null, plannedClassStart: null, place: null, classId: null }
  const response = await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: PROTOCOLS_TABLE, rowId: id, data })
  return response as unknown as ProtocolRow
}

// The athlete's workouts that have a day, from `fromDate` on (soonest first).
// Before the columns exist there are none, rather than the panel failing.
export async function listDatedWorkouts(athleteId: string, fromDate: string): Promise<ProtocolRow[]> {
  try {
    return await listAllRows<ProtocolRow>(PROTOCOLS_TABLE, [
      Query.equal("athleteId", athleteId),
      Query.greaterThanEqual("plannedDate", fromDate),
      Query.orderAsc("plannedDate"),
    ])
  } catch {
    return []
  }
}

// The workouts put on one class (protocol.classId), for the coach's calendar.
// Before the column exists there are none.
export async function listClassWorkouts(classId: string): Promise<ProtocolRow[]> {
  try {
    return await listAllRows<ProtocolRow>(PROTOCOLS_TABLE, [Query.equal("classId", classId)])
  } catch {
    return []
  }
}

export async function deleteProtocol(id: string): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: PROTOCOLS_TABLE, rowId: id })
}

// ─── Block library ────────────────────────────────────────────────────────────

export async function listBlocks(): Promise<BlockRow[]> {
  return listAllRows<BlockRow>(BLOCKS_TABLE, [Query.orderAsc("name")])
}

export async function listBlocksByType(type: string): Promise<BlockRow[]> {
  return listAllRows<BlockRow>(BLOCKS_TABLE, [Query.equal("type", type), Query.orderAsc("name")])
}

export async function saveBlockToLibrary(input: {
  name: string
  type: string
  data: any
}): Promise<BlockRow> {
  const response = await tablesDB.createRow({
    databaseId: DATABASE_ID,
    tableId: BLOCKS_TABLE,
    rowId: ID.unique(),
    data: { name: input.name, type: input.type, data: JSON.stringify(input.data) },
  })
  return response as unknown as BlockRow
}

export async function updateBlock(id: string, input: { name: string; type: string; data: any }): Promise<BlockRow> {
  const response = await tablesDB.updateRow({
    databaseId: DATABASE_ID,
    tableId: BLOCKS_TABLE,
    rowId: id,
    data: { name: input.name, type: input.type, data: JSON.stringify(input.data) },
  })
  return response as unknown as BlockRow
}

/**
 * Create the template, or overwrite an existing template that has the
 * same name AND type. Returns the resulting row.
 */
export async function upsertBlockTemplate(input: {
  name: string
  type: string
  data: any
}): Promise<{ row: BlockRow; replaced: boolean }> {
  const existing = await listBlocks()
  const match = existing.find((b) => b.name === input.name && b.type === input.type)
  if (match) {
    const row = await updateBlock(match.$id, input)
    return { row, replaced: true }
  }
  const row = await saveBlockToLibrary(input)
  return { row, replaced: false }
}

export async function deleteBlock(id: string): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: BLOCKS_TABLE, rowId: id })
}

// ─── Exercise library ─────────────────────────────────────────────────────────

export const EXERCISES_TABLE = "exercises"

export interface ExerciseRow {
  $id: string
  $createdAt: string
  name: string
  type: "reps" | "both_sides" | "7/3s"
  unit?: "reps" | "seconds"  // how the amount is measured; defaults to reps
  defaultReps?: string
  defaultEdge?: string
  defaultSeries?: number
  photoUri?: string  // cloud URL (from uploadPhoto) showing how to perform the exercise
  notes?: string     // coach's notes on correct form / cues
  movementType?: string    // MovementType, see utils/movementTypes.ts
  // How this exercise progresses: a numeric weight, or a step through an
  // ordered `levels` list (e.g. calisthenics: knee push-up → push-up →
  // archer push-up). Defaults to "weight" when unset.
  loadMode?: "weight" | "level"
  // Ordered easiest → hardest; only used when loadMode is "level". Each step
  // references another library exercise (id + a name snapshot) rather than a
  // free-typed label — see LevelStep in utils/scProgression.ts. Appwrite has
  // no array-of-object attribute, so this is JSON text on the wire; parsed
  // back into LevelStep[] by every function below before it reaches callers.
  levels?: LevelStep[]
  // Weight mode: the smallest jump this exercise's load can make (e.g. 2 for
  // kettlebells, 2.5 for a barbell), in kg. Unset → 1 kg / 2.5 lb. See
  // nextWeight in utils/scProgression.ts. Float column.
  loadStep?: number | null
  // An adjustable setting the app doesn't measure (bench height, lean, box,
  // band — athletes judge those differently): the coach's hint for making
  // it harder / easier, shown to the athlete, who says when they're on the
  // hardest setting. See docs/sc-modifications-plan.md §2.1. String columns.
  settingHarder?: string
  settingEasier?: string
  // Which S&C focuses this exercise can be programmed for (Focus, see
  // utils/scProgression.ts) — e.g. box jumps only explosiveness. Unset/empty
  // = all three. JSON text on the wire, like `levels`. Not used for mobility.
  focuses?: Focus[]
  // Mobility only: default hold (seconds) for an exercise done by reps
  // (`unit: "reps"`, defaultReps) that can also be held statically. Held =
  // passive mobility, used between strength exercises (docs/training-plan.md
  // §7.3).
  defaultHold?: string
}

function parseLevels(raw: unknown): LevelStep[] | undefined {
  if (raw == null) return undefined
  if (Array.isArray(raw)) return raw as LevelStep[]  // already parsed (e.g. optimistic local merge)
  try {
    const parsed = JSON.parse(raw as string)
    return Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function parseFocuses(raw: unknown): Focus[] | undefined {
  if (raw == null || raw === "") return undefined
  if (Array.isArray(raw)) return raw as Focus[]
  try {
    const parsed = JSON.parse(raw as string)
    return Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

function withParsedLevels<T extends { levels?: any; focuses?: any }>(row: T): T {
  return { ...row, levels: parseLevels(row.levels), focuses: parseFocuses(row.focuses) }
}

export async function listExercises(): Promise<ExerciseRow[]> {
  const rows = await listAllRows<ExerciseRow>(EXERCISES_TABLE, [Query.orderAsc("name")])
  return rows.map((row) => withParsedLevels(hideAppwriteHostedPhoto(row, "photoUri")))
}

type ExerciseInput = {
  name: string
  type: "reps" | "both_sides" | "7/3s"
  unit?: "reps" | "seconds"
  defaultReps?: string
  defaultEdge?: string
  defaultSeries?: number
  photoUri?: string
  notes?: string
  movementType?: string
  loadMode?: "weight" | "level"
  levels?: LevelStep[]
  loadStep?: number | null
  settingHarder?: string
  settingEasier?: string
  focuses?: Focus[]
  defaultHold?: string
}

// Fields whose Appwrite columns may not exist yet on an older-provisioned
// `exercises` table. Stripped out and retried on failure so the app keeps
// working until the columns are added — see createExercise/updateExercise.
const OPTIONAL_EXERCISE_FIELDS = ["unit", "photoUri", "notes", "movementType", "loadMode", "levels", "loadStep", "settingHarder", "settingEasier", "focuses", "defaultHold"] as const

function stripOptionalFields(input: ExerciseInput): { rest: Partial<ExerciseInput>; stripped: Partial<ExerciseInput> } {
  const rest: any = { ...input }
  const stripped: any = {}
  for (const key of OPTIONAL_EXERCISE_FIELDS) {
    if (rest[key] !== undefined) { stripped[key] = rest[key]; delete rest[key] }
  }
  return { rest, stripped }
}

function allOptionalFieldsUnset(input: ExerciseInput): boolean {
  return OPTIONAL_EXERCISE_FIELDS.every((key) => (input as any)[key] === undefined)
}

// Appwrite names the column it doesn't know ('Unknown attribute: "x"').
// Dropping just that one keeps the rest of the save — before, a single
// missing column made the retry drop every optional field (photo, notes,
// ladder, focuses…) and the form looked saved while those were lost.
function unknownOptionalField(e: unknown, input: Partial<ExerciseInput>): keyof ExerciseInput | null {
  const m = String((e as any)?.message ?? "").match(/Unknown attribute:?\s*"?([A-Za-z0-9_]+)"?/i)
  const key = m?.[1] as keyof ExerciseInput | undefined
  return key && (OPTIONAL_EXERCISE_FIELDS as readonly string[]).includes(key) && (input as any)[key] !== undefined ? key : null
}

// Write with `write`, dropping optional columns Appwrite says don't exist
// yet, one at a time. Falls back to dropping every optional field only when
// the error doesn't name one. Dropped values are merged back into the
// returned row so the caller (and blocks built from it) still have them.
async function writeExercise(input: ExerciseInput, write: (data: Partial<ExerciseInput>) => Promise<unknown>): Promise<ExerciseRow> {
  let data: Partial<ExerciseInput> = { ...input }
  const dropped: Partial<ExerciseInput> = {}
  for (let attempt = 0; attempt <= OPTIONAL_EXERCISE_FIELDS.length; attempt++) {
    try {
      const response = await write(data)
      return withParsedLevels({ ...(response as unknown as ExerciseRow), ...dropped })
    } catch (e) {
      const key = unknownOptionalField(e, data)
      if (key) {
        ;(dropped as any)[key] = (data as any)[key]
        const { [key]: _omit, ...restData } = data as any
        data = restData
        continue
      }
      if (allOptionalFieldsUnset(data as ExerciseInput)) throw e
      const { rest, stripped } = stripOptionalFields(data as ExerciseInput)
      const response = await write(rest)
      return withParsedLevels({ ...(response as unknown as ExerciseRow), ...dropped, ...stripped })
    }
  }
  throw new Error("Could not save the exercise")
}

// Appwrite has no array-of-object attribute, so `levels` and `focuses`
// travel as JSON text.
function toWire(input: Partial<ExerciseInput>): any {
  const out: any = { ...input }
  if (input.levels !== undefined) out.levels = JSON.stringify(input.levels)
  if (input.focuses !== undefined) out.focuses = JSON.stringify(input.focuses)
  return out
}

export async function createExercise(input: ExerciseInput): Promise<ExerciseRow> {
  // Some optional columns may not exist yet in Appwrite — writeExercise
  // drops just those and keeps the rest (see unknownOptionalField).
  const rowId = ID.unique()
  return writeExercise(input, (data) => tablesDB.createRow({
    databaseId: DATABASE_ID, tableId: EXERCISES_TABLE, rowId, data: toWire(data),
  }))
}

export async function updateExercise(id: string, input: ExerciseInput): Promise<ExerciseRow> {
  return writeExercise(input, (data) => tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: EXERCISES_TABLE, rowId: id, data: toWire(data),
  }))
}

export async function deleteExercise(id: string): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: EXERCISES_TABLE, rowId: id })
}
// ─── Spray routes ─────────────────────────────────────────────────────────────

// ─── Spray walls ──────────────────────────────────────────────────────────────

export interface SprayWallRow {
  $id: string
  $createdAt: string
  name: string
  imageUri: string   // local file:// path to the wall photo
  width?: number     // natural photo dimensions, so the viewer knows the aspect
  height?: number    // ratio from the first frame (no measuring needed)
  // Small pre-resized copy (~500px wide), generated once at upload time —
  // route-picker/list thumbnails load this instead of the full-resolution
  // original, which is what used to spike memory when many routes rendered
  // at once. Falls back to imageUri for walls uploaded before this existed.
  previewUri?: string
  // An athlete's own gym (docs/own-gym.md): the gym it belongs to and who
  // photographed it. Empty gymId = one of Soul's walls.
  gymId?: string | null
  ownerId?: string | null
}

export async function getSprayWall(id: string): Promise<SprayWallRow | null> {
  try {
    const response = await tablesDB.getRow({
      databaseId: DATABASE_ID,
      tableId: SPRAY_WALLS_TABLE,
      rowId: id,
    })
    return response as unknown as SprayWallRow
  } catch {
    return null
  }
}

// Every wall, Soul's and every gym's (one cached read for the library table).
export async function getAllSprayWalls(): Promise<SprayWallRow[]> {
  return listAllRows<SprayWallRow>(SPRAY_WALLS_TABLE, [Query.orderAsc("$createdAt")])
}

// The walls this phone shows: Soul's, or the athlete's own gym's
// (utils/gymScope.ts). Filtered here, so it costs no extra read.
export async function getSprayWalls(): Promise<SprayWallRow[]> {
  return (await getAllSprayWalls()).filter((w) => inCurrentGym(w.gymId))
}

export async function createSprayWall(
  name: string, imageUri: string, width?: number, height?: number, previewUri?: string,
  gym?: { gymId: string; ownerId: string },
): Promise<SprayWallRow> {
  const data: any = { name, imageUri }
  if (width) data.width = width
  if (height) data.height = height
  if (previewUri) data.previewUri = previewUri
  if (gym) Object.assign(data, gym)
  try {
    const response = await tablesDB.createRow({
      databaseId: DATABASE_ID, tableId: SPRAY_WALLS_TABLE, rowId: ID.unique(), data,
    })
    return response as unknown as SprayWallRow
  } catch (e) {
    // A gym's wall never saves without its gym: it would turn into one of
    // Soul's (scripts/gym/create-tables.mjs adds the columns).
    if (gym) throw e
    // Table may not have width/height columns yet — retry with the core fields.
    const response = await tablesDB.createRow({
      databaseId: DATABASE_ID, tableId: SPRAY_WALLS_TABLE, rowId: ID.unique(), data: { name, imageUri },
    })
    return response as unknown as SprayWallRow
  }
}

export async function deleteSprayWall(id: string): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: SPRAY_WALLS_TABLE, rowId: id })
}

// Used to backfill previewUri (and, in principle, width/height) on walls that
// predate those columns — see backfillWallPreview in sprayWall.tsx.
export async function updateSprayWall(
  id: string,
  fields: Partial<Pick<SprayWallRow, "previewUri" | "width" | "height">>
): Promise<SprayWallRow> {
  const response = await tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: SPRAY_WALLS_TABLE, rowId: id, data: fields,
  })
  return response as unknown as SprayWallRow
}

export interface SprayRouteRow {
  $id: string
  $createdAt: string
  name: string
  holds: string      // JSON stringified PlacedHold[] — mirrors the original variation
  wallId?: string    // optional — routes without wallId show under "All"
  level?: number     // absolute difficulty 1–8
  type?: string      // route type: see ROUTE_TYPES in utils/sequenceVariations.ts
  variations?: string // JSON { easy?, original, hard? } of PlacedHold[]
  athleteId?: string // owner athlete — a self-built sequence belongs to one athlete.
                      // Missing/undefined → a coach/shared route (visible in Spray Wall).
  gymId?: string | null // an athlete's own gym (docs/own-gym.md); empty = Soul's
}

export interface SprayRouteExtras {
  level?: number
  type?: string
  variations?: { easy?: any[]; original: any[]; hard?: any[] }
  athleteId?: string
}

function buildRouteData(name: string, holds: any[], wallId?: string, extras?: SprayRouteExtras) {
  const data: any = { name, holds: JSON.stringify(holds) }
  if (wallId) data.wallId = wallId
  if (extras?.level != null) data.level = extras.level
  if (extras?.type) data.type = extras.type
  if (extras?.variations) data.variations = JSON.stringify(extras.variations)
  if (extras?.athleteId) data.athleteId = extras.athleteId
  // New sequences on an athlete's own gym carry it, so Soul's lists skip them.
  const gymId = currentGymId()
  if (gymId && wallId) data.gymId = gymId
  return data
}

// The route table may not have the level/type/variations columns yet — retry
// with just the core fields so the route still saves while the schema catches up.
function coreRouteData(data: any) {
  const core: any = { name: data.name, holds: data.holds }
  if (data.wallId) core.wallId = data.wallId
  return core
}

// Resize a wall photo to a small server-side preview. Appwrite's /preview
// transformations are a paid feature and return blank on the current plan, so
// this is disabled (returns the original URL). expo-image caching still applies.
// Only ever mattered for legacy Appwrite-hosted photo URLs anyway — new
// uploads go straight to R2 (uploadPhoto, above), which has no equivalent
// transform endpoint, so this is a no-op for those regardless of the flag.
const IMAGE_TRANSFORMS_ENABLED = false
const LEGACY_APPWRITE_ENDPOINT = "https://nyc.cloud.appwrite.io/v1"
const LEGACY_APPWRITE_PROJECT  = "689e515d000c2e1af428"
export function wallPreviewUrl(uri: string | undefined, width: number): string | undefined {
  if (!IMAGE_TRANSFORMS_ENABLED || !uri || typeof uri !== "string") return uri
  const m = uri.match(/\/files\/([^/?]+)\//)
  if (!m) return uri
  const fileId = m[1]
  return `${LEGACY_APPWRITE_ENDPOINT}/storage/buckets/${MEDIA_BUCKET_ID}/files/${fileId}/preview?project=${LEGACY_APPWRITE_PROJECT}&width=${Math.round(width)}&quality=70&output=webp`
}

export async function getSprayRoute(id: string): Promise<SprayRouteRow> {
  const response = await tablesDB.getRow({
    databaseId: DATABASE_ID,
    tableId: SPRAY_ROUTES_TABLE,
    rowId: id,
  })
  return response as unknown as SprayRouteRow
}

// The sequences this phone shows: Soul's, or the athlete's own gym's
// (utils/gymScope.ts). The gym filter runs on the server when the gymId
// column exists (so Soul's list never reads other gyms' rows), and again
// here by wall: a sequence shows only when its wall does.
export async function getSprayRoutes(wallId?: string): Promise<SprayRouteRow[]> {
  const base = [Query.orderDesc("$createdAt")]
  if (wallId) base.push(Query.equal("wallId", wallId))
  const gymId = currentGymId()
  let rows: SprayRouteRow[]
  try {
    rows = await listAllRows<SprayRouteRow>(SPRAY_ROUTES_TABLE, [...base, gymId ? Query.equal("gymId", gymId) : Query.isNull("gymId")])
  } catch {
    // No gymId column yet (scripts/gym/create-tables.mjs).
    rows = await listAllRows<SprayRouteRow>(SPRAY_ROUTES_TABLE, base)
  }
  return inScope(rows)
}

async function inScope(rows: SprayRouteRow[]): Promise<SprayRouteRow[]> {
  const walls = await getAllSprayWalls().catch(() => null)
  if (!walls) return currentGymId() ? rows.filter((r) => r.gymId === currentGymId()) : rows.filter((r) => !r.gymId)
  const wallGym = new Map(walls.map((w) => [w.$id, w.gymId || null]))
  return rows.filter((r) => {
    // No wall: one of Soul's ("All").
    if (!r.wallId) return !currentGymId()
    // A wall that's gone: keep Soul's old ones as they were.
    if (!wallGym.has(r.wallId)) return !currentGymId() && !r.gymId
    return inCurrentGym(wallGym.get(r.wallId))
  })
}

// Sequences an athlete built themselves (tagged with their id), newest first.
export async function getMySprayRoutes(athleteId: string): Promise<SprayRouteRow[]> {
  try {
    return await inScope(await listAllRows<SprayRouteRow>(SPRAY_ROUTES_TABLE, [
      Query.equal("athleteId", athleteId),
      Query.orderDesc("$createdAt"),
    ]))
  } catch {
    // athleteId column not present yet — filter client-side.
    const all = await getSprayRoutes()
    return all.filter((r) => r.athleteId === athleteId)
  }
}

export async function saveSprayRoute(name: string, holds: any[], wallId?: string, extras?: SprayRouteExtras): Promise<SprayRouteRow> {
  const data = buildRouteData(name, holds, wallId, extras)
  return writeRoute((d) => tablesDB.createRow({
    databaseId: DATABASE_ID, tableId: SPRAY_ROUTES_TABLE, rowId: ID.unique(), data: d,
  }), data)
}

export async function updateSprayRoute(id: string, name: string, holds: any[], extras?: SprayRouteExtras): Promise<SprayRouteRow> {
  const data = buildRouteData(name, holds, undefined, extras)
  return writeRoute((d) => tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: SPRAY_ROUTES_TABLE, rowId: id, data: d,
  }), data)
}

// The route table may be missing an optional column (athleteId, variations…).
// Drop only the column Appwrite names as unknown and retry, so the tag and the
// level still save (dropping everything but name/holds left new sequences with
// no tag, which the builder then showed as "Base"). Last resort: core fields.
async function writeRoute(write: (data: any) => Promise<unknown>, data: any): Promise<SprayRouteRow> {
  let current = { ...data }
  for (let i = 0; i < 5; i++) {
    try {
      return (await write(current)) as SprayRouteRow
    } catch (e: any) {
      const key = unknownColumn(e?.message)
      if (!key || !(key in current) || key === "name" || key === "holds") break
      console.warn(`spray_routes: column "${key}" missing, saving without it`)
      const { [key]: _drop, ...rest } = current
      current = rest
    }
  }
  console.warn("spray_routes: saving with core fields only (type and level lost)")
  return (await write(coreRouteData(current))) as SprayRouteRow
}


export async function deleteSprayRoute(id: string): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: SPRAY_ROUTES_TABLE, rowId: id })
}

// Deletes every route tagged with this wall — used when the wall itself is deleted.
export async function deleteSprayRoutesForWall(wallId: string): Promise<void> {
  const routes = await getSprayRoutes(wallId)
  await Promise.all(routes.map((r) => deleteSprayRoute(r.$id)))
}

// ─── Projects ─────────────────────────────────────────────────────────────────

export const PROJECTS_TABLE = "projects"

export type ProjectStatus = "active" | "sent" | "failed"
export type ProjectLocation = "slab" | "vertical_wall_1" | "vertical_wall_2" | "overhang"

export interface ProjectRow {
  $id: string
  $createdAt: string
  userId: string
  name: string
  grade: string
  imageUri?: string
  dueDate: string        // "YYYY-MM-DD"
  location: ProjectLocation
  status: ProjectStatus
}

export async function listProjects(): Promise<ProjectRow[]> {
  const user = await account.get()
  const rows = await listAllRows<ProjectRow>(PROJECTS_TABLE, [Query.equal("userId", user.$id), Query.orderDesc("$createdAt")])
  return rows.map((row) => hideAppwriteHostedPhoto(row, "imageUri"))
}

export async function getProjectById(id: string): Promise<ProjectRow | null> {
  try {
    const row = await tablesDB.getRow({
      databaseId: DATABASE_ID,
      tableId: PROJECTS_TABLE,
      rowId: id,
    })
    return hideAppwriteHostedPhoto(row as unknown as ProjectRow, "imageUri")
  } catch {
    return null
  }
}

export async function createProject(input: {
  name: string
  grade: string
  imageUri?: string
  dueDate: string
  location: ProjectLocation
}): Promise<ProjectRow> {
  const user = await account.get()
  const response = await tablesDB.createRow({
    databaseId: DATABASE_ID,
    tableId: PROJECTS_TABLE,
    rowId: ID.unique(),
    data: { ...input, userId: user.$id, status: "active" },
  })
  return response as unknown as ProjectRow
}

export async function updateProject(id: string, data: Partial<Pick<ProjectRow, "imageUri" | "name" | "grade" | "dueDate" | "location" | "status">>): Promise<void> {
  await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: PROJECTS_TABLE, rowId: id, data })
}

export async function markProjectSent(id: string): Promise<void> {
  await tablesDB.updateRow({
    databaseId: DATABASE_ID,
    tableId: PROJECTS_TABLE,
    rowId: id,
    data: { status: "sent" },
  })
}

export async function markProjectFailed(id: string): Promise<void> {
  await tablesDB.updateRow({
    databaseId: DATABASE_ID,
    tableId: PROJECTS_TABLE,
    rowId: id,
    data: { status: "failed" },
  })
}

export async function deleteProject(id: string): Promise<void> {
  await tablesDB.deleteRow({
    databaseId: DATABASE_ID,
    tableId: PROJECTS_TABLE,
    rowId: id,
  })
}
