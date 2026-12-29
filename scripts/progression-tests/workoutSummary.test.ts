// Tests for workout summaries by phase (utils/workoutSummary.ts —
// docs/redesign.md phase 5). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/workoutSummary.test.ts

import assert from "node:assert/strict"
import { buildDurationHistory, estimateBlockSeconds, summarizeBlocks, summarizeSpec } from "@/utils/workoutSummary"

const empty = new Map<string, number[]>()

// ── estimates from settings ──
// Project bouldering is time-capped (v2): its time limit, 20 min for a v1 block without one.
assert.equal(estimateBlockSeconds({ type: "project_bouldering", targetAttempts: 5, restTime: 240 }, empty), 20 * 60)
assert.equal(estimateBlockSeconds({ type: "project_bouldering", grade: "red", timeLimit: 30, restTime: 240 }, empty), 30 * 60)
assert.equal(estimateBlockSeconds({ type: "four_by_four", sets: 4, bouldersPerSet: 4, restTime: 240 }, empty), 4 * (240 + 240))
assert.equal(estimateBlockSeconds({ type: "intervals", series: 4, workTime: 60, restTime: 60 }, empty), 480)
assert.equal(estimateBlockSeconds({ type: "free_session", timeLimit: 25 }, empty), 1500)
assert.equal(estimateBlockSeconds({ type: "exploration_session" }, empty), 1200) // no limit → 20 min
// The spray-wall blocks on a clock run 15 min unless the coach sets another; the ones by attempts are estimated.
assert.equal(estimateBlockSeconds({ type: "free_session", blockName: "Power boulders" }, empty), 900)
assert.equal(estimateBlockSeconds({ type: "free_session", blockName: "Power boulders", timeLimit: 30 }, empty), 1800)
assert.equal(estimateBlockSeconds({ type: "sequence", blockName: "Max bouldering", targetAttempts: 5, restTime: 120 }, empty), 900)
assert.equal(estimateBlockSeconds({ type: "sequence", blockName: "Base 1", targetAttempts: 5, restTime: 120 }, empty), 900)
// A time limit ends the block, whatever its sets and rests add up to
assert.equal(estimateBlockSeconds({ type: "four_by_four", sets: 4, bouldersPerSet: 4, restTime: 240, timeLimit: 25 }, empty), 1500)
assert.equal(estimateBlockSeconds({ type: "sequence", targetAttempts: 5, restTime: 120, timeLimit: 10 }, empty), 600)
assert.equal(estimateBlockSeconds({ type: "constraint_warmup", targetAttempts: 1, timeLimit: 10 }, empty), 600)
assert.equal(estimateBlockSeconds({ type: "constraint_warmup", targetAttempts: 1, timeLimit: 0 }, empty), 120)
assert.equal(estimateBlockSeconds({ type: "sequence", targetAttempts: 5, restTime: 0 }, empty), 300) // no rest is no rest
// Route exploration: the warm-up and breathing count too
assert.equal(estimateBlockSeconds({ type: "route_exploration", timeLimit: 25, projectTime: 25, warmupTime: 5, breathingTime: 2 }, empty), 57 * 60)

// ── history wins: median by name; by type only for S&C / constraints ──
const history = buildDurationHistory([
  { protocol: JSON.stringify([{ type: "project_bouldering", blockName: "Project Bouldering" }, { type: "strength_conditioning", blockName: "S&C 1" }]),
    blockDurations: JSON.stringify({ 0: 2000, 1: 900 }) },
  { protocol: JSON.stringify([{ type: "project_bouldering", blockName: "project bouldering " }, { type: "strength_conditioning", blockName: "S&C 1" }]),
    blockDurations: JSON.stringify({ 0: 2400, 1: 30 }) }, // 30 s = skipped → ignored
  { protocol: JSON.stringify([{ type: "project_bouldering", blockName: "Other" }]), blockDurations: JSON.stringify({ 0: 600 }) },
])
assert.equal(estimateBlockSeconds({ type: "project_bouldering", blockName: "Project Bouldering" }, history), 2200)
assert.equal(estimateBlockSeconds({ type: "strength_conditioning", blockName: "Mobility", rounds: 3, exercises: [] }, history), 900)
// A different project block isn't timed from other project blocks
assert.equal(estimateBlockSeconds({ type: "project_bouldering", blockName: "New one", timeLimit: 15, restTime: 60 }, history), 900)

// ── phases ──
const sc = (name: string, n: number) => ({ type: "strength_conditioning", blockName: name, rounds: 3, restBetweenRounds: 60,
  exercises: Array.from({ length: n }, () => ({ focus: "max_force" })) })
const s = summarizeBlocks([
  sc("S&C 1", 3), sc("S&C 2", 3),
  { type: "constraint_warmup", blockName: "Silent feet", targetAttempts: 3 },
  { type: "constraint_warmup", blockName: "Sloth", targetAttempts: 2, adaptation: "strength" },
  { type: "project_bouldering", blockName: "Project Bouldering", grade: "yellow", timeLimit: 20, restTime: 240 },
  { type: "project_bouldering", blockName: "Project Bouldering", grade: "yellow", timeLimit: 20, restTime: 240 },
], empty)
assert.deepEqual(s.phases.map((p) => p.key), ["sc", "warmup", "main"])
assert.equal(s.phases[0].title, "Max force")
assert.equal(s.phases[0].detail, "6 exercises · 3 rounds")
assert.equal(s.phases[1].title, "2 constraints")
assert.equal(s.phases[1].detail, "Silent feet · Sloth")
assert.equal(s.phases[2].title, "Project Bouldering ×2")
assert.equal(s.phases[2].detail, "Yellow · 20 min each")
assert.equal(s.phases[2].adaptation, "strength")
assert.equal(s.minutes, s.phases.reduce((t, p) => t + p.minutes, 0))
assert.ok(s.phases.every((p) => p.minutes % 5 === 0 && p.minutes >= 5))

// Density test + untagged 1 on 1 off warm-up
const t = summarizeBlocks([
  { type: "exploration_session", blockName: "Density test", timeLimit: 20 },
  { type: "intervals", blockName: "1 on 1 off", kind: "warmup", series: 4, workTime: 60, restTime: 60 },
], empty)
assert.deepEqual(t.phases.map((p) => [p.key, p.adaptation]), [["test", "test"], ["warmup", "general"]])

// ── upcoming, from the rotation ──
const library: any[] = [
  { $id: "1", $createdAt: "", name: "Power boulders", type: "free_session", data: JSON.stringify({ timeLimit: 25 }) },
  { $id: "2", $createdAt: "", name: "1 on 1 off", type: "intervals", data: JSON.stringify({ series: 4, workTime: 60, restTime: 60 }) },
  { $id: "3", $createdAt: "", name: "Coordination boulders", type: "free_session", data: JSON.stringify({ timeLimit: 20 }) },
]
// Today's way (the as-before options): main block alternating, S&C at the start.
const spec: any = { index: 3, mainType: "power", mainBlocks: "alternate", mainBlock: { name: "Power boulders", type: "free_session" },
  warmup: "one_on_one_off", constraints: "technique", drill: null, fallPractice: false, scPosition: "start",
  scFocus: "explosiveness", exerciseSlot: 0, withTest: false }
const u = summarizeSpec(spec, { hasMobility: true, scPatterns: [1, 2, 3, 4] }, library, empty)
assert.deepEqual(u.phases.map((p) => p.key), ["sc", "warmup", "main"])
assert.equal(u.phases[0].title, "Explosiveness")
assert.equal(u.phases[0].detail, "4 exercises + mobility · 3 rounds")
assert.equal(u.phases[1].title, "1 on 1 off")
// Power days: 2 Power boulders + 2 Coordination boulders
assert.equal(u.phases[2].title, "Power boulders ×2 · Coordination boulders ×2")
assert.equal(u.phases[2].detail, "4 blocks")
// 15 min each in the plan (coach 2026-11-12), whatever the library says
assert.equal(u.phases[2].minutes, 60)
assert.equal(u.phases[2].adaptation, "power")

// Constraint warm-up: its list; no S&C when the plan has none
const c = summarizeSpec({ ...spec, warmup: "constraints", scFocus: null }, { hasMobility: false, scPatterns: [] }, library, empty)
assert.deepEqual(c.phases.map((p) => [p.key, p.adaptation, p.title]), [["warmup", "technique", "3 constraints"], ["main", "power", "Power boulders ×2 · Coordination boulders ×2"]])
assert.equal(c.phases[0].detail, "Technique list")

// One pattern: its 2 exercises by sets; mobility only: just mobility
const one = summarizeSpec(spec, { hasMobility: false, scPatterns: [{ exerciseIds: ["a", "b"] }] }, library, empty)
assert.equal(one.phases[0].detail, "2 exercises by sets · 3 rounds")
const mob = summarizeSpec(spec, { hasMobility: true, scPatterns: [] }, library, empty)
assert.equal(mob.phases[0].title, "Mobility")
assert.equal(mob.phases[0].detail, "4 mobility exercises · 3 rounds")

// Conditioning plan: S&C only, no warm-up or main block
const cond = summarizeSpec({ ...spec, mainBlock: null, warmup: "none", scFocus: "max_force" }, { hasMobility: false, scPatterns: [1, 2] }, library, empty)
assert.deepEqual(cond.phases.map((p) => [p.key, p.title]), [["sc", "Max force"]])

// The new default (plan redesign 2026-12-10): Fixed order, every block
// once, S&C after the first block; the drill and Fall practice come before.
const fixed = summarizeSpec({ ...spec, mainBlocks: "fixed", scPosition: "after_first", warmup: "drill", drill: "feet_use", fallPractice: true },
  { hasMobility: false, scPatterns: [1, 2] }, library, empty)
assert.deepEqual(fixed.phases.map((p) => [p.key, p.title]), [
  ["warmup", "Feet use"], ["warmup", "Fall practice"], ["main", "Power boulders"], ["sc", "Explosiveness"],
  ["main", "Coordination boulders · Project Bouldering"],
])
assert.equal(fixed.phases[0].minutes, 15)
assert.equal(fixed.phases[2].minutes, 15) // capped at 15 whatever the library says
// The exploration day: the exploration first, and it takes the Project bouldering's place
const explo = summarizeSpec({ ...spec, mainBlocks: "fixed", scPosition: "after_first", warmup: "exploration", fallPractice: false },
  { hasMobility: false, scPatterns: [1, 2] }, library, empty)
assert.deepEqual(explo.phases.map((p) => [p.key, p.title]), [
  ["warmup", "Route exploration"], ["main", "Power boulders"], ["sc", "Explosiveness"], ["main", "Coordination boulders"],
])

// A built workout: the drill and Fall practice each their own line, not "constraints"
const built = summarizeBlocks([
  { type: "free_session", blockName: "Feet use", planBlock: "feet_use", timeLimit: 15, adaptation: "technique" },
  { type: "free_session", blockName: "Fall practice", planBlock: "fall_practice", timeLimit: 15, adaptation: "fear_management" },
  { type: "project_bouldering", blockName: "Project Bouldering", timeLimit: 20 },
], empty)
assert.deepEqual(built.phases.map((p) => [p.key, p.title, p.detail]), [
  ["warmup", "Feet use", "15 min"], ["warmup", "Fall practice", "15 min"], ["main", "Project Bouldering", "20 min"],
])

console.log("workoutSummary: all tests passed")
