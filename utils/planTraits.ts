import type { MainType, PlanFocus } from "@/utils/planRotation"
import type { WarmupPillar } from "@/utils/progression/profiles"

// A training plan without a focus (Federico 2026-12-10, plan doc "Training
// plan redesign: plans without a focus"): a session cycle plus switches
// (Technique, Route exploration, Mental) and options for how the workouts
// run. Each option's default is the new way; its other choice is how plans
// worked before ("don't replace, add the options"). Stored as JSON in
// training_plans.traits (scripts/plan-traits/create-column.mjs); plans
// saved before it existed are read from their focus (traitsFromLegacy),
// nothing is rewritten. Pure, no Appwrite. Only types come from
// planRotation, which imports this file.

export type TechniqueDrill = "foot_swaps" | "feet_use" | "dynos"
// "fixed": each session type's blocks in one fixed order, each once.
// "alternate" (as before): one main block a day, run twice, alternating.
export type MainBlocksMode = "fixed" | "alternate"
// "after_first": S&C right after the session's first block. "start" (as
// before): S&C first, before the warm-up.
export type ScPosition = "after_first" | "start"
// "session": a constraint warm-up uses the day's session list (Strength and
// Power endurance share one, Power has its own). A list id (as before): one
// list for the whole plan.
export type ConstraintList = "session" | WarmupPillar

export interface PlanTraits {
  cycle: MainType[] // CYCLE_MIN to CYCLE_MAX session types, repeating
  mainBlocks: MainBlocksMode
  scPosition: ScPosition
  constraints: ConstraintList
  technique: TechniqueDrill | null
  exploration: boolean // route exploration once a week
  mental: boolean      // Fall practice after the warm-up
}

export const CYCLE_MIN = 1
export const CYCLE_MAX = 4

export const SESSION_TYPES: MainType[] = ["strength", "power_endurance", "power"]
export const SESSION_LABEL: Record<MainType, string> = {
  strength: "Strength",
  power_endurance: "Power endurance",
  power: "Power",
}

export const DEFAULT_CYCLE: MainType[] = ["strength", "power_endurance", "power"]

export const DEFAULT_TRAITS: PlanTraits = {
  cycle: DEFAULT_CYCLE,
  mainBlocks: "fixed",
  scPosition: "after_first",
  constraints: "session",
  technique: null,
  exploration: true,
  mental: false,
}

// Cycles the coach picks in one tap (names are a draft he can change). Not
// stored: the form lights up the preset whose cycle matches, else "Custom".
export type CyclePresetKey = "balanced" | "endurance" | "strength" | "power"
export interface CyclePreset { key: CyclePresetKey; label: string; cycle: MainType[] }
export const CYCLE_PRESETS: CyclePreset[] = [
  { key: "balanced", label: "Balanced", cycle: ["strength", "power_endurance", "power"] },
  { key: "endurance", label: "Endurance", cycle: ["power_endurance", "power_endurance", "power"] },
  { key: "strength", label: "Strength", cycle: ["strength", "strength", "power"] },
  { key: "power", label: "Power", cycle: ["power", "power", "strength"] },
]

export function sameCycle(a: MainType[], b: MainType[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i])
}

export function presetFor(cycle: MainType[]): CyclePreset | null {
  return CYCLE_PRESETS.find((p) => sameCycle(p.cycle, cycle)) ?? null
}

export const TECHNIQUE_DRILLS: TechniqueDrill[] = ["foot_swaps", "feet_use", "dynos"]
export const TECHNIQUE_LABEL: Record<TechniqueDrill, string> = {
  foot_swaps: "Foot swaps",
  feet_use: "Feet use",
  dynos: "Dynos",
}

export const MAIN_BLOCKS_LABEL: Record<MainBlocksMode, string> = {
  fixed: "Fixed order",
  alternate: "Alternate",
}

export const SC_POSITION_LABEL: Record<ScPosition, string> = {
  after_first: "After the first block",
  start: "At the start",
}

export const CONSTRAINT_LISTS: ConstraintList[] = ["session", "strength_power_endurance", "power", "technique", "fear_management"]
export const CONSTRAINT_LIST_LABEL: Record<ConstraintList, string> = {
  session: "Follow the session",
  strength_power_endurance: "Strength & PE",
  power: "Power",
  technique: "Technique",
  fear_management: "Mental",
}

// The constraint list a session uses.
export function constraintPillarFor(traits: Pick<PlanTraits, "constraints">, mainType: MainType): WarmupPillar {
  if (traits.constraints !== "session") return traits.constraints
  return mainType === "power" ? "power" : "strength_power_endurance"
}

// The cycle a plan made before traits ran: strength → power endurance →
// power, starting at its start type.
export function legacyCycle(startType?: MainType | null): MainType[] {
  const at = Math.max(0, DEFAULT_CYCLE.indexOf(startType ?? "strength"))
  return [...DEFAULT_CYCLE.slice(at), ...DEFAULT_CYCLE.slice(0, at)]
}

// A plan saved before traits, read in the new model (plan doc, "Existing
// plans", 2026-12-10): today's cycle from its start type, the new defaults
// for main blocks and S&C (his OK: running plans switch at their next
// workout), a Technique focus keeps the Technique constraint list, a Mental
// focus turns Mental on, and every plan gets route exploration. A plan with
// no focus (made before v2) gets the default cycle.
export function traitsFromLegacy(focus: PlanFocus | null | undefined, startType?: MainType | null): PlanTraits {
  return {
    ...DEFAULT_TRAITS,
    cycle: legacyCycle(startType),
    constraints: focus === "technique" ? "technique" : "session",
    mental: focus === "fear_management",
  }
}

// A plan's traits: its own, or read from its focus.
export function planTraits(plan: { traits?: PlanTraits | null; focus?: PlanFocus | null; startType?: MainType | null }): PlanTraits {
  return plan.traits ?? traitsFromLegacy(plan.focus, plan.startType)
}

// The column's JSON (or anything else) → traits; null when there are none
// (an old plan). Missing or unknown values take the defaults. Never throws.
export function parseTraits(raw: unknown): PlanTraits | null {
  let v: any = raw
  if (typeof v === "string") {
    if (!v.trim()) return null
    try { v = JSON.parse(v) } catch { return null }
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const cycle: MainType[] = Array.isArray(v.cycle)
    ? v.cycle.filter((t: unknown): t is MainType => SESSION_TYPES.includes(t as MainType)).slice(0, CYCLE_MAX)
    : []
  return {
    cycle: cycle.length >= CYCLE_MIN ? cycle : [...DEFAULT_CYCLE],
    mainBlocks: v.mainBlocks === "alternate" ? "alternate" : "fixed",
    scPosition: v.scPosition === "start" ? "start" : "after_first",
    constraints: CONSTRAINT_LISTS.includes(v.constraints) ? v.constraints : "session",
    technique: TECHNIQUE_DRILLS.includes(v.technique) ? v.technique : null,
    exploration: typeof v.exploration === "boolean" ? v.exploration : DEFAULT_TRAITS.exploration,
    mental: v.mental === true,
  }
}

export function serializeTraits(t: PlanTraits): string {
  return JSON.stringify({
    cycle: t.cycle,
    mainBlocks: t.mainBlocks,
    scPosition: t.scPosition,
    constraints: t.constraints,
    technique: t.technique,
    exploration: t.exploration,
    mental: t.mental,
  })
}

// "Strength → Power endurance → Power".
export function cycleLabel(cycle: MainType[], label: (t: MainType) => string = (t) => SESSION_LABEL[t]): string {
  return cycle.map(label).join(" → ")
}

// The plan card's summary line (plan doc 2026-12-10): the preset (or the
// cycle itself when custom), then what's on, then the as-before options
// when picked. "Endurance · Feet use · Mental · Exploration".
export function traitsSummary(t: PlanTraits, hasSc = true): string {
  const parts = [presetFor(t.cycle)?.label ?? cycleLabel(t.cycle)]
  if (t.technique) parts.push(TECHNIQUE_LABEL[t.technique])
  if (t.mental) parts.push("Mental")
  if (t.exploration) parts.push("Exploration")
  if (t.mainBlocks === "alternate") parts.push("Alternate")
  if (hasSc && t.scPosition === "start") parts.push("S&C first")
  if (!t.technique && t.constraints !== "session") parts.push(`${CONSTRAINT_LIST_LABEL[t.constraints]} constraints`)
  return parts.join(" · ")
}
