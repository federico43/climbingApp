import type { Block } from "@/components/workoutBlocks"
import type { BlockRow, ExerciseRow, SessionRow } from "@/services/BoulderGraphService"
import { suggestWarmup, warmupCandidates, warmupPillarFor, warmupUsage, type WarmupPick } from "@/utils/progression/constraintWarmup"
import { INTERVALS_RULES } from "@/utils/progression/profiles"
import { EXPLORATION_BREATHING_MIN, EXPLORATION_DEFAULT_DESCRIPTION, EXPLORATION_PART_MIN, EXPLORATION_WARMUP_MIN, explorationStartColour } from "@/utils/routeExploration"
import { EXPLORATION_BLOCK, MAIN_BLOCK_COPIES, MAIN_BLOCKS, MAIN_COMPANION_BLOCK, mainBlockRun, TEST_BLOCK, WARMUP_INTERVALS_BLOCK, type LibraryBlockRef, type PlanShape, type WorkoutSpec } from "@/utils/planRotation"
import { buildScBlocks, type ScBlockDraft } from "@/utils/scPlanBuilder"
import { benchmarkBlockDraft, benchmarkComparison } from "@/utils/benchmark"
import type { SavedPullupTest } from "@/utils/pullupAssessment"

// A training-plan workout as blocks (docs/training-plan.md §5):
//   S&C → warm-up → main block × 2 (the same library block twice; Max
//   bouldering × 3 of 15 min, see mainBlockRun)
//   (Power days: + Coordination boulders × 2 after it)
// or, on a Fear management route exploration day:
//   route exploration → S&C → main block × 2
// or, on a conditioning plan (no climbing): S&C only.
// On a test day (first workout, and the first one of the last week) the
// tests come back separately in `homework` — the athlete does them on a day
// of their own (coach 2026-10-07): the Density test, then the Benchmark
// sequence (coach 2026-11-11, utils/benchmark.ts) — picked on workout 1,
// the same one again on the last-week test day.
// Blocks come back without local ids — the caller adds them
// (injectLocalIds) before opening the workout builder. Anything that can't
// be built (a library block or exercise missing) is left out and reported
// in `warnings` so the coach can fix the library or add it by hand.

type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never
export type PlanBlockDraft = DistributiveOmit<Block, "id"> | ScBlockDraft

export interface PlanWorkout {
  blocks: PlanBlockDraft[]
  homework: PlanBlockDraft[]
  warnings: string[]
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function findLibraryBlock(ref: LibraryBlockRef, library: BlockRow[]): BlockRow | undefined {
  return library.find((r) => r.type === ref.type && sameName(r.name, ref.name))
}

// A library block as it goes into a workout, still pointing at its library
// row so progression history can find it (see BaseBlock.libraryBlockId).
export function cloneLibraryBlock(row: BlockRow): DistributiveOmit<Block, "id"> {
  return { ...JSON.parse(row.data), blockName: row.name, libraryBlockId: row.$id }
}

// The 3 constraint picks as constraint_warmup blocks, with the suggested
// colour and attempts.
export function constraintWarmupDrafts(picks: WarmupPick[], library: BlockRow[]): PlanBlockDraft[] {
  const out: PlanBlockDraft[] = []
  for (const p of picks) {
    const row = library.find((r) => r.$id === p.id)
    if (!row || row.type !== "constraint_warmup") continue
    out.push({ ...cloneLibraryBlock(row), level: p.colour, targetAttempts: p.attempts } as PlanBlockDraft)
  }
  return out
}

// The route exploration: the coach's library copy if there is one (its
// notes), else the default; starting colour from the athlete's flash.
export function explorationDraft(library: BlockRow[], flash: string | null | undefined): PlanBlockDraft {
  const row = findLibraryBlock(EXPLORATION_BLOCK, library)
  const base = row
    ? cloneLibraryBlock(row) as any
    : { type: "route_exploration", blockName: EXPLORATION_BLOCK.name, description: EXPLORATION_DEFAULT_DESCRIPTION }
  return {
    ...base,
    timeLimit: base.timeLimit || EXPLORATION_PART_MIN,
    projectTime: base.projectTime || EXPLORATION_PART_MIN,
    warmupTime: base.warmupTime || EXPLORATION_WARMUP_MIN,
    breathingTime: base.breathingTime || EXPLORATION_BREATHING_MIN,
    startColour: explorationStartColour(flash),
  } as PlanBlockDraft
}

function warmupDrafts(plan: PlanShape, spec: WorkoutSpec, library: BlockRow[], sessions: SessionRow[], flash: string | null | undefined, warnings: string[]): PlanBlockDraft[] {
  if (spec.warmup === "one_on_one_off") {
    const row = findLibraryBlock(WARMUP_INTERVALS_BLOCK, library)
    if (!row) {
      warnings.push(`No "${WARMUP_INTERVALS_BLOCK.name}" intervals block in the library — warm-up left out.`)
      return []
    }
    // Run as a warm-up, not a power endurance set: warm-up kind and rounds,
    // and no adaptation tag of its own (the library block is tagged PE).
    const { adaptation: _adaptation, ...base } = cloneLibraryBlock(row) as any
    return [{ ...base, kind: "warmup", series: INTERVALS_RULES.warmupSeries }]
  }
  if (spec.warmup === "none") return []
  const pillar = plan.focus ? warmupPillarFor(plan.focus) : null
  const candidates = warmupCandidates(library)
  const picks = pillar ? suggestWarmup(candidates, pillar, warmupUsage(sessions, candidates), flash) : null
  if (!picks) {
    warnings.push("No constraint warm-ups in the rotation for this plan's focus — warm-up left out.")
    return []
  }
  if (picks.length < 3) warnings.push(`Only ${picks.length} constraint warm-up(s) for this plan's focus.`)
  return constraintWarmupDrafts(picks, library)
}

// Plan workouts the coach has built that the athlete hasn't done yet — built
// after their latest session — as if they'd been done, newest first. Put in
// front of the real sessions so the warm-up and mobility rotations treat
// them as "last time" and the next workout doesn't repeat them. (Sessions
// don't record which workout they came from, so "done" is judged by date.)
export function withUpcomingWorkouts(
  sessions: SessionRow[],
  planWorkouts: { $id: string; $createdAt: string; blocks: string }[],
): SessionRow[] {
  const latest = sessions.reduce((max, s) => (s.$createdAt > max ? s.$createdAt : max), "")
  const upcoming = planWorkouts
    .filter((w) => w.$createdAt > latest)
    .sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
    .map((w): SessionRow => {
      let blocks: any[] = []
      try { blocks = JSON.parse(w.blocks || "[]") } catch { /* no blocks */ }
      return {
        $id: `upcoming-${w.$id}`, $createdAt: w.$createdAt, userId: "",
        protocol: JSON.stringify(blocks),
        attempts: JSON.stringify(blocks.map((_, blockIndex) => ({ blockIndex }))),
      }
    })
  return [...upcoming, ...sessions]
}

export function buildPlanWorkout(
  plan: PlanShape,
  spec: WorkoutSpec,
  library: BlockRow[],
  exercises: ExerciseRow[],
  sessions: SessionRow[],
  flash: string | null | undefined,
  pullupTest?: SavedPullupTest | null,
): PlanWorkout {
  const warnings: string[] = []
  const blocks: PlanBlockDraft[] = []
  // Exploration goes before everything, S&C included (coach 2026-11-05).
  if (spec.warmup === "exploration") blocks.push(explorationDraft(library, flash))

  const sc = buildScBlocks(plan, spec, exercises, sessions, pullupTest)
  blocks.push(...sc.blocks)
  warnings.push(...sc.warnings)

  const libraryBlock = (ref: LibraryBlockRef, copies = 1, into = blocks, timeLimit?: number) => {
    const row = findLibraryBlock(ref, library)
    if (!row) {
      warnings.push(`No "${ref.name}" (${ref.type}) block in the library — left out.`)
      return
    }
    for (let i = 0; i < copies; i++) {
      const b = cloneLibraryBlock(row)
      into.push(timeLimit ? { ...b, timeLimit } as PlanBlockDraft : b)
    }
  }

  const homework: PlanBlockDraft[] = []
  if (!spec.mainBlock) return { blocks, homework, warnings } // conditioning: S&C only
  if (spec.withTest) {
    libraryBlock(TEST_BLOCK, 1, homework)
    const first = spec.index === 1 ? null : benchmarkComparison(sessions, plan.windowStart)
    if (spec.index !== 1 && !first) warnings.push("No Benchmark logged yet in this plan — the athlete will pick a new sequence, so there's nothing to compare it with.")
    homework.push(benchmarkBlockDraft(first?.routeId ?? null) as PlanBlockDraft)
  }
  if (spec.warmup !== "exploration") blocks.push(...warmupDrafts(plan, spec, library, sessions, flash, warnings))
  const run = mainBlockRun(spec.mainBlock)
  libraryBlock(spec.mainBlock, run.copies, blocks, run.timeLimit)
  const companion = MAIN_COMPANION_BLOCK[spec.mainType]
  if (companion) libraryBlock(companion, mainBlockRun(companion).copies, blocks, mainBlockRun(companion).timeLimit)

  return { blocks, homework, warnings }
}

// ─── Swaps in the builder (Edit details) ────────────────────────────────────
// The plan card's focus and ⇄ Swaps also work once the workout is open in
// the builder (coach 2026-12-06): only the changed part's blocks are
// replaced, so the coach's edits to the rest stay. A plan workout's parts,
// from its blocks:
export type PlanPart = "sc" | "warmup" | "main"

type PartBlock = { type: string; blockName?: string; kind?: string }

const isLibraryRef = (b: PartBlock, ref: LibraryBlockRef) => b.type === ref.type && !!b.blockName && sameName(b.blockName, ref.name)
const MAIN_PART_REFS: LibraryBlockRef[] = [
  ...Object.values(MAIN_BLOCKS).flat(),
  ...Object.values(MAIN_COMPANION_BLOCK).filter((r): r is LibraryBlockRef => !!r),
]

export function planPartOf(b: PartBlock): PlanPart | null {
  if (b.type === "strength_conditioning") return "sc"
  if (b.type === "constraint_warmup" || b.type === "route_exploration") return "warmup"
  if (b.type === "intervals" && (b.kind === "warmup" || isLibraryRef(b, WARMUP_INTERVALS_BLOCK))) return "warmup"
  if (MAIN_PART_REFS.some((ref) => isLibraryRef(b, ref))) return "main"
  return null
}

// `current` with each of `parts` replaced by that part's blocks in
// `generated` (the workout rebuilt with the changed spec), where the old ones
// were. Where there were none: route exploration first, other warm-ups before
// the main block, S&C at the start (after the exploration), main at the end.
export function replacePlanParts<T extends PartBlock>(current: T[], generated: T[], parts: PlanPart[]): T[] {
  let out = [...current]
  for (const part of parts) {
    const fresh = generated.filter((b) => planPartOf(b) === part)
    const first = out.findIndex((b) => planPartOf(b) === part)
    const wasExploration = out.some((b) => b.type === "route_exploration")
    out = out.filter((b) => planPartOf(b) !== part)
    const isExploration = fresh.some((b) => b.type === "route_exploration")
    let at: number
    if (part === "warmup" && (isExploration || wasExploration || first < 0)) {
      // Exploration goes before everything; the other warm-ups after S&C.
      const main = out.findIndex((b) => planPartOf(b) === "main")
      at = isExploration ? 0 : main >= 0 ? main : out.length
    } else if (first >= 0) {
      at = first
    } else if (part === "sc") {
      at = out.findIndex((b) => b.type !== "route_exploration")
      if (at < 0) at = out.length
    } else {
      at = out.length
    }
    out.splice(at, 0, ...fresh)
  }
  return out
}

// What the coach's Plan card lists under the next workout's lines: each S&C
// block's exercise names (one group per block, in order) and the constraint
// warm-ups' names.
export function workoutPreview(blocks: PlanBlockDraft[]): { sc: string[][]; warmup: string[] } {
  const sc: string[][] = []
  const warmup: string[] = []
  for (const b of blocks) {
    if (b.type === "strength_conditioning") {
      const names = b.exercises.map((e) => e.name).filter(Boolean)
      if (names.length > 0) sc.push(names)
    } else if (b.type === "constraint_warmup" && b.blockName) {
      warmup.push(b.blockName)
    }
  }
  return { sc, warmup }
}
