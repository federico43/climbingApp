// Tests for the Home's level-1 name size, the time column and the melt paths
// (utils/heroFit.ts, utils/timeColumn.ts, utils/meltShape.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/homeVisuals.test.ts

import assert from "node:assert/strict"
import { fitHero, heroLineWidth } from "@/utils/heroFit"
import { barTone, columnBars, hueOf, MIN_BAR, BAR_GAP } from "@/utils/timeColumn"
import { curtainMelt, lipMelt, sideMelt } from "@/utils/meltShape"
import { ADAPTATION_COLOR } from "@/utils/adaptations"

// ── Hero: the canvas's sizes ──
{
  // "WORKOUT 12": two lines at 59 (Home2).
  const f = fitHero("Workout 12")
  assert.deepEqual(f.lines, ["WORKOUT", "12"])
  assert.equal(f.size, 59)
  // "Starter class": two lines at 66 (Home1 drew 67).
  const s = fitHero("Starter class")
  assert.deepEqual(s.lines, ["STARTER", "CLASS"])
  assert.equal(s.size, 66)
  // One short word: one line, capped at 96.
  const rest = fitHero("Rest")
  assert.deepEqual(rest.lines, ["REST"])
  assert.equal(rest.size, 96)
  // A screen's own cap.
  assert.equal(fitHero("Jump rope", { max: 76 }).size, 76)
  // Never wider than the box.
  for (const name of ["Workout 12", "Leticia 4 easy version", "Power endurance test", "Benchmark", "Route exploration day"]) {
    const h = fitHero(name)
    for (const w of h.widths) assert.ok(w <= 345.5, `${name}: ${w}`)
    assert.ok(h.lines.length <= 3, name)
  }
  // Too long for two lines at 56: a third line before it shrinks.
  const long = fitHero("Power endurance test day")
  assert.ok(long.lines.length === 3 || long.size >= 56, JSON.stringify(long))
  assert.equal(heroLineWidth("", 60), 0)
  assert.deepEqual(fitHero("  ").lines, [""])
}

// ── Time column ──
{
  const parts = [
    { title: "Route exploration", detail: "", minutes: 66, color: ADAPTATION_COLOR.fear_management },
    { title: "Project bouldering", detail: "24 min", minutes: 24, color: ADAPTATION_COLOR.strength },
    { title: "Base 1", detail: "18 min", minutes: 18, color: ADAPTATION_COLOR.conditioning },
  ]
  const bars = columnBars(parts, 294)
  const total = bars.reduce((t, b) => t + b.height, 0) + BAR_GAP * (bars.length - 1)
  assert.ok(Math.abs(total - 294) <= 3, `total ${total}`)
  assert.ok(bars[0].height > bars[1].height && bars[1].height > bars[2].height)
  assert.equal(bars[0].now, true)
  assert.equal(bars[1].now, false)
  // A past session: every part dark.
  const done = columnBars(parts.map((p) => ({ ...p, now: true })), 294)
  assert.ok(done.every((b) => b.now))
  assert.equal(done[2].tone, barTone(ADAPTATION_COLOR.conditioning, true))
  // Tiny parts keep room for their name.
  const tiny = columnBars([
    { title: "Warm-up", detail: "", minutes: 2, color: "#4FA3E0" },
    { title: "Main", detail: "", minutes: 90, color: "#DB504A" },
  ], 200)
  assert.equal(tiny[0].height, MIN_BAR)
  assert.ok(tiny[1].height > 150)
  assert.deepEqual(columnBars([], 100), [])
  // The canvas's tones (within rounding): technique blue → #4B6476 now, #AAB9C4 later.
  const near = (a: string, b: string) => {
    const ch = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
    const [x, y] = [ch(a), ch(b)]
    return x.every((v, i) => Math.abs(v - y[i]) <= 2)
  }
  assert.ok(near(barTone(ADAPTATION_COLOR.technique, true), "#4B6476"), barTone(ADAPTATION_COLOR.technique, true))
  assert.ok(near(barTone(ADAPTATION_COLOR.technique, false), "#AAB9C4"), barTone(ADAPTATION_COLOR.technique, false))
  assert.equal(hueOf("#888888"), null)
  assert.match(barTone("#888888", true), /^#[0-9A-F]{6}$/)
}

// ── Melt paths: finite, and they reach the letters ──
{
  const ok = (p: string) => assert.ok(!/NaN|Infinity|undefined/.test(p), p)
  const c = curtainMelt({ width: 393, top: 191, left: 24, right: 369 })
  ok(c.body)
  c.rims.forEach(ok)
  c.threads.forEach(ok)
  assert.equal(c.bottom, 190)
  assert.equal(c.contacts.length, 2)
  // Close to the canvas's Home2 curtain (touch at 140, arch 272–324, last touch 362).
  assert.ok(Math.abs(c.contacts[0].x - 141) < 3)
  assert.ok(Math.abs(c.contacts[0].x + c.contacts[0].w - 272) < 4)
  // Coming up (canvas Home6: "JUMP ROPE" at 66, first line 24–235, cap top 131, band 42):
  // touches 166–234, sweeps right to x 337 first.
  const s = sideMelt({ width: 393, top: 132, left: 24, right: 235 }, 42)
  ok(s.body)
  s.rims.forEach(ok)
  s.threads.forEach(ok)
  assert.equal(s.contacts.length, 1)
  assert.ok(Math.abs(s.contacts[0].x + 2 - 167) < 3, JSON.stringify(s.contacts[0]))
  assert.ok(Math.abs(s.contacts[0].x + s.contacts[0].w - 2 - 234) < 2)
  assert.match(s.body, /C-?\d[\d.]* 41\.5 33\d/)
  // A short first line ("14"): the fall still lands on the screen.
  const short = sideMelt({ width: 393, top: 140, left: 24, right: 99 }, 44)
  ok(short.body)
  assert.ok(short.contacts[0].x >= 24 && short.contacts[0].w > 40)
  // A first line that runs to the edge: the touch stays on the screen.
  const wide = sideMelt({ width: 393, top: 140, left: 24, right: 390 }, 44)
  assert.ok(wide.contacts[0].x + wide.contacts[0].w <= 393)
  // The day card (canvas Home5b: "JUMP ROPE" at 76 from 24 to 267, cap top 41, lip 15): touches 148–266.
  const lip = lipMelt({ width: 393, top: 41.5, left: 24, right: 267 }, 15)
  ok(lip.body)
  lip.rims.forEach(ok)
  assert.ok(Math.abs(lip.contacts[0].x + 2 - 147) < 3, JSON.stringify(lip.contacts[0]))
  assert.match(lip.rims[0], /^M-30 15 C2\d\.\d 23 9\d\.\d 3 14\d\.\d 40\.5$/)
}

// No window measured yet (static web render): still a positive size.
{
  const f = fitHero("Jump rope", { maxWidth: -48, max: 66 })
  assert.ok(f.size > 0 && f.widths.every((w) => w > 0))
}

// A forced line count (a short screen name kept on one line).
{
  const free = fitHero("1 problem", { max: 66 })
  const one = fitHero("1 problem", { max: 66, lines: 1 })
  assert.equal(one.lines.length, 1)
  assert.equal(one.lines[0], "1 PROBLEM")
  assert.ok(one.size <= 66 && free.size <= 66)
  // Two lines asked for, one word: it stays one line.
  assert.equal(fitHero("Jump", { lines: 2 }).lines.length, 1)
}

console.log("homeVisuals: all tests passed")
