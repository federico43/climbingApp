// The "New block" form (components/blockForm, docs/design-system.md §5): the
// rules behind its settings, for every block type except S&C. Pure: no React
// Native imports. Tested in scripts/progression-tests/blockForm.test.ts.

import type { Block, BlockType } from "@/components/workoutBlocks"
import { noteSteps } from "@/utils/blockNotes"
import { EXPLORATION_DEFAULT_DESCRIPTION } from "@/utils/routeExploration"
import { defaultRotation, rotationFor } from "@/utils/progression/constraintWarmup"
import { fitGrades } from "@/utils/progression/fourByFour"
import type { ColourRange, ConstraintRotation, WarmupPillar } from "@/utils/progression/profiles"
import { isSprayBlock, spraySettings } from "@/utils/sprayBlocks"

// new: into a workout. edit: a block of the library. log: part of a session
// already done (only what it was called, how long, and what they did).
export type FormMode = "new" | "edit" | "log"

export const FORM_TITLE: Record<BlockType, string> = {
  project_bouldering: "project bouldering",
  constraint_warmup: "constraint warmup",
  strength_conditioning: "strength & conditioning",
  exploration_session: "boulder logger",
  sequence: "sequence",
  free_session: "free session",
  four_by_four: "4×4",
  intervals: "intervals",
  route_exploration: "route exploration",
}

// A real name for each type, as the empty Name field's example.
export const NAME_EXAMPLE: Record<BlockType, string> = {
  project_bouldering: "Project Bouldering",
  constraint_warmup: "Silent Feet",
  strength_conditioning: "Max force",
  exploration_session: "Density test",
  sequence: "Base 1",
  free_session: "Foot swaps",
  four_by_four: "Power endurance",
  intervals: "1 on 1 off",
  route_exploration: "Route exploration",
}

// ─── Who the texts talk about ────────────────────────────────────────────────

export interface Who {
  /** The athlete changing their own workout: the texts say "you". */
  you: boolean
  name: string   // "Sam", "the athlete", "you"
  Name: string   // the same, starting a sentence
  poss: string   // "Sam's", "the athlete's", "your"
  they: string   // "they", "you"
  their: string  // "their", "your"
  /** The verb that goes with `name`: does("taps", "tap"). */
  does: (one: string, you: string) => string
}

// `athlete`: their name; null for a library workout (nobody in particular).
export function whoFor(athlete: string | null | undefined, you = false): Who {
  const first = athlete?.trim().split(/\s+/)[0] ?? ""
  const name = you ? "you" : first || "the athlete"
  return {
    you,
    name,
    Name: name[0].toUpperCase() + name.slice(1),
    poss: you ? "your" : `${name}’s`,
    they: you ? "you" : "they",
    their: you ? "your" : "their",
    does: (one, plural) => (you ? plural : one),
  }
}

// "a red boulder", "an orange boulder".
export function withArticle(words: string): string {
  return `${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}`
}

// ─── Numbers: stepping, showing and typing them ──────────────────────────────

export interface NumberRule {
  min: number
  max: number
  step: number
  /** "min": whole minutes. "s": seconds, shown as "45 s", "1:30 min", "None". */
  unit?: "min" | "s"
}

export function clampTo(rule: NumberRule, value: number): number {
  return Math.max(rule.min, Math.min(rule.max, Math.round(value)))
}

// One press of − or +: always lands on a multiple of the step, whatever was
// typed before (23 min, + → 25; 23 min, − → 20).
export function stepBy(rule: NumberRule, value: number, direction: 1 | -1): number {
  const { step } = rule
  const next = direction > 0 ? Math.floor(value / step) * step + step : Math.ceil(value / step) * step - step
  return clampTo(rule, next)
}

// What the stepper shows: the number and its unit.
export function numberText(value: number, unit?: NumberRule["unit"]): { num: string; unit: string } {
  if (unit !== "s") return { num: String(value), unit: unit ?? "" }
  if (value <= 0) return { num: "None", unit: "" }
  if (value < 60) return { num: String(value), unit: "s" }
  if (value % 60 === 0) return { num: String(value / 60), unit: "min" }
  return { num: `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`, unit: "min" }
}

const CLOCK = /^(\d+):(\d{1,2})$/
const PLAIN = /^(\d+(?:\.\d+)?)\s*(s|sec|secs|m|min|mins)?$/
const tidy = (text: string) => text.trim().toLowerCase().replace(",", ".")

// The unit a typed number is read in: seconds while the setting is under a
// minute (or moves in small steps), else minutes. Too big to be minutes, it's
// seconds: "45" where the most is 10 min.
export function typedUnit(rule: NumberRule, current: number, text = ""): "s" | "min" | "" {
  if (rule.unit !== "s") return rule.unit ?? ""
  if (CLOCK.test(tidy(text))) return "min"
  const plain = PLAIN.exec(tidy(text))
  if (plain?.[2]) return plain[2].startsWith("s") ? "s" : "min"
  if (plain && Number(plain[1]) * 60 > rule.max) return "s"
  return (current > 0 ? current < 60 : rule.step < 30) ? "s" : "min"
}

// A typed value: "25", "1,5" (min), "1:30", "90 s", "2 min". Null: not a
// number, so the setting stays as it was.
export function typedNumber(text: string, rule: NumberRule, current: number): number | null {
  const clock = CLOCK.exec(tidy(text))
  if (clock) {
    const seconds = Number(clock[1]) * 60 + Number(clock[2])
    return clampTo(rule, rule.unit === "s" ? seconds : seconds / 60)
  }
  const plain = PLAIN.exec(tidy(text))
  if (!plain) return null
  const n = Number(plain[1])
  return clampTo(rule, rule.unit === "s" && typedUnit(rule, current, text) === "min" ? n * 60 : n)
}

// ─── Which screen of the athlete's phone a change shows ──────────────────────

export type Moment = "before" | "during" | "end" | "explore"

// None: only the block's first screen. (The spray-wall blocks run in their
// own way, whatever their type.)
export function momentsOf(block: { type: BlockType; blockName?: string }): { key: Moment; label: string }[] {
  if (block.type === "free_session" && !isSprayBlock(block)) {
    return [{ key: "before", label: "Before Start" }, { key: "during", label: "While it runs" }, { key: "end", label: "At the end" }]
  }
  if (block.type === "route_exploration") return [{ key: "before", label: "At the start" }, { key: "explore", label: "Before Explore" }]
  return []
}

// The moment a changed setting belongs to; null: stay on the one shown.
export function momentOf(type: BlockType, changed: Partial<Record<string, unknown>>, now: Moment): Moment | null {
  const has = (...keys: string[]) => keys.some((k) => k in changed)
  if (type === "free_session") {
    if (has("recordVideo", "routeId")) return "during"
    if (has("notePrompt", "noteExample")) return "end"
    if (has("description")) return "before"
    return null
  }
  if (type === "route_exploration") {
    if (has("description")) return "explore"
    return now === "explore" && has("warmupTime", "breathingTime", "projectTime") ? "before" : null
  }
  return null
}

// Which step of the instructions the caret is in (0-based), so the phone can
// show the step being written.
export function stepAtCaret(text: string, caret: number): number {
  const steps = noteSteps(text)
  let from = 0
  let at = 0
  steps.forEach((s, i) => {
    const start = text.indexOf(s, from)
    if (start < 0) return
    if (caret >= start) at = i
    from = start + s.length
  })
  return at
}

// ─── The block's data ────────────────────────────────────────────────────────

// What the form keeps next to the block while it's open: answers that come
// back if their switch is turned on again before saving.
export interface FormExtras {
  /** Free session: a question is asked at the end. */
  ask: boolean
  /** 4×4: the coach picks the colours. */
  ownColours: boolean
  /** Constraint warm-up: plans may use it. Null until it's touched: what the
   *  block says, or the coach's table for its name. */
  plans: boolean | null
}

export function extrasOf(block: Block): FormExtras {
  return {
    ask: block.type === "free_session" && !!(block.notePrompt?.trim() || block.noteExample?.trim()),
    ownColours: block.type === "four_by_four" && !!fitGrades(block.boulderGrades, block.bouldersPerSet),
    plans: null,
  }
}

// Constraint warm-up: whether plans use it, on which days and boulders.
export function plansUse(block: { blockName?: string; rotation?: ConstraintRotation }, extras: FormExtras): { on: boolean; days: WarmupPillar[]; range: ColourRange } {
  const known = rotationFor(block) ?? defaultRotation(block.blockName)
  return {
    on: extras.plans ?? !!rotationFor(block),
    days: extras.plans && block.rotation ? block.rotation.pillars : known?.pillars ?? ["technique"],
    range: block.rotation?.colours ?? known?.colours ?? "below_flash",
  }
}

const NO_ROUTE = { routeId: "", routeName: "", routeHolds: "", wallImageUri: undefined, wallWidth: undefined, wallHeight: undefined }

// The block as it's saved (and as the phone shows it): the switched-off parts
// left out, the texts trimmed.
export function finishedBlock(block: Block, extras: FormExtras, mode: FormMode = "new"): Block {
  const b = { ...block, blockName: block.blockName.trim(), description: (block.description ?? "").trim() } as Block
  if (mode === "log") return b
  switch (b.type) {
    case "free_session":
      return { ...b, notePrompt: (extras.ask && b.notePrompt?.trim()) || undefined, noteExample: (extras.ask && b.noteExample?.trim()) || undefined }
    case "sequence":
      // No sequence chosen: the athlete picks one when they get to the block.
      return b.routeId ? { ...b, athleteChoosesRoute: false } : { ...b, ...NO_ROUTE, startingVariation: undefined, athleteChoosesRoute: true }
    case "four_by_four":
      return { ...b, boulderGrades: extras.ownColours ? fitGrades(b.boulderGrades, b.bouldersPerSet) ?? undefined : undefined }
    case "route_exploration":
      return { ...b, description: b.description || EXPLORATION_DEFAULT_DESCRIPTION }
    case "constraint_warmup": {
      if (extras.plans == null) return b
      const { days, range } = plansUse(b, extras)
      if (extras.plans && days.length) return { ...b, rotation: { pillars: days, colours: range } }
      // Taken out: said outright only when its name alone would put it in.
      return { ...b, rotation: defaultRotation(b.blockName) ? { pillars: [], colours: range } : undefined }
    }
    default:
      return b
  }
}

// 4×4: the first pick fills every boulder, the next ones change just theirs.
// Kept for the most boulders a set can have, so adding one back finds its colour.
export const MAX_PER_SET = 8
export function pickBoulder(grades: string[] | undefined, index: number, colour: string): string[] {
  const all = fitGrades(grades, MAX_PER_SET)
  return all ? all.map((g, i) => (i === index ? colour : g)) : Array.from({ length: MAX_PER_SET }, () => colour)
}

// Whether leaving would lose something: any setting or text that differs from
// what the form opened with (both as finishedBlock gives them). A switch
// turned on and off again is no change.
export function hasChanges(before: Block, now: Block): boolean {
  const plain = (b: Block) => JSON.stringify(
    Object.entries(b)
      .filter(([key, v]) => {
        if (key === "id" || v === undefined || v === "") return false
        if (key === "timeLimit") return !!v
        if (key === "routeHolds") return v !== "[]"
        // On unless it's turned off.
        return key === "reviewPrompts" ? v === false : v !== false
      })
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  )
  return plain(before) !== plain(now)
}

// Minutes known for sure; the rest are an estimate ("About 14 min").
export function minutesAreExact(block: Block, mode: FormMode): boolean {
  return mode === "log" || block.type === "project_bouldering" || block.type === "route_exploration" || (block.timeLimit ?? 0) > 0
    || (isSprayBlock(block) && spraySettings(block).mode === "time")
}

// A block with this name already in the library, whatever the case.
export function sameName<T extends { name: string }>(rows: T[], name: string): T | null {
  const key = name.trim().toLowerCase()
  return key ? rows.find((r) => r.name.trim().toLowerCase() === key) ?? null : null
}

// ─── The Mac's page ──────────────────────────────────────────────────────────

// From here the form takes the whole window; narrower, it's the phone's page.
export const WIDE_FORM = 900
export const FORM_HEAD = 68
export const PHONE_SCREEN = { width: 393, height: 852 }

export interface WideLayout {
  /** Column widths; 0: not shown. */
  workout: number
  form: number
  phone: number
  pad: number
  phonePad: number
  /** Columns of settings. */
  columns: 2 | 3
  /** The phone's scale. */
  scale: number
}

// The window's columns: the workout, the form and the athlete's phone. A
// smaller window drops the workout first, then the phone; a very wide one
// gives the settings a third column.
export function wideLayout(width: number, height: number, has: { workout: boolean; moments: boolean }): WideLayout {
  const phone = width >= 1160 ? Math.max(340, Math.min(500, Math.round(width * 0.265))) : 0
  const workout = width >= 1480 && has.workout ? 300 : 0
  const form = width - workout - phone
  const pad = width < 1400 ? 36 : 44
  const phonePad = phone < 400 ? 20 : 28
  const room = height - FORM_HEAD - (has.moments ? 62 : 0) - 48
  const scale = Math.min((phone - phonePad * 2 - 6) / PHONE_SCREEN.width, room / PHONE_SCREEN.height, 1)
  return { workout, form, phone, pad, phonePad, columns: form - pad * 2 >= 1236 ? 3 : 2, scale: Math.max(0.3, Math.round(scale * 1000) / 1000) }
}

// Where "For you" goes when there are two columns: under the shorter one.
export function forYouColumn(type: BlockType): "left" | "right" {
  return type === "sequence" || type === "four_by_four" || type === "intervals" ? "right" : "left"
}
