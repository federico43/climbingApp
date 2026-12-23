// Tests for utils/freeSession.ts (Record video in Free session blocks). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/freeSession.test.ts

import assert from "node:assert/strict"
import { clipsLabel, clipsOf, FILM_MAX, FILM_MIN, filmLine, filmSize, moreBelow } from "@/utils/freeSession"

// Clips and the note are separate attempts.
const attempts = [{ videoId: "a" }, { notes: "went well" }, { videoId: "b" }]
assert.deepEqual(clipsOf(attempts).map((a) => a.videoId), ["a", "b"])
assert.equal(clipsLabel(1), "1 clip")
assert.equal(clipsLabel(2), "2 clips")
assert.equal(filmLine(0), "As many goes as you want")
assert.equal(filmLine(1), "1 clip saved for your coach")

// Project bouldering's size with room to spare, smaller under long steps, never tiny.
assert.equal(filmSize(393, 480), FILM_MAX)
assert.equal(filmSize(393, 210), 152)
assert.equal(filmSize(375, 90), FILM_MIN)
// Beside the count-up dial, both fit the width.
const beside = filmSize(393, 400, 150)
assert.ok(beside + 150 + 20 <= 393 - 48)

// The fade shows only while there's more to read.
assert.equal(moreBelow(490, 255, 0), true)
assert.equal(moreBelow(490, 255, 235), false)
assert.equal(moreBelow(200, 200, 0), false)
assert.equal(moreBelow(490, 0, 0), false) // not measured yet

console.log("freeSession tests passed")
