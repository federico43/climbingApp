// An athlete's own gym (docs/own-gym.md, Federico 2026-12-21): its name, its
// colour grades and, on spray_walls / spray_routes, its walls and sequences.
// Pure: no React Native imports. Tested in scripts/progression-tests/gymScale.test.ts.
//
// The coach switches "Own gym" on (users.gymAccess = "on"); the athlete then
// sets it up once from Today: picks a gym someone already built (or Soul's
// own), or builds one. users.gymId holds the pick; "soul" means Soul's
// colours and walls, so nothing changes for them.
//
// Colours are kept by position (utils/boulderColours.ts SCALE_KEYS): a
// gym's 1st colour is saved as "orange", its 2nd as "blue"… so every
// progression rule works unchanged, whatever the gym calls its colours.

import { MAX_SCALE_STEPS, MIN_SCALE_STEPS, SCALE_KEYS, SOUL_SCALE, type BoulderLevelOption } from "@/utils/boulderColours"

export const SOUL_GYM_ID = "soul"
export const SOUL_GYM_NAME = "Trepa" // where Soul Climbing trains (Federico 2026-12-21)
export const GYM_NAME_MAX = 80

export interface GymColour {
  name: string
  swatch: string
}

// The colours an athlete can give a step: Soul's six (toned for the paper)
// and six more, so most gyms' tags have a close match. Shown as dots.
export const GYM_SWATCHES: { name: string; swatch: string }[] = [
  { name: "White", swatch: "#E9E4D8" },
  { name: "Yellow", swatch: SOUL_SCALE[3].color },
  { name: "Orange", swatch: SOUL_SCALE[0].color },
  { name: "Green", swatch: SOUL_SCALE[2].color },
  { name: "Teal", swatch: "#4A9A9A" },
  { name: "Blue", swatch: SOUL_SCALE[1].color },
  { name: "Purple", swatch: "#7B5BA6" },
  { name: "Pink", swatch: "#D47FA0" },
  { name: "Red", swatch: SOUL_SCALE[4].color },
  { name: "Brown", swatch: "#8A6446" },
  { name: "Grey", swatch: "#8A8592" },
  { name: "Black", swatch: SOUL_SCALE[5].color },
]

// Soul's colours as a gym's (what "Trepa" shows in the picker).
export const SOUL_COLOURS: GymColour[] = SOUL_SCALE.map((o) => ({ name: o.label, swatch: o.color }))

const HEX = /^#[0-9a-fA-F]{6}$/

// The text colour on a swatch: ink on light ones, paper on dark ones.
export function onSwatch(hex: string): string {
  if (!HEX.test(hex)) return "#F2F1F0"
  const n = parseInt(hex.slice(1), 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? "#1D1430" : "#F2F1F0"
}

// A gym row's colours (JSON text, easiest first). Bad entries are dropped;
// more than 8 are cut. Fewer than 2 → [] (not a usable scale).
export function parseGymColours(raw: unknown): GymColour[] {
  let list: unknown = raw
  if (typeof raw === "string") {
    try { list = JSON.parse(raw) } catch { return [] }
  }
  if (!Array.isArray(list)) return []
  const out: GymColour[] = []
  for (const c of list) {
    const name = typeof c?.name === "string" ? c.name.trim().slice(0, 30) : ""
    const swatch = typeof c?.swatch === "string" && HEX.test(c.swatch) ? c.swatch : ""
    if (name && swatch) out.push({ name, swatch })
    if (out.length === MAX_SCALE_STEPS) break
  }
  return out.length >= MIN_SCALE_STEPS ? out : []
}

export function serializeGymColours(colours: GymColour[]): string {
  return JSON.stringify(colours.slice(0, MAX_SCALE_STEPS).map((c) => ({ name: c.name.trim(), swatch: c.swatch })))
}

// The gym's colours as the app's scale: position i is saved as SCALE_KEYS[i].
export function gymScaleOptions(colours: GymColour[]): BoulderLevelOption[] {
  return colours.slice(0, MAX_SCALE_STEPS).map((c, i) => ({
    label: c.name,
    value: SCALE_KEYS[i],
    color: c.swatch,
    on: onSwatch(c.swatch),
  }))
}

// What's wrong before a gym can be saved, or null.
export function gymProblem(name: string, colours: GymColour[]): string | null {
  if (!name.trim()) return "Give your gym a name."
  if (colours.length < MIN_SCALE_STEPS) return `Add at least ${MIN_SCALE_STEPS} colours.`
  if (colours.length > MAX_SCALE_STEPS) return `At most ${MAX_SCALE_STEPS} colours.`
  if (colours.some((c) => !c.name.trim())) return "Every colour needs a name."
  const names = colours.map((c) => c.name.trim().toLowerCase())
  if (new Set(names).size !== names.length) return "Two colours have the same name."
  return null
}

// The next swatch to offer when adding a colour: the first one not used yet.
export function nextSwatch(colours: GymColour[]): { name: string; swatch: string } {
  return GYM_SWATCHES.find((s) => !colours.some((c) => c.swatch === s.swatch)) ?? GYM_SWATCHES[0]
}

// ─── The athlete's state (users row) ─────────────────────────────────────────

export interface GymFields {
  gymAccess?: string | null
  gymId?: string | null
}

export function gymAccessOn(row: GymFields | null | undefined): boolean {
  return row?.gymAccess === "on"
}

// The gym whose colours and walls the athlete uses: null = Soul's.
export function effectiveGymId(row: GymFields | null | undefined): string | null {
  if (!gymAccessOn(row)) return null
  const id = typeof row?.gymId === "string" ? row.gymId : ""
  return id && id !== SOUL_GYM_ID ? id : null
}

// The coach switched "Own gym" on and the athlete hasn't picked one yet.
export function gymSetupPending(row: GymFields | null | undefined): boolean {
  return gymAccessOn(row) && !row?.gymId
}

// A flash level kept on the new scale: same position, the top one if the
// new scale is shorter. Null stays null.
export function flashOnScale(flash: string | null | undefined, steps: number): string | null {
  if (!flash) return null
  const i = (SCALE_KEYS as readonly string[]).indexOf(flash)
  if (i < 0 || steps < 1) return null
  return SCALE_KEYS[Math.min(i, steps - 1)]
}
