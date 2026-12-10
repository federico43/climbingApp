import { functions } from "@/components/AppWrite"
import { AI_PROTOCOL_FUNCTION_ID } from "@/services/aiProtocol"
import { parseDayStatus, type DayStatusEntry } from "@/utils/dayStatus"
import { ExecutionMethod } from "appwrite"

// "I can't today" / "Short on time": saved through the aiProtocol function
// (action workoutDayStatus), which writes users.dayStatus and pushes the
// coach. Throws with a readable message (no connection, column missing...).

export interface DayStatusChange {
  day: string          // the athlete's local "YYYY-MM-DD" the workout is for
  today: string        // their local today
  ref: string          // the workout's row id
  name: string
  status: "cant" | "short" | "clear"
  note?: string
  minutes?: number
  kept?: number
  total?: number
}

export async function saveDayStatus(change: DayStatusChange): Promise<DayStatusEntry[]> {
  const execution = await functions.createExecution({
    functionId: AI_PROTOCOL_FUNCTION_ID,
    body: JSON.stringify({ action: "workoutDayStatus", ...change }),
    async: false,
    method: ExecutionMethod.POST,
  })
  let payload: any = {}
  try { payload = execution.responseBody ? JSON.parse(execution.responseBody) : {} } catch {}
  if (execution.responseStatusCode < 200 || execution.responseStatusCode >= 300) {
    throw new Error(payload?.error ?? "Couldn't reach the server.")
  }
  return parseDayStatus(JSON.stringify(payload.entries ?? []))
}
