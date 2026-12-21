import type { BlockType } from "@/components/workoutBlocks"
import type { MovementType } from "@/utils/movementTypes"
import { FOCUS_LABEL, type Focus } from "@/utils/scProgression"
import { pausedDayCount, planClockDate, type PlanPause } from "@/utils/planPauses"
import { explorationAllowed, hasExplorationBlock } from "@/utils/routeExploration"
import type { WarmupPillar } from "@/utils/progression/profiles"
import { constraintPillarFor, planTraits, SESSION_LABEL, type MainBlocksMode, type PlanTraits, type ScPosition } from "@/utils/planTraits"
import { builtDrill, drillKeyFor, type DrillKey } from "@/utils/planDrills"
import type { SessionStructure, SessionStructures } from "@/utils/sessionStructure"

// The training plan's rotation (docs/training-plan.md §9): what workout n
// of a plan is — session type, its blocks and their order, warm-up kind,
// S&C focus and place, which of each pattern's two exercises, and whether
// the Density test goes in. A plan is a session cycle plus switches
// (utils/planTraits.ts, Federico 2026-12-10); plans saved before that are
// read from their focus. Pure: the plan, the plan's already-built workouts
// and today's date in, a spec out. Turning a spec into blocks is
// utils/planWorkout.ts.

// A plan's single focus, before traits (2026-12-10): still on old rows, read
// through planTraits. New plans save none.
export type PlanFocus = "strength" | "power_endurance" | "power" | "technique" | "fear_management"
// A workout's session type.
export type MainType = "strength" | "power_endurance" | "power"

export const PLAN_FOCUSES: PlanFocus[] = ["strength", "power_endurance", "power", "technique", "fear_management"]
export const PLAN_FOCUS_LABEL: Record<PlanFocus, string> = {
  strength: "Strength",
  power_endurance: "Power endurance",
  power: "Power",
  technique: "Technique",
  fear_management: "Mental",
}

// What a plan trains. "climbing": the full workout (warm-up, main climbing
// block, S&C). "conditioning": for athletes who can't climb — S&C (and
// mobility) only, no climbing focus, warm-up, main block or Density test
// (coach 2026-11-09). Conditioning is where cardio (jump rope) goes next;
// it keeps its own plan, see docs/conditioning-plan.md.
export type PlanKind = "climbing" | "conditioning"
export const DEFAULT_PLAN_KIND: PlanKind = "climbing"

export function isConditioningOnly(plan: { kind?: PlanKind | null }): boolean {
  return plan.kind === "conditioning"
}

// S&C patterns per plan: 1 to 4 (coach 2026-10-03: exactly 4; 2026-11-04:
// at least 1). A plan with mobility can also have none — mobility only.
export const SC_PATTERN_MAX = 4
// Conditioning plans: S&C is the whole workout, so up to 6 — 3 blocks of
// two (coach 2026-11-09).
export const SC_PATTERN_MAX_CONDITIONING = 6

export function scPatternMax(kind?: PlanKind | null): number {
  return kind === "conditioning" ? SC_PATTERN_MAX_CONDITIONING : SC_PATTERN_MAX
}
export const SC_PATTERN_MIN = 1
export const EXERCISES_PER_PATTERN = 2

export interface ScPattern {
  movementType: MovementType
  exerciseIds: string[] // 1–2 library exercise ids; empty for fingers (fixed exercises)
}

// The parts of a training plan the rotation reads (TrainingPlanRow has them all).
export interface PlanShape {
  windowStart: string // "YYYY-MM-DD"
  windowEnd: string   // "YYYY-MM-DD"
  // Missing / null = climbing.
  kind?: PlanKind | null
  // The cycle and switches (utils/planTraits.ts). Missing / null on plans
  // saved before them: read from focus and startType.
  traits?: PlanTraits | null
  // The coach's own structure per session type (utils/sessionStructure.ts);
  // a type without one runs the app's own session. Fixed order only.
  structures?: SessionStructures | null
  // Old plans only: the single focus (null on conditioning plans and plans
  // made before v2).
  focus?: PlanFocus | null
  hasSc: boolean // always true on conditioning plans
  hasMobility: boolean
  // Mobility exercises the coach chose; missing / empty = the app picks from
  // the whole library.
  mobilityIds?: string[]
  // S&C focuses the coach left on (coach 2026-11-12); missing / empty = all
  // three. A workout whose focus is off uses the next one on (effectiveFocus).
  scFocuses?: Focus[] | null
  scPatterns: ScPattern[]
  // Old plans only: main type of workout 1; the cycle carried on from it.
  // Missing / null = strength.
  startType?: MainType | null
  // Weeks the coach paused the plan (utils/planPauses.ts).
  pauses?: PlanPause[]
}

// A workout already built from this plan (a protocol row with planId set).
export interface BuiltPlanWorkout {
  planIndex: number
  createdAt: string // ISO timestamp
  blocks?: string   // the row's blocks JSON — which main block it really uses
}

// `id`: the library row, on blocks the coach picked for a session
// structure; found by it first, else by name and type.
export interface LibraryBlockRef { name: string; type: BlockType; id?: string }

export interface WorkoutSpec {
  index: number // 1-based position in the plan
  // The session type. Still cycles on conditioning plans: it sets the day's
  // S&C focus.
  mainType: MainType
  // "fixed": the session's blocks in their fixed order, each once
  // (sessionSteps). "alternate" (as before): mainBlock run twice, plus its
  // companion on Power days.
  mainBlocks: MainBlocksMode
  // Alternate: the day's main block. Fixed order: the session's own block
  // (Max bouldering, 4x4, Power boulders). null on conditioning plans (no
  // climbing).
  mainBlock: LibraryBlockRef | null
  // The coach's own structure for this session type; null = the app's own
  // (FIXED_SESSIONS).
  structure: SessionStructure | null
  // "exploration": the week's route exploration — the whole warm-up, first
  // in the workout (utils/routeExploration.ts). "drill": the plan's
  // Technique drill. "none": conditioning plans (the warm-ups are climbing).
  warmup: WarmupKind
  // The list a constraints warm-up uses (kept on other warm-ups too, for a
  // swap). null on conditioning plans.
  constraints: WarmupPillar | null
  drill: DrillKey | null       // the Technique drill, when warmup is "drill"
  fallPractice: boolean        // Mental: Fall practice right after the warm-up
  scPosition: ScPosition       // S&C after the first block, or at the start
  scFocus: Focus | null        // null when the plan has no S&C
  exerciseSlot: 0 | 1          // which of each pattern's two exercises
  withTest: boolean
}

export type WarmupKind = "constraints" | "one_on_one_off" | "exploration" | "drill" | "none"

export const PLAN_WEEKS = 6
export const WORKOUTS_PER_WEEK = 2
export const PLAN_WORKOUTS = PLAN_WEEKS * WORKOUTS_PER_WEEK

// The default session cycle (the "Balanced" preset), and the order the
// session types are listed in.
export const MAIN_CYCLE: MainType[] = ["strength", "power_endurance", "power"]
export const DEFAULT_START_TYPE: MainType = "strength"

export const PROJECT_BOULDERING: LibraryBlockRef = { name: "Project Bouldering", type: "project_bouldering" }
export const MAX_BOULDERING: LibraryBlockRef = { name: "Max bouldering", type: "sequence" }
export const FOUR_BY_FOUR: LibraryBlockRef = { name: "Power endurance - 4x4", type: "four_by_four" }
export const BASE_1: LibraryBlockRef = { name: "Base 1", type: "sequence" }
export const POWER_BOULDERS: LibraryBlockRef = { name: "Power boulders", type: "free_session" }
export const COORDINATION_BLOCK: LibraryBlockRef = { name: "Coordination boulders", type: "free_session" }

// Alternate (as before): library blocks per session type, in the order
// they alternate. Matched by name AND type ("Base 1" once existed as both a
// sequence and a free session).
export const MAIN_BLOCKS: Record<MainType, LibraryBlockRef[]> = {
  strength: [PROJECT_BOULDERING, MAX_BOULDERING],
  power_endurance: [FOUR_BY_FOUR, BASE_1],
  power: [POWER_BOULDERS],
}

// Alternate: every workout runs its main block twice, back to back (coach 2026-10-04).
export const MAIN_BLOCK_COPIES = 2

// Alternate: main blocks that run differently from the × MAIN_BLOCK_COPIES
// default. Max bouldering is 3 blocks of 15 minutes each (coach 2026-11-10).
export interface MainBlockRun { copies: number; timeLimit?: number }
// Max bouldering, Power and Coordination boulders: 15 min each (coach 2026-11-12).
export const CAPPED_BLOCK_MIN = 15
const MAIN_BLOCK_RUNS: { ref: LibraryBlockRef; run: MainBlockRun }[] = [
  { ref: MAX_BOULDERING, run: { copies: 3, timeLimit: CAPPED_BLOCK_MIN } },
  { ref: POWER_BOULDERS, run: { copies: MAIN_BLOCK_COPIES, timeLimit: CAPPED_BLOCK_MIN } },
  { ref: COORDINATION_BLOCK, run: { copies: MAIN_BLOCK_COPIES, timeLimit: CAPPED_BLOCK_MIN } },
]

export function mainBlockRun(ref: LibraryBlockRef): MainBlockRun {
  return MAIN_BLOCK_RUNS.find((r) => sameRef(r.ref, ref))?.run ?? { copies: MAIN_BLOCK_COPIES }
}

// Alternate: a second block that follows the main block's copies, also ×
// MAIN_BLOCK_COPIES: Power days are 2 Power boulders + 2 Coordination
// boulders (coach 2026-11-09).
export const MAIN_COMPANION_BLOCK: Partial<Record<MainType, LibraryBlockRef>> = {
  power: COORDINATION_BLOCK,
}

// Fixed order (the default, Federico 2026-12-10): each session type's
// blocks in one order, every block once (Max bouldering 1 × 15 min).
export interface SessionStep { ref: LibraryBlockRef; copies: number; timeLimit?: number }
const once = (ref: LibraryBlockRef, timeLimit?: number): SessionStep => (timeLimit ? { ref, copies: 1, timeLimit } : { ref, copies: 1 })
export const FIXED_SESSIONS: Record<MainType, SessionStep[]> = {
  strength: [once(PROJECT_BOULDERING), once(MAX_BOULDERING, CAPPED_BLOCK_MIN), once(PROJECT_BOULDERING)],
  power_endurance: [once(PROJECT_BOULDERING), once(FOUR_BY_FOUR), once(BASE_1)],
  power: [once(POWER_BOULDERS, CAPPED_BLOCK_MIN), once(COORDINATION_BLOCK, CAPPED_BLOCK_MIN), once(PROJECT_BOULDERING)],
}
// A Fixed order session's own block (WorkoutSpec.mainBlock).
export const FIXED_MAIN_BLOCK: Record<MainType, LibraryBlockRef> = {
  strength: MAX_BOULDERING,
  power_endurance: FOUR_BY_FOUR,
  power: POWER_BOULDERS,
}

// The climbing blocks of a workout, in order, and how many of them come
// before S&C when it goes after the first block. Fixed order: the session's
// blocks; on the route exploration day the exploration takes the first
// Project bouldering's place (Federico 2026-12-10, option A), and when that
// was the session's first block S&C goes right after the exploration.
// Alternate: the main block's copies, then the companion's.
// A session type the coach structured (Federico 2026-12-21) runs its own
// blocks, with S&C where the coach put it; the exploration day takes one
// Project bouldering from it too, if it has any.
export function sessionSteps(spec: Pick<WorkoutSpec, "mainType" | "mainBlocks" | "mainBlock" | "warmup"> & Partial<Pick<WorkoutSpec, "structure">>): { steps: SessionStep[]; scAfter: number } {
  if (!spec.mainBlock) return { steps: [], scAfter: 0 }
  if (spec.mainBlocks === "alternate") {
    const steps: SessionStep[] = [{ ref: spec.mainBlock, ...mainBlockRun(spec.mainBlock) }]
    const companion = MAIN_COMPANION_BLOCK[spec.mainType]
    if (companion) steps.push({ ref: companion, ...mainBlockRun(companion) })
    return { steps, scAfter: 1 }
  }
  const all: SessionStep[] = spec.structure
    ? spec.structure.steps.map((s) => ({
      ref: { name: s.name, type: s.type, ...(s.blockId ? { id: s.blockId } : {}) },
      copies: s.copies,
      ...(s.timeLimit ? { timeLimit: s.timeLimit } : {}),
    }))
    : FIXED_SESSIONS[spec.mainType]
  const scAfter = spec.structure?.scAfter ?? 1
  const project = spec.warmup === "exploration" ? all.findIndex((s) => s.ref.type === PROJECT_BOULDERING.type) : -1
  if (project < 0) return { steps: all, scAfter }
  // Run more than once: the exploration takes one of them.
  if (all[project].copies > 1) {
    return { steps: all.map((s, i) => (i === project ? { ...s, copies: s.copies - 1 } : s)), scAfter }
  }
  return { steps: [...all.slice(0, project), ...all.slice(project + 1)], scAfter: project < scAfter ? scAfter - 1 : scAfter }
}

// A workout's parts in order (plan doc 2026-12-10): warm-up → Fall practice
// → block 1 → S&C → the other blocks. S&C at the start (as before) puts it
// first. On the exploration day the exploration is the whole warm-up and
// goes first, S&C included (coach 2026-11-05); no Fall practice that day.
// Conditioning plans: S&C only.
export type WorkoutPart =
  | { part: "exploration" }
  | { part: "warmup" }
  | { part: "fall_practice" }
  | { part: "sc" }
  | ({ part: "block" } & SessionStep)

// The coach's structure for a session type of this plan, or null for the
// app's own. Alternate and conditioning plans don't use them.
export function structureFor(plan: Pick<PlanShape, "kind" | "traits" | "focus" | "startType" | "structures">, mainType: MainType): SessionStructure | null {
  if (isConditioningOnly(plan) || planTraits(plan).mainBlocks !== "fixed") return null
  return plan.structures?.[mainType] ?? null
}

export function workoutParts(spec: WorkoutSpec): WorkoutPart[] {
  const sc: WorkoutPart[] = spec.scFocus ? [{ part: "sc" }] : []
  if (!spec.mainBlock) return sc
  const { steps, scAfter } = sessionSteps(spec)
  const blocks: WorkoutPart[] = steps.map((s) => ({ part: "block", ...s }))
  if (spec.warmup === "exploration") {
    const at = spec.scPosition === "start" ? 0 : scAfter
    return [{ part: "exploration" }, ...blocks.slice(0, at), ...sc, ...blocks.slice(at)]
  }
  const lead: WorkoutPart[] = [{ part: "warmup" }, ...(spec.fallPractice ? [{ part: "fall_practice" } as WorkoutPart] : [])]
  if (spec.scPosition === "start") return [...sc, ...lead, ...blocks]
  return [...lead, ...blocks.slice(0, scAfter), ...sc, ...blocks.slice(scAfter)]
}

export const WARMUP_INTERVALS_BLOCK: LibraryBlockRef = { name: "1 on 1 off", type: "intervals" }
export const TEST_BLOCK: LibraryBlockRef = { name: "Density test", type: "exploration_session" }
// Library copy of the route exploration, if the coach saved one (its notes
// win); otherwise the app's default block is used.
export const EXPLORATION_BLOCK: LibraryBlockRef = { name: "Route exploration", type: "route_exploration" }

// S&C focus is tied to the day's main type (coach 2026-10-03).
export const SC_FOCUS_FOR: Record<MainType, Focus> = {
  strength: "max_force",
  power_endurance: "hypertrophy",
  power: "explosiveness",
}

// How a workout's type reads to people: the climbing type, or on a
// conditioning plan the S&C focus it sets (Max force / Hypertrophy /
// Explosiveness).
export function mainTypeLabel(mainType: MainType, kind?: PlanKind | null, scFocuses?: Focus[] | null): string {
  return kind === "conditioning" ? FOCUS_LABEL[effectiveFocus(SC_FOCUS_FOR[mainType], scFocuses)] : SESSION_LABEL[mainType]
}

// Core and the joint patterns never train explosiveness (coach 2026-10-21,
// 2026-11-04): they have their own cycle, max force ↔ hypertrophy, whatever
// the day's S&C focus. It flips every week, so each of the pattern's two
// exercises (one per workout of the week) alternates max force →
// hypertrophy → max force … on its own.
export const NO_POWER_FOCUS_CYCLE: Focus[] = ["max_force", "hypertrophy"]

// `enabled`: the plan's S&C focuses on (scFocuses); the cycle keeps only
// those. If neither max force nor hypertrophy is on (only explosiveness),
// these patterns stay on max force — they never train explosiveness.
export function noPowerFocusFor(index: number, enabled?: Focus[] | null): Focus {
  const on = enabled && enabled.length ? NO_POWER_FOCUS_CYCLE.filter((f) => enabled.includes(f)) : NO_POWER_FOCUS_CYCLE
  const cycle = on.length ? on : ["max_force" as Focus]
  return cycle[Math.floor((index - 1) / WORKOUTS_PER_WEEK) % cycle.length]
}

// When the coach turns a focus off, its workouts use the next one that's on
// (coach 2026-11-12, option A): Hypertrophy → Max force → Explosiveness,
// Max force → Hypertrophy → Explosiveness, Explosiveness → Max force →
// Hypertrophy. Missing / empty `enabled` = all on.
const FOCUS_FALLBACK: Record<Focus, Focus[]> = {
  hypertrophy: ["max_force", "explosiveness"],
  max_force: ["hypertrophy", "explosiveness"],
  explosiveness: ["max_force", "hypertrophy"],
}

export function effectiveFocus(planned: Focus, enabled?: Focus[] | null): Focus {
  if (!enabled || enabled.length === 0 || enabled.includes(planned)) return planned
  return FOCUS_FALLBACK[planned].find((f) => enabled.includes(f)) ?? planned
}

// Core's name for the same cycle.
export const CORE_FOCUS_CYCLE = NO_POWER_FOCUS_CYCLE
export const coreFocusFor = noPowerFocusFor

// ─── Dates ───────────────────────────────────────────────────────────────────

// "YYYY-MM-DD" in the device's own timezone (not UTC — a late-evening
// workout must land on the day it happened).
export function localDateStr(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function dayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86400000)
}

export function addDays(dateStr: string, days: number): string {
  return new Date((dayNumber(dateStr) + days) * 86400000).toISOString().slice(0, 10)
}

// A plan's end date: PLAN_WEEKS full weeks from its start, inclusive, plus
// the days it's paused.
export function planEndFor(windowStart: string, pauses?: PlanPause[]): string {
  return addDays(windowStart, PLAN_WEEKS * 7 - 1 + pausedDayCount(pauses ?? []))
}

// 1-based week of the plan a date falls in (can be < 1 or > PLAN_WEEKS).
// Paused days don't count: the week stands still during a pause.
export function planWeek(windowStart: string, dateStr: string, pauses?: PlanPause[]): number {
  return Math.floor((dayNumber(planClockDate(pauses, dateStr)) - dayNumber(windowStart)) / 7) + 1
}

// The plan's last week (week 6 for a standard plan).
function lastWeek(plan: PlanShape): number {
  return planWeek(plan.windowStart, plan.windowEnd, plan.pauses)
}

// ─── Rotation ────────────────────────────────────────────────────────────────

export function nextPlanIndex(built: BuiltPlanWorkout[]): number {
  return built.reduce((max, w) => Math.max(max, w.planIndex), 0) + 1
}

// Plans end at their end date even if fewer than 12 were built
// (coach 2026-10-03), or once all 12 are built.
export function planIsOver(plan: Pick<PlanShape, "windowEnd">, built: BuiltPlanWorkout[], today: string): boolean {
  return today > plan.windowEnd || nextPlanIndex(built) > PLAN_WORKOUTS
}

// Session type of workout `index`: the plan's cycle, repeating (the default
// cycle when none is given).
export function mainTypeFor(index: number, cycle?: MainType[] | null): MainType {
  const c = cycle && cycle.length > 0 ? cycle : MAIN_CYCLE
  return c[(index - 1) % c.length]
}

const sameRef = (a: LibraryBlockRef, b: LibraryBlockRef) =>
  a.type === b.type && a.name.trim().toLowerCase() === b.name.trim().toLowerCase()

function parseBlocks(blocksJson: string | undefined): any[] {
  if (!blocksJson) return []
  try {
    const parsed = JSON.parse(blocksJson)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// Blocks built from the coach's own session structure carry their session
// type (planSession): any library block can be in one, so their names say
// nothing about it, and none of them is the workout's warm-up.
export function planSessionOf(b: unknown): MainType | null {
  const type = (b as { planSession?: unknown } | null | undefined)?.planSession
  return MAIN_CYCLE.includes(type as MainType) ? (type as MainType) : null
}

const hasRef = (blocks: any[], refs: LibraryBlockRef[]) => blocks.some((b) =>
  typeof b?.blockName === "string" && typeof b?.type === "string" && refs.some((r) => sameRef(r, { name: b.blockName, type: b.type })))

// What a built workout's blocks say its session type is. Fixed order
// sessions all hold Project bouldering, so the other blocks decide first:
// Max bouldering = Strength, 4x4 or Base 1 = Power endurance, Power or
// Coordination boulders = Power; Project bouldering alone = Strength. null
// when it has none of them (a conditioning plan's, or one the coach built
// by hand).
const SESSION_MARKERS: { type: MainType; refs: LibraryBlockRef[] }[] = [
  { type: "strength", refs: [MAX_BOULDERING] },
  { type: "power_endurance", refs: [FOUR_BY_FOUR, BASE_1] },
  { type: "power", refs: [POWER_BOULDERS, COORDINATION_BLOCK] },
  { type: "strength", refs: [PROJECT_BOULDERING] },
]

export function builtSessionType(blocksJson: string | undefined): MainType | null {
  const blocks = parseBlocks(blocksJson)
  const own = blocks.map(planSessionOf).find((t) => t !== null)
  if (own) return own
  return SESSION_MARKERS.find((m) => hasRef(blocks, m.refs))?.type ?? null
}

// Use hasBuiltMainBlock first where a workout without a climbing block (a
// conditioning plan's) shouldn't get a climbing label.
export function hasBuiltMainBlock(blocksJson: string | undefined): boolean {
  return builtSessionType(blocksJson) !== null
}

// Session type of a built plan workout, without its plan: from its blocks,
// else the default cycle.
export function builtMainType(planIndex: number, blocksJson: string | undefined): MainType {
  return builtSessionType(blocksJson) ?? mainTypeFor(planIndex)
}

// The Alternate main block a built workout uses: its first block matching
// one of the type's library blocks (by name + type — "Base 1" is a sequence
// AND a free session). null when the coach replaced it with something else.
export function builtMainBlock(mainType: MainType, blocksJson: string | undefined): LibraryBlockRef | null {
  for (const b of parseBlocks(blocksJson)) {
    if (typeof b?.blockName !== "string" || typeof b?.type !== "string") continue
    const hit = MAIN_BLOCKS[mainType].find((ref) => sameRef(ref, { name: b.blockName, type: b.type }))
    if (hit) return hit
  }
  return null
}

// The other main block of the same type (Project ↔ Max, 4×4 ↔ Base 1);
// null when the type has only one (Power).
export function alternateMainBlock(mainType: MainType, current: LibraryBlockRef): LibraryBlockRef | null {
  const blocks = MAIN_BLOCKS[mainType]
  if (blocks.length < 2) return null
  const i = blocks.findIndex((b) => sameRef(b, current))
  return blocks[(i + 1) % blocks.length]
}

// Newest build per slot (a slot can be rebuilt).
function newestBySlot(built: BuiltPlanWorkout[]): Map<number, BuiltPlanWorkout> {
  const bySlot = new Map<number, BuiltPlanWorkout>()
  for (const w of built) {
    const prev = bySlot.get(w.planIndex)
    if (!prev || w.createdAt > prev.createdAt) bySlot.set(w.planIndex, w)
  }
  return bySlot
}

// The blocks of the workouts built before slot `index`, newest slot first.
function earlierBlocks(index: number, built: BuiltPlanWorkout[]): (string | undefined)[] {
  return [...newestBySlot(built).entries()]
    .filter(([slot]) => slot < index)
    .sort((a, b) => b[0] - a[0])
    .map(([, w]) => w.blocks)
}

// Alternate: workout n's main block, from what earlier workouts of its type
// really used (not its position in the cycle), so a swap — or a block
// changed by hand in the builder — fixes the rest of the rotation by
// itself: the block used fewer times so far; on a tie, not the one used
// last; at the start, the first in MAIN_BLOCKS. Earlier slots not built yet
// count with the block this same rule gives them.
function mainBlockFor(index: number, built: BuiltPlanWorkout[], cycle: MainType[]): LibraryBlockRef {
  const mainType = mainTypeFor(index, cycle)
  const blocks = MAIN_BLOCKS[mainType]
  const bySlot = newestBySlot(built)
  const uses = blocks.map(() => 0)
  let last = -1
  let pick = 0
  for (let n = 1; n <= index; n++) {
    if (mainTypeFor(n, cycle) !== mainType) continue
    pick = 0
    for (let i = 1; i < blocks.length; i++) {
      if (uses[i] < uses[pick] || (uses[i] === uses[pick] && pick === last)) pick = i
    }
    if (n === index) break
    const w = bySlot.get(n)
    // The coach changed this workout's session type: it didn't use a block of this type.
    const type = builtSessionType(w?.blocks)
    if (type && type !== mainType) continue
    const used = builtMainBlock(mainType, w?.blocks)
    const u = used ? blocks.findIndex((b) => sameRef(b, used)) : pick
    uses[u]++
    last = u
  }
  return blocks[pick]
}

// Alternate: the coach changing one workout's session type by hand, for
// that workout only (coach 2026-12-06): the main block of the new type is
// the one the plan's built workouts of that type used least (on a tie, not
// the one used last; at the start, the first in MAIN_BLOCKS).
export function mainBlockForType(mainType: MainType, built: BuiltPlanWorkout[]): LibraryBlockRef {
  const blocks = MAIN_BLOCKS[mainType]
  const uses = blocks.map(() => 0)
  let last = -1
  let lastSlot = 0
  for (const [slot, w] of newestBySlot(built)) {
    if (builtSessionType(w.blocks) !== mainType) continue
    const used = builtMainBlock(mainType, w.blocks)
    if (!used) continue
    const u = blocks.findIndex((b) => sameRef(b, used))
    uses[u]++
    if (slot > lastSlot) { lastSlot = slot; last = u }
  }
  let pick = 0
  for (let i = 1; i < blocks.length; i++) {
    if (uses[i] < uses[pick] || (uses[i] === uses[pick] && pick === last)) pick = i
  }
  return blocks[pick]
}

// The coach changing one workout's session type (coach 2026-12-06): its
// blocks, S&C focus and (when it follows the session) constraint list
// follow the new type, as they do in the rotation. Back to the rotation's
// own type, its own spec.
export function specWithType(
  rotation: WorkoutSpec,
  mainType: MainType,
  plan: Pick<PlanShape, "kind" | "scFocuses" | "traits" | "focus" | "startType" | "structures">,
  built: BuiltPlanWorkout[],
): Pick<WorkoutSpec, "mainType" | "mainBlock" | "structure" | "scFocus" | "constraints"> {
  if (mainType === rotation.mainType) {
    return { mainType, mainBlock: rotation.mainBlock, structure: rotation.structure, scFocus: rotation.scFocus, constraints: rotation.constraints }
  }
  // Conditioning plans have no climbing block.
  const mainBlock = !rotation.mainBlock ? null
    : rotation.mainBlocks === "fixed" ? FIXED_MAIN_BLOCK[mainType] : mainBlockForType(mainType, built)
  return {
    mainType,
    mainBlock,
    structure: mainBlock ? structureFor(plan, mainType) : null,
    scFocus: rotation.scFocus ? effectiveFocus(SC_FOCUS_FOR[mainType], plan.scFocuses) : null,
    constraints: rotation.constraints ? constraintPillarFor(planTraits(plan), mainType) : null,
  }
}

// The warm-up kind a built workout ran: route exploration, the Technique
// drill, constraints or 1 on 1 off. null when none of them.
export function builtWarmupKind(blocksJson: string | undefined): WarmupKind | null {
  const blocks = parseBlocks(blocksJson).filter((b) => !planSessionOf(b))
  if (blocks.some((b) => b?.type === "route_exploration")) return "exploration"
  if (builtDrill(blocksJson)) return "drill"
  if (blocks.some((b) => b?.type === "constraint_warmup")) return "constraints"
  if (blocks.some((b) => b?.type === "intervals" && (b.kind === "warmup" || hasRef([b], [WARMUP_INTERVALS_BLOCK])))) return "one_on_one_off"
  return null
}

// Is workout `index` the week's route exploration day? Once a week and
// never on a Monday — the day the new routes are set (coach 2026-11-05):
// the next workout built gets it when allowed today. Slots further ahead
// (a preview only) take it every other workout.
function isExplorationDay(index: number, built: BuiltPlanWorkout[], today: string): boolean {
  if (index > nextPlanIndex(built)) return index % 2 === 1
  const others = built
    .filter((w) => w.planIndex !== index) // a slot being rebuilt doesn't count against itself
    .map((w) => ({ day: localDateStr(new Date(w.createdAt)), hasExploration: hasExplorationBlock(w.blocks) }))
  return explorationAllowed(today, others)
}

// Technique off: 3 constraints and 1 on 1 off take turns (as before) — the
// other one than the newest earlier workout that had either, so the
// exploration days in between don't break the turns. With none of them
// built yet: odd workouts constraints, even ones 1 on 1 off.
function constraintsTurn(index: number, built: BuiltPlanWorkout[]): WarmupKind {
  for (const blocks of earlierBlocks(index, built)) {
    const kind = builtWarmupKind(blocks)
    if (kind === "constraints") return "one_on_one_off"
    if (kind === "one_on_one_off") return "constraints"
  }
  return index % 2 === 1 ? "constraints" : "one_on_one_off"
}

// The warm-up of workout `index` (plan doc 2026-12-10): the week's route
// exploration day, else the plan's Technique drill, else constraints and
// 1 on 1 off taking turns.
function warmupFor(traits: PlanTraits, index: number, built: BuiltPlanWorkout[], today: string): WarmupKind {
  if (traits.exploration && isExplorationDay(index, built, today)) return "exploration"
  if (traits.technique) return "drill"
  return constraintsTurn(index, built)
}

// The warm-ups the coach's ⇄ cycles through on a workout of this plan
// (for that workout only): the drill while Technique is on, else
// constraints and 1 on 1 off; plus route exploration when it's on.
export function warmupKindsFor(plan: Pick<PlanShape, "kind" | "traits" | "focus" | "startType">): WarmupKind[] {
  if (isConditioningOnly(plan)) return []
  const traits = planTraits(plan)
  const kinds: WarmupKind[] = traits.technique ? ["drill"] : ["constraints", "one_on_one_off"]
  if (traits.exploration) kinds.push("exploration")
  return kinds
}

// The coach swapping one workout's warm-up: the drill and Fall practice
// follow (no Fall practice on an exploration day; Fixed order sessions
// give a Project bouldering to the exploration, see sessionSteps).
export function specWithWarmup(
  rotation: WorkoutSpec,
  warmup: WarmupKind,
  plan: Pick<PlanShape, "traits" | "focus" | "startType">,
  built: BuiltPlanWorkout[],
): Pick<WorkoutSpec, "warmup" | "drill" | "fallPractice"> {
  const traits = planTraits(plan)
  return {
    warmup,
    drill: warmup === "drill" && traits.technique ? rotation.drill ?? drillKeyFor(traits.technique, earlierBlocks(rotation.index, built)) : null,
    fallPractice: traits.mental && warmup !== "exploration" && warmup !== "none",
  }
}

export function workoutSpec(plan: PlanShape, index: number, built: BuiltPlanWorkout[], today: string): WorkoutSpec {
  const traits = planTraits(plan)
  const mainType = mainTypeFor(index, traits.cycle)
  const base = {
    index,
    mainType,
    mainBlocks: traits.mainBlocks,
    scPosition: traits.scPosition,
    exerciseSlot: ((index - 1) % WORKOUTS_PER_WEEK) as 0 | 1,
  }
  // No climbing: S&C only, on the same focus cycle (no Density test either,
  // it's a climbing test).
  if (isConditioningOnly(plan)) {
    return {
      ...base,
      mainBlock: null,
      structure: null,
      warmup: "none",
      constraints: null,
      drill: null,
      fallPractice: false,
      scFocus: effectiveFocus(SC_FOCUS_FOR[mainType], plan.scFocuses),
      withTest: false,
    }
  }

  // Density test: the first workout, and the first one built in the plan's
  // last week — workout 12 may never happen, since the plan ends at its date.
  const final = lastWeek(plan)
  const weekOf = (date: string) => planWeek(plan.windowStart, date, plan.pauses)
  const finalWeekTaken = built.some((w) => weekOf(localDateStr(new Date(w.createdAt))) >= final)
  const withTest = index === 1 || (weekOf(today) >= final && !finalWeekTaken)

  const warmup = warmupFor(traits, index, built, today)
  return {
    ...base,
    mainBlock: traits.mainBlocks === "fixed" ? FIXED_MAIN_BLOCK[mainType] : mainBlockFor(index, built, traits.cycle),
    structure: structureFor(plan, mainType),
    warmup,
    constraints: constraintPillarFor(traits, mainType),
    drill: warmup === "drill" && traits.technique ? drillKeyFor(traits.technique, earlierBlocks(index, built)) : null,
    fallPractice: traits.mental && warmup !== "exploration",
    scFocus: plan.hasSc ? effectiveFocus(SC_FOCUS_FOR[mainType], plan.scFocuses) : null,
    withTest,
  }
}
