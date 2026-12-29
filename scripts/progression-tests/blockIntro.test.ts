// Tests for utils/blockIntro.ts (the block intro's meta line, and what each
// block's first screen says). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/blockIntro.test.ts

import assert from "node:assert/strict"
import {
  constraintScreen, exploreScreen, explorationScreen, fourByFourScreen, freeSessionRunning, freeSessionScreen, intervalsScreen, introMeta,
  loggerScreen, minutesLabel, projectScreen, shortNoteParts, splitFourByFourName, sprayScreen,
} from "@/utils/blockIntro"

// A short one-line note splits into parts.
assert.deepEqual(shortNoteParts("Nose in, mouth out"), ["Nose in", "mouth out"])
assert.deepEqual(shortNoteParts("6 rounds. Nose in · mouth out"), ["6 rounds", "Nose in", "mouth out"])
// Long or multi-line notes stay in the notes card.
assert.equal(shortNoteParts("Nose in, mouth out, six slow rounds before the first boulder of the day"), null)
assert.equal(shortNoteParts("Nose in\nmouth out"), null)
assert.equal(shortNoteParts(""), null)
assert.equal(shortNoteParts(undefined), null)

assert.equal(minutesLabel(4), "4 min")
assert.equal(minutesLabel(0), null)
assert.equal(minutesLabel(undefined), null)
assert.equal(minutesLabel(90), "1h 30 min")
assert.equal(minutesLabel(120), "2h")

assert.equal(introMeta(["4 min", null, false, "6 rounds"], "Nose in, mouth out"), "4 min · 6 rounds · Nose in · mouth out")
assert.equal(introMeta(["4 min"], "A much longer note that will not fit on the meta line at all"), "4 min")
assert.equal(introMeta([], null), "")

// ── The first screen of each block ──
{
  const free = freeSessionScreen({ blockName: "Foot swaps", description: "Swap feet.", timeLimit: 15 })
  assert.deepEqual(free, { title: "Foot swaps", facts: ["15 min"], note: "Swap feet.", startSub: "Free session · 15 min" })
  // No name, no limit.
  assert.deepEqual(freeSessionScreen({ blockName: "" }), { title: "Free session", facts: [null], note: undefined, startSub: "Free session" })
  // While it runs: the header counts a limit down; with none, a dial counts up.
  assert.deepEqual(freeSessionRunning({ blockName: "Foot swaps", timeLimit: 15 }), { title: "Foot swaps", meta: "15:00 total", notes: undefined, dial: null, next: "notes" })
  assert.equal(freeSessionRunning({ timeLimit: 0 }).dial, "Session · so far")
  assert.equal(freeSessionRunning({ recordVideo: true }).dial, "So far")
  assert.equal(freeSessionRunning({ notePrompt: "What block did you try?" }).next, "What block did you try?")
}
{
  // The coach's grade starts it; without one the athlete picks it next.
  const red = projectScreen({ blockName: "Projects", timeLimit: 25, grade: "red", restTime: 180 } as any)
  assert.deepEqual([red.facts, red.startLabel, red.startSub, red.startIcon], [["25 min", "3:00 rest", null], "Start", "Red · 25 min", "play"])
  const open = projectScreen({ timeLimit: 25, restTime: 180 } as any)
  assert.deepEqual([open.title, open.facts, open.startLabel, open.startSub], ["Project bouldering", ["25 min", "3:00 rest", "You pick the grade"], "Next", "Pick the grade"])
}
{
  assert.equal(constraintScreen({ timeLimit: 10 }).startSub, "Constraint warm-up · 10 min")
  assert.equal(constraintScreen({}).startSub, "Constraint warm-up")
  // The logger explains itself until the coach writes something.
  assert.match(loggerScreen({ description: " " }).note!, /^Log every boulder/)
  assert.deepEqual([loggerScreen({ description: "Only slabs", timeLimit: 30 }).note, loggerScreen({ timeLimit: 30 }).facts], ["Only slabs", ["30 min timer"]])
}
{
  assert.deepEqual(splitFourByFourName("Power endurance - 4x4"), { hero: "4x4", rest: "Power endurance" })
  assert.deepEqual(splitFourByFourName("Pump"), { hero: "Pump", rest: null })
  const four = fourByFourScreen({ blockName: "Pump", sets: 3, bouldersPerSet: 5, restTime: 240 })
  assert.deepEqual([four.title, four.facts, four.startSub], ["Pump", ["3 sets of 5"], "4 min rest between sets"])
  assert.equal(fourByFourScreen({ blockName: "4×4", restTime: 45 }).startSub, "45 s rest between sets")
}
{
  const one = intervalsScreen({ blockName: "1 on 1 off", kind: "power_endurance", series: 6, workTime: 60, restTime: 45, description: "Keep to one colour" })
  assert.deepEqual(one.shape, [{ value: "6", label: "Rounds" }, { value: "1:00", label: "On the wall" }, { value: "45s", label: "Rest" }])
  assert.deepEqual([one.facts, one.startSub], [["About 10 min"], "Intervals · about 10 min"])
  assert.match(one.note!, /^Power endurance intervals: 6 rounds of 1 min on the wall, 45 s rest.*\nKeep to one colour$/s)
}
{
  const route = explorationScreen({ warmupTime: 5, breathingTime: 2, timeLimit: 25, projectTime: 30 } as any, "blue")
  assert.deepEqual(route.parts.map((p) => p.detail), ["Easy routes · 5 min", "2 min", "New routes · 25 min", "30 min"])
  assert.equal(route.startSub, "Route exploration · 1h 2 min")
  // {colour} is the athlete's flash colour, by its name.
  assert.match(exploreScreen({ description: "Try every *{colour}*." }, "blue").note!, /\*Blue\*/)
  assert.match(exploreScreen({ description: "" }, "blue").note!, /flash level: \*Blue\*/)
}
{
  // A spray-wall block says what it does itself; Power boulders hides the coach's notes.
  const power = sprayScreen({ type: "free_session", blockName: "Power boulders", description: "Notes" })
  assert.deepEqual([power.facts, power.note, power.startLabel, power.startSub], [["Power sequences", null, "15 min", "2 min rest"], null, "Choose sequence", "Spray wall · 15 min"])
  assert.match(power.steps[0], /^\*Goal\.\* /)
  const base = sprayScreen({ type: "sequence", blockName: "Base 1", description: "Quiet feet", targetAttempts: 4, restTime: 90 })
  assert.deepEqual([base.facts, base.note, base.startSub], [["Base sequences", "4 attempts", null, "1:30 rest"], "Quiet feet", "Spray wall"])
}

console.log("blockIntro: all tests passed")
