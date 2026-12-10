// The workout on Home as "one column split by time" (Federico's design
// 2026-12-10, from the Athlete Plan screen canvas): one vertical bar per
// part of the workout, as tall as the part's minutes, with the part's name at
// the foot of its bar. A bar's colour is its block type's colour
// (utils/adaptations.ts) toned down to a tinted grey: dark for the first part
// (what they start with), light for the rest. Pure.

export const COLUMN = {
  /** Bar width and the gap between two bars (pt). */
  bar: 14,
  gap: 6,
  /** Height per minute, until the whole column would pass maxTotal. */
  perMinute: 3,
  maxTotal: 340,
  /** Short parts still fit their name (and a 2-line detail) at the foot. */
  minBar: 44,
  /** Parts with no time at all (blocks without a duration). */
  noTime: 56,
}

/** Each part's bar height: by minutes, never under COLUMN.minBar. */
export function barHeights(minutes: number[], c = COLUMN): number[] {
  const clean = minutes.map((m) => (Number.isFinite(m) && m > 0 ? m : 0))
  const total = clean.reduce((t, m) => t + m, 0)
  if (total <= 0) return clean.map(() => c.noTime)
  const scale = Math.min(c.perMinute, c.maxTotal / total)
  return clean.map((m) => (m > 0 ? Math.max(c.minBar, Math.round(m * scale)) : c.minBar))
}

// ─── Colour ───────────────────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "")
  const full = h.length === 3 ? h.split("").map((x) => x + x).join("") : h.slice(0, 6)
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Hue (0–360) and saturation (0–1) of a hex colour. */
export function hueSat(hex: string): { h: number; s: number } {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const l = (max + min) / 2
  if (d === 0) return { h: 0, s: 0 }
  const s = d / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return { h: (h * 60 + 360) % 360, s }
}

export function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  const hex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0")
  return `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase()
}

// The canvas's tones (Home1 / Home2, 2026-12-10): same hue as the block
// type, low saturation; dark = the part they start with, light = the rest.
// On dark paper it flips: the first part light, the rest dim.
const TONE = {
  light: { first: { s: 0.22, l: 0.38 }, rest: { s: 0.18, l: 0.72 } },
  dark: { first: { s: 0.24, l: 0.74 }, rest: { s: 0.14, l: 0.32 } },
}
// Grey types (General) get the canvas's faint violet instead of no hue.
const GREY_HUE = 270

/** A part's bar colour: its block type's colour toned to a tinted grey. */
export function barTone(typeColor: string, first: boolean, darkPaper = false): string {
  const { h, s } = hueSat(typeColor)
  const grey = s < 0.08
  const tone = TONE[darkPaper ? "dark" : "light"][first ? "first" : "rest"]
  return hslToHex(grey ? GREY_HUE : h, grey ? tone.s * 0.45 : tone.s, tone.l)
}
