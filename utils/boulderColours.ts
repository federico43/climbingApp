// The gym's boulder colour scale, easiest → hardest. Used by project grades,
// 4×4 boulder slots, the athlete flash level and constraint warmups. Kept in
// a plain module (no React Native imports) so the pure progression rules —
// and their Node tests — can read the order. `color` is the swatch shown in
// pickers/pills; `on` is the foreground colour when a grade is selected.
// The colours are toned for the paper (Federico 2026-12-12: the old ones
// looked "super bright"): same hues, softer, black = the app's ink. One set
// for the whole app (utils/projects.ts colours() reads the same values). Show
// them small (dots, thin bars), never filling a button.
export interface BoulderLevelOption { label: string; value: string; color: string; on: string }

export const BoulderLevelOptions: BoulderLevelOption[] = [
  { label: "Orange", value: "orange", color: "#CE8546", on: "#1D1430" },
  { label: "Blue", value: "blue", color: "#517ABE", on: "#F2F1F0" },
  { label: "Green", value: "green", color: "#458C56", on: "#F2F1F0" },
  { label: "Yellow", value: "yellow", color: "#E3BB64", on: "#1D1430" },
  { label: "Red", value: "red", color: "#B14D50", on: "#F2F1F0" },
  { label: "Black", value: "black", color: "#1D1430", on: "#F2F1F0" },
]

// Position on the scale (0 = orange); -1 for anything not on it.
export function colourIndex(value: string | null | undefined): number {
  return BoulderLevelOptions.findIndex((o) => o.value === value)
}

// `delta` colours up (+) or down (−), clamped to orange…black. Unknown
// colours come back unchanged.
export function shiftColour(value: string, delta: number): string {
  const i = colourIndex(value)
  if (i < 0) return value
  const j = Math.max(0, Math.min(BoulderLevelOptions.length - 1, i + delta))
  return BoulderLevelOptions[j].value
}

export function colourLabel(value: string | null | undefined): string {
  return BoulderLevelOptions.find((o) => o.value === value)?.label ?? (value || "—")
}

// ─── An athlete's own gym (docs/own-gym.md) ─────────────────────────────────
//
// A gym's colours are stored by POSITION: its 1st colour is saved as
// "orange", its 2nd as "blue"… (SCALE_KEYS), whatever the gym calls them.
// So every rule above (±steps, "not the lowest", flash level) works the same
// for any gym, and moving gym converts by position. Only the names and
// swatches change: setActiveScale swaps them in, in place, so every screen
// that reads BoulderLevelOptions shows the athlete's gym. Soul is the default.
export const SCALE_KEYS = ["orange", "blue", "green", "yellow", "red", "black", "step7", "step8"] as const
export const MAX_SCALE_STEPS = SCALE_KEYS.length
export const MIN_SCALE_STEPS = 2

export const SOUL_SCALE: readonly BoulderLevelOption[] = BoulderLevelOptions.map((o) => ({ ...o }))

let soulActive = true
let version = 0

// The athlete's gym colours (from utils/gymScale.ts gymScaleOptions), or
// null for Soul's. Returns whether anything changed.
export function setActiveScale(options: BoulderLevelOption[] | null): boolean {
  const next = options && options.length >= MIN_SCALE_STEPS ? options : SOUL_SCALE
  const same = next.length === BoulderLevelOptions.length &&
    next.every((o, i) => {
      const c = BoulderLevelOptions[i]
      return c.value === o.value && c.label === o.label && c.color === o.color
    })
  soulActive = next === SOUL_SCALE
  if (same) return false
  BoulderLevelOptions.splice(0, BoulderLevelOptions.length, ...next.map((o) => ({ ...o })))
  version++
  return true
}

export function isSoulScale(): boolean {
  return soulActive
}

// Bumps on every change (utils/gymStore.ts hands it to renders).
export function scaleVersion(): number {
  return version
}

export function lowestColour(): string {
  return BoulderLevelOptions[0].value
}

export function hardestColour(): string {
  return BoulderLevelOptions[BoulderLevelOptions.length - 1].value
}
