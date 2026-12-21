// Tests for the training-plan rotation and workout generator
// (utils/planRotation.ts, utils/scPlanBuilder.ts, utils/planWorkout.ts —
// docs/training-plan.md §9). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/planWorkout.test.ts

import assert from "node:assert/strict"
import {
  alternateMainBlock, builtMainBlock, hasBuiltMainBlock, mainTypeLabel, scPatternMax, builtMainType, coreFocusFor, localDateStr, mainTypeFor, MAIN_BLOCKS, nextPlanIndex, planEndFor, planIsOver, planWeek, workoutSpec, type BuiltPlanWorkout, type PlanShape,
  mainBlockRun, effectiveFocus, noPowerFocusFor, type MainType,
} from "@/utils/planRotation"
import { buildScBlocks, groupSizes, inheritFocus, mobilityByRecency, orderPatterns, patternGroups } from "@/utils/scPlanBuilder"
import { buildPlanWorkout, withUpcomingWorkouts } from "@/utils/planWorkout"
import { DEFAULT_TRAITS, legacyCycle } from "@/utils/planTraits"
import { focusesFor } from "@/utils/scProgression"
import { planFromHistory } from "@/utils/scPrefill"

// ── dates ──
const start = "2026-10-05"
assert.equal(planEndFor(start), "2026-11-15")                 // 6 full weeks, inclusive
assert.equal(planWeek(start, start), 1)
assert.equal(planWeek(start, "2026-10-11"), 1)
assert.equal(planWeek(start, "2026-10-12"), 2)
assert.equal(planWeek(start, "2026-11-15"), 6)
assert.equal(localDateStr(new Date(2026, 0, 9, 23, 30)), "2026-01-09") // local day, not UTC

// Today's way, kept as options (Federico 2026-12-10): main blocks that
// alternate, S&C at the start, one constraint list for the plan
// (Technique), no route exploration. The new defaults are tested further
// down ("plans without a focus").
const plan: PlanShape = {
  windowStart: start,
  windowEnd: planEndFor(start),
  traits: { ...DEFAULT_TRAITS, mainBlocks: "alternate", scPosition: "start", constraints: "technique", exploration: false },
  hasSc: true,
  hasMobility: true,
  scPatterns: [
    { movementType: "squat", exerciseIds: ["sq1", "sq2"] },
    { movementType: "hinge", exerciseIds: ["h1"] },
    { movementType: "push", exerciseIds: ["p1", "p2"] },
    { movementType: "carry_grip", exerciseIds: [] },
  ],
}

// ── rotation (the §9.6 example) ──
const spec = (i: number, today = start, built: BuiltPlanWorkout[] = []) => workoutSpec(plan, i, built, today)
const mains = Array.from({ length: 12 }, (_, i) => spec(i + 1).mainBlock?.name)
assert.deepEqual(mains, [
  "Project Bouldering", "Power endurance - 4x4", "Power boulders",
  "Max bouldering", "Base 1", "Power boulders",
  "Project Bouldering", "Power endurance - 4x4", "Power boulders",
  "Max bouldering", "Base 1", "Power boulders",
])
assert.equal(spec(5).mainBlock?.type, "sequence")             // the sequence Base 1, not the free session
assert.deepEqual([1, 2, 3, 4].map((i) => spec(i).warmup), ["constraints", "one_on_one_off", "constraints", "one_on_one_off"])
assert.deepEqual([1, 2, 3].map((i) => spec(i).scFocus), ["max_force", "hypertrophy", "explosiveness"])
assert.deepEqual([1, 2, 3, 4].map((i) => spec(i).exerciseSlot), [0, 1, 0, 1])
assert.equal(workoutSpec({ ...plan, hasSc: false }, 1, [], start).scFocus, null)

// ── the cycle: the plan's own; none / null = the default; an old plan's start type rotates it ──
assert.deepEqual([1, 2, 3, 4].map((i) => mainTypeFor(i)), ["strength", "power_endurance", "power", "strength"])
assert.deepEqual([1, 2, 3, 4].map((i) => mainTypeFor(i, null)), ["strength", "power_endurance", "power", "strength"])
assert.deepEqual([1, 2, 3, 4].map((i) => mainTypeFor(i, legacyCycle("power"))), ["power", "strength", "power_endurance", "power"])
const pePlan: PlanShape = { ...plan, traits: { ...plan.traits!, cycle: legacyCycle("power_endurance") } }
const peMains = Array.from({ length: 12 }, (_, i) => workoutSpec(pePlan, i + 1, [], start).mainBlock?.name)
assert.deepEqual(peMains, [
  "Power endurance - 4x4", "Power boulders", "Project Bouldering",
  "Base 1", "Power boulders", "Max bouldering",
  "Power endurance - 4x4", "Power boulders", "Project Bouldering",
  "Base 1", "Power boulders", "Max bouldering",
])
assert.deepEqual([1, 2, 3].map((i) => workoutSpec(pePlan, i, [], start).scFocus), ["hypertrophy", "explosiveness", "max_force"])
assert.equal(workoutSpec(pePlan, 1, [], start).withTest, true)
assert.equal(workoutSpec(pePlan, 1, [], start).warmup, "constraints")
// built slots still steer the alternation with a shifted start (workout 1 swapped to Base 1 → 4 is the 4x4)
const base1 = { blockName: "Base 1", type: "sequence" }
assert.equal(workoutSpec(pePlan, 4, [{ planIndex: 1, createdAt: "2026-10-05T10:00:00Z", blocks: JSON.stringify([base1]) }], start).mainBlock?.name, "Power endurance - 4x4")
// a built workout's type is read from its main block (its plan may not start with strength)
assert.equal(builtMainType(1, JSON.stringify([base1])), "power_endurance")
assert.equal(builtMainType(2, "[]"), "power_endurance") // nothing recognised → default cycle

// ── main block follows what was built, not the slot (swap / hand edits) ──
const builtWith = (planIndex: number, blocks: { blockName: string; type: string }[], createdAt = "2026-10-05T10:00:00Z") =>
  ({ planIndex, createdAt, blocks: JSON.stringify(blocks) })
const max = { blockName: "Max bouldering", type: "sequence" }
const project = { blockName: "Project Bouldering", type: "project_bouldering" }
// workout 1 swapped to Max → workout 4 comes up as Project, then Max, Project
let b = [builtWith(1, [{ blockName: "Density test", type: "exploration_session" }, max, max])]
assert.deepEqual([4, 7, 10].map((i) => spec(i, start, b).mainBlock?.name), ["Project Bouldering", "Max bouldering", "Project Bouldering"])
// a hand edit: workouts 1 and 4 both Project → 7 and 10 are Max (2 each by the end)
b = [builtWith(1, [project, project]), builtWith(4, [project])]
assert.deepEqual([7, 10].map((i) => spec(i, start, b).mainBlock?.name), ["Max bouldering", "Max bouldering"])
// the "Base 1" free session isn't the sequence Base 1; an unrecognised block keeps the slot's own pick
b = [builtWith(2, [{ blockName: "Base 1", type: "free_session" }])]
assert.deepEqual([5, 8].map((i) => spec(i, start, b).mainBlock?.name), ["Base 1", "Power endurance - 4x4"])
// a rebuilt slot: the newest build counts
b = [builtWith(1, [project], "2026-10-05T10:00:00Z"), builtWith(1, [max], "2026-10-06T10:00:00Z")]
assert.equal(spec(4, start, b).mainBlock?.name, "Project Bouldering")
// rows without blocks (or bad JSON) → same as the fixed alternation
assert.deepEqual([4, 7].map((i) => spec(i, start, [{ planIndex: 1, createdAt: "", blocks: "{" }]).mainBlock?.name), ["Max bouldering", "Project Bouldering"])
assert.deepEqual(builtMainBlock("strength", JSON.stringify([max])), MAIN_BLOCKS.strength[1])
assert.equal(builtMainBlock("power", JSON.stringify([max])), null)
// swap targets
assert.equal(alternateMainBlock("strength", MAIN_BLOCKS.strength[0])?.name, "Max bouldering")
assert.equal(alternateMainBlock("power_endurance", MAIN_BLOCKS.power_endurance[1])?.name, "Power endurance - 4x4")
assert.equal(alternateMainBlock("power", MAIN_BLOCKS.power[0]), null)

// ── Density test: workout 1, and the first workout built in week 6 ──
assert.equal(spec(1).withTest, true)
assert.equal(spec(5, "2026-10-19").withTest, false)
const week6 = "2026-11-10"
assert.equal(spec(11, week6, [{ planIndex: 10, createdAt: "2026-11-04T10:00:00Z" }]).withTest, true)
assert.equal(spec(12, week6, [{ planIndex: 11, createdAt: "2026-11-09T10:00:00Z" }]).withTest, false)
// a slow athlete still gets the end test in week 6, even on workout 8
assert.equal(spec(8, week6, [{ planIndex: 7, createdAt: "2026-10-30T10:00:00Z" }]).withTest, true)

// ── progress / end ──
assert.equal(nextPlanIndex([]), 1)
assert.equal(nextPlanIndex([{ planIndex: 3, createdAt: "" }, { planIndex: 1, createdAt: "" }]), 4)
assert.equal(planIsOver(plan, [], "2026-11-15"), false)
assert.equal(planIsOver(plan, [], "2026-11-16"), true)       // ends at the date, even with workouts left
assert.equal(planIsOver(plan, [{ planIndex: 12, createdAt: "" }], start), true)

// ── S&C ──
const ex = (id: string, name: string, movementType: string, extra: any = {}) =>
  ({ $id: id, $createdAt: "", name, type: "reps", movementType, ...extra })
const exercises: any[] = [
  ex("sq1", "Pistol Squat", "squat", { type: "both_sides" }), ex("sq2", "Split Squat", "squat"),
  ex("h1", "KettleBell Deadlift", "hinge"),
  ex("p1", "Push-ups", "push"), ex("p2", "Bench press", "push"),
  ex("el", "Edge Lifts", "carry_grip", { type: "both_sides" }),
  ex("rp", "repeaters", "carry_grip", { type: "7/3s" }),
  ex("jc", "Jumps to Catch", "carry_grip"),
  ex("bj", "Jumps into box", "squat"),
  ex("m1", "Frogs", "mobility"), ex("m2", "pancake", "mobility"), ex("m3", "Deep Squat", "mobility"),
  ex("m4", "Cosack Squat", "mobility"), ex("m5", "kneeling lunge stretch", "mobility", { type: "both_sides" }),
]
const names = (b: any) => b.exercises.map((e: any) => e.name)

// squat and hinge never share a block
assert.deepEqual(orderPatterns(plan.scPatterns).map((p) => p.movementType), ["squat", "push", "hinge", "carry_grip"])
// push, fingers, squat, hinge → hinge moves to the first block
assert.deepEqual(orderPatterns([plan.scPatterns[2], plan.scPatterns[3], plan.scPatterns[0], plan.scPatterns[1]]).map((p) => p.movementType), ["hinge", "carry_grip", "squat", "push"])
// already apart → unchanged
assert.deepEqual(orderPatterns([plan.scPatterns[0], plan.scPatterns[2], plan.scPatterns[1], plan.scPatterns[3]]).map((p) => p.movementType), ["squat", "push", "hinge", "carry_grip"])

// workout 1: strength day → max force, exercise 1 of each pattern, with mobility
let sc = buildScBlocks(plan, spec(1), exercises, [])
assert.deepEqual(sc.warnings, [])
assert.deepEqual(sc.blocks.map((b) => b.blockName), ["S&C 1", "S&C 2", "Mobility"])
assert.deepEqual(names(sc.blocks[0]), ["Pistol Squat", "Push-ups", "Cosack Squat"])
// Edge Lifts (max force) go first in their block — their warm-up runs before round 1
assert.deepEqual(names(sc.blocks[1]), ["Edge Lifts", "KettleBell Deadlift", "Deep Squat"])
assert.deepEqual(names(sc.blocks[2]), ["Frogs", "kneeling lunge stretch"])
assert.deepEqual(sc.blocks.map((b) => b.restBetweenRounds), [60, 60, 30])
assert.ok(sc.blocks.every((b) => b.rounds === 3))
assert.equal(sc.blocks[0].exercises[0].focus, "max_force")
assert.equal(sc.blocks[0].exercises[0].reps, "3-6")
assert.equal(sc.blocks[0].exercises[2].focus, undefined)     // mobility isn't programmed for a focus

// workout 2: PE day → hypertrophy, exercise 2 (hinge has only one → keeps it), fingers = 7/3s
sc = buildScBlocks(plan, spec(2), exercises, [])
assert.deepEqual(names(sc.blocks[0]).slice(0, 2), ["Split Squat", "Bench press"])
assert.deepEqual(names(sc.blocks[1]).slice(0, 2), ["KettleBell Deadlift", "repeaters"])
assert.equal(sc.blocks[0].exercises[0].reps, "8-12")
assert.equal(sc.blocks[1].exercises[1].focus, "hypertrophy")
assert.equal(sc.blocks[1].exercises[1].edge, "20mm")         // 7/3s keeps its own targets

// workout 3: power day → box jumps replace the squat pick, Jumps to Catch for fingers
sc = buildScBlocks(plan, spec(3), exercises, [])
assert.deepEqual(names(sc.blocks[0]).slice(0, 2), ["Jumps into box", "Push-ups"])
assert.equal(names(sc.blocks[1])[1], "Jumps to Catch")

// no mobility: 2 blocks, rest by focus
const noMob = { ...plan, hasMobility: false }
sc = buildScBlocks(noMob, workoutSpec(noMob, 1, [], start), exercises, [])
assert.deepEqual(sc.blocks.map((b) => [b.blockName, b.restBetweenRounds]), [["S&C 1", 180], ["S&C 2", 180]])
assert.deepEqual(names(sc.blocks[0]), ["Pistol Squat", "Push-ups"])
sc = buildScBlocks(noMob, workoutSpec(noMob, 2, [], start), exercises, [])
assert.deepEqual(sc.blocks.map((b) => b.restBetweenRounds), [120, 120])

// core never does explosiveness: max force ↔ hypertrophy, flipping every
// week, so each of its two exercises alternates on its own
assert.deepEqual(Array.from({ length: 8 }, (_, i) => coreFocusFor(i + 1)),
  ["max_force", "max_force", "hypertrophy", "hypertrophy", "max_force", "max_force", "hypertrophy", "hypertrophy"])
const corePlan: PlanShape = { ...plan, scPatterns: [...plan.scPatterns.slice(0, 3), { movementType: "core", exerciseIds: ["c1", "c2"] }] }
const coreLib = [...exercises, ex("c1", "Hanging leg raise", "core"), ex("c2", "Ab wheel", "core")]
const coreOf = (i: number) => buildScBlocks(corePlan, workoutSpec(corePlan, i, [], start), coreLib, []).blocks
  .flatMap((b) => b.exercises).find((e) => e.movementType === "core")!
const cores = Array.from({ length: 6 }, (_, i) => coreOf(i + 1))
assert.deepEqual(cores.map((e) => [e.name, e.focus]), [
  ["Hanging leg raise", "max_force"], ["Ab wheel", "max_force"],
  ["Hanging leg raise", "hypertrophy"], ["Ab wheel", "hypertrophy"],
  ["Hanging leg raise", "max_force"], ["Ab wheel", "max_force"],
])
assert.equal(cores[2].reps, "8-12")
// the rest of the workout keeps the day's focus (workout 3: power → explosiveness)
assert.equal(buildScBlocks(corePlan, workoutSpec(corePlan, 3, [], start), coreLib, []).blocks[0].exercises[1].focus, "explosiveness")
// a core exercise only "Used for" hypertrophy is passed over on a max force week
assert.equal(buildScBlocks(corePlan, workoutSpec(corePlan, 1, [], start), coreLib.map((e) => e.$id === "c1" ? { ...e, focuses: ["hypertrophy"] } : e), []).blocks
  .flatMap((b) => b.exercises).find((e) => e.movementType === "core")!.name, "Ab wheel")
assert.deepEqual(focusesFor("core"), ["max_force", "hypertrophy"])
assert.deepEqual(focusesFor("balance"), [])     // balance: no focus at all, reps only (coach 2026-12-09)
assert.deepEqual(focusesFor("push"), ["max_force", "hypertrophy", "explosiveness"])

// no S&C
assert.deepEqual(buildScBlocks({ ...plan, hasSc: false }, spec(1), exercises, []).blocks, [])

// ── fewer patterns (coach 2026-11-04) ──
// one pattern: both picks every workout, by sets — each in its own block,
// this workout's pick first
const onePlan: PlanShape = { ...plan, scPatterns: [{ movementType: "push", exerciseIds: ["p1", "p2"] }] }
sc = buildScBlocks(onePlan, workoutSpec(onePlan, 1, [], start), exercises, [])
assert.deepEqual(sc.blocks.map((b) => [b.blockName, names(b)]), [
  ["S&C 1", ["Push-ups", "Cosack Squat"]], ["S&C 2", ["Bench press", "Deep Squat"]], ["Mobility", ["Frogs", "kneeling lunge stretch"]],
])
assert.deepEqual(sc.warnings, [])
sc = buildScBlocks(onePlan, workoutSpec(onePlan, 2, [], start), exercises, [])
assert.deepEqual(sc.blocks.slice(0, 2).map((b) => names(b)[0]), ["Bench press", "Push-ups"])
const oneNoMob = { ...onePlan, hasMobility: false }
sc = buildScBlocks(oneNoMob, workoutSpec(oneNoMob, 2, [], start), exercises, [])
assert.deepEqual(sc.blocks.map((b) => [names(b), b.rounds, b.restBetweenRounds]), [[["Bench press"], 3, 120], [["Push-ups"], 3, 120]])
// a single pick → a single exercise
const onePick = { ...oneNoMob, scPatterns: [{ movementType: "hinge" as const, exerciseIds: ["h1"] }] }
assert.deepEqual(buildScBlocks(onePick, workoutSpec(onePick, 1, [], start), exercises, []).blocks.map(names), [["KettleBell Deadlift"]])
// fingers alone: its fixed exercise for the day
const fingersOnly = { ...oneNoMob, scPatterns: [{ movementType: "carry_grip" as const, exerciseIds: [] }] }
assert.deepEqual(buildScBlocks(fingersOnly, workoutSpec(fingersOnly, 1, [], start), exercises, []).blocks.map(names), [["Edge Lifts"]])

// two patterns: one circuit; squat + hinge are split into two blocks
const twoPlan: PlanShape = { ...plan, hasMobility: false, scPatterns: [plan.scPatterns[0], plan.scPatterns[2]] }
assert.deepEqual(buildScBlocks(twoPlan, workoutSpec(twoPlan, 1, [], start), exercises, []).blocks.map(names), [["Pistol Squat", "Push-ups"]])
const sqHinge: PlanShape = { ...twoPlan, scPatterns: [plan.scPatterns[0], plan.scPatterns[1]] }
assert.deepEqual(buildScBlocks(sqHinge, workoutSpec(sqHinge, 1, [], start), exercises, []).blocks.map(names), [["Pistol Squat"], ["KettleBell Deadlift"]])
// with mobility, the 2nd held mobility goes to the mobility block
sc = buildScBlocks({ ...twoPlan, hasMobility: true }, workoutSpec(twoPlan, 1, [], start), exercises, [])
assert.deepEqual(sc.blocks.map(names), [["Pistol Squat", "Push-ups", "Cosack Squat"], ["Deep Squat", "Frogs", "kneeling lunge stretch"]])
assert.deepEqual(sc.blocks.map((b) => b.restBetweenRounds), [60, 30])
// three patterns: one block of 3 (coach 2026-12-09) — squat and hinge may
// share it (his OK 2026-12-10)
const threePlan: PlanShape = { ...plan, hasMobility: false, scPatterns: plan.scPatterns.slice(0, 3) }
assert.deepEqual(buildScBlocks(threePlan, workoutSpec(threePlan, 1, [], start), exercises, []).blocks.map(names), [["Pistol Squat", "KettleBell Deadlift", "Push-ups"]])
// with mobility: the held one rests block 1, the other goes to the mobility block
sc = buildScBlocks({ ...threePlan, hasMobility: true }, workoutSpec(threePlan, 1, [], start), exercises, [])
assert.deepEqual(sc.blocks.map((b) => [b.blockName, b.exercises.length, b.restBetweenRounds]), [["S&C 1", 4, 60], ["Mobility", 3, 30]])
// block sizes: 3 = one block of 3, 4 = 2 + 2, 5 = 3 + 2, 6 = 3 + 3
assert.deepEqual([1, 2, 3, 4, 5, 6].map(groupSizes), [[1], [2], [3], [2, 2], [3, 2], [3, 3]])
const pat = (movementType: string) => ({ movementType })
// squat + hinge in a pair of 4 → apart; in the pair of 5 → the hinge moves to block 1
assert.deepEqual(patternGroups(["squat", "hinge", "push", "core"].map(pat)).map((g) => g.map((p) => p.movementType)), [["squat", "push"], ["hinge", "core"]])
assert.deepEqual(patternGroups(["push", "core", "pull_vertical", "squat", "hinge"].map(pat)).map((g) => g.map((p) => p.movementType)),
  [["hinge", "core", "pull_vertical"], ["squat", "push"]])
// …but they stay together in a block of 3
assert.deepEqual(patternGroups(["squat", "hinge", "push", "core", "pull_vertical"].map(pat)).map((g) => g.map((p) => p.movementType)),
  [["squat", "hinge", "push"], ["core", "pull_vertical"]])

// mobility only: no patterns, one mobility block with all 4
const mobOnly: PlanShape = { ...plan, scPatterns: [] }
sc = buildScBlocks(mobOnly, workoutSpec(mobOnly, 1, [], start), exercises, [])
assert.deepEqual(sc.blocks.map((b) => [b.blockName, names(b), b.restBetweenRounds]), [
  ["Mobility", ["Cosack Squat", "Deep Squat", "Frogs", "kneeling lunge stretch"], 30],
])
assert.deepEqual(sc.warnings, [])

// joints and balance: no focus, reps only (coach 2026-12-09, utils/scRepsOnly.ts)
assert.deepEqual(focusesFor("ankle"), [])
assert.deepEqual(focusesFor("wrist"), [])
const jointLib = [...exercises, ex("a1", "Tibialis raise", "ankle", { defaultReps: "10" }), ex("a2", "Calf raise", "ankle")]
const anklePlan: PlanShape = { ...plan, hasMobility: false, scPatterns: [{ movementType: "ankle", exerciseIds: ["a1", "a2"] }] }
const ankleOf = (i: number, sessions: any[] = []) => buildScBlocks(anklePlan, workoutSpec(anklePlan, i, [], start), jointLib, sessions).blocks
assert.deepEqual([1, 2, 3, 4].map((i) => ankleOf(i).map((b) => b.exercises[0].focus)), [
  [undefined, undefined], [undefined, undefined], [undefined, undefined], [undefined, undefined],
])
// the first time: the library's default reps, else 8
assert.deepEqual(ankleOf(1).map((b) => [names(b)[0], b.exercises[0].reps]), [["Tibialis raise", "10"], ["Calf raise", "8"]])
// then one more than every set reached last time (4, 4, 3 → 4), up to 15
const ankleSession = (id: string, exId: string, name: string, reps: number[]) => ({
  $id: id, $createdAt: "2026-11-20T10:00:00Z", userId: "a",
  protocol: JSON.stringify([{ type: "strength_conditioning", exercises: [{ name, exerciseId: exId, movementType: "ankle", reps: "10" }] }]),
  attempts: JSON.stringify(reps.map((r, i) => ({ type: "strength_conditioning", blockIndex: 0, scData: { exerciseId: exId, exerciseName: name, round: i + 1, repsCompleted: String(r) } }))),
})
assert.deepEqual(ankleOf(1, [ankleSession("s1", "a1", "Tibialis raise", [4, 4, 3]), ankleSession("s2", "a2", "Calf raise", [15, 15, 15])])
  .map((b) => b.exercises[0].reps), ["4", "15"])
// rest as hypertrophy, whatever the day (workout 1 is a strength day)
assert.deepEqual(ankleOf(1).map((b) => b.restBetweenRounds), [120, 120])
// a block shared with the day's focus rests by the day
const mixedPlan: PlanShape = { ...anklePlan, scPatterns: [plan.scPatterns[2], { movementType: "ankle", exerciseIds: ["a1"] }] }
sc = buildScBlocks(mixedPlan, workoutSpec(mixedPlan, 1, [], start), jointLib, [])
assert.deepEqual(sc.blocks.map((b) => [names(b), b.exercises.map((e) => e.focus), b.restBetweenRounds]), [[["Push-ups", "Tibialis raise"], ["max_force", undefined], 180]])
// added to a block in a builder, it doesn't take the block's focus (core still does, above)
assert.equal(inheritFocus({ type: "reps", name: "Tibialis raise", movementType: "ankle", reps: "10" } as any, [{ focus: "max_force" }]).focus, undefined)
// …and doesn't stop the next one from taking it
assert.equal(inheritFocus({ type: "reps", name: "Push-ups", movementType: "push", reps: "" } as any, [{ focus: "max_force", movementType: "squat" }, { movementType: "ankle" }]).focus, "max_force")

// a special-case exercise missing from the library → warning, fingers left out
sc = buildScBlocks(plan, spec(1), exercises.filter((e) => e.name !== "Edge Lifts"), [])
assert.equal(sc.warnings.length, 1)
assert.deepEqual(names(sc.blocks[1]), ["KettleBell Deadlift", "Deep Squat"])
// box jumps missing → falls back to the plan's squat pick
sc = buildScBlocks(plan, spec(3), exercises.filter((e) => e.name !== "Jumps into box"), [])
assert.equal(names(sc.blocks[0])[0], "Pistol Squat")
// too few mobility exercises → warning, empty mobility block dropped
sc = buildScBlocks(plan, spec(1), exercises.filter((e) => !["m1", "m2", "m3", "m4"].includes(e.$id)), [])
assert.equal(sc.blocks.length, 2)
assert.ok(sc.warnings.some((w) => w.includes("mobility")))

// ── exercises limited to some S&C focuses ──
const limited = exercises.map((e) => e.$id === "sq1" ? { ...e, focuses: ["hypertrophy"] } : e)
// workout 1 (max force, slot 0): Pistol Squat is hypertrophy-only → the other pick, Split Squat
sc = buildScBlocks(plan, spec(1), limited, [])
assert.equal(names(sc.blocks[0])[0], "Split Squat")
assert.deepEqual(sc.warnings, [])
// workout 2 (hypertrophy, slot 1): Split Squat fits, so it's used as planned
assert.equal(names(buildScBlocks(plan, spec(2), limited, []).blocks[0])[0], "Split Squat")
// neither pick fits → another library squat that does, with a warning
const bothLimited = exercises.map((e) => ["sq1", "sq2"].includes(e.$id) ? { ...e, focuses: ["hypertrophy"] } : e)
sc = buildScBlocks(plan, spec(1), bothLimited, [])
assert.equal(names(sc.blocks[0])[0], "Jumps into box")
assert.equal(sc.warnings.length, 1)
// nothing fits → left out, with a warning
sc = buildScBlocks(plan, spec(1), bothLimited.map((e) => e.$id === "bj" ? { ...e, focuses: ["explosiveness"] } : e), [])
assert.deepEqual(names(sc.blocks[0]), ["Push-ups", "Cosack Squat"])
assert.equal(sc.warnings.length, 1)
// mobility keeps the library's default target and gets no focus
const mobDefault = exercises.map((e) => e.$id === "m4" ? { ...e, defaultReps: "10" } : e)
const cosack = buildScBlocks(plan, spec(1), mobDefault, []).blocks[0].exercises[2]
assert.equal(cosack.name, "Cosack Squat"); assert.equal(cosack.reps, "10"); assert.equal(cosack.focus, undefined)

// held (passive) mobility in blocks 1–2, reps (active) in block 3
const holdLib = exercises.map((e) =>
  e.$id === "m3" ? { ...e, defaultReps: "8", defaultHold: "30" }           // Deep Squat: reps or hold
  : e.$id === "m2" || e.$id === "m5" ? { ...e, unit: "seconds", defaultReps: "45" } // held only
  : e)
sc = buildScBlocks(plan, spec(1), holdLib, [])
const mobOf = (b: any) => b.exercises.filter((e: any) => e.movementType === "mobility")
  .map((e: any) => `${e.name} ${e.reps}${e.unit === "seconds" ? "s" : ""}`)
assert.deepEqual(mobOf(sc.blocks[0]), ["Deep Squat 30s"])                    // can be held → held here
assert.deepEqual(mobOf(sc.blocks[1]), ["kneeling lunge stretch 45s"])
assert.deepEqual(mobOf(sc.blocks[2]), ["Cosack Squat ", "Frogs "])           // by reps (no default reps set)
assert.deepEqual(sc.warnings, [])
// no holdable ones left → falls back to a reps one in its own way
sc = buildScBlocks(plan, spec(1), exercises, [])
assert.equal(mobOf(sc.blocks[0])[0], "Cosack Squat ")

// mobility rotates: least recently used first
const scSession = (ids: string[]) => ({
  $id: "", $createdAt: "", userId: "a", attempts: "[]",
  protocol: JSON.stringify([{ type: "strength_conditioning", exercises: ids.map((exerciseId) => ({ exerciseId })) }]),
})
const order = mobilityByRecency(exercises, [scSession(["m4"]), scSession(["m3", "m4"])] as any).map((e) => e.$id)
assert.deepEqual(order, ["m1", "m5", "m2", "m3", "m4"])

// coach-chosen mobility: only those, least recently used first; fewer than 4 → fewer slots, no warning
const allMob = (r: any) => r.blocks.flatMap((b: any) => b.exercises).filter((e: any) => e.movementType === "mobility").map((e: any) => e.name)
const picked: PlanShape = { ...plan, mobilityIds: ["m2", "m4"] }
sc = buildScBlocks(picked, spec(1), exercises, [])
assert.deepEqual(allMob(sc).sort(), ["Cosack Squat", "pancake"])
assert.deepEqual(sc.warnings, [])
sc = buildScBlocks({ ...plan, mobilityIds: ["m1", "m2", "m3", "m4", "m5"] }, spec(1), exercises, [scSession(["m1"])] as any)
assert.ok(!allMob(sc).includes("Frogs"))                                    // the one done last rests
assert.equal(allMob(sc).length, 4)
sc = buildScBlocks({ ...plan, scPatterns: [], mobilityIds: ["m3"] }, spec(1), exercises, [])
assert.deepEqual(sc.blocks.map(names), [["Deep Squat"]])
// empty list = the app picks from the whole library, as before
assert.equal(allMob(buildScBlocks({ ...plan, mobilityIds: [] }, spec(1), exercises, [])).length, 4)

// ── whole workout ──
const row = (id: string, type: string, name: string, data: any = {}) => ({ $id: id, $createdAt: "", type, name, data: JSON.stringify({ type, blockName: name, ...data }) })
const library: any[] = [
  row("pb", "project_bouldering", "Project Bouldering"),
  row("mb", "sequence", "Max bouldering"),
  row("44", "four_by_four", "Power endurance - 4x4"),
  row("b1", "sequence", "Base 1"),
  row("b1f", "free_session", "Base 1"),
  row("pw", "free_session", "Power boulders"),
  row("co", "free_session", "Coordination boulders"),
  row("dt", "exploration_session", "Density test"),
  row("io", "intervals", "1 on 1 off ", { series: 8, workTime: 30, restTime: 60, adaptation: "power_endurance" }),
  row("sf", "constraint_warmup", "Silent Feet"), row("fm", "constraint_warmup", "foot moves"),
  row("of", "constraint_warmup", "One foot only"), row("gh", "constraint_warmup", "Ghost Holds "),
]
const types = (w: any) => w.blocks.map((b: any) => b.type)

// workout 1 is a test day: normal warm-up, the Density test and the Benchmark (new sequence) come back as homework
let w = buildPlanWorkout(plan, spec(1), library, exercises, [], null)
assert.deepEqual(w.warnings, [])
assert.deepEqual(types(w), [
  "strength_conditioning", "strength_conditioning", "strength_conditioning",
  "constraint_warmup", "constraint_warmup", "constraint_warmup", "project_bouldering", "project_bouldering",
])
assert.deepEqual(w.homework.map((b: any) => b.blockName), ["Density test", "Benchmark"])
assert.equal((w.homework[0] as any).libraryBlockId, "dt")
const bench = w.homework[1] as any
assert.equal(bench.type, "sequence")
assert.equal(bench.routeId, "")
assert.equal(bench.lockRoute, false)
assert.equal((w.blocks[6] as any).libraryBlockId, "pb")
assert.equal((w.blocks[7] as any).libraryBlockId, "pb")                         // main block twice

// workout 3, no flash level: S&C → 3 constraints on orange → main
w = buildPlanWorkout(plan, spec(3), library, exercises, [], null)
assert.deepEqual(types(w).slice(3), ["constraint_warmup", "constraint_warmup", "constraint_warmup", "free_session", "free_session", "free_session", "free_session"])
// Power day: 2 Power boulders, then 2 Coordination boulders
assert.deepEqual(w.blocks.slice(6).map((b: any) => b.libraryBlockId), ["pw", "pw", "co", "co"])
assert.deepEqual(w.warnings, [])
const warm = w.blocks.filter((b: any) => b.type === "constraint_warmup") as any[]
assert.deepEqual(warm.map((b) => b.libraryBlockId).sort(), ["fm", "of", "sf"])    // technique focus
assert.ok(warm.every((b) => b.level === "orange"))

// first workout of week 6 (here workout 11, a constraints day): warm-up kept, test as homework
w = buildPlanWorkout(plan, spec(11, "2026-11-10", [{ planIndex: 10, createdAt: "2026-11-04T10:00:00Z" }]), library, exercises, [], "green")
assert.deepEqual(types(w).slice(3), ["constraint_warmup", "constraint_warmup", "constraint_warmup", "sequence", "sequence"])
assert.deepEqual(w.homework.map((b: any) => b.type), ["exploration_session", "sequence"])
// no Benchmark logged in this plan yet → a new pick, with a warning
assert.equal((w.homework[1] as any).lockRoute, false)
assert.ok(w.warnings.some((x) => x.includes("No Benchmark logged")))
// the first Benchmark logged in the plan → the last-week one repeats it, locked
const benchSession = (createdAt: string, routeId: string) => ({
  $id: "", $createdAt: createdAt, userId: "a",
  protocol: JSON.stringify([{ type: "exploration_session", blockName: "Density test" }, { type: "sequence", blockName: "Benchmark" }]),
  attempts: JSON.stringify([{ blockIndex: 1, routeId, success: false }, { blockIndex: 1, routeId, success: true }]),
})
const withFirst = [benchSession("2026-10-06T15:00:00Z", "r1"), benchSession("2026-09-20T15:00:00Z", "old")] as any
w = buildPlanWorkout(plan, spec(11, "2026-11-10", [{ planIndex: 10, createdAt: "2026-11-04T10:00:00Z" }]), library, exercises, withFirst, "green")
assert.equal((w.homework[1] as any).routeId, "r1")                              // not the one from before the plan
assert.equal((w.homework[1] as any).lockRoute, true)
assert.ok(!w.warnings.some((x) => x.includes("Benchmark")))

// workout 2: 1 on 1 off as a warm-up (warm-up kind and rounds, no PE tag)
w = buildPlanWorkout(plan, spec(2), library, exercises, [], "green")
assert.deepEqual(types(w).slice(3), ["intervals", "four_by_four", "four_by_four"])
assert.deepEqual(w.homework, [])                                                // not a test day
const io = w.blocks[3] as any
assert.equal(io.kind, "warmup"); assert.equal(io.series, 4); assert.equal(io.adaptation, undefined)
assert.equal(io.workTime, 30)

// Max bouldering: 3 blocks of 15 min (coach 2026-11-10)
w = buildPlanWorkout(plan, spec(4), library, exercises, [], "green")
const mainBlocks = w.blocks.filter((b: any) => b.libraryBlockId === "mb") as any[]
assert.equal(mainBlocks.length, 3)
assert.ok(mainBlocks.every((b) => b.timeLimit === 15))
assert.deepEqual(mainBlockRun({ name: "Max bouldering", type: "sequence" }), { copies: 3, timeLimit: 15 })
assert.deepEqual(mainBlockRun({ name: "Project Bouldering", type: "project_bouldering" }), { copies: 2 })

// workout 5: Base 1 is the sequence one
w = buildPlanWorkout(plan, spec(5), library, exercises, [], "green")
assert.equal((w.blocks[w.blocks.length - 1] as any).libraryBlockId, "b1")

// missing library block → left out with a warning
w = buildPlanWorkout({ ...plan, hasSc: false }, spec(3), library.filter((r) => r.name !== "Power boulders"), exercises, [], "green")
assert.deepEqual(types(w), ["constraint_warmup", "constraint_warmup", "constraint_warmup", "free_session", "free_session"])
assert.equal(w.warnings.length, 1)

// ── conditioning only: no climbing, S&C on the same focus cycle ──
// (an old conditioning plan: no traits, its start type sets the cycle)
const condPlan: PlanShape = { ...plan, kind: "conditioning", traits: null, focus: null, startType: "power_endurance" }
const condSpecs = [1, 2, 3, 4, 11].map((i) => workoutSpec(condPlan, i, [], i === 11 ? "2026-11-10" : start))
assert.deepEqual(condSpecs.map((x) => x.scFocus), ["hypertrophy", "explosiveness", "max_force", "hypertrophy", "explosiveness"])
assert.ok(condSpecs.every((x) => x.mainBlock === null && x.warmup === "none" && !x.withTest)) // no Density test either
assert.equal(mainTypeLabel(condSpecs[0].mainType, "conditioning"), "Hypertrophy")
assert.equal(mainTypeLabel(condSpecs[0].mainType), "Power endurance")
// a Fear management focus left behind doesn't bring the route exploration back
assert.equal(workoutSpec({ ...condPlan, focus: "fear_management" }, 1, [], start).warmup, "none")
w = buildPlanWorkout(condPlan, condSpecs[0], library, exercises, [], "green")
assert.deepEqual(w.warnings, [])
assert.ok(w.blocks.length > 0 && w.blocks.every((b: any) => b.type === "strength_conditioning"))
assert.deepEqual(w.homework, [])
assert.ok(!hasBuiltMainBlock(JSON.stringify(w.blocks)))
assert.ok(hasBuiltMainBlock(JSON.stringify(buildPlanWorkout(plan, spec(1), library, exercises, [], null).blocks)))

// up to 6 patterns on conditioning plans (4 on climbing ones): 2 blocks of three
assert.equal(scPatternMax("conditioning"), 6); assert.equal(scPatternMax("climbing"), 4); assert.equal(scPatternMax(null), 4)
const six = [
  { movementType: "push", exerciseIds: ["p1"] }, { movementType: "carry_grip", exerciseIds: [] },
  { movementType: "pull_vertical", exerciseIds: ["pv1"] }, { movementType: "pull_horizontal", exerciseIds: ["ph1"] },
  { movementType: "squat", exerciseIds: ["sq2"] }, { movementType: "hinge", exerciseIds: ["h1"] },
] as PlanShape["scPatterns"]
// squat + hinge share block 2 (of 3): they stay
assert.deepEqual(orderPatterns(six).map((p) => p.movementType), ["push", "carry_grip", "pull_vertical", "pull_horizontal", "squat", "hinge"])
// 5 = 3 + 2: squat in block 1, hinge in block 2 → unchanged
assert.deepEqual(orderPatterns([six[2], six[3], six[4], six[5], six[0]]).map((p) => p.movementType), ["pull_vertical", "pull_horizontal", "squat", "hinge", "push"])
const sixLib = [...exercises, ex("pv1", "Pull-ups", "pull_vertical"), ex("ph1", "Rows", "pull_horizontal")]
const sixPlan: PlanShape = { ...condPlan, hasMobility: true, scPatterns: six }
const sixSc = buildScBlocks(sixPlan, workoutSpec(sixPlan, 1, [], start), sixLib, [])
assert.deepEqual(sixSc.warnings, [])
assert.deepEqual(sixSc.blocks.map((b) => b.blockName), ["S&C 1", "S&C 2", "Mobility"])
assert.deepEqual(sixSc.blocks.map((b) => b.exercises.length), [4, 4, 2]) // a held mobility in blocks 1–2
assert.ok(names(sixSc.blocks[1]).includes("Split Squat") && names(sixSc.blocks[1]).includes("KettleBell Deadlift"))

// ── built-but-not-done workouts count as "last time" ──
const done = { $id: "s1", $createdAt: "2026-10-06T18:00:00Z", userId: "a", attempts: "[]",
  protocol: JSON.stringify([{ type: "constraint_warmup", blockName: "Silent Feet", libraryBlockId: "sf" }]) }
const builtW1 = { $id: "w1", $createdAt: "2026-10-05T09:00:00Z", blocks: "[]" }                  // done since
const builtW3 = { $id: "w3", $createdAt: "2026-10-07T09:00:00Z", blocks: JSON.stringify([
  { type: "constraint_warmup", blockName: "foot moves", libraryBlockId: "fm" },
  { type: "constraint_warmup", blockName: "One foot only", libraryBlockId: "of" },
  { type: "constraint_warmup", blockName: "Silent Feet", libraryBlockId: "sf" },
]) }
const merged = withUpcomingWorkouts([done] as any, [builtW1, builtW3])
assert.deepEqual(merged.map((s) => s.$id), ["upcoming-w3", "s1"])
// the next constraints workout avoids w3's three, even though w3 isn't done yet
const lib2 = [...library, row("nr", "constraint_warmup", "No Re-Adjustment"), row("rh", "constraint_warmup", "Relax the Hand"),
  row("sfnr", "constraint_warmup", "Silent Feet & No Re-Adjustment")]
w = buildPlanWorkout(plan, spec(5), lib2, exercises, merged, "green")
const next = w.blocks.filter((b: any) => b.type === "constraint_warmup").map((b: any) => b.libraryBlockId).sort()
assert.deepEqual(next, ["nr", "rh", "sfnr"])

// ── ladder exercises: the plan prescribes the step the workout will suggest ──
// Knee push-up → Push-ups → Archer push-up; the plan's pick is Push-ups.
const ladderLib: any[] = exercises.map((e) => e.$id === "p1"
  ? { ...e, loadMode: "level", levels: [{ exerciseId: "ap", name: "Archer push-up" }] }
  : e)
ladderLib.push(
  ex("kp", "Knee push-up", "push", { loadMode: "level", levels: [{ exerciseId: "p1", name: "Push-ups" }, { exerciseId: "ap", name: "Archer push-up" }] }),
  ex("ap", "Archer push-up", "push", { loadMode: "level" }),
)
// One max force session with `rounds` logged at `level` (exercise id, name).
const pushSession = (id: string, date: string, level: [string, string], reps: string[], rpe: string) => ({
  $id: id, $createdAt: date, userId: "a",
  protocol: JSON.stringify([{ type: "strength_conditioning", exercises: [{ name: "Push-ups", exerciseId: "p1", focus: "max_force", reps: "4-6" }] }]),
  attempts: JSON.stringify(reps.map((r, i) => ({
    type: "strength_conditioning", blockIndex: 0,
    scData: { exerciseId: level[0], exerciseName: level[1], round: i + 1, rpe, repsCompleted: r, focus: "max_force" },
  }))),
})
const pushOf = (sessions: any[]) => buildScBlocks(plan, spec(1), ladderLib, sessions).blocks
  .flatMap((b) => b.exercises).find((e) => e.movementType === "push")!
// no history → the plan's pick
assert.equal(pushOf([]).name, "Push-ups")
// the athlete is on Archer push-ups and holding there → the plan says Archer push-up
const onArcher = [pushSession("s1", "2026-10-01T10:00:00Z", ["ap", "Archer push-up"], ["5", "5", "4"], "8")]
assert.equal(pushOf(onArcher).exerciseId, "ap")
// …and it's what the workout suggests for that block exercise (same rule)
for (const sessions of [[], onArcher, [pushSession("s1", "2026-10-01T10:00:00Z", ["p1", "Push-ups"], ["6", "6", "6"], "6")],
  [pushSession("s1", "2026-10-01T10:00:00Z", ["kp", "Knee push-up"], ["2", "1", "1"], "10")]]) {
  const prescribed = pushOf(sessions)
  const suggested = planFromHistory(prescribed, sessions as any, ladderLib, "kg").next?.level?.exerciseId
  assert.ok(!suggested || suggested === prescribed.exerciseId, `workout suggests ${suggested}, plan says ${prescribed.exerciseId}`)
}

// ── S&C focus toggles (coach 2026-11-12, option A) ──
assert.equal(effectiveFocus("hypertrophy", null), "hypertrophy")
assert.equal(effectiveFocus("hypertrophy", []), "hypertrophy")
assert.equal(effectiveFocus("hypertrophy", ["max_force", "explosiveness"]), "max_force")
assert.equal(effectiveFocus("hypertrophy", ["explosiveness"]), "explosiveness")
assert.equal(effectiveFocus("max_force", ["hypertrophy", "explosiveness"]), "hypertrophy")
assert.equal(effectiveFocus("max_force", ["explosiveness"]), "explosiveness")
assert.equal(effectiveFocus("explosiveness", ["max_force", "hypertrophy"]), "max_force")
assert.equal(effectiveFocus("explosiveness", ["hypertrophy"]), "hypertrophy")
// workoutSpec uses it; old plans (no scFocuses) unchanged
const noPower = { ...plan, scFocuses: ["max_force", "hypertrophy"] } as PlanShape
const focusTypes = [1, 2, 3].map((i) => workoutSpec(plan, i, [], start).scFocus)
assert.ok(focusTypes.includes("explosiveness"))
assert.ok(![1, 2, 3].map((i) => workoutSpec(noPower, i, [], start).scFocus).includes("explosiveness"))
const onlyHyp = { ...plan, scFocuses: ["hypertrophy"] } as PlanShape
assert.deepEqual([1, 2, 3].map((i) => workoutSpec(onlyHyp, i, [], start).scFocus), ["hypertrophy", "hypertrophy", "hypertrophy"])
// core / balance / joints: cycle only between the ones on; only explosiveness on → max force
assert.deepEqual([1, 3, 5, 7].map((i) => noPowerFocusFor(i)), ["max_force", "hypertrophy", "max_force", "hypertrophy"])
assert.deepEqual([1, 3, 5].map((i) => noPowerFocusFor(i, ["hypertrophy", "explosiveness"])), ["hypertrophy", "hypertrophy", "hypertrophy"])
assert.deepEqual([1, 3].map((i) => noPowerFocusFor(i, ["explosiveness"])), ["max_force", "max_force"])
// conditioning plan label follows the effective focus
assert.equal(mainTypeLabel("power", "conditioning", ["max_force", "hypertrophy"]), "Max force")

console.log("all plan-workout tests passed")

// ── builder: an added exercise takes the block's shared focus ──
{
  const pu: any = { type: "reps", name: "Pull Ups", unit: "reps", movementType: "pull_vertical", reps: "" }
  assert.deepEqual(inheritFocus(pu, [{ focus: "hypertrophy", movementType: "squat" }, { movementType: "mobility" }]), { ...pu, focus: "hypertrophy", reps: "8-12" })
  assert.equal(inheritFocus(pu, [{ focus: "hypertrophy" }, { focus: "max_force" }]), pu)   // no shared focus
  assert.equal(inheritFocus(pu, []), pu)
  const core: any = { ...pu, movementType: "core" }
  assert.equal(inheritFocus(core, [{ focus: "explosiveness" }]), core)                        // core has no explosiveness
  const mob: any = { ...pu, movementType: "mobility" }
  assert.equal(inheritFocus(mob, [{ focus: "max_force" }]), mob)
}

// ── the coach changing one workout's focus, and swaps in the builder (2026-12-06) ──
{
  const { mainBlockForType, specWithType, MAIN_BLOCKS: MB } = await import("@/utils/planRotation")
  const { carryHomework, planPartOf, replacePlanParts } = await import("@/utils/planWorkout")
  const row = (planIndex: number, blocks: { blockName: string; type: string }[]) =>
    ({ planIndex, createdAt: `2026-10-${String(planIndex).padStart(2, "0")}T10:00:00Z`, blocks: JSON.stringify(blocks) })
  // Nothing built: the first block of the type.
  assert.deepEqual(mainBlockForType("strength", []), MB.strength[0])
  // Project used once: Max next; both once, the one not used last.
  const projectOnce = [row(1, [{ blockName: "Project Bouldering", type: "project_bouldering" }])]
  assert.deepEqual(mainBlockForType("strength", projectOnce), MB.strength[1])
  const both = [...projectOnce, row(4, [{ blockName: "Max bouldering", type: "sequence" }])]
  assert.deepEqual(mainBlockForType("strength", both), MB.strength[0])
  assert.deepEqual(mainBlockForType("power", both), MB.power[0])

  // specWithType: back to the rotation's own type gives its own spec; another
  // type gets that type's block and S&C focus.
  const rot = workoutSpec({ ...plan, focus: "strength" }, 1, [], start)
  assert.equal(rot.mainType, "strength")
  const toPower = specWithType(rot, "power", plan, [])
  assert.equal(toPower.mainType, "power")
  assert.deepEqual(toPower.mainBlock, MB.power[0])
  assert.equal(toPower.scFocus, "explosiveness")
  assert.deepEqual(specWithType(rot, "strength", plan, []), { mainType: "strength", mainBlock: rot.mainBlock, structure: null, scFocus: rot.scFocus, constraints: rot.constraints })
  // Only the focuses the plan has on.
  assert.equal(specWithType(rot, "power", { scFocuses: ["max_force", "hypertrophy"] }, []).scFocus, "max_force")

  // A slot built with another type's block doesn't count for its own type's rotation.
  const strengthPlan: PlanShape = { ...plan, focus: "strength" }
  const swapped = [
    row(1, [{ blockName: "Project Bouldering", type: "project_bouldering" }]),
    row(4, [{ blockName: "Power boulders", type: "free_session" }]), // coach made workout 4 a power day
  ]
  assert.deepEqual(workoutSpec(strengthPlan, 7, swapped, start).mainBlock, MB.strength[1])

  // Parts of a plan workout's blocks.
  assert.equal(planPartOf({ type: "strength_conditioning" }), "sc")
  assert.equal(planPartOf({ type: "constraint_warmup", blockName: "Ghost Holds" }), "warmup")
  assert.equal(planPartOf({ type: "intervals", blockName: "1 on 1 off" }), "warmup")
  assert.equal(planPartOf({ type: "route_exploration" }), "warmup")
  assert.equal(planPartOf({ type: "sequence", blockName: "Max bouldering" }), "main")
  assert.equal(planPartOf({ type: "free_session", blockName: "Coordination boulders" }), "main")
  assert.equal(planPartOf({ type: "free_session", blockName: "Stretching" }), null)

  assert.equal(planPartOf({ type: "free_session", blockName: "Feet use", planBlock: "feet_use" }), "warmup")
  assert.equal(planPartOf({ type: "free_session", blockName: "Fall practice", planBlock: "fall_practice" }), "warmup")

  // Same layout (Alternate, S&C at the start): only the changed part is
  // replaced, where it was; the coach's own block stays.
  type B = { type: string; blockName?: string; kind?: string; planBlock?: string; id: string }
  const ids = (bs: B[]) => bs.map((b) => b.id).join(",")
  const cur: B[] = [
    { id: "s1", type: "strength_conditioning" },
    { id: "w1", type: "constraint_warmup", blockName: "A" },
    { id: "w2", type: "constraint_warmup", blockName: "B" },
    { id: "mine", type: "free_session", blockName: "Stretching" },
    { id: "m1", type: "sequence", blockName: "Max bouldering" },
    { id: "m2", type: "sequence", blockName: "Max bouldering" },
  ]
  const gen: B[] = [
    { id: "S1", type: "strength_conditioning" },
    { id: "I1", type: "intervals", blockName: "1 on 1 off", kind: "warmup" },
    { id: "P1", type: "free_session", blockName: "Power boulders" },
    { id: "C1", type: "free_session", blockName: "Coordination boulders" },
  ]
  assert.equal(ids(replacePlanParts(cur, gen, ["warmup"])), "s1,I1,mine,m1,m2")
  assert.equal(ids(replacePlanParts(cur, gen, ["main", "sc"])), "S1,w1,w2,mine,P1,C1")
  assert.equal(ids(replacePlanParts(cur, gen, ["sc"])), "S1,w1,w2,mine,m1,m2")
  // Homework marks follow a rebuilt part: the S&C marked, then rebuilt.
  const sorted = (set: Set<string>) => [...set].sort().join(",")
  assert.equal(sorted(carryHomework(cur, replacePlanParts(cur, gen, ["sc"]), new Set(["s1", "mine"]))), "S1,mine")
  // A part that wasn't rebuilt keeps its marks; a rebuilt part with none gets none.
  assert.equal(sorted(carryHomework(cur, replacePlanParts(cur, gen, ["sc"]), new Set(["w1"]))), "w1")
  // A marked block taken out (no part) loses its mark.
  assert.equal(sorted(carryHomework(cur, cur.filter((b) => b.id !== "mine"), new Set(["mine", "s1"]))), "s1")

  // Fixed order: block 1, S&C, then the rest. Strength → Power endurance
  // keeps the layout, each run of blocks replaced where it is.
  const fixedCur: B[] = [
    { id: "w1", type: "constraint_warmup", blockName: "A" },
    { id: "f", type: "free_session", blockName: "Fall practice", planBlock: "fall_practice" },
    { id: "mine", type: "free_session", blockName: "Stretching" },
    { id: "pb1", type: "project_bouldering", blockName: "Project Bouldering" },
    { id: "s1", type: "strength_conditioning" },
    { id: "mb", type: "sequence", blockName: "Max bouldering" },
    { id: "pb2", type: "project_bouldering", blockName: "Project Bouldering" },
  ]
  const peGen: B[] = [
    { id: "W1", type: "constraint_warmup", blockName: "A" },
    { id: "F", type: "free_session", blockName: "Fall practice", planBlock: "fall_practice" },
    { id: "PB", type: "project_bouldering", blockName: "Project Bouldering" },
    { id: "S1", type: "strength_conditioning" },
    { id: "44", type: "four_by_four", blockName: "Power endurance - 4x4" },
    { id: "B1", type: "sequence", blockName: "Base 1" },
  ]
  assert.equal(ids(replacePlanParts(fixedCur, peGen, ["main", "sc"])), "w1,f,mine,PB,S1,44,B1")
  assert.equal(ids(replacePlanParts(fixedCur, peGen, ["sc"])), "w1,f,mine,pb1,S1,mb,pb2")
  // The route exploration day is a new layout (exploration first, a Project
  // bouldering less, S&C right after it): the generated order, with the
  // coach's S&C in its slot and their own block still after the warm-up.
  const exploGen: B[] = [
    { id: "E", type: "route_exploration" },
    { id: "S1", type: "strength_conditioning" },
    { id: "MB", type: "sequence", blockName: "Max bouldering" },
    { id: "PB", type: "project_bouldering", blockName: "Project Bouldering" },
  ]
  const withExplo = replacePlanParts(fixedCur, exploGen, ["warmup", "main"])
  assert.equal(ids(withExplo), "E,mine,s1,MB,PB")
  // …and back: the warm-up, Fall practice and block 1 come back in front of S&C.
  const backGen: B[] = [
    { id: "W1", type: "constraint_warmup", blockName: "A" },
    { id: "F", type: "free_session", blockName: "Fall practice", planBlock: "fall_practice" },
    { id: "PB1", type: "project_bouldering", blockName: "Project Bouldering" },
    { id: "S1", type: "strength_conditioning" },
    { id: "MB", type: "sequence", blockName: "Max bouldering" },
    { id: "PB2", type: "project_bouldering", blockName: "Project Bouldering" },
  ]
  assert.equal(ids(replacePlanParts(withExplo, backGen, ["warmup", "main"])), "W1,F,mine,PB1,s1,MB,PB2")
  // A kept part the coach changed: fewer blocks leave slots empty, more go after its last one.
  const twoSc: B[] = [...fixedCur.slice(0, 5), { id: "s2", type: "strength_conditioning" }, ...fixedCur.slice(5)]
  assert.equal(ids(replacePlanParts(twoSc, exploGen, ["warmup", "main"])), "E,mine,s1,s2,MB,PB")
  const noSc = fixedCur.filter((b) => b.id !== "s1")
  assert.equal(ids(replacePlanParts(noSc, exploGen, ["warmup", "main"])), "E,mine,MB,PB")
  // The tests (no part) ride first in the builder and stay first.
  const withTests: B[] = [{ id: "dt", type: "exploration_session", blockName: "Density test" }, ...fixedCur]
  assert.equal(ids(replacePlanParts(withTests, exploGen, ["warmup", "main"])), "dt,E,mine,s1,MB,PB")
}

console.log("planWorkout tests: focus change + builder swaps OK")

// ── plans without a focus: a session cycle plus switches (plan redesign, Federico 2026-12-10) ──
{
  const R = await import("@/utils/planRotation")
  const T = await import("@/utils/planTraits")
  const { planBlockDraft } = await import("@/utils/planWorkout")
  const { PLAN_BLOCK_TEXT } = await import("@/utils/planDrills")
  const D = T.DEFAULT_TRAITS

  // traits: stored as JSON, anything odd falls back to the defaults
  assert.equal(T.parseTraits(null), null)
  assert.equal(T.parseTraits(""), null)
  assert.equal(T.parseTraits("{bad"), null)
  assert.equal(T.parseTraits("[]"), null)
  assert.deepEqual(T.parseTraits(T.serializeTraits(D)), D)
  assert.deepEqual(T.parseTraits("{}"), D)
  assert.deepEqual(T.parseTraits('{"cycle":["power","bogus","power_endurance","strength","power","strength"]}')!.cycle,
    ["power", "power_endurance", "strength", "power"])                                  // 1 to 4 known types
  assert.deepEqual(T.parseTraits('{"cycle":[]}')!.cycle, D.cycle)
  assert.deepEqual(T.parseTraits('{"mainBlocks":"x","scPosition":"y","constraints":"z","technique":"w","exploration":"yes","mental":"yes"}'), D)
  // the doc's example, key for key
  const endurance = { ...D, cycle: ["power_endurance", "power_endurance", "power"] as MainType[], technique: "feet_use" as const }
  assert.equal(T.serializeTraits(endurance),
    '{"cycle":["power_endurance","power_endurance","power"],"mainBlocks":"fixed","scPosition":"after_first","constraints":"session","technique":"feet_use","exploration":true,"mental":false}')

  // presets: not stored, found from the cycle
  assert.deepEqual(T.CYCLE_PRESETS.map((p) => p.label), ["Balanced", "Endurance", "Strength", "Power"])
  assert.equal(T.presetFor(endurance.cycle)?.label, "Endurance")
  assert.equal(T.presetFor(D.cycle)?.key, "balanced")
  assert.equal(T.presetFor(["strength", "power"]), null)                                 // Custom
  assert.equal(T.traitsSummary({ ...endurance, mental: true }), "Endurance · Feet use · Mental · Exploration")
  assert.equal(T.traitsSummary({ ...D, cycle: ["strength", "power"] }), "Strength → Power · Exploration")
  assert.equal(T.traitsSummary({ ...D, mainBlocks: "alternate", scPosition: "start", constraints: "technique", exploration: false }),
    "Balanced · Alternate · S&C first · Technique constraints")
  assert.equal(T.traitsSummary({ ...D, scPosition: "start" }, false), "Balanced · Exploration") // no S&C, no "S&C first"

  // old plans, read without rewriting them
  assert.deepEqual(T.traitsFromLegacy("technique", null), { ...D, constraints: "technique" })
  assert.deepEqual(T.traitsFromLegacy("fear_management", "power"), { ...D, cycle: ["power", "strength", "power_endurance"], mental: true })
  assert.deepEqual(T.traitsFromLegacy("strength", "power_endurance"), { ...D, cycle: ["power_endurance", "power", "strength"] })
  assert.deepEqual(T.traitsFromLegacy(null, null), D)                                    // made before v2: the default cycle
  assert.deepEqual(T.planTraits({ traits: endurance, focus: "technique" }), endurance)   // its own traits win
  assert.equal(T.constraintPillarFor(D, "power"), "power")
  assert.equal(T.constraintPillarFor(D, "power_endurance"), "strength_power_endurance")
  assert.equal(T.constraintPillarFor({ constraints: "technique" }, "power"), "technique")

  const lib: any[] = [
    ...library,
    row("fa", "constraint_warmup", "Feet on air"), row("hh", "constraint_warmup", "Hover hands"), row("sl", "constraint_warmup", "Sloth"),
    row("dh", "constraint_warmup", "Double hands"), row("oh", "constraint_warmup", "One hand only"),
  ]
  const label = (b: any) => b.type === "strength_conditioning" ? "S&C" : b.type === "constraint_warmup" ? "C" : (b.blockName ?? "").trim()
  const order = (w: { blocks: any[] }) => w.blocks.map(label).filter((x, i, all) => !(x === "S&C" && all[i - 1] === "S&C"))
  const make = (traits: Partial<PlanTraitsT>, more: Partial<PlanShape> = {}): PlanShape => ({ ...plan, traits: { ...D, ...traits }, ...more })
  type PlanTraitsT = import("@/utils/planTraits").PlanTraits
  const tuesday = "2026-10-06", monday = start
  const build = (p: PlanShape, i: number, today: string, built: BuiltPlanWorkout[] = []) => {
    const sp = workoutSpec(p, i, built, today)
    return { spec: sp, w: buildPlanWorkout(p, sp, lib, exercises, [], "green") }
  }

  // ── Fixed order (the default): each block once, S&C right after the first ──
  const fixedPlan = make({ exploration: false })
  let r = build(fixedPlan, 1, monday)
  assert.equal(r.spec.mainBlocks, "fixed")
  assert.deepEqual(r.spec.mainBlock, R.MAX_BOULDERING)
  assert.equal(r.spec.constraints, "strength_power_endurance")                           // follows the session
  assert.deepEqual(r.w.warnings, [])
  assert.deepEqual(order(r.w), ["C", "C", "C", "Project Bouldering", "S&C", "Max bouldering", "Project Bouldering"])
  // Strength & PE's list (Feet on air never on orange, the first colour from green: another one takes its place)
  const sPe = r.w.blocks.filter((b: any) => b.type === "constraint_warmup").map((b: any) => b.libraryBlockId)
  assert.ok(sPe.includes("hh") && sPe.includes("sl") && !sPe.some((id: string) => ["fm", "of", "sf"].includes(id)), sPe.join())
  assert.equal((r.w.blocks.find((b: any) => b.blockName === "Max bouldering") as any).timeLimit, 15) // 1 × 15 min
  assert.deepEqual(r.w.homework.map((b: any) => b.blockName), ["Density test", "Benchmark"]) // tests stay homework
  r = build(fixedPlan, 2, monday)
  assert.deepEqual(order(r.w), ["1 on 1 off", "Project Bouldering", "S&C", "Power endurance - 4x4", "Base 1"])
  r = build(fixedPlan, 3, monday)
  assert.deepEqual(order(r.w), ["C", "C", "C", "Power boulders", "S&C", "Coordination boulders", "Project Bouldering"])
  assert.deepEqual(r.w.blocks.filter((b: any) => b.type === "constraint_warmup").map((b: any) => b.libraryBlockId).sort(), ["dh", "gh", "oh"]) // Power's list
  assert.deepEqual(r.w.blocks.filter((b: any) => b.type === "free_session").map((b: any) => b.timeLimit), [15, 15])
  // as before: S&C at the start; one constraint list for the whole plan
  assert.deepEqual(order(build(make({ exploration: false, scPosition: "start" }), 1, monday).w),
    ["S&C", "C", "C", "C", "Project Bouldering", "Max bouldering", "Project Bouldering"])
  r = build(make({ exploration: false, constraints: "technique" }), 3, monday)
  assert.equal(r.spec.constraints, "technique")
  assert.deepEqual(r.w.blocks.filter((b: any) => b.type === "constraint_warmup").map((b: any) => b.libraryBlockId).sort(), ["fm", "of", "sf"])
  // no S&C: the blocks follow each other
  assert.deepEqual(order(build(make({ exploration: false }, { hasSc: false }), 2, monday).w), ["1 on 1 off", "Project Bouldering", "Power endurance - 4x4", "Base 1"])

  // ── the route exploration day (option A): first, the whole warm-up, in place of the first Project bouldering ──
  const allOn = make({ technique: "feet_use", mental: true })
  r = build(allOn, 1, tuesday)
  assert.equal(r.spec.warmup, "exploration")
  assert.equal(r.spec.fallPractice, false)
  assert.deepEqual(order(r.w), ["Route exploration", "S&C", "Max bouldering", "Project Bouldering"])
  assert.deepEqual(order(build(make({ cycle: ["power_endurance"] }), 1, tuesday).w), ["Route exploration", "S&C", "Power endurance - 4x4", "Base 1"])
  assert.deepEqual(order(build(make({ cycle: ["power"] }), 1, tuesday).w), ["Route exploration", "Power boulders", "S&C", "Coordination boulders"])
  // S&C at the start: right after the exploration (coach 2026-11-05)
  assert.deepEqual(order(build(make({ cycle: ["power"], scPosition: "start" }), 1, tuesday).w), ["Route exploration", "S&C", "Power boulders", "Coordination boulders"])
  // Alternate (as before): the exploration is the warm-up, the main block still runs twice
  assert.deepEqual(order(build(make({ mainBlocks: "alternate", scPosition: "start" }), 1, tuesday).w),
    ["Route exploration", "S&C", "Project Bouldering", "Project Bouldering"])
  // never on a Monday (route setting)
  assert.equal(build(allOn, 1, monday).spec.warmup, "drill")

  // ── a week by week run: the Endurance preset, Feet use, Mental, exploration ──
  const endPlan = make({ cycle: ["power_endurance", "power_endurance", "power"], technique: "feet_use", mental: true })
  const days = ["2026-10-06", "2026-10-08", "2026-10-13", "2026-10-15"] // Tue, Thu, Tue, Thu
  const done: BuiltPlanWorkout[] = []
  const runs: string[][] = []
  days.forEach((day, i) => {
    const x = build(endPlan, i + 1, day, done)
    runs.push(order(x.w))
    done.push({ planIndex: i + 1, createdAt: `${day}T15:00:00Z`, blocks: JSON.stringify(x.w.blocks) })
  })
  assert.deepEqual(runs, [
    ["Route exploration", "S&C", "Power endurance - 4x4", "Base 1"],
    ["Feet use", "Fall practice", "Project Bouldering", "S&C", "Power endurance - 4x4", "Base 1"],
    ["Route exploration", "Power boulders", "S&C", "Coordination boulders"],
    ["Feet use", "Fall practice", "Project Bouldering", "S&C", "Power endurance - 4x4", "Base 1"],
  ])
  // the built workouts read as their sessions, Project bouldering or not
  assert.deepEqual(done.map((w) => R.builtSessionType(w.blocks)), ["power_endurance", "power_endurance", "power", "power_endurance"])
  assert.equal(R.builtMainType(3, done[2].blocks), "power")
  assert.deepEqual(done.map((w) => R.builtWarmupKind(w.blocks)), ["exploration", "drill", "exploration", "drill"])
  // the drill and Fall practice blocks
  const fu = JSON.parse(done[1].blocks!)
  assert.deepEqual([fu[0].type, fu[0].planBlock, fu[0].timeLimit, fu[0].adaptation], ["free_session", "feet_use", 15, "technique"])
  assert.ok(fu[0].description.includes("**opposite foot**"))
  assert.equal(fu[0].skippable, undefined)
  assert.deepEqual([fu[1].planBlock, fu[1].skippable, fu[1].timeLimit, fu[1].adaptation], ["fall_practice", true, 15, "fear_management"])
  assert.equal(fu[1].notePrompt, "What was your goal, and how did it go?")
  // a library block of the same name rewords it; it stays the plan's drill
  const own = planBlockDraft("feet_use", [row("own", "free_session", "Feet use", { description: "Coach words" })]) as any
  assert.deepEqual([own.description, own.planBlock, own.timeLimit, own.libraryBlockId, own.adaptation], ["Coach words", "feet_use", 15, "own", "technique"])
  assert.equal((planBlockDraft("fall_practice", []) as any).description, PLAN_BLOCK_TEXT.fall_practice.description)

  // ── Dynos: day A and day B alternate ──
  const dyn = make({ technique: "dynos", exploration: false })
  const dynDone: BuiltPlanWorkout[] = []
  const dynKeys: (string | null)[] = []
  for (let i = 1; i <= 3; i++) {
    const x = build(dyn, i, monday, dynDone)
    dynKeys.push(x.spec.drill)
    dynDone.push({ planIndex: i, createdAt: `2026-10-0${4 + i}T10:00:00Z`, blocks: JSON.stringify(x.w.blocks) })
  }
  assert.deepEqual(dynKeys, ["dynos_a", "dynos_b", "dynos_a"])
  assert.ok((JSON.parse(dynDone[0].blocks!)[0].description as string).startsWith("Warm up: **10 easy moves**"))

  // ── constraints and 1 on 1 off take turns around the exploration days ──
  const turns = make({})
  const turnDone: BuiltPlanWorkout[] = []
  const kinds: string[] = []
  ;["2026-10-06", "2026-10-08", "2026-10-13", "2026-10-15", "2026-10-20", "2026-10-22"].forEach((day, i) => {
    const x = build(turns, i + 1, day, turnDone)
    kinds.push(x.spec.warmup)
    turnDone.push({ planIndex: i + 1, createdAt: `${day}T15:00:00Z`, blocks: JSON.stringify(x.w.blocks) })
  })
  assert.deepEqual(kinds, ["exploration", "one_on_one_off", "exploration", "constraints", "exploration", "one_on_one_off"])

  // ── Alternate with a cycle of its own: each type's blocks still alternate ──
  const altEnd = make({ mainBlocks: "alternate", cycle: ["power_endurance", "power_endurance", "power"], exploration: false })
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((i) => workoutSpec(altEnd, i, [], monday).mainBlock?.name),
    ["Power endurance - 4x4", "Base 1", "Power boulders", "Power endurance - 4x4", "Base 1", "Power boulders"])
  // a Fixed workout built before a switch to Alternate counts as its session's
  assert.equal(R.builtSessionType(JSON.stringify([{ type: "project_bouldering", blockName: "Project Bouldering" }])), "strength")
  assert.equal(R.builtSessionType(JSON.stringify([{ type: "strength_conditioning" }])), null)

  // ── the coach changing one workout ──
  const rot = workoutSpec(fixedPlan, 1, [], monday)
  const toPower = R.specWithType(rot, "power", fixedPlan, [])
  assert.deepEqual(toPower, { mainType: "power", mainBlock: R.POWER_BOULDERS, structure: null, scFocus: "explosiveness", constraints: "power" })
  assert.deepEqual(order(buildPlanWorkout(fixedPlan, { ...rot, ...toPower }, lib, exercises, [], "green")),
    ["C", "C", "C", "Power boulders", "S&C", "Coordination boulders", "Project Bouldering"])
  assert.equal(R.specWithType(rot, "power", make({ constraints: "technique" }), []).constraints, "technique") // one list stays
  // the warm-up ⇄: the plan's kinds; the drill and Fall practice follow
  assert.deepEqual(R.warmupKindsFor(make({})), ["constraints", "one_on_one_off", "exploration"])
  assert.deepEqual(R.warmupKindsFor(make({ technique: "foot_swaps" })), ["drill", "exploration"])
  assert.deepEqual(R.warmupKindsFor(make({ technique: "foot_swaps", exploration: false })), ["drill"])
  assert.deepEqual(R.warmupKindsFor({ ...plan, kind: "conditioning" }), [])
  const mondaySpec = workoutSpec(allOn, 1, [], monday)
  assert.deepEqual([mondaySpec.warmup, mondaySpec.drill, mondaySpec.fallPractice], ["drill", "feet_use", true])
  const toExplo = { ...mondaySpec, ...R.specWithWarmup(mondaySpec, "exploration", allOn, []) }
  assert.deepEqual([toExplo.drill, toExplo.fallPractice], [null, false])
  assert.deepEqual(order(buildPlanWorkout(allOn, toExplo, lib, exercises, [], "green")), ["Route exploration", "S&C", "Max bouldering", "Project Bouldering"])
  const backToDrill = R.specWithWarmup(toExplo, "drill", allOn, [])
  assert.deepEqual([backToDrill.drill, backToDrill.fallPractice], ["feet_use", true])
  assert.deepEqual(R.specWithWarmup(mondaySpec, "constraints", make({ mental: false }), []), { warmup: "constraints", drill: null, fallPractice: false })

  // ── conditioning plans: S&C only, the cycle sets the focus ──
  const cond = make({ cycle: ["power", "strength"], mental: true, technique: "dynos" }, { kind: "conditioning" })
  const cs = [1, 2, 3].map((i) => workoutSpec(cond, i, [], tuesday))
  assert.deepEqual(cs.map((x) => x.scFocus), ["explosiveness", "max_force", "explosiveness"])
  assert.ok(cs.every((x) => x.warmup === "none" && !x.fallPractice && !x.drill && !x.mainBlock && !x.constraints))
  assert.ok(buildPlanWorkout(cond, cs[0], lib, exercises, [], "green").blocks.every((b: any) => b.type === "strength_conditioning"))

  // ── old plans now: new defaults, no rewrite ──
  const oldTech: PlanShape = { ...plan, traits: null, focus: "technique" }
  r = build(oldTech, 1, monday)
  assert.deepEqual([r.spec.mainBlocks, r.spec.scPosition, r.spec.warmup, r.spec.constraints], ["fixed", "after_first", "constraints", "technique"])
  assert.equal(build(oldTech, 1, tuesday).spec.warmup, "exploration")                   // exploration for every plan
  const oldMental: PlanShape = { ...plan, traits: null, focus: "fear_management", startType: "power" }
  r = build(oldMental, 1, monday)
  assert.deepEqual([r.spec.mainType, r.spec.fallPractice, r.spec.constraints], ["power", true, "power"])
  // made before v2 (no focus): builds again, on the default cycle
  r = build({ ...plan, traits: null, focus: null }, 1, monday)
  assert.equal(r.spec.mainType, "strength")
  assert.ok(r.w.blocks.length > 0)
}

console.log("planWorkout tests: plans without a focus OK")
