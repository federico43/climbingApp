// A tapped "Workout completed" push (aiProtocol action notifyCoach) → where
// to go. Pure, so it's testable without React Native.

export interface WorkoutReviewParams {
  athleteId: string
  // When the push came, in ms: finds the session of a push without its id
  // (sent by an athlete's app from before the id was in it).
  at: string
  sessionId?: string
  athleteName?: string
  workoutName?: string
}

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined)

// `date`: the notification's date. iOS gives seconds, Android ms.
export function workoutReviewParams(data: unknown, date: number): WorkoutReviewParams | null {
  const d = (data ?? {}) as Record<string, unknown>
  const athleteId = text(d.athleteId)
  if (d.type !== "workout_completed" || !athleteId) return null
  const sessionId = text(d.sessionId)
  const athleteName = text(d.athleteName)
  const workoutName = text(d.workoutName)
  return {
    athleteId,
    at: String(Math.round(date < 1e11 ? date * 1000 : date)),
    ...(sessionId ? { sessionId } : {}),
    ...(athleteName ? { athleteName } : {}),
    ...(workoutName ? { workoutName } : {}),
  }
}
