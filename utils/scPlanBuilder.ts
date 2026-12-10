import type { Exercise, StrengthConditioningBlock } from "@/components/workoutBlocks"
import type { ExerciseRow, SessionRow } from "@/services/BoulderGraphService"
import { isRepsOnlyPattern, MOVEMENT_TYPE_LABEL, skipsExplosiveness, type MovementType } from "@/utils/movementTypes"
import { noPowerFocusFor, type PlanShape, type ScPattern, type WorkoutSpec } from "@/utils/planRotation"
import { needsWarmup } from "@/utils/edgeWarmup"
import { DEFAULT_HANG_EDGE, isMaxHang, normalizeEdge } from "@/utils/maxHangs"
import { FOCUS_LABEL, FOCUS_REP_RANGE, focusesFor, type Focus } from "@/utils/scProgression"
import { planFromHistory, startingLevelRow, testLevelRow } from "@/utils/scPrefill"
import { isRepsOnly, repsOnlyStart } from "@/utils/scRepsOnly"
import type { SavedPullupTest } from "@/utils/pullupAssessment"

// The S&C part of a training-plan workout (docs/training-plan.md §9.5). Not
// a library template: generated from the plan's 1–4 movement patterns plus
// mobility (the coach's chosen exercises, or app-picked), with every exercise programmed for the day's S&C focus
// (core: its own max force ↔ hypertrophy cycle; joints and balance: no
// focus, reps from last time, utils/scRepsOnly.ts).
//   · 2–6 patterns: one of each pattern's two exercises per workout, done as
//     circuits (groupSizes: 3 in one block, 4 = 2 + 2, 5 = 3 + 2, 6 = 3 + 3).
//   · 1 pattern: both its exercises every workout, done by sets — all
//     rounds of one, then all rounds of the other (coach 2026-11-04).
//   · 0 patterns (mobility only): just the mobility. A ladder exercise is prescribed at the step the
// athlete's history puts them on — the same rule as the workout's prefill
// (utils/scPrefill.ts), so both name the same exercise. Load and reps then
// progress from the athlete's history as for any S&C block
// (utils/scHistory.ts, utils/scProgression.ts). Pure — no fetching or UI.

export type ExerciseDraft = Omit<Exercise, "id">
export type ScBlockDraft = Omit<StrengthConditioningBlock, "id" | "exercises"> & { exercises: ExerciseDraft[] }

export const SC_PLAN_RULES = {
  rounds: 3,
  restWithMobility: 60,      // blocks 1–2: the mobility exercise is the rest
  restMobilityBlock: 30,     // block 3, mobility only
  restHypertrophy: 120,      // no mobility
  restOther: 180,            // no mobility, max force / power
} as const

// Exercises that replace the plan's pick for a pattern on a given focus,
// found by exact library name (coach 2026-10-03). Fingers (carry_grip) has
// no picks of its own — it's always one of these.
export const SPECIAL_CASE_EXERCISES: Partial<Record<MovementType, Partial<Record<Focus, string>>>> = {
  carry_grip: { max_force: "Edge Lifts", hypertrophy: "repeaters", explosiveness: "Jumps to Catch" },
  squat: { explosiveness: "Jumps into box" },
}

// A library exercise as it goes into a block (no local id) — shared with the
// builder's exerciseFromLibrary in components/workoutBlocks.tsx.
export function exerciseDraftFromLibrary(ex: ExerciseRow): ExerciseDraft {
  const base = {
    type: ex.type, name: ex.name, exerciseId: ex.$id, unit: ex.unit ?? "reps",
    photoUri: ex.photoUri, notes: ex.notes,
    movementType: ex.movementType, loadMode: ex.loadMode ?? "weight", levels: ex.levels, loadStep: ex.loadStep ?? undefined,
    settingHarder: ex.settingHarder || undefined, settingEasier: ex.settingEasier || undefined,
  }
  // A rep-counted target comes from focus (set in the block editor, not
  // here) — left blank until then. A timed target has no focus-driven
  // range to fall back on, so it still uses the library's own default.
  // Mobility has no focus, so its target is always the library default.
  if (ex.type === "7/3s") return { ...base, edge: ex.defaultEdge ?? "20mm", series: ex.defaultSeries ?? 6 }
  // Max Hangs: the grip (edge size) is picked per block, starting on the
  // library's default (utils/maxHangs.ts).
  if (isMaxHang(ex)) return { ...base, reps: ex.defaultReps ?? "10", edge: normalizeEdge(ex.defaultEdge) || DEFAULT_HANG_EDGE }
  if (ex.unit === "seconds") return { ...base, reps: ex.defaultReps ?? "20-30" }
  // Joints and balance have no focus: the first time, the library's default
  // reps (the athlete's history moves it, utils/scRepsOnly.ts).
  if (isRepsOnlyPattern(ex.movementType)) return { ...base, reps: repsOnlyStart(ex.defaultReps) }
  return { ...base, reps: ex.movementType === "mobility" ? (ex.defaultReps ?? "") : "" }
}

// Whether an exercise can be programmed for a focus — exercises with no
// `focuses` set work for all three. No focus (joints and balance): any.
export function fitsFocus(ex: ExerciseRow, focus: Focus | undefined): boolean {
  return !focus || !ex.focuses || ex.focuses.length === 0 || ex.focuses.includes(focus)
}

// The exercise programmed for a focus: rep-counted targets follow the
// focus's rep range, as the block editor does when a focus is picked. No
// focus (joints and balance): left as it is.
export function withFocus<T extends ExerciseDraft>(ex: T, focus: Focus | undefined): T {
  if (!focus) return ex
  const isRepCounted = (ex.type === "reps" || ex.type === "both_sides") && ex.unit !== "seconds"
  const range = FOCUS_REP_RANGE[focus]
  return { ...ex, focus, ...(isRepCounted ? { reps: `${range.low}-${range.high}` } : {}) } as T
}

// An exercise added to a block in a builder takes the focus its block's
// other exercises share (mobility aside), when its pattern allows that focus —
// so it counts toward that focus's progression instead of none (coach
// 2026-11-22: a swapped-in Pull Ups logged with no focus). No shared focus,
// or mobility: left as it is.
export function inheritFocus<T extends ExerciseDraft>(ex: T, siblings: { focus?: Focus; movementType?: string }[]): T {
  if (ex.movementType === "mobility" || ex.type === "7/3s" || ex.focus) return ex
  // The joints and balance have no focus (reps only): they don't count.
  const shared = new Set(siblings.filter((s) => s.movementType !== "mobility" && !isRepsOnlyPattern(s.movementType)).map((s) => s.focus))
  if (shared.size !== 1) return ex
  const f = [...shared][0]
  return f && focusesFor(ex.movementType).includes(f) ? withFocus(ex, f) : ex
}

// How many patterns go in each S&C block (coach 2026-12-09): 3 patterns =
// one block of 3, 4 = 2 + 2, 5 = 3 + 2, 6 = 3 + 3 (conditioning plans).
export function groupSizes(n: number): number[] {
  const sizes: number[] = []
  for (let left = n; left > 0; left -= sizes[sizes.length - 1]) sizes.push(left === 4 ? 2 : Math.min(3, left))
  return sizes
}

type HasPattern = { movementType?: string }

const isSquatHingePair = (group: HasPattern[]) => {
  const types = group.map((p) => p.movementType)
  return group.length === 2 && types.includes("squat") && types.includes("hinge")
}

// Squat and hinge may share a block of 3 (coach OK 2026-12-10), never a
// block of 2: if both land in one pair, swap the hinge with the first
// pattern of another block. With only 2 patterns there's no other block —
// patternGroups splits them.
export function orderPatterns<P extends HasPattern>(patterns: P[]): P[] {
  const out = [...patterns]
  const sizes = groupSizes(out.length)
  const starts = sizes.map((_, g) => sizes.slice(0, g).reduce((t, k) => t + k, 0))
  const groupOf = (i: number) => starts.filter((s) => s <= i).length - 1
  const squat = out.findIndex((p) => p.movementType === "squat")
  const hinge = out.findIndex((p) => p.movementType === "hinge")
  if (squat < 0 || hinge < 0 || groupOf(squat) !== groupOf(hinge) || sizes[groupOf(hinge)] !== 2) return out
  const target = starts.find((_, g) => g !== groupOf(hinge))
  if (target == null) return out
  ;[out[hinge], out[target]] = [out[target], out[hinge]]
  return out
}

// The plan's patterns (2+) as blocks (groupSizes), with a squat + hinge
// pair split into two blocks.
export function patternGroups<P extends HasPattern>(patterns: P[]): P[][] {
  const ordered = orderPatterns(patterns)
  const groups: P[][] = []
  let i = 0
  for (const size of groupSizes(ordered.length)) {
    const group = ordered.slice(i, i + size)
    i += size
    if (isSquatHingePair(group)) groups.push([group[0]], [group[1]])
    else groups.push(group)
  }
  return groups
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// The exercise for one pattern on this workout, or null (with a warning).
function exerciseForPattern(
  pattern: ScPattern,
  spec: WorkoutSpec,
  focus: Focus | undefined,
  byId: Map<string, ExerciseRow>,
  exercises: ExerciseRow[],
  warnings: string[],
): ExerciseRow | null {
  const special = focus ? SPECIAL_CASE_EXERCISES[pattern.movementType]?.[focus] : undefined
  if (special) {
    const found = exercises.find((e) => sameName(e.name, special))
    if (found) return found
    warnings.push(`"${special}" isn't in the exercise library — using the plan's pick for ${pattern.movementType}.`)
  }
  // This workout's pick first, then the pattern's other pick — the first one
  // that can be programmed for today's focus.
  const ids = pattern.exerciseIds
  const ordered = [ids[spec.exerciseSlot], ...ids.filter((_, i) => i !== spec.exerciseSlot)]
  const picks = ordered.map((id) => (id ? byId.get(id) : undefined)).filter((e): e is ExerciseRow => !!e)
  const fitting = picks.find((e) => fitsFocus(e, focus))
  if (fitting) return fitting
  if (picks.length === 0 && special) return null // fingers: no picks of its own; already warned above
  // Neither pick fits: any library exercise of this pattern that does.
  const fallback = exercises
    .filter((e) => e.movementType === pattern.movementType && fitsFocus(e, focus))
    .sort((a, b) => a.name.localeCompare(b.name))[0]
  const label = MOVEMENT_TYPE_LABEL[pattern.movementType]
  if (fallback) {
    warnings.push(focus
      ? `The plan's ${label} exercises aren't used for ${FOCUS_LABEL[focus]} — using "${fallback.name}" instead.`
      : `The plan's ${label} exercises aren't in the library — using "${fallback.name}" instead.`)
    return fallback
  }
  warnings.push(focus ? `No ${label} exercise for ${FOCUS_LABEL[focus]} — left out.` : `No ${label} exercise in the library — left out.`)
  return null
}

// Mobility can be held (passive: timed, or reps with a default hold too) and/or
// done by reps (active).
export function canHold(ex: ExerciseRow): boolean {
  return ex.unit === "seconds" || !!ex.defaultHold
}
export function canDoReps(ex: ExerciseRow): boolean {
  return ex.unit !== "seconds"
}

// A mobility exercise as it goes into a workout, done the given way.
function mobilityDraft(ex: ExerciseRow, way: "hold" | "reps"): ExerciseDraft {
  const base = exerciseDraftFromLibrary(ex)
  if (way === "reps" || ex.unit === "seconds") return base
  return { ...base, unit: "seconds", reps: ex.defaultHold ?? "20-30" }
}

// Mobility exercises, least recently used first (never used first, then by
// name), from the athlete's sessions (newest first, as getSessions returns).
export function mobilityByRecency(exercises: ExerciseRow[], sessions: SessionRow[]): ExerciseRow[] {
  const mobility = exercises.filter((e) => e.movementType === "mobility")
  const recency = new Map<string, number>()
  sessions.forEach((s, n) => {
    let protocol: any[] = []
    try { protocol = JSON.parse(s.protocol || "[]") } catch { return }
    if (!Array.isArray(protocol)) return
    for (const b of protocol) {
      if (b?.type !== "strength_conditioning") continue
      for (const ex of b.exercises ?? []) {
        if (ex?.exerciseId && !recency.has(ex.exerciseId)) recency.set(ex.exerciseId, n)
      }
    }
  })
  const age = (e: ExerciseRow) => recency.get(e.$id) ?? Number.POSITIVE_INFINITY
  return [...mobility].sort((a, b) => age(b) - age(a) || a.name.localeCompare(b.name))
}

// A one-pattern plan's second exercise: the pattern's other pick, if it can
// be programmed for the focus and isn't the first one. No library fallback —
// with a single pick, the workout has a single exercise.
function secondExercise(
  pattern: ScPattern,
  spec: WorkoutSpec,
  focus: Focus | undefined,
  byId: Map<string, ExerciseRow>,
  first: ExerciseRow | null,
): ExerciseRow | null {
  const ids = pattern.exerciseIds
  const ordered = [ids[spec.exerciseSlot], ...ids.filter((_, i) => i !== spec.exerciseSlot)]
  return ordered
    .map((id) => (id ? byId.get(id) : undefined))
    .find((e): e is ExerciseRow => !!e && e.$id !== first?.$id && fitsFocus(e, focus)) ?? null
}

export function buildScBlocks(
  plan: PlanShape,
  spec: WorkoutSpec,
  exercises: ExerciseRow[],
  sessions: SessionRow[],
  // The athlete's pull-up test: pull-up ladders with no history at the
  // focus start on the variation it assigns (testLevelRow).
  pullupTest?: SavedPullupTest | null,
): { blocks: ScBlockDraft[]; warnings: string[] } {
  const warnings: string[] = []
  const focus = spec.scFocus
  if (!plan.hasSc || !focus) return { blocks: [], warnings }

  const byId = new Map(exercises.map((e) => [e.$id, e]))
  // Core follows its own max force ↔ hypertrophy cycle; the joints and
  // balance have no focus (reps only).
  const focusOf = (p: ScPattern): Focus | undefined => (isRepsOnlyPattern(p.movementType)
    ? undefined
    : skipsExplosiveness(p.movementType) ? noPowerFocusFor(spec.index, plan.scFocuses) : focus)
  const draftFor = (row: ExerciseRow, f: Focus | undefined): ExerciseDraft => {
    const draftOf = (r: ExerciseRow) => withFocus(exerciseDraftFromLibrary(r), f)
    const draft = draftOf(testLevelRow(row, draftOf(row), f, sessions, exercises, pullupTest) ?? startingLevelRow(row, draftOf, sessions, exercises))
    if (!isRepsOnly(draft) || draft.unit === "seconds") return draft
    // Reps only: one more than every set reached last time, up to 15.
    const reps = planFromHistory(draft, sessions, exercises, "kg").next?.reps
    return reps != null ? { ...draft, reps: String(reps) } : draft
  }
  // Edge Lifts (max force) go first in their block: their warm-up runs
  // before the block's first round (utils/edgeWarmup.ts).
  const warmupFirst = (exs: ExerciseDraft[]) => [...exs].sort((a, b) => Number(needsWarmup(b)) - Number(needsWarmup(a)))

  // The main S&C blocks' exercises, block by block.
  let mainGroups: ExerciseDraft[][]
  if (plan.scPatterns.length === 1) {
    // One pattern: both its exercises, each in its own block (by sets).
    const p = plan.scPatterns[0]
    const f = focusOf(p)
    const first = exerciseForPattern(p, spec, f, byId, exercises, warnings)
    const second = secondExercise(p, spec, f, byId, first)
    mainGroups = [first, second].filter((r): r is ExerciseRow => !!r).map((r) => [draftFor(r, f)])
  } else {
    mainGroups = patternGroups(plan.scPatterns).map((group) => warmupFirst(group.flatMap((p) => {
      const f = focusOf(p)
      const row = exerciseForPattern(p, spec, f, byId, exercises, warnings)
      return row ? [draftFor(row, f)] : []
    })))
  }
  mainGroups = mainGroups.filter((g) => g.length > 0)

  const block = (name: string, exs: ExerciseDraft[], rest: number): ScBlockDraft => ({
    type: "strength_conditioning",
    blockName: name,
    description: "",
    rounds: SC_PLAN_RULES.rounds,
    restBetweenRounds: rest,
    exercises: exs,
  })
  // Rest without mobility follows the day's focus — or the block's own, when
  // all its exercises share another one (a core block on its own cycle).
  // The joints and balance (no focus, by reps) rest as hypertrophy.
  const restFor = (exs: ExerciseDraft[]) => {
    const own = new Set(exs.map((e) => e.focus ?? (isRepsOnly(e) ? "hypertrophy" : undefined)))
    const f = own.size === 1 ? [...own][0] ?? focus : focus
    return f === "hypertrophy" ? SC_PLAN_RULES.restHypertrophy : SC_PLAN_RULES.restOther
  }

  if (!plan.hasMobility) {
    return { blocks: mainGroups.map((g, i) => block(`S&C ${i + 1}`, g, restFor(g))), warnings }
  }

  // 4 mobility slots: two held (passive), two by reps (active). The held ones
  // are the rest of the first two S&C blocks; the rest go in a Mobility block
  // at the end. Least recently used first, no repeats within the workout.
  // Short of a kind → any other mobility exercise, in its own way. When the
  // coach chose the athlete's mobility exercises, only those are used — fewer
  // than 4 means fewer mobility slots, never one the coach didn't pick (if
  // none of them is in the library any more, the app picks again).
  const chosen = new Set(plan.mobilityIds ?? [])
  const chosenRows = exercises.filter((e) => chosen.has(e.$id))
  const coachPicked = chosenRows.length > 0
  const pool = mobilityByRecency(coachPicked ? chosenRows : exercises, sessions)
  const used = new Set<string>()
  const take = (way: "hold" | "reps"): ExerciseDraft | null => {
    const fits = way === "hold" ? canHold : canDoReps
    const row = pool.find((e) => !used.has(e.$id) && fits(e)) ?? pool.find((e) => !used.has(e.$id))
    if (!row) return null
    used.add(row.$id)
    return fits(row) ? mobilityDraft(row, way) : exerciseDraftFromLibrary(row)
  }
  const holds = [take("hold"), take("hold")]
  const reps = [take("reps"), take("reps")]
  const found = [...holds, ...reps].filter(Boolean).length
  if (found < 4 && !coachPicked) warnings.push(`Only ${found} mobility exercise(s) in the library — the workout needs 4.`)
  const some = (xs: (ExerciseDraft | null)[]) => xs.filter((x): x is ExerciseDraft => !!x)

  const blocks = mainGroups.map((g, i) => {
    const hold = i < holds.length ? some([holds[i]]) : []
    return hold.length > 0
      ? block(`S&C ${i + 1}`, [...g, ...hold], SC_PLAN_RULES.restWithMobility)
      : block(`S&C ${i + 1}`, g, restFor(g))
  })
  const leftover = some(holds.slice(mainGroups.length))
  blocks.push(block("Mobility", [...leftover, ...some(reps)], SC_PLAN_RULES.restMobilityBlock))
  return { blocks: blocks.filter((b) => b.exercises.length > 0), warnings }
}
