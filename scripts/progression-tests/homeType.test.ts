// Tests for utils/homeType.ts. Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/homeType.test.ts

import assert from "node:assert/strict"
import { HOME_TYPES, parseHomeType } from "@/utils/homeType"

assert.equal(parseHomeType("online"), "online")
assert.equal(parseHomeType("normal"), "normal")
assert.equal(parseHomeType(null), "normal")
assert.equal(parseHomeType(undefined), "normal")
assert.equal(parseHomeType("weird"), "normal")
assert.deepEqual(HOME_TYPES.map((h) => h.key), ["normal", "online"])

console.log("homeType tests passed")
