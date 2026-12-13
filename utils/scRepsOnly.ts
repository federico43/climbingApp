// Joints and balance: reps only (coach 2026-12-09, OK 2026-12-10;
// docs/training-plan.md). These exercises have no focus. The target is
// one more than last time: the reps every set reached, plus one, up to 15
// ("Last time · 3, 3, 3 reps" → "Try 4 reps"). Never a weight or level
// change: the athlete keeps last time's. At 15 on every set the target
// stays 15 and the coach sees a flag (NextFlags.topReps): nothing changes
// by itself. Timed ones keep their prescribed seconds. Core isn't touched:
// it keeps its max force ↔ hypertrophy flip. Pure.
import { isRepsOnlyPattern } from "@/utils/movementTypes"
import type { When, WorkingSet } from "@/utils/scProgression"

export const REPS_ONLY_MAX = 15
// The first time, when the library has no "Default reps" for the exercise.
export const REPS_ONLY_START = 8

// An exercise on this rule: a joint or balance exercise with no focus. One
// built before the rule can still carry a focus: it keeps the old rules
// until a new workout is built.
export function isRepsOnly(ex: { movementType?: string | null; focus?: string | null; type?: string }): boolean {
  return isRepsOnlyPattern(ex.movementType) && !ex.focus && ex.type !== "7/3s"
}

// The target the first time: the library's default reps, else 8.
export function repsOnlyStart(defaultReps?: string | null): string {
  return defaultReps?.trim() || String(REPS_ONLY_START)
}

const amountsOf = (sets: WorkingSet[]) => sets.map((s) => s.amount).filter((a) => Number.isFinite(a))

// The reps to try next time, from a session's sets: what every set reached,
// plus one, up to 15. null = nothing logged.
export function repsOnlyNext(sets: WorkingSet[]): number | null {
  const amounts = amountsOf(sets)
  if (amounts.length === 0) return null
  return Math.min(REPS_ONLY_MAX, Math.max(1, Math.floor(Math.min(...amounts)) + 1))
}

// 15 on every set: the top. The target stays at 15 and the coach is told.
export function atRepsTop(sets: WorkingSet[]): boolean {
  const amounts = amountsOf(sets)
  return amounts.length > 0 && amounts.every((a) => a >= REPS_ONLY_MAX)
}

// Every set reached the target the athlete was given ("Well done").
// `target`: the prescribed amount ("9"; a range counts from its low end).
export function hitRepsTarget(sets: WorkingSet[], target: string | undefined): boolean {
  const nums = (target ?? "").match(/\d+/g)?.map(Number) ?? []
  const amounts = amountsOf(sets)
  return nums.length > 0 && amounts.length > 0 && amounts.every((a) => a >= Math.min(...nums))
}

// The athlete's line. "last time": the workout's suggestion ("Try 9 reps");
// "today": the end of the block ("Well done. Next time: try 9 reps");
// "that day": the coach's history of a past session.
export function repsOnlyNote(next: number, top: boolean, when: When, wellDone = false): string {
  if (when === "last time") return top ? `Stay at ${REPS_ONLY_MAX} reps: the top for this exercise` : `Try ${next} reps`
  const what = top ? `stay at ${REPS_ONLY_MAX} reps, the top` : `try ${next} reps`
  return `${wellDone && when === "today" ? "Well done. " : ""}Next time: ${what}`
}
