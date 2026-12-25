// The coach push for "an athlete finished a workout" (action `notifyCoach` in
// main.js). Pure, so it's testable without Appwrite. Tapping it opens that
// workout's review (components/WorkoutNotificationRouter.tsx), so the data
// carries which session it was and the names its header shows.

const clean = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "")
// An Appwrite row id; anything else isn't passed on.
const rowId = (v) => (typeof v === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(v) ? v : null)

// sessionId: the `workoutsession` row. Null from app versions before this
// (the coach's app then opens the athlete's latest session at that time).
export function workoutPushMessage({ athleteId, athleteName, protocolName, sessionId }) {
  const name = clean(athleteName, 60)
  const workout = clean(protocolName, 120)
  const who = name || "An athlete"
  return {
    sound: "default",
    title: "Workout completed",
    body: workout ? `${who} finished "${workout}". Tap to review.` : `${who} finished a workout. Tap to review.`,
    data: {
      type: "workout_completed",
      athleteId: athleteId ?? null,
      sessionId: rowId(sessionId),
      athleteName: name || null,
      workoutName: workout || null,
    },
  }
}
