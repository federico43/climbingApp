// The athlete pushes for home routines (actions `routineAssigned` and
// `routineNudge` in main.js; docs/routines.md). Pure, so it's testable
// without Appwrite. The tap opens the routine on the athlete's Home
// (components/HomeworkNotificationRouter.tsx): the deal for a new one,
// today's choice for a nudge.

const EVERY_TEXT = {
  every_other_day: "every other day",
  three_a_week: "3 times a week",
  daily: "every day",
}

const clean = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "")

export const NUDGE_MAX = 200

// row: the `routines` row (name, every).
export function routineAssignedMessage(row) {
  const name = clean(row?.name, 80) || "A routine"
  const every = EVERY_TEXT[row?.every] ?? EVERY_TEXT.every_other_day
  return {
    sound: "default",
    title: "New routine from your coach",
    body: `${name}, ${every}. Open it to make the deal.`,
    data: { type: "routine_assigned", routineId: row?.$id ?? null },
  }
}

// The coach's own words (the app fills in a ready message they can edit).
export function routineNudgeMessage(row, message) {
  return {
    sound: "default",
    title: "From your coach",
    body: clean(message, NUDGE_MAX),
    data: { type: "routine_nudge", routineId: row?.$id ?? null },
  }
}
