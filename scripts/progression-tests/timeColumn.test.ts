// Tests for Home's time column (utils/timeColumn.ts) and the poster fit
// (utils/posterFit.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/timeColumn.test.ts

import assert from "node:assert/strict"
import { ADAPTATION_COLOR } from "@/utils/adaptations"
import { barHeights, barTone, COLUMN, hslToHex, hueSat } from "@/utils/timeColumn"
import { fitPosterSize, posterWidthEm, wrapPoster } from "@/utils/posterFit"

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
// Within a couple of steps per channel of the canvas's hand-picked hex.
function near(actual: string, expected: string, tol = 3) {
  const a = rgb(actual)
  const e = rgb(expected)
  assert.ok(a.every((v, i) => Math.abs(v - e[i]) <= tol), `${actual} ≉ ${expected}`)
}

// ─── Tones: the canvas boards Home1 / Home2 ─────────────────────────────────
near(barTone(ADAPTATION_COLOR.fear_management, true), "#4B5E76")  // Route exploration, first
near(barTone(ADAPTATION_COLOR.strength, false), "#C4ABAA")        // Project bouldering
near(barTone(ADAPTATION_COLOR.conditioning, false), "#B4AAC4")    // Base 1 (S&C)
near(barTone(ADAPTATION_COLOR.technique, true), "#4B6476")        // Warm-up, first
near(barTone(ADAPTATION_COLOR.technique, false), "#AAB9C4")       // Footwork drills

// Grey (General) gets a faint violet, not a flat grey.
{
  const [r, g, b] = rgb(barTone(ADAPTATION_COLOR.general, false))
  assert.ok(b > g && r > g, "general is violet-tinted")
}

// Dark paper flips it: the first part is the light one.
{
  const first = rgb(barTone(ADAPTATION_COLOR.technique, true, true))
  const rest = rgb(barTone(ADAPTATION_COLOR.technique, false, true))
  assert.ok(first[0] + first[1] + first[2] > rest[0] + rest[1] + rest[2])
}

// HSL round trip.
{
  const { h, s } = hueSat("#4FA3E0")
  assert.ok(Math.abs(h - 205) < 1 && s > 0.6)
  assert.equal(hslToHex(0, 0, 1), "#FFFFFF")
  assert.equal(hslToHex(0, 0, 0), "#000000")
}

// ─── Heights ────────────────────────────────────────────────────────────────
assert.deepEqual(barHeights([20, 50]), [60, 150])                 // 3 pt a minute
assert.deepEqual(barHeights([66, 24, 18]), [198, 72, 54])
// A long workout is squeezed to fit maxTotal, keeping the proportions.
{
  const h = barHeights([100, 100])
  assert.equal(h[0], h[1])
  assert.ok(h[0] + h[1] <= COLUMN.maxTotal)
}
// Short parts keep room for their name.
assert.deepEqual(barHeights([5, 60]), [COLUMN.minBar, 180])
// No times at all: equal bars.
assert.deepEqual(barHeights([0, 0]), [COLUMN.noTime, COLUMN.noTime])
assert.deepEqual(barHeights([NaN, 10]), [COLUMN.minBar, COLUMN.minBar])
assert.deepEqual(barHeights([]), [])

// ─── Poster fit ─────────────────────────────────────────────────────────────
const ROOM = 353 // a 393pt phone: 16pt gutters and room for the colour edges

// One word: as big as its own width allows.
{
  const size = fitPosterSize("Benchmark", ROOM)
  assert.ok(size >= 70 && size <= 80, `Benchmark at ${size}`)
  assert.deepEqual(wrapPoster("Benchmark", size, ROOM), ["Benchmark"])
}

// A plan workout's name fits in 2 lines at a size well over the old card's 40.
{
  const name = "Workout 2 · Power endurance"
  const size = fitPosterSize(name, ROOM)
  const lines = wrapPoster(name, size, ROOM)
  assert.ok(lines && lines.length <= 2, `${name}: ${lines}`)
  assert.ok(size > 40, `${name} at ${size}`)
  // One point bigger no longer fits in 2 lines.
  const bigger = wrapPoster(name, size + 1, ROOM)
  assert.ok(!bigger || bigger.length > 2)
}

// Never above max, never under min (a single huge word just takes the min).
assert.equal(fitPosterSize("Go", ROOM), 96)
assert.equal(fitPosterSize("Supercalifragilisticexpialidocious", ROOM, { min: 44 }), 44)
// A word wider than the room can't wrap.
assert.equal(wrapPoster("Supercalifragilisticexpialidocious", 96, ROOM), null)
// Accents count like their letters.
assert.equal(posterWidthEm("Sesión"), posterWidthEm("Sesion"))

console.log("timeColumn: all tests passed")
