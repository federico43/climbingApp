import { createProtocol, setProtocolPlanned, type ProtocolRow } from "@/services/BoulderGraphService"
import type { Planned } from "@/utils/assignWorkout"

// What the coach's "Add to a class" panel asked for (components/coach/AssignPanel.tsx).
export interface AssignChoice { planned: Planned; replaceId: string | null; alsoIds: string[] }

// The columns come from scripts/day-plan/create-columns.mjs: without them
// Appwrite says the attribute is unknown, which means nothing to the coach.
export function assignError(e: any): string {
  const m = String(e?.message ?? "")
  return /attribute|column|unknown/i.test(m)
    ? "The day columns don't exist yet. Run scripts/day-plan/create-columns.mjs --apply first."
    : m || "Couldn't put the workout on that day."
}

// After the workout is saved on its day: take the replaced workout off that
// day, and give the others on the class their own copy on the same day.
export async function finishAssign(saved: Pick<ProtocolRow, "name" | "blocks" | "planId" | "planIndex">, c: AssignChoice): Promise<void> {
  if (c.replaceId) await setProtocolPlanned(c.replaceId, null)
  let blocks: any[] = []
  try { blocks = JSON.parse(saved.blocks ?? "[]") } catch {}
  for (const id of c.alsoIds) {
    await createProtocol({ name: saved.name, blocks, athleteId: id, source: "coach", planned: c.planned })
  }
}
