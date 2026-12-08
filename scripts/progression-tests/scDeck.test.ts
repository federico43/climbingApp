// Tests for the rest's cards (utils/scDeck.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/scDeck.test.ts

import assert from "node:assert/strict"
import { deckValue, keepCardNumbers, middleOf, wheelTop, withDeckEdit, type DeckLog } from "@/utils/scDeck"

const rpe = () => 8

// Done keeps the middle of the range.
assert.equal(middleOf(8, 12), 10)
assert.equal(middleOf(3, 6), 5)
assert.equal(middleOf(10, 10), 10)

// The wheel shows the reps, the weaker side, or the series.
assert.equal(deckValue({ repsCompleted: "10" }), 10)
assert.equal(deckValue({ repsLeft: "9", repsRight: "7" }), 7)
assert.equal(deckValue({ seriesDone: 5 }), 5)
assert.equal(deckValue({}), 0)

// Room over the range and over what was done.
assert.equal(wheelTop(12, 10), 24)
assert.equal(wheelTop(3, 2), 13)
assert.equal(wheelTop(10, 30), 35)

// A changed number: one number, each side (both get it), series.
assert.equal(withDeckEdit({ repsCompleted: "10" }, { value: 8 }, rpe).repsCompleted, "8")
const sides = withDeckEdit({ repsLeft: "10", repsRight: "8" }, { value: 9 }, rpe)
assert.equal(sides.repsLeft, "9")
assert.equal(sides.repsRight, "9")
assert.equal(withDeckEdit({ seriesDone: 6 }, { value: 4 }, rpe).seriesDone, 4)

// Untouched number: a hold keeps what it measured per side.
const effortOnly = withDeckEdit<DeckLog>({ repsLeft: "10", repsRight: "8" }, { effort: "max" }, rpe)
assert.equal(effortOnly.repsLeft, "10")
assert.equal(effortOnly.repsRight, "8")
assert.equal(effortOnly.effort, "max")
assert.equal(effortOnly.rpeLeft, "8")
assert.equal(effortOnly.rpeRight, "8")

// Effort cleared: no RPE.
const cleared = withDeckEdit<DeckLog>({ repsCompleted: "10", effort: "solid", rpe: "8" }, { effort: null }, rpe)
assert.equal(cleared.effort, undefined)
assert.equal(cleared.rpe, undefined)

// A set done again keeps its card's numbers, when logged the same way.
const before: DeckLog = { repsCompleted: "7", effort: "max", rpe: "10" }
const again = keepCardNumbers<DeckLog>(before, { repsCompleted: "10" })
assert.equal(again.repsCompleted, "7")
assert.equal(again.effort, "max")
assert.equal(keepCardNumbers<DeckLog>({ repsLeft: "7", repsRight: "7" }, { repsCompleted: "10" }).repsCompleted, "10")
assert.equal(keepCardNumbers<DeckLog>(undefined, { repsCompleted: "10" }).repsCompleted, "10")

console.log("scDeck: all passed")
