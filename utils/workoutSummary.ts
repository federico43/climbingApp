// A workout as a short summary by phase — S&C, warm-up / test, main — with
// an estimated duration. Pure. Used by the athlete's Plan tab for built
// workouts (from their blocks) and upcoming ones (from the rotation).

import { EXPLORATION_PART_MIN } from "@/utils/routeExploration"
import { isBenchmarkBlock } from "@/utils/benchmark"
import type { BlockRow } from "@/services/BoulderGraphService"
import { type Adaptation, resolveAdaptation } from "@/utils/adaptations"
import { findLibraryBlock, planBlockDraft } from "@/utils/planWorkout"
import {
  TEST_BLOCK,
  WARMUP_INTERVALS_BLOCK,
  workoutParts,
  type WorkoutSpec,
} from "@/utils/planRotation"
import { WARMUP_PILLAR_LABEL } from "@/utils/progression/constraintWarmup"
import { planBlockKeyOf } from "@/utils/planDrills"
import { normalizeProjectBlock } from "@/utils/progression/projectBouldering"
import { colourLabel } from "@/utils/boulderColours"
import { patternGroups, SC_PLAN_RULES } from "@/utils/scPlanBuilder"
import { FOCUS_LABEL, type Focus } from "@/utils/scProgression"
import { isSprayBlock, spraySettings } from "@/utils/sprayBlocks"

export type PhaseKey = "sc" | "warmup" | "test" | "main"

export interface PhaseSummary {
  key: PhaseKey
  label: string          // "S&C", "Warm-up", "Test", "Main"
  adaptation: Adaptation // colour
  title: string          // "Project Bouldering ×2", "3 constraints", "Max force"
  detail: string         // "5 attempts each", "4 exercises · 3 rounds"
  minutes: number
}

export interface WorkoutSummary {
  phases: PhaseSummary[]
  minutes: number
}

const PHASE_LABEL: Record<PhaseKey, string> = { sc: "S&C", warmup: "Warm-up", test: "Test", main: "Main" }

// ─── Duration ────────────────────────────────────────────────────────────────

// Seconds the athlete has actually spent on a block, from their sessions'
// blockDurations — keyed by type + name, and by type alone.
export type DurationHistory = Map<string, number[]>

const nameKey = (type: string, name: string) => `${type}|${name.trim().toLowerCase()}`

export function buildDurationHistory(
  sessions: { protocol: string; blockDurations?: string }[],
): DurationHistory {
  const history: DurationHistory = new Map()
  const add = (key: string, secs: number) => {
    const list = history.get(key)
    if (list) list.push(secs)
    else history.set(key, [secs])
  }
  for (const s of sessions) {
    if (!s.blockDurations) continue
    try {
      const blocks: any[] = JSON.parse(s.protocol)
      const durations: Record<string, number> = JSON.parse(s.blockDurations)
      blocks.forEach((b, i) => {
        const secs = durations[i]
        // Under a minute = skipped through or not timed — not a real duration.
        // Coached blocks run to the coach's clock, not the block's.
        if (!b?.type || b.coached || !secs || secs < 60) return
        add(nameKey(b.type, b.blockName ?? ""), secs)
        add(b.type, secs)
      })
    } catch {}
  }
  return history
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const ATTEMPT_SECS = 60

// From the block's own settings when there's no history. A time limit wins
// over the estimate: the block ends there.
function settingsSeconds(b: any): number {
  const n = (v: unknown, fallback: number) => (typeof v === "number" && v > 0 ? v : fallback)
  // A rest can be 0: straight into the next one.
  const rest = (v: unknown, fallback: number) => (typeof v === "number" && v >= 0 ? v : fallback)
  const limited = (seconds: number) => (n(b.timeLimit, 0) > 0 ? b.timeLimit * 60 : seconds)
  // The spray-wall blocks that run on a clock have their own minutes when none are set.
  const spray = isSprayBlock(b) ? spraySettings(b) : null
  if (spray?.mode === "time") return spray.minutes * 60
  switch (b.type) {
    case "project_bouldering":
      return normalizeProjectBlock(b).timeLimit * 60   // always time-capped (v2)
    case "sequence":
      return limited(n(b.targetAttempts, 5) * (ATTEMPT_SECS + rest(b.restTime, 180)))
    case "constraint_warmup":
      return limited(n(b.targetAttempts, 3) * 2 * ATTEMPT_SECS)
    case "four_by_four":
      return limited(n(b.sets, 4) * (n(b.bouldersPerSet, 4) * ATTEMPT_SECS + rest(b.restTime, 240)))
    case "intervals":
      return n(b.series, 4) * (n(b.workTime, 60) + rest(b.restTime, 60))
    case "strength_conditioning":
      return n(b.rounds, 3) * ((b.exercises?.length || 2) * ATTEMPT_SECS + n(b.restBetweenRounds, 120))
    case "route_exploration":
      // The two parts, and the warm-up and breathing before them.
      return (n(b.timeLimit, EXPLORATION_PART_MIN) + n(b.projectTime, EXPLORATION_PART_MIN) + n(b.warmupTime, 0) + n(b.breathingTime, 0)) * 60
    default: // exploration / free session
      return n(b.timeLimit, 20) * 60
  }
}

// History (same block name, then — for blocks whose names vary, like
// S&C and constraints — same type), else the block's settings.
export function estimateBlockSeconds(b: any, history: DurationHistory): number {
  const byName = history.get(nameKey(b.type, b.blockName ?? ""))
  if (byName?.length) return median(byName)
  if (b.type === "strength_conditioning" || b.type === "constraint_warmup") {
    const byType = history.get(b.type)
    if (byType?.length) return median(byType)
  }
  return settingsSeconds(b)
}

// "45m", "1h", "1h 40m".
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

const toMinutes = (secs: number) => Math.max(5, Math.round(secs / 60 / 5) * 5)

// ─── Summaries ───────────────────────────────────────────────────────────────

function phaseOf(b: any): PhaseKey {
  if (b.type === "strength_conditioning") return "sc"
  // The plan's Technique drill and Fall practice come before the main
  // climbing too (each its own group, see summarizeBlocks).
  if (b.type === "constraint_warmup" || b.type === "route_exploration" || (b.type === "intervals" && b.kind === "warmup") || planBlockKeyOf(b)) return "warmup"
  if (b.adaptation === "test" || isBenchmarkBlock(b) || (b.type === TEST_BLOCK.type && (b.blockName ?? "").trim().toLowerCase() === TEST_BLOCK.name.toLowerCase())) return "test"
  return "main"
}

function plural(n: number, word: string) {
  return `${n} ${word}${n !== 1 ? "s" : ""}`
}

function mainDetail(b: any, copies: number): string {
  const each = copies > 1 ? " each" : ""
  switch (b.type) {
    case "project_bouldering":
      return projectDetail(b) + each
    case "sequence":
      return [b.timeLimit ? `${b.timeLimit} min` : "", b.targetAttempts ? plural(b.targetAttempts, "attempt") : ""]
        .filter(Boolean).join(" · ") + (b.timeLimit || b.targetAttempts ? each : "")
    case "four_by_four":
      return b.sets && b.bouldersPerSet ? `${b.sets} sets of ${b.bouldersPerSet} boulders${each}` : ""
    case "intervals":
      return b.series ? `${b.series} × ${b.workTime}s on / ${b.restTime}s off` : ""
    default:
      return b.timeLimit ? `${b.timeLimit} min${each}` : ""
  }
}

// "Flash 25 min + project 25 min".
function explorationDetail(b: any): string {
  return `Flash ${b.timeLimit || EXPLORATION_PART_MIN} min + project ${b.projectTime || EXPLORATION_PART_MIN} min`
}

// "Yellow · 20 min" (or just "20 min" when the athlete picks the grade).
export function projectDetail(b: any): string {
  const pb = normalizeProjectBlock(b)
  return [pb.grade ? colourLabel(pb.grade) : "", `${pb.timeLimit} min`].filter(Boolean).join(" · ")
}

function scFocusOf(blocks: any[]): Focus | null {
  for (const b of blocks) for (const e of b.exercises ?? []) if (e.focus) return e.focus
  return null
}

function summarizeGroup(key: PhaseKey, blocks: any[], minutes: number): PhaseSummary {
  const first = blocks[0]
  const base = { key, label: PHASE_LABEL[key], minutes, adaptation: resolveAdaptation(first) }
  if (key === "sc") {
    const focus = scFocusOf(blocks)
    const exercises = blocks.reduce((n, b) => n + (b.exercises?.length ?? 0), 0)
    return {
      ...base,
      adaptation: "conditioning",
      title: focus ? FOCUS_LABEL[focus] : "Strength & conditioning",
      detail: [plural(exercises, "exercise"), first.rounds ? plural(first.rounds, "round") : null].filter(Boolean).join(" · "),
    }
  }
  if (key === "warmup") {
    if (first.type === "route_exploration") return { ...base, title: first.blockName || "Route exploration", detail: explorationDetail(first) }
    if (planBlockKeyOf(first)) return { ...base, title: first.blockName, detail: first.timeLimit ? `${first.timeLimit} min` : "" }
    if (first.type === "intervals") {
      // 1 on 1 off goes in untagged (§6.2) — a general warm-up, not power endurance.
      const adaptation: Adaptation = first.adaptation ? resolveAdaptation(first) : "general"
      return { ...base, adaptation, title: first.blockName || "Intervals", detail: first.series ? plural(first.series, "round") : "" }
    }
    return {
      ...base,
      title: plural(blocks.length, "constraint"),
      detail: blocks.map((b) => b.blockName).filter(Boolean).join(" · "),
    }
  }
  if (key === "test") {
    return { ...base, adaptation: "test", title: first.blockName || "Test", detail: first.timeLimit ? `${first.timeLimit} min` : "" }
  }
  const names = [...new Set(blocks.map((b) => b.blockName || "Block"))]
  const times = (n: string) => {
    const count = blocks.filter((b) => (b.blockName || "Block") === n).length
    return count > 1 ? `${n} ×${count}` : n
  }
  return {
    ...base,
    title: names.map(times).join(" · "),
    detail: names.length === 1 ? mainDetail(first, blocks.length) : plural(blocks.length, "block"),
  }
}

// A built workout's blocks, consecutive blocks of the same phase grouped.
export function summarizeBlocks(blocks: any[], history: DurationHistory): WorkoutSummary {
  return summarizeBy(blocks, history, phaseOf)
}

// The Home's time column (canvas Home1/Home2): like summarizeBlocks, but
// each main block is a part of its own (the same block twice in a row stays
// one part, "×2").
export function summarizeColumn(blocks: any[], history: DurationHistory): WorkoutSummary {
  return summarizeBy(blocks, history, (b) => {
    const key = phaseOf(b)
    return key === "main" ? `main|${(b.blockName || "Block").trim().toLowerCase()}` : key
  })
}

function summarizeBy(blocks: any[], history: DurationHistory, keyOf: (b: any) => string): WorkoutSummary {
  const phases: PhaseSummary[] = []
  let group: any[] = []
  let groupKey: string | null = null
  const flush = () => {
    if (!groupKey || group.length === 0) return
    const secs = group.reduce((t, b) => t + estimateBlockSeconds(b, history), 0)
    phases.push(summarizeGroup(phaseOf(group[0]), group, toMinutes(secs)))
  }
  let solo = false // the group is a drill or Fall practice: one block alone
  for (const b of blocks) {
    const key = keyOf(b)
    const own = !!planBlockKeyOf(b)
    if (key !== groupKey || own || solo) {
      flush()
      group = []
      groupKey = key
    }
    solo = own
    group.push(b)
  }
  flush()
  return { phases, minutes: phases.reduce((t, p) => t + p.minutes, 0) }
}

// An upcoming workout from the rotation (docs/training-plan.md §5, §7.2):
// the same phases, in the same order, Build will produce (workoutParts),
// timed from the library blocks and the athlete's history. Specific
// constraints / exercises are picked at build time, so they're counted,
// not named.
export function summarizeSpec(
  spec: WorkoutSpec,
  plan: { hasMobility: boolean; scPatterns: unknown[] },
  library: BlockRow[],
  history: DurationHistory,
): WorkoutSummary {
  const fromLibrary = (ref: { name: string; type: string }) => {
    const row = findLibraryBlock(ref as any, library)
    let data: any = {}
    try { data = row ? JSON.parse(row.data) : {} } catch {}
    return { ...data, type: ref.type, blockName: row?.name ?? ref.name }
  }
  const phases: PhaseSummary[] = []

  const scPhase = (scFocus: Focus): PhaseSummary => {
    // Same layout as utils/scPlanBuilder.ts buildScBlocks: one pattern → its
    // 1–2 exercises by sets; 2–6 → patternGroups (3 in one block, 4 = 2 + 2,
    // 5 = 3 + 2, 6 = 3 + 3); none → mobility only. (A plan with S&C, no
    // patterns and no mobility predates patterns: counted as 4.)
    const n = plan.scPatterns.length || (plan.hasMobility ? 0 : 4)
    const picks = (plan.scPatterns[0] as { exerciseIds?: unknown[] } | undefined)?.exerciseIds?.length
    const patterns = plan.scPatterns.length
      ? plan.scPatterns.map((p) => (p && typeof p === "object" ? p as { movementType?: string } : {}))
      : Array.from({ length: n }, () => ({}))
    const mainSizes = n === 1
      ? Array.from({ length: Math.min(2, Math.max(1, picks ?? 2)) }, () => 1)
      : patternGroups(patterns).map((g) => g.length)
    const exercises = mainSizes.reduce((t, k) => t + k, 0)
    const restNoMobility = scFocus === "hypertrophy" ? SC_PLAN_RULES.restHypertrophy : SC_PLAN_RULES.restOther
    const sc = (count: number, rest: number) => ({
      type: "strength_conditioning",
      rounds: SC_PLAN_RULES.rounds,
      restBetweenRounds: rest,
      exercises: Array.from({ length: count }, () => ({})),
    })
    const blocks = plan.hasMobility
      ? [
          ...mainSizes.map((k, i) => (i < 2 ? sc(k + 1, SC_PLAN_RULES.restWithMobility) : sc(k, restNoMobility))),
          sc(2 + Math.max(0, 2 - mainSizes.length), SC_PLAN_RULES.restMobilityBlock),
        ]
      : mainSizes.map((k) => sc(k, restNoMobility))
    const secs = blocks.reduce((t, b) => t + estimateBlockSeconds(b, history), 0)
    return {
      key: "sc",
      label: PHASE_LABEL.sc,
      adaptation: "conditioning",
      title: exercises === 0 ? "Mobility" : FOCUS_LABEL[scFocus],
      detail: exercises === 0
        ? `4 mobility exercises · ${plural(SC_PLAN_RULES.rounds, "round")}`
        : `${plural(exercises, "exercise")}${n === 1 && exercises > 1 ? " by sets" : ""}${plan.hasMobility ? " + mobility" : ""} · ${plural(SC_PLAN_RULES.rounds, "round")}`,
      minutes: toMinutes(secs),
    }
  }

  const warmupPhase = (): PhaseSummary | null => {
    if (spec.warmup === "constraints" && spec.constraints) {
      const one = { type: "constraint_warmup", blockName: "", targetAttempts: 3 }
      return {
        key: "warmup",
        label: PHASE_LABEL.warmup,
        adaptation: "technique",
        title: "3 constraints",
        detail: `${WARMUP_PILLAR_LABEL[spec.constraints]} list`,
        minutes: toMinutes(3 * estimateBlockSeconds(one, history)),
      }
    }
    if (spec.warmup === "one_on_one_off") {
      const warm = { ...fromLibrary(WARMUP_INTERVALS_BLOCK), kind: "warmup", series: 4 }
      return summarizeGroup("warmup", [warm], toMinutes(estimateBlockSeconds(warm, history)))
    }
    if (spec.warmup === "drill" && spec.drill) {
      const drill = planBlockDraft(spec.drill, library)
      return summarizeGroup("warmup", [drill], toMinutes(estimateBlockSeconds(drill, history)))
    }
    return null
  }

  // The climbing blocks between two other parts make one Main phase.
  let main: any[] = []
  const flushMain = () => {
    if (main.length === 0) return
    phases.push(summarizeGroup("main", main, toMinutes(main.reduce((t, b) => t + estimateBlockSeconds(b, history), 0))))
    main = []
  }
  for (const part of workoutParts(spec)) {
    if (part.part === "block") {
      const b = fromLibrary(part.ref)
      for (let i = 0; i < part.copies; i++) main.push({ ...b, adaptation: spec.mainType, ...(part.timeLimit ? { timeLimit: part.timeLimit } : {}) })
      continue
    }
    flushMain()
    if (part.part === "exploration") {
      // Route exploration goes first, as the whole warm-up.
      const ex = { type: "route_exploration", blockName: "Route exploration", timeLimit: EXPLORATION_PART_MIN, projectTime: EXPLORATION_PART_MIN, adaptation: "fear_management" }
      phases.push(summarizeGroup("warmup", [ex], toMinutes(estimateBlockSeconds(ex, history))))
    } else if (part.part === "sc" && spec.scFocus) {
      phases.push(scPhase(spec.scFocus))
    } else if (part.part === "warmup") {
      const w = warmupPhase()
      if (w) phases.push(w)
    } else if (part.part === "fall_practice") {
      const fall = planBlockDraft("fall_practice", library)
      phases.push(summarizeGroup("warmup", [fall], toMinutes(estimateBlockSeconds(fall, history))))
    }
  }
  flushMain()

  return { phases, minutes: phases.reduce((t, p) => t + p.minutes, 0) }
}
