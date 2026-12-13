// Next-session tasks (utils/sessionTasks.ts) on the phone and on the
// athlete's `users` row (column `nextTasks`, scripts/next-tasks/create-column.mjs).
// The phone copy is written first, so it works offline and before the column
// exists; the newer copy wins on load, and a newer phone copy is pushed up
// then. Saves run one after another so an older list never lands last.
// Best effort: never throws.

import { tablesDB } from "@/components/AppWrite"
import { DATABASE_ID, USERS_TABLE } from "@/services/BoulderGraphService"
import { getOwnUserRow } from "@/services/ownUserRow"
import { EMPTY_TASKS, newerList, parseSessionTasks, rebaseTasks, serializeSessionTasks, type SessionTaskList } from "@/utils/sessionTasks"
import AsyncStorage from "@react-native-async-storage/async-storage"

const key = (userId: string) => `nextTasks.${userId}`

export async function loadLocalSessionTasks(userId: string): Promise<SessionTaskList> {
  try {
    return parseSessionTasks(await AsyncStorage.getItem(key(userId)))
  } catch {
    return EMPTY_TASKS
  }
}

async function saveLocal(userId: string, list: SessionTaskList): Promise<void> {
  try {
    await AsyncStorage.setItem(key(userId), serializeSessionTasks(list))
  } catch { /* best effort */ }
}

async function saveServer(userId: string, list: SessionTaskList): Promise<void> {
  try {
    await tablesDB.updateRow({
      databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId,
      data: { nextTasks: serializeSessionTasks(list) },
    })
  } catch (e) {
    // No connection, or the column isn't there yet — the phone copy stays,
    // and the next load pushes it up.
    console.log("sessionTasks: server save failed", e)
  }
}

// One save at a time, in the order they were asked for.
let chain: Promise<unknown> = Promise.resolve()
function queue<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job)
  chain = run.catch(() => {})
  return run
}

// The list on a user's row, read fresh (a save rebases on it); null when it
// can't be read (no connection).
async function readServer(userId: string): Promise<SessionTaskList | null> {
  try {
    const row: any = await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId })
    return parseSessionTasks(row?.nextTasks)
  } catch {
    return null
  }
}

export function saveLocalSessionTasks(userId: string, list: SessionTaskList): Promise<void> {
  return saveLocal(userId, list)
}

type Change = (l: SessionTaskList) => SessionTaskList

// The phone copy and the server's (one row read, shared with technique
// progress — services/ownUserRow.ts), the newer one winning.
export async function loadSessionTasks(userId: string): Promise<SessionTaskList> {
  const local = await loadLocalSessionTasks(userId)
  let server: SessionTaskList = EMPTY_TASKS
  try {
    const row: any = await getOwnUserRow(userId)
    server = parseSessionTasks(row?.nextTasks)
  } catch {
    return local
  }
  const best = newerList(local, server)
  if (best === local && local.updatedAt > server.updatedAt) queue(() => saveServer(userId, local))
  else if (best === server && server.updatedAt > local.updatedAt) queue(() => saveLocal(userId, server))
  return best
}

// The athlete's own change: `list` is `edit.change` made on `edit.base`.
// The phone copy first. The coach can change the list too (Federico
// 2026-12-08), so when the row's copy is newer than `base`, the change is
// made again on that one (utils/sessionTasks.ts rebaseTasks) and the
// coach's edit stays. Resolves to the list saved.
export function saveSessionTasks(
  userId: string,
  list: SessionTaskList,
  edit?: { base: SessionTaskList; change: Change },
): Promise<SessionTaskList> {
  return queue(async () => {
    await saveLocal(userId, list)
    let out = list
    if (edit) {
      const server = await readServer(userId)
      const rebased = server && rebaseTasks(edit.base, server, edit.change)
      if (rebased) {
        out = rebased
        await saveLocal(userId, out)
        if (rebased === server) return out
      }
    }
    await saveServer(userId, out)
    return out
  })
}

// The coach changes an athlete's list (components/coach/AthleteTasksCard):
// the athlete's row is read first and the change made on the newest copy,
// so one the athlete made since the coach's screen loaded stays. Their phone
// picks it up the next time Home loads. Resolves to the saved list, or null
// when it couldn't be read or saved.
export function saveAthleteTasks(athleteId: string, base: SessionTaskList, change: Change): Promise<SessionTaskList | null> {
  return queue(async () => {
    const server = await readServer(athleteId)
    if (!server) return null
    const next = rebaseTasks(base, server, change) ?? change(base)
    if (next === server) return server
    try {
      await tablesDB.updateRow({
        databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: athleteId,
        data: { nextTasks: serializeSessionTasks(next) },
      })
      return next
    } catch (e) {
      console.log("sessionTasks: coach save failed", e)
      return null
    }
  })
}
