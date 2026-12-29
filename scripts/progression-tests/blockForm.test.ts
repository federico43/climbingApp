// Tests for the "New block" form's rules (utils/blockForm.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/blockForm.test.ts

import assert from "node:assert/strict"
import {
  extrasOf, finishedBlock, forYouColumn, hasChanges, minutesAreExact, momentOf, momentsOf, numberText, pickBoulder,
  plansUse, sameName, stepAtCaret, stepBy, typedNumber, typedUnit, whoFor, wideLayout, withArticle, type FormExtras,
} from "@/utils/blockForm"

function block(b: any): any { return { id: "x", blockName: "", description: "", ...b } }
const EXTRAS: FormExtras = { ask: false, ownColours: false, plans: null }

// ── who the texts talk about ──
{
  const f = whoFor("Sam Rivers")
  assert.deepEqual([f.name, f.Name, f.poss, f.does("taps", "tap")], ["Sam", "Sam", "Sam’s", "taps"])
  const none = whoFor(null)
  assert.deepEqual([none.name, none.Name, none.poss], ["the athlete", "The athlete", "the athlete’s"])
  const me = whoFor("Sam", true)
  assert.deepEqual([me.name, me.Name, me.poss, me.they, me.does("taps", "tap")], ["you", "You", "your", "you", "tap"])
}

// ── − and + land on multiples of the step and stop at the ends ──
{
  const minutes = { min: 1, max: 180, step: 5, unit: "min" } as const
  assert.equal(stepBy(minutes, 20, 1), 25)
  assert.equal(stepBy(minutes, 23, 1), 25)
  assert.equal(stepBy(minutes, 23, -1), 20)
  assert.equal(stepBy(minutes, 5, -1), 1)
  assert.equal(stepBy(minutes, 1, 1), 5)
  assert.equal(stepBy(minutes, 180, 1), 180)
}

// ── how a number reads ──
assert.deepEqual(numberText(20, "min"), { num: "20", unit: "min" })
assert.deepEqual(numberText(4), { num: "4", unit: "" })
assert.deepEqual(numberText(0, "s"), { num: "None", unit: "" })
assert.deepEqual(numberText(45, "s"), { num: "45", unit: "s" })
assert.deepEqual(numberText(90, "s"), { num: "1:30", unit: "min" })
assert.deepEqual(numberText(120, "s"), { num: "2", unit: "min" })

// ── typing a number ──
{
  const rest = { min: 0, max: 600, step: 30, unit: "s" } as const
  assert.equal(typedUnit(rest, 120), "min")
  assert.equal(typedUnit(rest, 30), "s")
  assert.equal(typedNumber("3", rest, 120), 180)
  assert.equal(typedNumber("1,5", rest, 120), 90)
  assert.equal(typedNumber("1:30", rest, 120), 90)
  assert.equal(typedNumber("45", rest, 30), 45)
  assert.equal(typedNumber("90 s", rest, 120), 90)
  assert.equal(typedNumber("2 min", rest, 30), 120)
  assert.equal(typedNumber("45", rest, 120), 45) // 45 min isn't a rest: seconds
  assert.equal(typedNumber("90", rest, 120), 90)
  assert.equal(typedNumber("10", rest, 120), 600)
  assert.equal(typedNumber("999", rest, 120), 600) // stops at the most it can be
  // What's beside the number while it's typed.
  assert.equal(typedUnit(rest, 120, "4"), "min")
  assert.equal(typedUnit(rest, 120, "45"), "s")
  assert.equal(typedUnit(rest, 30, "1:30"), "min")
  assert.equal(typedUnit(rest, 120, "90 s"), "s")
  assert.equal(typedNumber("", rest, 120), null)
  assert.equal(typedNumber("abc", rest, 120), null)
  const wall = { min: 5, max: 600, step: 5, unit: "s" } as const
  assert.equal(typedNumber("40", wall, 30), 40)
  assert.equal(typedNumber("2", wall, 60), 120)
  const min = { min: 5, max: 90, step: 5, unit: "min" } as const
  assert.equal(typedNumber("23", min, 20), 23)
  assert.equal(typedNumber("0", min, 20), 5)
  assert.equal(typedNumber("12.4", min, 20), 12)
}

// ── the phone's screens ──
assert.deepEqual(momentsOf({ type: "free_session", blockName: "Foot swaps" }).map((m) => m.key), ["before", "during", "end"])
assert.deepEqual(momentsOf({ type: "intervals" }), [])
// A spray-wall block runs in its own way: only its first screen.
assert.deepEqual(momentsOf({ type: "free_session", blockName: "Power boulders" }), [])
assert.equal(momentOf("free_session", { recordVideo: true }, "before"), "during")
assert.equal(momentOf("free_session", { notePrompt: "What?" }, "before"), "end")
assert.equal(momentOf("free_session", { description: "x" }, "end"), "before")
assert.equal(momentOf("free_session", { timeLimit: 20 }, "during"), null)
assert.equal(momentOf("route_exploration", { description: "x" }, "before"), "explore")
assert.equal(momentOf("route_exploration", { warmupTime: 10 }, "explore"), "before")
assert.equal(momentOf("route_exploration", { timeLimit: 10 }, "explore"), null)
assert.equal(momentOf("sequence", { description: "x" }, "before"), null)

// ── the step the caret is in ──
{
  const lines = "2 traverses.\n\n- Swap feet.\nToo hard?"
  assert.equal(stepAtCaret(lines, 0), 0)
  assert.equal(stepAtCaret(lines, lines.indexOf("Swap") + 2), 1)
  assert.equal(stepAtCaret(lines, lines.length), 2)
  const one = "Warm up. Then try hard. Rest."
  assert.equal(stepAtCaret(one, 3), 0)
  assert.equal(stepAtCaret(one, one.indexOf("Then") + 1), 1)
  assert.equal(stepAtCaret(one, one.length), 2)
  assert.equal(stepAtCaret("", 0), 0)
}

// ── what gets saved ──
{
  const free = block({ type: "free_session", blockName: "  Foot swaps ", notePrompt: "What did you try?", noteExample: " " })
  assert.deepEqual(extrasOf(free), { ...EXTRAS, ask: true })
  const on = finishedBlock(free, { ...EXTRAS, ask: true }) as any
  assert.equal(on.blockName, "Foot swaps")
  assert.equal(on.notePrompt, "What did you try?")
  assert.equal(on.noteExample, undefined)
  const off = finishedBlock(free, EXTRAS) as any
  assert.equal(off.notePrompt, undefined)

  // No sequence chosen: the athlete picks one there
  const seq = finishedBlock(block({ type: "sequence", routeId: "", routeHolds: "[]", startingVariation: "hard" }), EXTRAS) as any
  assert.equal(seq.athleteChoosesRoute, true)
  assert.equal(seq.startingVariation, undefined)
  const chosen = finishedBlock(block({ type: "sequence", routeId: "r1", startingVariation: "hard", athleteChoosesRoute: true }), EXTRAS) as any
  assert.deepEqual([chosen.athleteChoosesRoute, chosen.startingVariation], [false, "hard"])

  // 4×4: one colour per boulder, none when it's automatic
  const colours = pickBoulder(pickBoulder(undefined, 0, "blue"), 1, "green")
  assert.equal(colours.length, 8)
  const four = block({ type: "four_by_four", sets: 4, bouldersPerSet: 3, boulderGrades: colours })
  assert.deepEqual((finishedBlock(four, { ...EXTRAS, ownColours: true }) as any).boulderGrades, ["blue", "green", "blue"])
  assert.equal((finishedBlock(four, EXTRAS) as any).boulderGrades, undefined)
  assert.deepEqual(extrasOf(block({ type: "four_by_four", bouldersPerSet: 4 })), EXTRAS)

  // Log a session keeps only what was written
  const log = finishedBlock(block({ type: "sequence", blockName: "Base 1", description: " 5 goes ", timeLimit: 40 }), EXTRAS, "log") as any
  assert.deepEqual([log.description, log.timeLimit, log.athleteChoosesRoute], ["5 goes", 40, undefined])
}

// ── constraint warm-ups: what plans do with them ──
{
  // Its name is in the coach's table: on by itself, off only when it's turned off
  const known = block({ type: "constraint_warmup", blockName: "Silent Feet" })
  assert.deepEqual(plansUse(known, EXTRAS), { on: true, days: ["technique"], range: "below_flash" })
  assert.equal((finishedBlock(known, EXTRAS) as any).rotation, undefined)
  assert.deepEqual((finishedBlock(known, { ...EXTRAS, plans: false }) as any).rotation, { pillars: [], colours: "below_flash" })
  // A new name: off until it's turned on
  const mine = block({ type: "constraint_warmup", blockName: "Eyes closed" })
  assert.equal(plansUse(mine, EXTRAS).on, false)
  const on = { ...mine, rotation: { pillars: ["power"], colours: "any" } }
  assert.deepEqual((finishedBlock(on, { ...EXTRAS, plans: true }) as any).rotation, { pillars: ["power"], colours: "any" })
  // On and off again, or on with no day left: not in the plans
  assert.equal((finishedBlock(on, { ...EXTRAS, plans: false }) as any).rotation, undefined)
  const noDay = { ...mine, rotation: { pillars: [], colours: "any" } }
  assert.deepEqual(plansUse(noDay, { ...EXTRAS, plans: true }), { on: true, days: [], range: "any" })
  assert.equal((finishedBlock(noDay, { ...EXTRAS, plans: true }) as any).rotation, undefined)
}
assert.deepEqual([withArticle("red boulder"), withArticle("orange boulder")], ["a red boulder", "an orange boulder"])

// ── leaving asks only when something would be lost ──
{
  const base = block({ type: "free_session" })
  assert.equal(hasChanges(base, { ...base, timeLimit: 0, recordVideo: false, notePrompt: "" } as any), false)
  assert.equal(hasChanges(base, { ...base, recordVideo: true } as any), true)
  assert.equal(hasChanges(base, { ...base, timeLimit: 20 } as any), true)
  assert.equal(hasChanges(base, { ...base, blockName: "A" } as any), true)
  const project = block({ type: "project_bouldering", restTime: 180 })
  assert.equal(hasChanges(project, { ...project, reviewPrompts: true } as any), false)
  assert.equal(hasChanges(project, { ...project, reviewPrompts: false } as any), true)
  assert.equal(hasChanges(project, { ...project, restTime: 0 } as any), true)
}

// ── "About": only when it's an estimate ──
assert.equal(minutesAreExact(block({ type: "sequence" }), "new"), false)
assert.equal(minutesAreExact(block({ type: "sequence", timeLimit: 20 }), "new"), true)
// Their own screen says "About 8 min" too.
assert.equal(minutesAreExact(block({ type: "intervals" }), "new"), false)
assert.equal(minutesAreExact(block({ type: "sequence" }), "log"), true)
// "Power boulders" runs its own 15 min when no limit is set.
assert.equal(minutesAreExact(block({ type: "free_session", blockName: "Power boulders" }), "new"), true)

// ── a name already in the library ──
assert.equal(sameName([{ name: "Silent Feet" }], " silent feet ")?.name, "Silent Feet")
assert.equal(sameName([{ name: "Silent Feet" }], ""), null)

// ── the Mac's columns ──
{
  const big = wideLayout(1662, 1041, { workout: true, moments: true })
  assert.deepEqual([big.workout, big.phone, big.columns, big.form], [300, 440, 2, 922])
  assert.ok(big.scale > 0.9 && big.scale <= 1)
  const laptop = wideLayout(1280, 800, { workout: true, moments: true })
  assert.deepEqual([laptop.workout, laptop.phone, laptop.pad], [0, 340, 36])
  const small = wideLayout(1000, 700, { workout: true, moments: false })
  assert.deepEqual([small.workout, small.phone, small.form], [0, 0, 1000])
  assert.equal(wideLayout(2560, 1400, { workout: true, moments: false }).columns, 3)
  assert.equal(forYouColumn("free_session"), "left")
  assert.equal(forYouColumn("intervals"), "right")
}

console.log("blockForm: all tests passed")
