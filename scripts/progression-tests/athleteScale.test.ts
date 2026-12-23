// Tests for the coach's athlete page colours (utils/gymStore.ts
// viewAthleteScale). The network and phone storage are stubbed. Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/athleteScale.test.ts

import assert from "node:assert/strict"
import { registerHooks } from "node:module"

const coachGym = {
  id: "coach-gym", name: "Coach's test gym", ownerId: "coach",
  colours: ["Blue", "Yellow", "Gray", "Purple", "White"].map((name) => ({ name, swatch: "#517ABE" })),
}
const athleteGym = {
  id: "athlete-gym", name: "Athlete's gym", ownerId: "athlete",
  colours: ["Pink", "Teal", "Brown"].map((name) => ({ name, swatch: "#4A9A9A" })),
}
const stub = (code: string) => "data:text/javascript," + encodeURIComponent(code)
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "@/services/gyms") return { url: stub(`export const getGym = async () => (${JSON.stringify(coachGym)})`), shortCircuit: true }
    if (spec.startsWith("@react-native-async-storage")) return { url: stub("export default { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }"), shortCircuit: true }
    return next(spec, ctx)
  },
})

const { BoulderLevelOptions, colourLabel, shiftColour } = await import("@/utils/boulderColours")
const { currentGymId } = await import("@/utils/gymScope")
const { applyGymFromRow, clearAthleteScale, getGymState, resetGym, viewAthleteScale } = await import("@/utils/gymStore")
const { densityFlashColour, latestDensityTest } = await import("@/utils/densityFlash")
const labels = () => BoulderLevelOptions.map((o) => o.label)
const SOUL = ["Orange", "Blue", "Green", "Yellow", "Red", "Black"]
const COACH = ["Blue", "Yellow", "Gray", "Purple", "White"]

// The coach has a gym of their own.
await applyGymFromRow({ gymAccess: "on", gymId: "coach-gym" })
assert.deepEqual(labels(), COACH)

// An athlete with nothing set up: the default colours, and Soul's walls.
viewAthleteScale(null)
assert.deepEqual(labels(), SOUL)
assert.equal(currentGymId(), null)
assert.equal(shiftColour("red", 1), "black", "a plan built for them reaches the 6th colour")
const flashes = Array.from({ length: 4 }, () => ({ type: "exploration_session", notes: "Blue · Flash", tries: 1, success: true }))
const test = latestDensityTest([{ $createdAt: "2026-11-19", attempts: JSON.stringify(flashes) }])
assert.equal(densityFlashColour(test!.climbs), "blue", "their Blue, not the coach's 1st colour")

// The coach's own row read again meanwhile (Home loading) doesn't undo it.
await applyGymFromRow({ gymAccess: "on", gymId: "coach-gym" })
assert.deepEqual(labels(), SOUL)
assert.equal(getGymState().gymId, "coach-gym", "the coach's own gym is kept")

// An athlete with their own gym.
viewAthleteScale(athleteGym)
assert.deepEqual(labels(), ["Pink", "Teal", "Brown"])
assert.equal(colourLabel("blue"), "Teal")

// Leaving the page: the coach's own again.
clearAthleteScale()
assert.deepEqual(labels(), COACH)
assert.equal(currentGymId(), "coach-gym")

// Signing out with a page open: the defaults.
viewAthleteScale(athleteGym)
resetGym()
assert.deepEqual(labels(), SOUL)

console.log("athleteScale tests passed")
