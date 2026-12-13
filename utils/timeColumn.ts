// The session as one column split by time (Federico's favourite, canvas
// boards Home1/Home2/Home5b): one bar per part, its height by minutes, the
// part's name at the foot of its bar and its detail on the right edge. The
// bars take the part's block-type colour (utils/adaptations.ts) toned to a
// tinted grey: the first part (what comes now) dark, the rest light.
// Pure: no React Native imports. Tested in scripts/progression-tests/homeVisuals.test.ts.

export interface ColumnPart {
  title: string
  detail: string
  minutes: number
  color: string // the block type's own colour (ADAPTATION_COLOR)
  // Dark like "now" whatever its place: a past session's parts are all done
  // (restyle canvas, board "A past session"). Unset: only the first is.
  now?: boolean
}

export interface ColumnBar extends ColumnPart {
  height: number
  tone: string // the bar's colour
  now: boolean
}

// A bar is never shorter than its name's line.
export const MIN_BAR = 26
export const BAR_GAP = 6

export function columnBars(parts: ColumnPart[], height: number, dark = false): ColumnBar[] {
  if (!parts.length) return []
  const gaps = BAR_GAP * (parts.length - 1)
  const room = Math.max(parts.length * MIN_BAR, height - gaps)
  const total = parts.reduce((t, p) => t + Math.max(1, p.minutes), 0)
  // Parts too small for their name get the minimum; the rest share what's left by minutes.
  let small = new Set<number>()
  for (;;) {
    const bigMinutes = parts.reduce((t, p, i) => t + (small.has(i) ? 0 : Math.max(1, p.minutes)), 0)
    const bigRoom = room - small.size * MIN_BAR
    const more = parts.findIndex((p, i) => !small.has(i) && (Math.max(1, p.minutes) / bigMinutes) * bigRoom < MIN_BAR)
    if (more < 0 || small.size === parts.length - 1) break
    small = new Set([...small, more])
  }
  const bigMinutes = parts.reduce((t, p, i) => t + (small.has(i) ? 0 : Math.max(1, p.minutes)), 0) || total
  const bigRoom = room - small.size * MIN_BAR
  return parts.map((p, i) => ({
    ...p,
    now: p.now ?? i === 0,
    tone: barTone(p.color, p.now ?? i === 0, dark),
    height: small.has(i) ? MIN_BAR : Math.max(MIN_BAR, Math.round((Math.max(1, p.minutes) / bigMinutes) * bigRoom)),
  }))
}

// ─── Colour ────────────────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function hueOf(hex: string): number | null {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const [r, g, b] = rgb.map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d === 0) return null // grey: no hue
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  return h < 0 ? h + 360 : h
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

// The canvas's tones: the block colour's hue at low saturation, dark for
// what comes now (S .22 L .38), light for later (S .18 L .72). A grey block
// (no hue) stays a neutral purple-grey. On the dark paper it flips: what
// comes now is the light one.
export function barTone(color: string, now: boolean, dark = false): string {
  const h = hueOf(color) ?? 270
  const grey = hueOf(color) == null
  const s = grey ? 0.08 : now ? 0.22 : 0.18
  if (dark) return hslToHex(h, s + 0.06, now ? 0.66 : 0.3)
  return hslToHex(h, s, now ? 0.38 : 0.72)
}
