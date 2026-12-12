// Tests for the route exploration (utils/routeExploration.ts) and where the
// training plan puts it (utils/planRotation.ts, utils/planWorkout.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/routeExploration.test.ts

import assert from "node:assert/strict"
import {
  EXPLORATION_DEFAULT_DESCRIPTION, explorationDescription, explorationNotes, explorationAllowed, explorationGoes, explorationStartColour, hasExplorationBlock, isMonday, mondayOf,
  nextExplorationColour, notSentColours, summarizeExploration, routePoints, explorationPoints, formatPoints, lastExploration,
  breathAt, explorationFocusSlides, warmupColours, WENT_WELL, wentWellLabel,
} from "@/utils/routeExploration"
import { FALL_REASONS } from "@/utils/progression/projectBouldering"
import { planEndFor, workoutSpec, type BuiltPlanWorkout, type PlanShape } from "@/utils/planRotation"
import { DEFAULT_TRAITS } from "@/utils/planTraits"
import { buildPlanWorkout } from "@/utils/planWorkout"
import { summarizeSpec } from "@/utils/workoutSummary"

// ── start colour: flash, blue at least ──
assert.equal(explorationStartColour(null), "blue")
assert.equal(explorationStartColour("orange"), "blue")
assert.equal(explorationStartColour("yellow"), "yellow")

// ── part 1: up a colour only when all sent ──
const r = (colour: string, sent: boolean, tries = sent ? 1 : 3) => ({ colour, wall: "slab", sent, tries })
assert.equal(nextExplorationColour("blue", [r("blue", true), r("blue", true, 2)]), "green")
assert.equal(nextExplorationColour("blue", [r("blue", true), r("blue", false)]), null)
assert.equal(nextExplorationColour("blue", []), null)
assert.equal(nextExplorationColour("black", [r("black", true)]), null)
assert.equal(explorationGoes([r("blue", true), r("blue", true, 2), r("green", false)]), 6)

// ── warm-up chips: below the flash from blue up, the flash struck ──
const chipsOf = (c: string) => warmupColours(c).map((x) => (x.struck ? `~${x.colour}` : x.colour))
assert.deepEqual(chipsOf("red"), ["blue", "green", "yellow", "~red"]) // the mock-up
assert.deepEqual(chipsOf("green"), ["blue", "~green"])
assert.deepEqual(chipsOf("blue"), ["orange", "~blue"])
assert.deepEqual(chipsOf("black"), ["blue", "green", "yellow", "red", "~black"])
assert.deepEqual(warmupColours("pink"), [])

// ── part 2: the colours that didn't go, once each, easiest first ──
assert.deepEqual(notSentColours([r("green", false), r("blue", true), r("yellow", false), r("blue", false), r("green", false)]), ["blue", "green", "yellow"])
assert.deepEqual(notSentColours([r("blue", true), r("green", true)]), [])
assert.deepEqual(notSentColours([]), [])

// ── summary from the logged attempts ──
const sum = summarizeExploration([
  { success: true, level: "blue", wall: "placa1", tries: 1, part: 1 },
  { success: true, level: "blue", wall: "desplome", tries: 3, part: 1 },
  { success: false, level: "green", wall: "slab", tries: 3, part: 1 },
  { success: true, part: 2, fallReasons: ["beta"], notes: "hips in" },
])
assert.equal(sum.goes, 7)
assert.deepEqual(sum.byColour, [{ colour: "blue", sent: 2, tried: 2, points: 1.8 }, { colour: "green", sent: 0, tried: 1, points: 0 }])
assert.equal(sum.points, 1.8)
assert.equal(sum.topSent, "blue")
assert.equal(sum.answered, true)
assert.deepEqual(sum.reasons, ["beta"])
assert.equal(summarizeExploration([{ success: false, level: "blue", part: 1 }]).answered, false)
// Saved before "what went well" existed: not asked.
assert.equal(sum.wellAsked, false)
assert.deepEqual(sum.wentWell, [])
// Both questions answered; an empty pick still counts as asked.
{
  const both = summarizeExploration([
    { success: true, level: "blue", wall: "slab", tries: 1, part: 1 },
    { success: false, part: 2, fallReasons: ["commitment"], notes: "scared up top", wentWell: ["beta", "feet"], wellNotes: "breathing helped" },
  ])
  assert.deepEqual([both.reasons, both.wentWell, both.wellAsked, both.notes, both.wellNotes], [["commitment"], ["beta", "feet"], true, "scared up top", "breathing helped"])
  assert.equal(summarizeExploration([{ success: false, part: 2, fallReasons: [], wentWell: [] }]).wellAsked, true)
}
// One "went well" chip per "went wrong" chip, same order.
assert.deepEqual(WENT_WELL.map((w) => w.label), ["Good beta", "Clean execution", "Precise feet", "Felt fresh", "Committed"])
assert.equal(WENT_WELL.length, FALL_REASONS.length)
assert.equal(wentWellLabel("fresh"), "Felt fresh")
assert.equal(wentWellLabel("unknown"), "unknown")

assert.equal(explorationNotes("at *{colour}*. Every {colour}?", "green"), "at *Green*. Every Green?")
assert.equal(explorationNotes("at {colour}", "black"), "at Black")
// old saved default → current default; coach's own notes stay
const oldDefault = "Warm up first with *4 orange routes* before you start.\nPart 1 · Flash (25 min): try every new route of the week at your flash level: *{colour}*.\n*3 goes max* per route. Sent or not, move on to the next one.\nSent every {colour}? Go up one colour and try every route of that colour until time runs out.\nTried every {colour} and there's still time left? Go on to part 2."
assert.equal(explorationDescription(oldDefault), EXPLORATION_DEFAULT_DESCRIPTION)
assert.equal(explorationDescription(""), EXPLORATION_DEFAULT_DESCRIPTION)
assert.equal(explorationDescription(" Coach text "), "Coach text")
// the #65 default (before warm-up + breathing) → current default
const default65 = "Warm up first with *4 routes below your flash level*.\n*Don't read the routes before the timer starts.*\nPart 1 · Flash (25 min): try every new route of the week at your flash level: *{colour}*.\n*3 goes max* per route. Sent or not, move on to the next one.\n*No trying single moves*: every go starts from the start holds.\nSent every {colour}? Go up one colour and try every route of that colour until time runs out.\nTried every {colour} and there's still time left? Go on to part 2."
assert.equal(explorationDescription(default65), EXPLORATION_DEFAULT_DESCRIPTION)
assert.ok(EXPLORATION_DEFAULT_DESCRIPTION.includes("Finish early"))
const prev8 = "Warm-up (5 min): easy routes *below your flash level*.\nThen *2 min of breathing* to get your head on the wall.\n*Don't read the routes before the timer starts.*\nPart 1 · Flash (25 min): try every new route of the week at your flash level: *{colour}*.\n*3 goes max* per route. Sent or not, move on to the next one.\n*No trying single moves*: every go starts from the start holds.\nSent every {colour}? Go up one colour and try every route of that colour until time runs out.\nTried every {colour} and there's still time left? Go on to part 2."
assert.equal(explorationDescription(prev8), EXPLORATION_DEFAULT_DESCRIPTION)

// ── breathing: 4 s in, 6 s out ──
assert.deepEqual(breathAt(0), { phase: "in", progress: 0 })
assert.deepEqual(breathAt(2000), { phase: "in", progress: 0.5 })
assert.deepEqual(breathAt(4000), { phase: "out", progress: 0 })
assert.deepEqual(breathAt(7000), { phase: "out", progress: 0.5 })
assert.deepEqual(breathAt(10000), { phase: "in", progress: 0 })
assert.deepEqual(breathAt(-50), { phase: "in", progress: 0 })

// ── first-time slides carry the block's minutes ──
const slides = explorationFocusSlides({ warmup: 5, breathing: 2, flash: 25, project: 25 })
assert.equal(slides.length, 2)
assert.ok(slides[1].text.startsWith("2 minutes"))

// ── dates ──
assert.equal(isMonday("2026-11-02"), true)
assert.equal(isMonday("2026-11-05"), false)
assert.equal(mondayOf("2026-11-05"), "2026-11-02")
assert.equal(mondayOf("2026-11-08"), "2026-11-02") // Sunday belongs to the week before
assert.equal(mondayOf("2026-11-02"), "2026-11-02")

// ── allowed: not Monday, once a week ──
assert.equal(explorationAllowed("2026-11-02", []), false)
assert.equal(explorationAllowed("2026-11-03", []), true)
assert.equal(explorationAllowed("2026-11-05", [{ day: "2026-11-03", hasExploration: true }]), false)
assert.equal(explorationAllowed("2026-11-05", [{ day: "2026-11-03", hasExploration: false }]), true)
assert.equal(explorationAllowed("2026-11-10", [{ day: "2026-11-05", hasExploration: true }]), true) // last week's
assert.equal(hasExplorationBlock(JSON.stringify([{ type: "route_exploration" }])), true)
assert.equal(hasExplorationBlock(JSON.stringify([{ type: "exploration_session" }])), false)

// ── plan: every plan has the weekly exploration (2026-12-10); an old Mental plan reads as Mental on ──
const start = "2026-11-02" // a Monday
const fear: PlanShape = {
  windowStart: start, windowEnd: planEndFor(start), focus: "fear_management",
  hasSc: true, hasMobility: false, scPatterns: [{ movementType: "push", exerciseIds: ["p1"] }],
}
const built = (planIndex: number, createdAt: string, blocks: unknown[] = []): BuiltPlanWorkout =>
  ({ planIndex, createdAt, blocks: JSON.stringify(blocks) })
const exploration = [{ type: "route_exploration", blockName: "Route exploration" }]

assert.equal(workoutSpec(fear, 1, [], "2026-11-03").warmup, "exploration")   // Tuesday
// Monday: no new routes yet — constraints and 1 on 1 off take turns, as on any plan.
assert.equal(workoutSpec(fear, 1, [], "2026-11-02").warmup, "constraints")
assert.equal(workoutSpec(fear, 1, [], "2026-11-02").fallPractice, true)       // Mental on
assert.equal(workoutSpec(fear, 1, [], "2026-11-03").fallPractice, false)      // not on the exploration day
// Second of the week, exploration already done Tuesday → 1 on 1 off.
assert.equal(workoutSpec(fear, 2, [built(1, "2026-11-03T15:00:00Z", exploration)], "2026-11-05").warmup, "one_on_one_off")
// Monday then Wednesday: Wednesday gets it.
assert.equal(workoutSpec(fear, 2, [built(1, "2026-11-02T15:00:00Z")], "2026-11-04").warmup, "exploration")
// Rebuilding the same slot doesn't block itself.
assert.equal(workoutSpec(fear, 1, [built(1, "2026-11-03T15:00:00Z", exploration)], "2026-11-03").warmup, "exploration")
// Every focus gets it now; only a plan with the switch off keeps the constraints.
assert.equal(workoutSpec({ ...fear, focus: "technique" }, 1, [], "2026-11-03").warmup, "exploration")
assert.equal(workoutSpec({ ...fear, traits: { ...DEFAULT_TRAITS, exploration: false } }, 1, [], "2026-11-03").warmup, "constraints")
// Slots further ahead: every other workout.
assert.deepEqual([3, 4].map((i) => workoutSpec(fear, i, [], "2026-11-03").warmup), ["exploration", "one_on_one_off"])

// ── built workout: exploration first, before S&C, no constraints ──
const spec = workoutSpec(fear, 1, [], "2026-11-03")
const w = buildPlanWorkout(fear, spec, [], [{ $id: "p1", name: "Push-ups", movementType: "push" } as any], [], "orange")
assert.equal(w.blocks[0].type, "route_exploration")
assert.equal((w.blocks[0] as any).startColour, "blue")
assert.equal((w.blocks[0] as any).timeLimit, 25)
assert.equal((w.blocks[0] as any).projectTime, 25)
assert.ok(!w.blocks.some((b) => b.type === "constraint_warmup"))
assert.equal(w.blocks.filter((b) => b.type === "route_exploration").length, 1)
// Coach's library copy wins (its notes), colour still from flash.
const lib = [{ $id: "x", name: "Route exploration", type: "route_exploration", data: JSON.stringify({ type: "route_exploration", description: "Coach notes", timeLimit: 20 }) } as any]
const w2 = buildPlanWorkout(fear, spec, lib, [], [], "yellow")
assert.equal((w2.blocks[0] as any).description, "Coach notes")
assert.equal((w2.blocks[0] as any).timeLimit, 20)
assert.equal((w2.blocks[0] as any).startColour, "yellow")

// ── Plan tab summary: exploration phase first ──
const phases = summarizeSpec(spec, fear, [], new Map()).phases
assert.equal(phases[0].title, "Route exploration")
assert.equal(phases[0].minutes, 50)

console.log("routeExploration tests passed")

// ── points: the Density test's per colour, less a tenth per extra go ──
assert.equal(routePoints({ colour: "blue", tries: 1, sent: true }), 1)
assert.equal(routePoints({ colour: "blue", tries: 2, sent: true }), 0.9)
assert.equal(routePoints({ colour: "green", tries: 3, sent: true }), 1.6)
assert.equal(routePoints({ colour: "black", tries: 1, sent: true }), 5)
assert.equal(routePoints({ colour: "yellow", tries: 3, sent: false }), 0)
assert.equal(routePoints({ colour: "orange", tries: 1, sent: true }), 0)
assert.equal(explorationPoints([r("blue", true), r("blue", true, 2), r("green", true, 3), r("green", false)]), 3.5)
assert.equal(formatPoints(3.5), "3.5")
assert.equal(formatPoints(7), "7")

// ── per wall, in the walls' order ──
{
  const s = summarizeExploration([
    { success: true, level: "green", wall: "slab", tries: 2, part: 1 },
    { success: true, level: "blue", wall: "placa1", tries: 1, part: 1 },
    { success: false, level: "green", wall: "placa1", tries: 3, part: 1 },
  ])
  assert.equal(s.points, 2.8)
  assert.deepEqual(s.byWall, [
    { wall: "placa1", sent: 1, tried: 2, points: 1 },
    { wall: "slab", sent: 1, tried: 1, points: 1.8 },
  ])
}

// ── last time: newest session with exploration routes, not this workout ──
{
  const at = (ts: number, level = "blue") => ({ type: "route_exploration", success: true, level, wall: "slab", tries: 1, part: 1, timestamp: ts })
  const sessions = [
    { $createdAt: "2026-11-05T20:00:00Z", attempts: JSON.stringify([at(500)]) },
    { $createdAt: "2026-11-04T20:00:00Z", attempts: JSON.stringify([{ type: "free_session", success: true, timestamp: 400 }]) },
    { $createdAt: "2026-11-03T20:00:00Z", attempts: "not json" },
    { $createdAt: "2026-10-29T20:00:00Z", attempts: JSON.stringify([at(100, "green"), at(101)]) },
  ]
  assert.equal(lastExploration(sessions)?.date, "2026-11-05T20:00:00Z")
  const prev = lastExploration(sessions, [500])
  assert.equal(prev?.date, "2026-10-29T20:00:00Z")
  assert.equal(prev?.summary.points, 3)
  assert.equal(lastExploration([]), null)
}

console.log("routeExploration points ok")
