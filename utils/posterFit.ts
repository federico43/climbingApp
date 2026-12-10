// How big a poster headline can be and still fit in a few lines (the workout
// name on Home, Federico 2026-12-10: as big as fits, no "…"). Text can't be
// measured before it's drawn, so this uses the poster cut's own letter
// widths (Archivo ExtraCondensed Black, assets/fonts, read with fontTools
// 2026-12-10) and wraps words the way the text view does. Pure.

// Advance widths in em. Anything else counts as ADV_OTHER.
const ADV: Record<string, number> = {
  A: 0.53, B: 0.498, C: 0.513, D: 0.509, E: 0.462, F: 0.402, G: 0.543, H: 0.513, I: 0.263,
  J: 0.453, K: 0.51, L: 0.432, M: 0.705, N: 0.518, O: 0.554, P: 0.485, Q: 0.554, R: 0.509,
  S: 0.469, T: 0.475, U: 0.503, V: 0.49, W: 0.729, X: 0.5, Y: 0.481, Z: 0.475,
  "0": 0.444, "1": 0.371, "2": 0.427, "3": 0.44, "4": 0.435, "5": 0.437, "6": 0.445,
  "7": 0.396, "8": 0.432, "9": 0.445,
  " ": 0.11, "·": 0.21, "-": 0.24, "–": 0.31, "—": 0.62, ".": 0.222, ",": 0.222, "'": 0.213,
  "&": 0.566, "/": 0.278, "+": 0.528, "(": 0.389, ")": 0.389, ":": 0.222, "#": 0.499,
  "×": 0.528, "!": 0.266, "?": 0.424,
}
const ADV_OTHER = 0.55
// type.poster's letter-spacing: -0.02em on every letter.
const TRACK = -0.02

/** Width of one line of poster text, in em (multiply by the font size). */
export function posterWidthEm(text: string): number {
  let w = 0
  for (const ch of text.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "")) {
    w += (ADV[ch] ?? ADV_OTHER) + TRACK
  }
  return w
}

/** The lines the text breaks into at this size, or null if one word alone is too wide. */
export function wrapPoster(text: string, size: number, room: number): string[] | null {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ""
  for (const word of words) {
    if (posterWidthEm(word) * size > room) return null
    const next = line ? `${line} ${word}` : word
    if (!line || posterWidthEm(next) * size <= room) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

/** The biggest size (between min and max) at which the text fits in `lines` lines. */
export function fitPosterSize(text: string, room: number, opts: { min?: number; max?: number; lines?: number } = {}): number {
  const { min = 40, max = 96, lines = 2 } = opts
  for (let size = max; size > min; size--) {
    const wrapped = wrapPoster(text, size, room)
    if (wrapped && wrapped.length <= lines) return size
  }
  return min
}
