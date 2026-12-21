import type { Block, BlockType } from "@/components/workoutBlocks"
import type { BlockRow } from "@/services/BoulderGraphService"
import { blockMinutes } from "@/utils/builderSpine"
import { FIXED_SESSIONS, type LibraryBlockRef, type MainType } from "@/utils/planRotation"
import { SESSION_TYPES } from "@/utils/planTraits"

// The coach's own structure for a session type of a plan (Federico
// 2026-12-21): which library blocks a Strength, Power endurance or Power
// session has, in what order, how many times each and for how long, and
// where S&C goes. Per plan, in training_plans.structures (JSON,
// scripts/session-structures/create-column.mjs). A type without one runs
// the app's own session (FIXED_SESSIONS), as before. Only for Fixed order
// climbing plans. How a workout is built from it: sessionSteps in
// utils/planRotation.ts. Pure.

export interface StructureStep {
  name: string
  type: BlockType
  // The library row, so renaming the block in Templates doesn't lose it.
  // Missing on the app's own blocks: those go by name and type.
  blockId?: string
  copies: number
  // Minutes set for this session; missing = the library block's own time.
  timeLimit?: number
}

export interface SessionStructure {
  steps: StructureStep[]
  scAfter: number // how many steps come before S&C
}

export type SessionStructures = Partial<Record<MainType, SessionStructure>>

export const STRUCTURE_MAX_STEPS = 5
export const STRUCTURE_MAX_COPIES = 3
export const STRUCTURE_MINUTES = { min: 5, max: 90, step: 5 }

const BLOCK_TYPES: BlockType[] = [
  "project_bouldering", "constraint_warmup", "strength_conditioning", "exploration_session", "sequence",
  "free_session", "four_by_four", "intervals", "route_exploration",
]
// Route exploration is the plan's own switch (once a week, as the warm-up).
export const canGoInStructure = (type: string): boolean =>
  type !== "route_exploration" && (BLOCK_TYPES as string[]).includes(type)
// Intervals and S&C run by rounds: they have no time limit to set.
export const hasTimeLimit = (type: BlockType): boolean => type !== "intervals" && type !== "strength_conditioning"

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// The app's own session, as a structure to start editing from.
export function defaultStructure(type: MainType): SessionStructure {
  return {
    steps: FIXED_SESSIONS[type].map(({ ref, copies, timeLimit }) => ({ name: ref.name, type: ref.type, copies, ...(timeLimit ? { timeLimit } : {}) })),
    scAfter: 1,
  }
}

export function isDefaultStructure(type: MainType, s: SessionStructure): boolean {
  const d = defaultStructure(type)
  return s.scAfter === d.scAfter && s.steps.length === d.steps.length && s.steps.every((x, i) => {
    const y = d.steps[i]
    return x.type === y.type && sameName(x.name, y.name) && x.copies === y.copies && x.timeLimit === y.timeLimit
  })
}

// The plan's structures with this type's changed; one equal to the app's
// own (or null) is dropped, so it reads as Default again.
export function withStructure(all: SessionStructures, type: MainType, s: SessionStructure | null): SessionStructures {
  const { [type]: _old, ...rest } = all
  return s && s.steps.length > 0 && !isDefaultStructure(type, s) ? { ...rest, [type]: s } : rest
}

export function hasStructures(all: SessionStructures | null | undefined): boolean {
  return !!all && SESSION_TYPES.some((t) => !!all[t])
}

// The column's JSON (or anything else) → structures. Unknown values are
// left out or take the nearest allowed one. Never throws.
export function parseStructures(raw: unknown): SessionStructures {
  let v: any = raw
  if (typeof v === "string") {
    try { v = JSON.parse(v) } catch { return {} }
  }
  if (!v || typeof v !== "object") return {}
  const out: SessionStructures = {}
  for (const type of SESSION_TYPES) {
    const list = v[type]?.steps
    if (!Array.isArray(list)) continue
    const steps: StructureStep[] = list
      .filter((x: any) => x && typeof x.name === "string" && canGoInStructure(x.type))
      .slice(0, STRUCTURE_MAX_STEPS)
      .map((x: any) => ({
        name: x.name,
        type: x.type,
        ...(typeof x.blockId === "string" && x.blockId ? { blockId: x.blockId } : {}),
        copies: clamp(Math.round(Number(x.copies)) || 1, 1, STRUCTURE_MAX_COPIES),
        ...(typeof x.timeLimit === "number" && x.timeLimit > 0 ? { timeLimit: x.timeLimit } : {}),
      }))
    if (steps.length === 0) continue
    const at = v[type].scAfter
    out[type] = { steps, scAfter: clamp(typeof at === "number" ? Math.round(at) : 1, 0, steps.length) }
  }
  return out
}

// ─── Editing ────────────────────────────────────────────────────────────────

export function addStep(s: SessionStructure, row: Pick<BlockRow, "$id" | "name" | "type">): SessionStructure {
  if (s.steps.length >= STRUCTURE_MAX_STEPS || !canGoInStructure(row.type)) return s
  return { ...s, steps: [...s.steps, { name: row.name, type: row.type as BlockType, blockId: row.$id, copies: 1 }] }
}

// The last block can't go: a session has at least one.
export function removeStep(s: SessionStructure, i: number): SessionStructure {
  if (s.steps.length <= 1) return s
  return { steps: s.steps.filter((_, j) => j !== i), scAfter: i < s.scAfter ? s.scAfter - 1 : s.scAfter }
}

export function changeStep(s: SessionStructure, i: number, change: Partial<Pick<StructureStep, "copies" | "timeLimit">>): SessionStructure {
  return {
    ...s,
    steps: s.steps.map((x, j) => {
      if (j !== i) return x
      const next = { ...x, ...change }
      if (!next.timeLimit) delete next.timeLimit
      return next
    }),
  }
}

// The list the coach drags: each step by its index, and "sc" for S&C.
export type StructureItem = number | "sc"

export function structureItems(s: SessionStructure): StructureItem[] {
  const items: StructureItem[] = s.steps.map((_, i) => i)
  items.splice(s.scAfter, 0, "sc")
  return items
}

// The structure in the dragged order. Without "sc" in the list (a plan with
// no S&C after the first block), its place stays.
export function reorderStructure(s: SessionStructure, items: StructureItem[]): SessionStructure {
  const at = items.indexOf("sc")
  return {
    steps: items.filter((x): x is number => x !== "sc").map((i) => s.steps[i]),
    scAfter: at < 0 ? s.scAfter : at,
  }
}

// ─── Library and minutes ────────────────────────────────────────────────────

export const refOf = (x: StructureStep): LibraryBlockRef => ({ name: x.name, type: x.type, ...(x.blockId ? { id: x.blockId } : {}) })

export function rowFor(ref: LibraryBlockRef, library: BlockRow[]): BlockRow | undefined {
  return (ref.id ? library.find((r) => r.$id === ref.id) : undefined)
    ?? library.find((r) => r.type === ref.type && sameName(r.name, ref.name))
}

// About how long a library block takes, from its own settings.
export function rowMinutes(row: BlockRow): number {
  let data: any = {}
  try { data = JSON.parse(row.data) ?? {} } catch { /* the type's usual time */ }
  if (hasTimeLimit(row.type as BlockType) && data.timeLimit > 0) return data.timeLimit
  return blockMinutes({ ...data, type: row.type, blockName: row.name } as Block)
}

// One run of a step, in minutes; null when its block isn't in the library.
export function stepMinutes(x: StructureStep, library: BlockRow[]): number | null {
  const row = rowFor(refOf(x), library)
  if (!row) return null
  return x.timeLimit ?? rowMinutes(row)
}

export function structureMinutes(s: SessionStructure, library: BlockRow[]): number {
  return s.steps.reduce((sum, x) => sum + (stepMinutes(x, library) ?? 0) * x.copies, 0)
}

export function structureBlocks(s: SessionStructure): number {
  return s.steps.reduce((sum, x) => sum + x.copies, 0)
}
