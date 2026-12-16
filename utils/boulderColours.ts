// The gym's boulder colour scale, easiest → hardest. Used by project grades,
// 4×4 boulder slots, the athlete flash level and constraint warmups. Kept in
// a plain module (no React Native imports) so the pure progression rules —
// and their Node tests — can read the order. `color` is the swatch shown in
// pickers/pills; `on` is the foreground colour when a grade is selected.
// The colours are toned for the paper (Federico 2026-12-12: the old ones
// looked "super bright"): same hues, softer, black = the app's ink. One set
// for the whole app (utils/projects.ts COLOURS reads the same values). Show
// them small (dots, thin bars), never filling a button.
export const BoulderLevelOptions = [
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
