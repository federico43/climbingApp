// The workouts on one class, for the coach's weekly calendar
// (components/schedule/ClassWorkouts.tsx). Pure. Tests:
// scripts/progression-tests/assignWorkout.test.ts.

export interface ClassWorkoutRow {
  $id: string
  $createdAt?: string
  name: string
  athleteId?: string | null
  source?: string | null
  planPart?: string | null
  classId?: string | null
  plannedDate?: string | null
}

// One line per athlete in the class (roster order), with the newest workout
// they have on it.
export function classWorkoutRows<W extends ClassWorkoutRow>(ids: string[], names: string[], rows: W[]) {
  return ids.map((athleteId, i) => {
    const mine = rows
      .filter((r) => r.athleteId === athleteId)
      .sort((a, b) => (b.$createdAt ?? "").localeCompare(a.$createdAt ?? ""))
    return { athleteId, name: names[i] ?? athleteId, workout: mine[0] ?? null }
  })
}

// An athlete's own workouts that can go on the class: the coach's, not
// homework or split-off S&C, not already on it; newest first, at most 8.
export function pickableOwnWorkouts<W extends ClassWorkoutRow>(rows: W[], classId: string, max = 8): W[] {
  return rows
    .filter((r) => r.source !== "library" && !r.planPart && r.classId !== classId)
    .sort((a, b) => (b.$createdAt ?? "").localeCompare(a.$createdAt ?? ""))
    .slice(0, max)
}

// "Same workout for everyone": who gets a copy, and which workouts already
// on the class lose it.
export function libraryCopyPlan(ids: string[], rows: ClassWorkoutRow[]) {
  const inClass = new Set(ids)
  return {
    to: ids,
    replace: rows.filter((r) => !!r.athleteId && inClass.has(r.athleteId)).map((r) => r.$id),
  }
}
