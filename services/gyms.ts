// "Your own gym" data (docs/own-gym.md): the gyms table, the athlete's
// users.gymAccess / users.gymId, and the setup push. Columns and table come
// from scripts/gym/create-tables.mjs.

import { functions, tablesDB } from "@/components/AppWrite"
import { DATABASE_ID, getAllSprayWalls, listAllRows, USERS_TABLE, type SprayWallRow } from "@/services/BoulderGraphService"
import { AI_PROTOCOL_FUNCTION_ID } from "@/services/aiProtocol"
import { parseGymColours, serializeGymColours, type GymColour } from "@/utils/gymScale"
import { ExecutionMethod, ID, Query } from "appwrite"

export const GYMS_TABLE = "gyms"

export interface GymRow {
  $id: string
  $createdAt: string
  $updatedAt?: string
  name: string
  ownerId?: string | null
  colours: string // JSON, utils/gymScale.ts parseGymColours
  shared?: boolean | null
}

export interface Gym {
  id: string
  name: string
  ownerId: string | null
  colours: GymColour[]
}

export function toGym(row: GymRow): Gym {
  return { id: row.$id, name: row.name, ownerId: row.ownerId ?? null, colours: parseGymColours(row.colours) }
}

export async function getGym(id: string): Promise<Gym | null> {
  try {
    const row = await tablesDB.getRow({ databaseId: DATABASE_ID, tableId: GYMS_TABLE, rowId: id })
    return toGym(row as unknown as GymRow)
  } catch {
    return null
  }
}

// The gyms an athlete can pick in setup: every shared one with a usable scale.
export async function listSharedGyms(): Promise<Gym[]> {
  const rows = await listAllRows<GymRow>(GYMS_TABLE, [Query.equal("shared", true), Query.orderAsc("name")])
  return rows.map(toGym).filter((g) => g.colours.length > 0)
}

// Every gym, shared or not (the coach's Settings › Gyms).
export async function listAllGyms(): Promise<Gym[]> {
  const rows = await listAllRows<GymRow>(GYMS_TABLE, [Query.orderAsc("name")])
  return rows.map(toGym)
}

export async function createGym(name: string, colours: GymColour[], ownerId: string): Promise<Gym> {
  const row = await tablesDB.createRow({
    databaseId: DATABASE_ID, tableId: GYMS_TABLE, rowId: ID.unique(),
    data: { name: name.trim(), colours: serializeGymColours(colours), ownerId, shared: true },
  })
  return toGym(row as unknown as GymRow)
}

export async function updateGym(id: string, name: string, colours: GymColour[]): Promise<Gym> {
  const row = await tablesDB.updateRow({
    databaseId: DATABASE_ID, tableId: GYMS_TABLE, rowId: id,
    data: { name: name.trim(), colours: serializeGymColours(colours) },
  })
  return toGym(row as unknown as GymRow)
}

/**
 * The coach deletes a gym (Settings › Gyms). Whoever climbs there gets the
 * "Set up your gym" task again (gymId cleared, the switch stays on). Its
 * walls and sequences stay in the tables, hidden: they belong to no gym the
 * app shows any more.
 */
export async function deleteGym(id: string, climberIds: string[]): Promise<void> {
  for (const userId of climberIds) {
    await tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { gymId: "" } })
  }
  await tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId: GYMS_TABLE, rowId: id })
}

// The coach's switch. Throws when the column doesn't exist yet.
export async function setGymAccess(userId: string, on: boolean) {
  return tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { gymAccess: on ? "on" : "" } })
}

// The athlete's pick (a gym id, or "soul") and their flash level on it.
export async function saveMyGym(userId: string, gymId: string, flashLevel: string | null) {
  return tablesDB.updateRow({ databaseId: DATABASE_ID, tableId: USERS_TABLE, rowId: userId, data: { gymId, flashLevel } })
}

// A gym's walls (cached library read, filtered here).
export async function wallsOfGym(gymId: string): Promise<SprayWallRow[]> {
  return (await getAllSprayWalls()).filter((w) => w.gymId === gymId)
}

/**
 * The coach just switched "Own gym" on: push the athlete ("You can set up
 * your new gym…") — `gymEnabled` action in functions/aiProtocol/src/main.js.
 * Queued on Appwrite (`async: true`). Best effort: the switch is saved either way.
 */
export async function sendGymSetupNotification(athleteId: string): Promise<void> {
  await functions.createExecution({
    functionId: AI_PROTOCOL_FUNCTION_ID,
    body: JSON.stringify({ action: "gymEnabled", athleteId }),
    async: true,
    method: ExecutionMethod.POST,
  })
}
