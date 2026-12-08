// What "Made by the app" builds for a routine (components/coach/RoutineEditor.tsx,
// docs/routines.md). Pure — the caller reads the rows.
//
// Mobility: the plan's mobility block on its own — two held, two by reps,
// 3 rounds, 30 s rest (about 14 min), least recently used first; only the
// coach's mobility picks when the athlete's plan has them.
// Conditioning: the plan's "extra session on their own"
// (utils/extraSession.ts) — the S&C of the latest plan workout, the other
// exercise of each pattern. Needs a plan with S&C.

import type { BlockRow, ExerciseRow, ProtocolRow, SessionRow } from "@/services/BoulderGraphService"
import { extraSessionSpec } from "@/utils/extraSession"
import { workoutSpec, type BuiltPlanWorkout, type PlanShape } from "@/utils/planRotation"
import { buildPlanWorkout, withUpcomingWorkouts } from "@/utils/planWorkout"
import { buildScBlocks } from "@/utils/scPlanBuilder"

export interface Built { blocks: any[]; warnings: string[] }

export function mobilityRoutineBlocks(exercises: ExerciseRow[], sessions: SessionRow[], today: string, mobilityIds?: string[] | null): Built {
  const shape: PlanShape = {
    windowStart: today, windowEnd: today, kind: "conditioning", focus: null,
    hasSc: true, hasMobility: true, mobilityIds: mobilityIds ?? undefined, scPatterns: [],
  }
  const { blocks, warnings } = buildScBlocks(shape, workoutSpec(shape, 1, [], today), exercises, sessions)
  return { blocks, warnings }
}

export function conditioningRoutineBlocks(
  plan: PlanShape,
  planWorkouts: ProtocolRow[],
  library: BlockRow[],
  exercises: ExerciseRow[],
  sessions: SessionRow[],
  today: string,
): Built {
  const built: BuiltPlanWorkout[] = planWorkouts
    .filter((w) => !w.planPart && w.planIndex)
    .map((w) => ({ planIndex: w.planIndex!, createdAt: w.$createdAt, blocks: w.blocks }))
  const spec = extraSessionSpec(plan, built, today)
  if (!spec) return { blocks: [], warnings: ["The plan has no S&C to build it from."] }
  const w = buildPlanWorkout(plan, spec, library, exercises, withUpcomingWorkouts(sessions, planWorkouts), null)
  return { blocks: w.blocks, warnings: w.warnings }
}
