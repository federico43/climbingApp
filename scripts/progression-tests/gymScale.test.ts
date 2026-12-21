// Tests for utils/gymScale.ts and the scale swap in utils/boulderColours.ts. Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/gymScale.test.ts

import assert from "node:assert/strict"
import {
  BoulderLevelOptions, colourIndex, colourLabel, hardestColour, isSoulScale, lowestColour, setActiveScale, shiftColour,
} from "@/utils/boulderColours"
import {
  effectiveGymId, flashOnScale, gymProblem, gymScaleOptions, gymSetupPending, nextSwatch, onSwatch,
  parseGymColours, serializeGymColours, SOUL_COLOURS,
} from "@/utils/gymScale"
import { sequenceLevelColour, sprayTargetLevel } from "@/utils/sprayBlocks"

const vertical = [
  { name: "White", swatch: "#E9E4D8" },
  { name: "Yellow", swatch: "#E3BB64" },
  { name: "Green", swatch: "#458C56" },
  { name: "Blue", swatch: "#517ABE" },
  { name: "Black", swatch: "#1D1430" },
]

// parse / serialize
assert.deepEqual(parseGymColours(serializeGymColours(vertical)), vertical)
assert.deepEqual(parseGymColours("not json"), [])
assert.deepEqual(parseGymColours([{ name: "Only", swatch: "#000000" }]), [], "one colour is not a scale")
assert.deepEqual(parseGymColours([{ name: "A", swatch: "red" }, { name: "B", swatch: "#111111" }, { name: "C", swatch: "#222222" }]).map((c) => c.name), ["B", "C"])
assert.equal(parseGymColours(Array.from({ length: 10 }, (_, i) => ({ name: `C${i}`, swatch: "#123456" }))).length, 8)
assert.equal(SOUL_COLOURS.length, 6)

// problems
assert.equal(gymProblem("", vertical), "Give your gym a name.")
assert.equal(gymProblem("Gym", vertical.slice(0, 1)), "Add at least 2 colours.")
assert.equal(gymProblem("Gym", [...vertical, { name: "white", swatch: "#000000" }]), "Two colours have the same name.")
assert.equal(gymProblem("Gym Vertical", vertical), null)
assert.notEqual(nextSwatch([{ name: "White", swatch: "#E9E4D8" }]).swatch, "#E9E4D8")

// contrast
assert.equal(onSwatch("#E9E4D8"), "#1D1430")
assert.equal(onSwatch("#1D1430"), "#F2F1F0")

// users row
assert.equal(effectiveGymId({ gymAccess: "on", gymId: "g1" }), "g1")
assert.equal(effectiveGymId({ gymAccess: "on", gymId: "soul" }), null)
assert.equal(effectiveGymId({ gymAccess: "", gymId: "g1" }), null, "switch off → Soul")
assert.equal(gymSetupPending({ gymAccess: "on" }), true)
assert.equal(gymSetupPending({ gymAccess: "on", gymId: "soul" }), false)
assert.equal(gymSetupPending({}), false)
assert.equal(flashOnScale("black", 5), "red", "6th colour on a 5-colour gym → its top")
assert.equal(flashOnScale("blue", 5), "blue")
assert.equal(flashOnScale(null, 5), null)

// the scale swap: by position
assert.equal(isSoulScale(), true)
assert.equal(sprayTargetLevel("black", "power"), 7, "Soul: black = level 7")
assert.equal(setActiveScale(gymScaleOptions(vertical)), true)
assert.equal(isSoulScale(), false)
assert.equal(BoulderLevelOptions.length, 5)
assert.equal(colourLabel("orange"), "White", "1st position shows the gym's name")
assert.equal(colourLabel("blue"), "Yellow")
assert.equal(lowestColour(), "orange")
assert.equal(hardestColour(), "red", "5th position")
assert.equal(shiftColour("yellow", 3), "red", "clamped to the gym's top")
assert.equal(colourIndex("black"), -1, "no 6th colour here")
assert.equal(sprayTargetLevel("green", "power"), 3, "gym: 3rd colour = level 3")
assert.equal(sequenceLevelColour(2), "blue")
assert.equal(sequenceLevelColour(6), null)
assert.equal(setActiveScale(gymScaleOptions(vertical)), false, "same scale → no change")
assert.equal(setActiveScale(null), true)
assert.equal(isSoulScale(), true)
assert.equal(colourLabel("orange"), "Orange")
assert.equal(BoulderLevelOptions.length, 6)
assert.equal(sequenceLevelColour(6), "red")

console.log("gymScale tests passed")
