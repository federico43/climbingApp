// Tests for the coach's own session structures (utils/sessionStructure.ts,
// and how utils/planRotation.ts and utils/planWorkout.ts build from them —
// docs/training-plan.md §1.2). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/sessionStructure.test.ts

import assert from "node:assert/strict"
import * as R from "@/utils/planRotation"
import * as S from "@/utils/sessionStructure"
import { mainSwapFor } from "@/utils/mainSwap"
import { buildPlanWorkout, planPartOf, replacePlanParts, workoutPreview } from "@/utils/planWorkout"
import { DEFAULT_TRAITS, SESSION_TYPES, type PlanTraits } from "@/utils/planTraits"
import { hasExplorationBlock } from "@/utils/routeExploration"

const row = ($id: string, type: string, name: string, data: any = {}): any => ({ $id, $createdAt: "", type, name, data: JSON.stringify({ type, description: "", ...data }) })
const library: any[] = [
  row("pb", "project_bouldering", "Project Bouldering", { timeLimit: 20 }), row("mb", "sequence", "Max bouldering", { targetAttempts: 5 }),
  row("44", "four_by_four", "Power endurance - 4x4"), row("b1", "sequence", "Base 1"),
  row("pw", "free_session", "Power boulders"), row("co", "free_session", "Coordination boulders"),
  row("1on", "intervals", "1 on 1 off"), row("de", "exploration_session", "Density test"),
  row("own", "free_session", "Campus night", { timeLimit: 12, description: "Mine" }),
  row("cw", "constraint_warmup", "Sloth", { targetAttempts: 3 }), row("sc", "strength_conditioning", "Pull day", { exercises: [{ name: "Row" }] }),
]
const make = (structures: S.SessionStructures, traits: Partial<PlanTraits> = {}, more: Partial<R.PlanShape> = {}): R.PlanShape => ({
  windowStart: "2026-10-05", windowEnd: "2026-11-15",
  traits: { ...DEFAULT_TRAITS, exploration: false, ...traits }, structures,
  hasSc: true, hasMobility: true, scPatterns: [], ...more,
})
const mobility: any[] = ["a", "b", "c", "d"].map((x) => ({ $id: x, name: `Stretch ${x}`, movementType: "mobility", focuses: [] }))
const monday = "2026-10-05", tuesday = "2026-10-06"
const build = (p: R.PlanShape, i: number, today = monday, change: Partial<R.WorkoutSpec> = {}) => {
  const spec = { ...R.workoutSpec(p, i, [], today), ...change }
  return { spec, w: buildPlanWorkout(p, spec, library, mobility, [], null) }
}
// The session: its blocks and S&C, without the warm-up.
const session = (w: { blocks: any[] }) => w.blocks
  .filter((b) => planPartOf(b) !== "warmup")
  .map((b) => (planPartOf(b) === "sc" ? "S&C" : b.blockName))
  .filter((x, i, all) => !(x === "S&C" && all[i - 1] === "S&C"))

// ── the app's own sessions ──
for (const t of SESSION_TYPES) {
  assert.ok(S.isDefaultStructure(t, S.defaultStructure(t)))
  // a plan with none builds what a plan from before did, and stamps nothing
  const { structures: _none, ...before } = make({})
  const i = SESSION_TYPES.indexOf(t) + 1
  assert.deepEqual(build(make({}), i).w, build(before, i).w)
  assert.ok(build(make({}), i).w.blocks.every((b: any) => !("planSession" in b)))
  // the default written out as a structure gives the same session
  const own = build(make({ [t]: S.defaultStructure(t) }), i).w
  assert.deepEqual(own.blocks.map(({ planSession: _s, ...b }: any) => b), build(make({}), i).w.blocks)
}

// ── a Power session of the coach's own ──
const power: S.SessionStructure = {
  steps: [
    { name: "Campus night (old name)", type: "free_session", blockId: "own", copies: 1 }, // renamed since: found by its row
    { name: "Coordination boulders", type: "free_session", copies: 2, timeLimit: 10 },
    { name: "Sloth", type: "constraint_warmup", blockId: "cw", copies: 1 },
    { name: "Project Bouldering", type: "project_bouldering", copies: 1 },
  ],
  scAfter: 2,
}
const plan = make({ power })
const p = build(plan, 3)
assert.deepEqual(session(p.w), ["Campus night", "Coordination boulders", "Coordination boulders", "S&C", "Sloth", "Project Bouldering"])
assert.deepEqual(p.w.warnings.filter((x) => !x.includes("constraint")), [])
const mine = p.w.blocks.filter((b: any) => b.planSession) as any[]
assert.deepEqual(mine.map((b) => [b.planSession, b.timeLimit]), [["power", 12], ["power", 10], ["power", 10], ["power", undefined], ["power", 20]])
assert.deepEqual([mine[0].libraryBlockId, mine[0].description], ["own", "Mine"])
// the other types stay the app's own
assert.deepEqual(session(build(plan, 1).w), ["Project Bouldering", "S&C", "Max bouldering", "Project Bouldering"])
// S&C at the start wins over its place in the structure; no S&C, no gap
assert.deepEqual(session(build(make({ power }, { scPosition: "start" }), 3).w)[0], "S&C")
assert.ok(!session(build(make({ power }, {}, { hasSc: false }), 3).w).includes("S&C"))
// S&C first or last in the session
assert.equal(session(build(make({ power: { ...power, scAfter: 0 } }), 3).w)[0], "S&C")
assert.equal(session(build(make({ power: { ...power, scAfter: 4 } }), 3).w).at(-1), "S&C")
// a block no longer in the library is left out, with the usual warning
const gone = build(make({ power: { steps: [{ name: "Gone", type: "sequence", blockId: "x", copies: 1 }, power.steps[3]], scAfter: 1 } }), 3)
assert.deepEqual(session(gone.w), ["S&C", "Project Bouldering"])
assert.ok(gone.w.warnings.some((x) => x.includes('"Gone"')))

// ── the built workout reads as its session, whatever its blocks ──
const pe = build(make({ power_endurance: { steps: [{ name: "Max bouldering", type: "sequence", copies: 1 }], scAfter: 1 } }), 2)
assert.equal(R.builtSessionType(JSON.stringify(pe.w.blocks)), "power_endurance")
assert.equal(R.builtMainType(2, JSON.stringify(build(make({ power_endurance: { steps: [power.steps[0]], scAfter: 1 } }), 2).w.blocks)), "power_endurance")
// a constraint inside the session isn't its warm-up
assert.equal(R.builtWarmupKind(JSON.stringify([{ type: "intervals", kind: "warmup", blockName: "1 on 1 off" }, mine[3]])), "one_on_one_off")
assert.equal(R.builtWarmupKind(JSON.stringify([mine[3]])), null)
assert.equal(R.planSessionOf({ planSession: "nonsense" }), null)
// its S&C and constraints stay out of the plan's own lines on the card
assert.deepEqual(workoutPreview([mine[3], { type: "strength_conditioning", planSession: "power", exercises: [{ name: "Row" }] } as any]), { sc: [], warmup: [] })
// the athlete's Max ↔ Project switch is for the app's own sessions
const max = { type: "sequence", blockName: "Max bouldering" }
assert.ok(mainSwapFor([max], 0))
assert.equal(mainSwapFor([{ ...max, planSession: "strength" }], 0), null)

// ── the route exploration day: takes the first Project bouldering, if any ──
const explo = (s: S.SessionStructure) => {
  const x = build(make({ strength: s }, { exploration: true }), 1, tuesday)
  assert.equal(x.spec.warmup, "exploration")
  assert.ok(hasExplorationBlock(JSON.stringify(x.w.blocks)))
  return session(x.w)
}
const PB: S.StructureStep = { name: "Project Bouldering", type: "project_bouldering", copies: 1 }
const MB: S.StructureStep = { name: "Max bouldering", type: "sequence", copies: 1 }
assert.deepEqual(explo({ steps: [MB, PB, MB], scAfter: 2 }), ["Max bouldering", "S&C", "Max bouldering"])
assert.deepEqual(explo({ steps: [MB, PB], scAfter: 1 }), ["Max bouldering", "S&C"])
assert.deepEqual(explo({ steps: [{ ...PB, copies: 2 }, MB], scAfter: 1 }), ["Project Bouldering", "S&C", "Max bouldering"])
assert.deepEqual(explo({ steps: [MB], scAfter: 0 }), ["S&C", "Max bouldering"])
assert.deepEqual(explo({ steps: [PB], scAfter: 1 }), ["S&C"])

// ── Alternate and conditioning plans don't use them ──
assert.equal(R.workoutSpec(make({ power }, { mainBlocks: "alternate" }), 3, [], monday).structure, null)
assert.equal(R.workoutSpec(make({ power }, {}, { kind: "conditioning" }), 3, [], monday).structure, null)

// ── the coach changing one workout's session type, and the builder following ──
const rot = R.workoutSpec(plan, 1, [], monday)
const toPower = R.specWithType(rot, "power", plan, [])
assert.deepEqual(toPower.structure, power)
assert.equal(R.specWithType({ ...rot, ...toPower }, "strength", plan, []).structure, null)
const ids = (blocks: any[], pre: string) => blocks.map((b, i) => ({ ...b, id: `${pre}${i}` }))
const cur = ids(build(plan, 1).w.blocks, "a"), gen = ids(build(plan, 1, monday, toPower).w.blocks, "b")
assert.deepEqual(session({ blocks: replacePlanParts(cur, gen, ["main", "sc"]) }), session(p.w))
assert.deepEqual(session({ blocks: replacePlanParts(gen, cur, ["main", "sc"]) }), session({ blocks: cur }))

// ── saving and reading ──
assert.deepEqual(S.parseStructures(JSON.stringify({ power })), { power })
for (const bad of [null, undefined, "", "{", "[]", 3, { power: {} }, { power: { steps: [] } }, { power: { steps: [{ name: "x", type: "route_exploration" }] } }]) {
  assert.deepEqual(S.parseStructures(bad), {})
}
assert.deepEqual(S.parseStructures({ power: { steps: [{ name: "A", type: "sequence", copies: 9, timeLimit: -1 }], scAfter: 7 }, other: 1 }),
  { power: { steps: [{ name: "A", type: "sequence", copies: 3 }], scAfter: 1 } })
assert.deepEqual(S.withStructure({ power }, "power", S.defaultStructure("power")), {})   // back to Default
assert.deepEqual(S.withStructure({ power }, "power", null), {})
assert.deepEqual(Object.keys(S.withStructure({ power }, "strength", power)).sort(), ["power", "strength"])
assert.ok(!S.hasStructures({}) && !S.hasStructures(null) && S.hasStructures({ power }))

// ── editing ──
let s = S.defaultStructure("strength")
s = S.addStep(s, library[8])
assert.deepEqual(s.steps[3], { name: "Campus night", type: "free_session", blockId: "own", copies: 1 })
assert.equal(S.addStep(s, row("re", "route_exploration", "Route exploration")), s) // the plan's own switch
s = S.addStep(s, library[3])
assert.equal(s.steps.length, S.STRUCTURE_MAX_STEPS)
assert.equal(S.addStep(s, library[3]), s)
assert.equal(S.removeStep(s, 0).scAfter, 0)
assert.equal(S.removeStep(s, 1).scAfter, 1)
const one: S.SessionStructure = { steps: [MB], scAfter: 1 }
assert.equal(S.removeStep(one, 0), one) // never empty
assert.deepEqual(S.changeStep({ steps: [{ ...MB, timeLimit: 15 }], scAfter: 1 }, 0, { timeLimit: undefined }).steps[0], MB)
assert.deepEqual(S.structureItems(power), [0, 1, "sc", 2, 3])
assert.deepEqual(S.reorderStructure(power, S.structureItems(power)), power)
const moved = S.reorderStructure(power, ["sc", 3, 0, 1, 2])
assert.deepEqual([moved.scAfter, moved.steps.map((x) => x.type)], [0, ["project_bouldering", "free_session", "free_session", "constraint_warmup"]])
assert.equal(S.reorderStructure(power, [3, 0, 1, 2]).scAfter, 2) // S&C not listed: stays

// ── minutes ──
assert.equal(S.stepMinutes(power.steps[0], library), 12)
assert.equal(S.stepMinutes({ name: "Gone", type: "sequence", copies: 1 }, library), null)
assert.equal(S.structureMinutes({ steps: [power.steps[0], power.steps[1], power.steps[3]], scAfter: 0 }, library), 12 + 2 * 10 + 20)
assert.equal(S.structureBlocks(power), 5)

console.log("sessionStructure tests passed")
