import { functions, tablesDB } from "@/components/AppWrite"
import { AI_PROTOCOL_FUNCTION_ID } from "@/services/aiProtocol"
import { DATABASE_ID, listAllRows } from "@/services/BoulderGraphService"
import { ensureRestNotificationPermission } from "@/services/restNotification"
import type { ProgressSession } from "@/utils/planProgress"
import { localDateStr } from "@/utils/planRotation"
import {
  dealOf, isRunning, NAME_MAX, NUDGE_MAX, routineReminders, routineState,
  type CantDay, type RoutineDeal, type RoutineEvery, type RoutineKind, type RoutineRow, type StateOpts,
} from "@/utils/routines"
import { ExecutionMethod, ID, Query } from "appwrite"
import * as Notifications from "expo-notifications"
import { Platform } from "react-native"

// Home routines on Appwrite and on the phone (docs/routines.md): the
// `routines` table (scripts/routines/create-table.mjs), the pushes through
// the aiProtocol function, and the athlete's local reminders.

export const ROUTINES_TABLE = "routines"

// Before the table is created the lists are just empty: nothing breaks, the
// feature isn't there yet.
const tableMissing = (e: any) => e?.code === 404

async function listOrEmpty(queries: string[]): Promise<RoutineRow[]> {
  try {
    return await listAllRows<RoutineRow>(ROUTINES_TABLE, queries)
  } catch (e) {
    if (tableMissing(e)) return []
    throw e
  }
}

// ─── Reads ───────────────────────────────────────────────────────────────────

// One athlete's routines, newest first (the athlete's Home, the coach's
// athlete page). Running or not: they're few.
export function listRoutinesFor(athleteId: string): Promise<RoutineRow[]> {
  return listOrEmpty([Query.equal("athleteId", athleteId), Query.orderDesc("$createdAt")])
}

// Every athlete's running routines (the coach's board). Ended ones are left
// out on the server, so the read doesn't grow with the months.
export function listRunningRoutines(today: string): Promise<RoutineRow[]> {
  return listOrEmpty([
    Query.or([Query.isNull("until"), Query.greaterThanEqual("until", today)]),
    Query.orderDesc("$createdAt"),
  ])
}

// ─── Coach writes ─────────────────────────────────────────────────────────────

export interface RoutineDraft {
  name: string
  kind: RoutineKind
  every: RoutineEvery
  until: string | null
  blocks: any[]
  easyBlocks: any[]
}

const draftData = (d: Partial<RoutineDraft>) => ({
  ...(d.name !== undefined ? { name: d.name.trim().slice(0, NAME_MAX) || "Routine" } : {}),
  ...(d.kind !== undefined ? { kind: d.kind } : {}),
  ...(d.every !== undefined ? { every: d.every } : {}),
  ...(d.until !== undefined ? { until: d.until } : {}),
  ...(d.blocks !== undefined ? { blocks: JSON.stringify(d.blocks) } : {}),
  ...(d.easyBlocks !== undefined ? { easyBlocks: JSON.stringify(d.easyBlocks) } : {}),
})

// A new routine for an athlete; they get a push ("New routine from your
// coach") that opens the deal.
export async function createRoutine(athleteId: string, coachId: string, d: RoutineDraft): Promise<RoutineRow> {
  const row = await tablesDB.createRow({
    databaseId: DATABASE_ID,
    tableId: ROUTINES_TABLE,
    rowId: ID.unique(),
    // easyId: the easy version's own session link, so the coach's board
    // tells "easy" from "done" with no extra column on the sessions.
    data: { athleteId, coachId, easyId: ID.unique(), ...draftData(d) },
  })
  notifyRoutineAssigned(row.$id)
  return row as unknown as RoutineRow
}

export async function updateRoutine(id: string, d: Partial<RoutineDraft>): Promise<RoutineRow> {
  const row = await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: ROUTINES_TABLE, rowId: id, data: draftData(d) })
  return row as unknown as RoutineRow
}

// Gone for good (the athlete's sessions stay; they just no longer count).
export async function deleteRoutine(id: string): Promise<void> {
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: ROUTINES_TABLE, rowId: id })
}

export async function markNudged(id: string): Promise<void> {
  await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: ROUTINES_TABLE, rowId: id, data: { nudgedAt: new Date().toISOString() } })
}

// ─── Athlete writes (their side of the same row) ─────────────────────────────

export async function saveDeal(id: string, deal: RoutineDeal): Promise<RoutineRow> {
  const row = await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: ROUTINES_TABLE, rowId: id, data: { deal: JSON.stringify(deal) } })
  return row as unknown as RoutineRow
}

// "Can't today": only the board shows it (no push to the coach).
export async function saveCantDays(id: string, list: CantDay[]): Promise<RoutineRow> {
  const row = await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: ROUTINES_TABLE, rowId: id, data: { cantDays: JSON.stringify(list) } })
  return row as unknown as RoutineRow
}

// ─── Pushes (functions/aiProtocol: routineAssigned, routineNudge) ────────────

async function callFunction(body: Record<string, any>): Promise<any> {
  const execution = await functions.createExecution({
    functionId: AI_PROTOCOL_FUNCTION_ID,
    body: JSON.stringify(body),
    async: false,
    method: ExecutionMethod.POST,
  })
  let payload: any = {}
  try { payload = execution.responseBody ? JSON.parse(execution.responseBody) : {} } catch {}
  if (execution.responseStatusCode < 200 || execution.responseStatusCode >= 300) {
    throw new Error(payload?.error ?? "Couldn't reach the server.")
  }
  return payload
}

// Coach side, after creating it. Fire-and-forget.
export function notifyRoutineAssigned(routineId: string): void {
  functions
    .createExecution({
      functionId: AI_PROTOCOL_FUNCTION_ID,
      body: JSON.stringify({ action: "routineAssigned", routineId }),
      async: true,
      method: ExecutionMethod.POST,
    })
    .catch((e) => console.log("Routine push failed", e))
}

// The coach's nudge as a push. Resolves to how many of the athlete's phones
// it reached (0: no push on their phone — WhatsApp instead). Throws when it
// couldn't be sent at all.
export async function sendRoutineNudge(routineId: string, message: string): Promise<number> {
  const r = await callFunction({ action: "routineNudge", routineId, message: message.trim().slice(0, NUDGE_MAX) })
  if (r?.ok !== true) throw new Error("The server can't send nudges yet.")
  return typeof r.notified === "number" ? r.notified : 0
}

// ─── Local reminders ─────────────────────────────────────────────────────────

const PREFIX = "routine-"
const CHANNEL = "routine-reminder"

let queue: Promise<void> = Promise.resolve()

// Cancels this phone's routine reminders and sets them again from the rows
// and the sessions — every time Home loads, so a day already done never
// rings and a new time counts at once. Asks for notification permission
// only when there's something to remind. Best-effort; never throws.
export function syncRoutineReminders(routines: RoutineRow[], sessions: ProgressSession[], opts?: StateOpts): Promise<void> {
  if (Platform.OS === "web") return Promise.resolve()
  queue = queue.then(async () => {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync()
    await Promise.all(scheduled
      .filter((n) => n.identifier.startsWith(PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)))
    const now = new Date()
    const today = localDateStr(now)
    const wanted = routines
      .filter((r) => isRunning(r, today) && dealOf(r))
      .flatMap((r) => routineReminders(r, routineState(r, sessions, today, opts), now, opts))
    if (wanted.length === 0) return
    if (!(await ensureRestNotificationPermission())) return
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: "Routine reminders", importance: Notifications.AndroidImportance.DEFAULT, sound: "default",
      })
    }
    for (const x of wanted) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}${x.routineId}-${x.day}-${x.kind}`,
        content: {
          title: x.title,
          body: x.body,
          sound: "default",
          data: { type: "routine_reminder", routineId: x.routineId },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: x.at, channelId: CHANNEL },
      })
    }
  }).catch((e) => console.log("Routine reminders failed", e))
  return queue
}

// ─── What a tapped notification asks for ─────────────────────────────────────

// deal: a new routine (make the deal); today: a reminder or the coach's
// nudge (start it, the easy version, or can't today).
export type RoutineIntent = { routineId: string; action: "deal" | "today" }

let pending: RoutineIntent | null = null
const listeners = new Set<(i: RoutineIntent) => void>()

export function setRoutineIntent(intent: RoutineIntent) {
  pending = intent
  listeners.forEach((l) => l(intent))
}

// The routines cards listen (Home and Plan both have one); an intent set
// before they mounted is handed over on subscribe.
export function subscribeRoutineIntent(cb: (i: RoutineIntent) => void): () => void {
  listeners.add(cb)
  if (pending) cb(pending)
  return () => { listeners.delete(cb) }
}

// Claims the intent before acting on it: true for the first card only, so
// Home and Plan don't both open it.
export function takeRoutineIntent(intent: RoutineIntent): boolean {
  if (pending !== intent) return false
  pending = null
  return true
}

export function routineIntentFromResponse(r: Notifications.NotificationResponse): RoutineIntent | null {
  const data: any = r.notification.request.content.data ?? {}
  if (typeof data.routineId !== "string") return null
  if (data.type === "routine_assigned") return { routineId: data.routineId, action: "deal" }
  if (data.type === "routine_reminder" || data.type === "routine_nudge") return { routineId: data.routineId, action: "today" }
  return null
}
