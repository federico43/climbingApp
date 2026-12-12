// The level-1 name on Home (the workout or class name, "REST", "14 POINTS"):
// Archivo Black, capitals, as big as fits the width in at most two lines
// (docs/design-system.md §3, the canvas's "Sizes on one screen" board:
// 56 to 96, never smaller than 56 — a name too long for that wraps to a
// third line before it shrinks). Widths come from the font's advance widths,
// so the size is known before layout and the melt can be drawn to it.
// Pure: no React Native imports. Tested in scripts/progression-tests/homeVisuals.test.ts.

// Archivo Black (assets/fonts/Archivo-Black.ttf) advance widths, in em.
const ADV: Record<string, number> = {
  " ": 0.18, "!": 0.333, "\"": 0.497, "#": 0.66, "$": 0.611, "%": 1, "&": 0.889, "'": 0.278, "(": 0.389, ")": 0.389,
  "*": 0.407, "+": 0.66, ",": 0.333, "-": 0.333, ".": 0.333, "/": 0.306, ":": 0.333, ";": 0.333, "?": 0.611, "@": 1.01,
  "0": 0.667, "1": 0.667, "2": 0.667, "3": 0.667, "4": 0.667, "5": 0.667, "6": 0.667, "7": 0.667, "8": 0.667, "9": 0.667,
  A: 0.778, B: 0.778, C: 0.778, D: 0.778, E: 0.722, F: 0.667, G: 0.833, H: 0.833, I: 0.369, J: 0.667, K: 0.833, L: 0.667,
  M: 0.972, N: 0.833, O: 0.833, P: 0.722, Q: 0.833, R: 0.778, S: 0.722, T: 0.722, U: 0.833, V: 0.778, W: 1, X: 0.778,
  Y: 0.778, Z: 0.722, "Á": 0.778, "É": 0.722, "Í": 0.369, "Ó": 0.833, "Ú": 0.833, "Ñ": 0.833, "Ü": 0.833, "·": 0.333,
}
const FALLBACK = 0.8

// Cap height of Archivo Black, in em (OS/2 sCapHeight 686 / 1000).
export const HERO_CAP = 0.686

export const HERO_MIN = 56
export const HERO_MAX = 96
export const HERO_LINE = 0.9 // line height, in em

export function heroLineWidth(line: string, size: number): number {
  let w = 0
  for (const ch of line) w += ADV[ch] ?? FALLBACK
  return w * size
}

export interface HeroFit {
  lines: string[]
  size: number
  lineHeight: number
  widths: number[] // each line's width at `size`
}

// Every way to cut `words` into `n` lines, in order.
function splits(words: string[], n: number): string[][] {
  if (n === 1) return [[words.join(" ")]]
  const out: string[][] = []
  for (let i = 1; i <= words.length - n + 1; i++) {
    for (const rest of splits(words.slice(i), n - 1)) out.push([words.slice(0, i).join(" "), ...rest])
  }
  return out
}

export function fitHero(
  text: string,
  { maxWidth = 345, min = HERO_MIN, max = HERO_MAX, lines: force }: {
    maxWidth?: number; min?: number; max?: number
    // Exactly this many lines (when there are enough words): a short screen
    // name that should stay on one line ("1 PROBLEM"), or a 4x4 kept small.
    lines?: number
  } = {},
): HeroFit {
  const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean)
  // No room measured yet (a static web render has no window): fit a phone's width.
  if (!(maxWidth > 0)) maxWidth = 345
  if (!words.length) return { lines: [""], size: min, lineHeight: Math.round(min * HERO_LINE), widths: [0] }
  // The biggest size each cut allows; one or two lines, a third only when
  // two can't reach the minimum.
  const best = (n: number) => {
    let pick: { lines: string[]; size: number } | null = null
    for (const lines of splits(words, n)) {
      const widest = Math.max(...lines.map((l) => heroLineWidth(l, 1)))
      const size = Math.min(max, maxWidth / widest)
      if (!pick || size > pick.size + 0.01) pick = { lines, size }
    }
    return pick
  }
  let pick = best(1)!
  if (force && force > 1 && words.length >= force) {
    pick = best(force)!
  } else if (!force) {
    const two = words.length >= 2 ? best(2) : null
    if (two && two.size > pick.size + 0.01) pick = two
    if (pick.size < min && words.length >= 3) {
      const three = best(3)
      if (three && three.size > pick.size + 0.01) pick = three
    }
  }
  // Below the minimum only when nothing else fits (one very long word):
  // shrink rather than run off the screen.
  const size = Math.floor(Math.min(max, pick.size))
  return {
    lines: pick.lines,
    size,
    lineHeight: Math.round(size * HERO_LINE),
    widths: pick.lines.map((l) => heroLineWidth(l, size)),
  }
}
