import type { Block } from "@/components/workoutBlocks"
import type { BlockRow, ExerciseRow, SessionRow } from "@/services/BoulderGraphService"
import { suggestWarmup, warmupCandidates, warmupUsage, type WarmupPick } from "@/utils/progression/constraintWarmup"
import { INTERVALS_RULES } from "@/utils/progression/profiles"
import { EXPLORATION_BREATHING_MIN, EXPLORATION_DEFAULT_DESCRIPTION, EXPLORATION_PART_MIN, EXPLORATION_WARMUP_MIN, explorationStartColour } from "@/utils/routeExploration"
import { EXPLORATION_BLOCK, MAIN_BLOCKS, MAIN_COMPANION_BLOCK, TEST_BLOCK, WARMUP_INTERVALS_BLOCK, planSessionOf, workoutParts, type LibraryBlockRef, type MainType, type PlanShape, type WorkoutSpec } from "@/utils/planRotation"
import { PLAN_BLOCK_MINUTES, PLAN_BLOCK_TEXT, planBlockKeyOf, type PlanBlockKey } from "@/utils/planDrills"
import { buildScBlocks, type ScBlockDraft } from "@/utils/scPlanBuilder"
import { benchmarkBlockDraft, benchmarkComparison } from "@/utils/benchmark"
import type { SavedPullupTest } from "@/utils/pullupAssessment"

// A training-plan workout as blocks (docs/training-plan.md §5), in the
// order workoutParts gives (utils/planRotation.ts, plan redesign
// 2026-12-10):
//   warm-up → Fall practice (Mental) → block 1 → S&C → blocks 2 and 3
//   (Fixed order: Strength = Project bouldering → Max bouldering → Project
//   bouldering; Power endurance = Project bouldering → 4x4 → Base 1; Power
//   = Power boulders → Coordination boulders → Project bouldering)
// or, with S&C at the start (as before): S&C → warm-up → …
// or, on Alternate plans (as before): the main block × 2 (Max bouldering
//   × 3 of 15 min, see mainBlockRun; Power days + Coordination boulders × 2)
// or, on the week's route exploration day: the exploration first, as the
//   whole warm-up, in place of the first Project bouldering;
// or, for a session type the coach structured (utils/sessionStructure.ts):
//   the same, with the coach's own blocks and S&C where they put it;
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
  return (ref.id ? library.find((r) => r.$id === ref.id) : undefined)
    ?? library.find((r) => r.type === ref.type && sameName(r.name, ref.name))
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

// The Technique drills and Fall practice (utils/planDrills.ts): the coach's
// library copy of the same name if there is one (its text wins), else the
// built-in text; 15 minutes on the header timer either way. Fall practice
// can be skipped from its first screen.
export function planBlockDraft(key: PlanBlockKey, library: BlockRow[]): PlanBlockDraft {
  const text = PLAN_BLOCK_TEXT[key]
  const row = findLibraryBlock({ name: text.name, type: "free_session" }, library)
  const base: any = row
    ? cloneLibraryBlock(row)
    : { type: "free_session", blockName: text.name, description: text.description, notePrompt: text.notePrompt, noteExample: text.noteExample }
  return {
    ...base,
    adaptation: base.adaptation || text.adaptation,
    timeLimit: base.timeLimit || PLAN_BLOCK_MINUTES,
    planBlock: key,
    ...(key === "fall_practice" ? { skippable: true } : {}),
  } as PlanBlockDraft
}

function warmupDrafts(spec: WorkoutSpec, library: BlockRow[], sessions: SessionRow[], flash: string | null | undefined, warnings: string[]): PlanBlockDraft[] {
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
  if (spec.warmup === "drill") return spec.drill ? [planBlockDraft(spec.drill, library)] : []
  if (spec.warmup !== "constraints") return []
  const candidates = warmupCandidates(library)
  const picks = spec.constraints ? suggestWarmup(candidates, spec.constraints, warmupUsage(sessions, candidates), flash) : null
  if (!picks) {
    warnings.push("No constraint warm-ups in the rotation for this list — warm-up left out.")
    return []
  }
  if (picks.length < 3) warnings.push(`Only ${picks.length} constraint warm-up(s) for this list.`)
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
  const homework: PlanBlockDraft[] = []

  const libraryBlock = (ref: LibraryBlockRef, copies = 1, into = blocks, extra: { timeLimit?: number; planSession?: MainType } = {}) => {
    const row = findLibraryBlock(ref, library)
    if (!row) {
      warnings.push(`No "${ref.name}" (${ref.type}) block in the library — left out.`)
      return
    }
    for (let i = 0; i < copies; i++) {
      into.push({ ...cloneLibraryBlock(row), ...extra } as PlanBlockDraft)
    }
  }

  const sc = buildScBlocks(plan, spec, exercises, sessions, pullupTest)
  warnings.push(...sc.warnings)
  if (spec.mainBlock && spec.withTest) {
    libraryBlock(TEST_BLOCK, 1, homework)
    const first = spec.index === 1 ? null : benchmarkComparison(sessions, plan.windowStart)
    if (spec.index !== 1 && !first) warnings.push("No Benchmark logged yet in this plan — the athlete will pick a new sequence, so there's nothing to compare it with.")
    homework.push(benchmarkBlockDraft(first?.routeId ?? null) as PlanBlockDraft)
  }

  for (const part of workoutParts(spec)) {
    if (part.part === "exploration") blocks.push(explorationDraft(library, flash))
    else if (part.part === "sc") blocks.push(...sc.blocks)
    else if (part.part === "warmup") blocks.push(...warmupDrafts(spec, library, sessions, flash, warnings))
    else if (part.part === "fall_practice") blocks.push(planBlockDraft("fall_practice", library))
    else libraryBlock(part.ref, part.copies, blocks, {
      ...(part.timeLimit ? { timeLimit: part.timeLimit } : {}),
      ...(spec.structure ? { planSession: spec.mainType } : {}),
    })
  }

  return { blocks, homework, warnings }
}

// ─── Swaps in the builder (Edit details) ────────────────────────────────────
// The plan card's session pills and ⇄ Swaps also work once the workout is
// open in the builder (coach 2026-12-06): only the changed parts' blocks
// are replaced, so the coach's edits to the rest stay. A plan workout's
// parts, from its blocks (the drill and Fall practice go with the warm-up):
export type PlanPart = "sc" | "warmup" | "main"

type PartBlock = { type: string; blockName?: string; kind?: string; planBlock?: string; planSession?: string }

const isLibraryRef = (b: PartBlock, ref: LibraryBlockRef) => b.type === ref.type && !!b.blockName && sameName(b.blockName, ref.name)
const MAIN_PART_REFS: LibraryBlockRef[] = [
  ...Object.values(MAIN_BLOCKS).flat(),
  ...Object.values(MAIN_COMPANION_BLOCK).filter((r): r is LibraryBlockRef => !!r),
]

export function planPartOf(b: PartBlock): PlanPart | null {
  if (planSessionOf(b)) return "main"
  if (b.type === "strength_conditioning") return "sc"
  if (b.type === "constraint_warmup" || b.type === "route_exploration" || planBlockKeyOf(b)) return "warmup"
  if (b.type === "intervals" && (b.kind === "warmup" || isLibraryRef(b, WARMUP_INTERVALS_BLOCK))) return "warmup"
  if (MAIN_PART_REFS.some((ref) => isLibraryRef(b, ref))) return "main"
  return null
}

// The parts in order, one entry per run of blocks (blocks of no part —
// the coach's own, the tests — left out).
function partRuns<T extends PartBlock>(blocks: T[]): { part: PlanPart; blocks: T[] }[] {
  const runs: { part: PlanPart; blocks: T[] }[] = []
  for (const b of blocks) {
    const part = planPartOf(b)
    if (!part) continue
    const last = runs[runs.length - 1]
    if (last?.part === part) last.blocks.push(b)
    else runs.push({ part, blocks: [b] })
  }
  return runs
}

// `current` with each of `parts` replaced by that part's blocks in
// `generated` (the whole workout rebuilt with the changed spec).
// Same layout (the same parts in the same order, e.g. an S&C focus, a
// 1 on 1 off for the constraints, or Strength ↔ Power endurance): each run
// of a changed part is replaced where it is, and the coach's order stays.
// New layout (the route exploration day comes or goes, or a session with
// S&C elsewhere): the workout takes the generated order, with the coach's
// blocks of the unchanged parts in their slots. Either way the coach's own
// blocks (no part) stay after the same run of blocks they followed.
export function replacePlanParts<T extends PartBlock>(current: T[], generated: T[], parts: PlanPart[]): T[] {
  const curRuns = partRuns(current)
  const genRuns = partRuns(generated)
  const sameLayout = curRuns.length === genRuns.length && curRuns.every((r, i) => r.part === genRuns[i].part)
  if (sameLayout) {
    const fresh = new Map<T, T[]>() // first block of a replaced run → its new blocks
    const drop = new Set<T>()
    curRuns.forEach((r, i) => {
      if (!parts.includes(r.part)) return
      fresh.set(r.blocks[0], genRuns[i].blocks)
      r.blocks.forEach((b) => drop.add(b))
    })
    return current.flatMap((b) => fresh.get(b) ?? (drop.has(b) ? [] : [b]))
  }
  // The coach's blocks of each unchanged part, in order, into its slots.
  const kept = new Map<PlanPart, T[]>()
  for (const b of current) {
    const part = planPartOf(b)
    if (part && !parts.includes(part)) kept.set(part, [...(kept.get(part) ?? []), b])
  }
  const out: T[] = []
  const lastAt = new Map<PlanPart, number>()
  for (const g of generated) {
    const part = planPartOf(g)
    if (!part) continue
    if (parts.includes(part)) { out.push(g); continue }
    const mine = kept.get(part)?.shift()
    if (!mine) continue // the coach took it out
    out.push(mine)
    lastAt.set(part, out.length)
  }
  // More of a part than the new layout has room for: after its last one.
  for (const [part, rest] of kept) {
    if (rest.length === 0) continue
    const at = lastAt.get(part) ?? out.length
    out.splice(at, 0, ...rest)
    for (const [p, i] of lastAt) if (i >= at) lastAt.set(p, i + rest.length)
  }
  // The coach's own blocks: after the k-th run of the part they followed
  // (that part's last run when there are fewer now), or first.
  const runEnds = new Map<PlanPart, number[]>()
  partRunsAt(out).forEach((r) => runEnds.set(r.part, [...(runEnds.get(r.part) ?? []), r.end]))
  const inserts = new Map<number, T[]>()
  for (const { block, after } of ownBlocks(current)) {
    const ends = after ? runEnds.get(after.part) : undefined
    const at = !after ? 0 : ends?.length ? ends[Math.min(after.run, ends.length - 1)] : out.length
    inserts.set(at, [...(inserts.get(at) ?? []), block])
  }
  const result: T[] = []
  for (let i = 0; i <= out.length; i++) {
    result.push(...(inserts.get(i) ?? []))
    if (i < out.length) result.push(out[i])
  }
  return result
}

// The builder marks homework blocks by id, and a part rebuilt by
// replacePlanParts gets new blocks (new ids): a part that had a marked
// block that's now gone has its new blocks marked instead. Marks on blocks
// still there stay; marks on blocks gone for good go.
export function carryHomework<T extends PartBlock & { id: string }>(prev: T[], next: T[], marked: Set<string>): Set<string> {
  const prevIds = new Set(prev.map((b) => b.id))
  const nextIds = new Set(next.map((b) => b.id))
  const rebuilt = new Set<PlanPart>()
  for (const b of prev) {
    const part = planPartOf(b)
    if (part && marked.has(b.id) && !nextIds.has(b.id)) rebuilt.add(part)
  }
  const out = new Set([...marked].filter((id) => nextIds.has(id)))
  for (const b of next) {
    const part = planPartOf(b)
    if (part && rebuilt.has(part) && !prevIds.has(b.id)) out.add(b.id)
  }
  return out
}

// Each run of part blocks with where it ends (the index after its last block).
function partRunsAt<T extends PartBlock>(blocks: T[]): { part: PlanPart; end: number }[] {
  const runs: { part: PlanPart; end: number }[] = []
  blocks.forEach((b, i) => {
    const part = planPartOf(b)
    if (!part) return
    const last = runs[runs.length - 1]
    if (last?.part === part) last.end = i + 1
    else runs.push({ part, end: i + 1 })
  })
  return runs
}

// The blocks of no part, each with the run it followed: the k-th run of a
// part (counting that part's runs only), or null before every part.
function ownBlocks<T extends PartBlock>(blocks: T[]): { block: T; after: { part: PlanPart; run: number } | null }[] {
  const out: { block: T; after: { part: PlanPart; run: number } | null }[] = []
  const runs = new Map<PlanPart, number>()
  let prev: PlanPart | null = null
  let after: { part: PlanPart; run: number } | null = null
  for (const b of blocks) {
    const part = planPartOf(b)
    if (!part) { out.push({ block: b, after }); continue }
    if (part !== prev) runs.set(part, (runs.get(part) ?? 0) + 1)
    prev = part
    after = { part, run: runs.get(part)! - 1 }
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
    if (planSessionOf(b)) continue // the session's own blocks have their own lines
    if (b.type === "strength_conditioning") {
      const names = b.exercises.map((e) => e.name).filter(Boolean)
      if (names.length > 0) sc.push(names)
    } else if (b.type === "constraint_warmup" && b.blockName) {
      warmup.push(b.blockName)
    }
  }
  return { sc, warmup }
}
