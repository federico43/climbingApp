// Tests for one technique module session inside its block (utils/techniqueSession.ts,
// components/TechniqueModuleBlock.tsx — docs/technique-modules.md). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/techniqueSession.test.ts

import assert from "node:assert/strict"
import { FOOTWORK } from "@/utils/techniqueModules"
import { freshModuleProgress, logSession, type ModuleProgress } from "@/utils/techniqueProgress"
import {
  BREAK_OPTIONS, breaksLabel, checkLines, colourRoute, moduleSessionLog, moduleSessionSummary, outcomeText, passLine,
  passRuleText, pickChip, resumeStep, routeLine, routeLogs, sprayNotes, stepProgress,
  type ModuleAnswerData, type ModuleResultData, type ModuleRouteData,
} from "@/utils/techniqueSession"

const M = FOOTWORK
// A module with 2 routes a session (Footwork had 2 until 2026-12-07).
const M2 = { ...M, routesPerSession: 2 }
const D1 = "2026-12-01"
const route = (n: number, breaks: number, feel: "hard" | "ok" | "easy"): { technique: ModuleRouteData } => ({
  technique: { kind: "route", route: n, session: "level", level: 1, colour: "orange", breaks, feel },
})
const result: { technique: ModuleResultData } = {
  technique: { kind: "result", session: "level", level: 1, colour: "orange", outcome: "level_up", streak: 0, nextLevel: 2, nextColour: null },
}
const answer: { technique: ModuleAnswerData } = { technique: { kind: "answer", chips: ["wall"], cards: ["smear"], fresh: ["smear"] } }

// ─── The log, read back from the attempts ─────────────────────────────────────

let log = moduleSessionLog([route(1, 1, "ok"), { technique: null }, {} as any, { technique: { kind: "route", feel: "meh" } }, route(2, 9, "easy")])
assert.equal(log.routes.length, 2)
assert.equal(log.routes[1].breaks, 3) // clamped to "3+"
assert.deepEqual(routeLogs(log), [{ breaks: 1, feel: "ok" }, { breaks: 3, feel: "easy" }])
assert.equal(log.result, null)
assert.equal(log.answer, null)
log = moduleSessionLog([route(1, 0, "ok"), route(2, 0, "ok"), result, answer])
assert.equal(log.result?.outcome, "level_up")
assert.deepEqual(log.answer?.cards, ["smear"])
// junk result / answer fields
assert.equal(moduleSessionLog([{ technique: { kind: "result", outcome: "won" } }]).result, null)
assert.deepEqual(moduleSessionLog([{ technique: { kind: "answer", chips: ["wall", 3], cards: "x" } }]).answer, { kind: "answer", chips: ["wall"], cards: [], fresh: [] })

// ─── Where a reopened block picks up ──────────────────────────────────────────

assert.deepEqual(resumeStep(moduleSessionLog([]), 2), { at: "intro" })
assert.deepEqual(resumeStep(moduleSessionLog([route(1, 0, "ok")]), 2), { at: "normal", route: 2 })
assert.deepEqual(resumeStep(moduleSessionLog([route(1, 0, "ok"), route(2, 0, "ok")]), 2), { at: "question", apply: true })
assert.deepEqual(resumeStep(moduleSessionLog([route(1, 0, "ok"), result]), 2), { at: "question", apply: false }) // finished early
assert.deepEqual(resumeStep(moduleSessionLog([route(1, 0, "ok"), route(2, 0, "ok"), result, answer]), 2), { at: "reveal" })
// Footwork: 1 route a session
assert.equal(M.routesPerSession, 1)
assert.deepEqual(resumeStep(moduleSessionLog([route(1, 0, "ok")]), M.routesPerSession), { at: "question", apply: true })

// ─── The workout header's line ────────────────────────────────────────────────

// Not started on the intro; the spray wall's pill fills the line itself.
assert.equal(stepProgress("intro", 1, 1), null)
assert.equal(stepProgress("spray", 1, 1), null)
// The route's steps from half way, in order, below the question's.
const line = (["normal", "rule", "log", "question", "reveal"] as const).map((at) => stepProgress(at, 1, 1)!)
assert.equal(line[0], 0.5)
for (let i = 1; i < line.length; i++) assert.ok(line[i] > line[i - 1], `step ${i} moves the line on`)
assert.equal(line[3], 0.9)
assert.equal(line[4], 1)
// Two routes: route 2 comes after route 1's log, and still before the question.
assert.ok(stepProgress("normal", 2, 2)! > stepProgress("log", 1, 2)!)
assert.ok(stepProgress("log", 2, 2)! < 0.9)
assert.equal(stepProgress("normal", 9, 2), stepProgress("normal", 2, 2)) // clamped

// ─── The question's chips ─────────────────────────────────────────────────────

let picked: string[] = []
picked = pickChip(M, picked, "wall")
picked = pickChip(M, picked, "side")
assert.deepEqual(picked, ["wall", "side"])
picked = pickChip(M, picked, "swing") // a third replaces the oldest
assert.deepEqual(picked, ["side", "swing"])
picked = pickChip(M, picked, "side") // tap again = off
assert.deepEqual(picked, ["swing"])
picked = pickChip(M, picked, "unsure") // "Not sure" goes alone
assert.deepEqual(picked, ["unsure"])
picked = pickChip(M, picked, "push")
assert.deepEqual(picked, ["push"])
assert.deepEqual(pickChip(M, picked, "nope"), ["push"])

// ─── Words ────────────────────────────────────────────────────────────────────

assert.deepEqual(BREAK_OPTIONS.map((o) => o.label), ["0", "1", "2", "3+"])
assert.equal(breaksLabel(0), "0 breaks")
assert.equal(breaksLabel(1), "1 break")
assert.equal(breaksLabel(3), "3+ breaks")
assert.equal(colourRoute("orange"), "an orange route")
assert.equal(colourRoute("blue"), "a blue route")
assert.equal(passRuleText(M), "2 sessions in a row with 0–1 breaks that felt OK or easy") // 1 route a session
assert.equal(passRuleText(M2), "2 routes in a row with 0–1 breaks that felt OK or easy")
assert.equal(routeLine(M, { breaks: 1, feel: "ok" }), "1 break · OK · passed")
assert.equal(routeLine(M, { breaks: 2, feel: "easy" }), "2 breaks · Easy · not yet")
assert.equal(routeLine(M, { breaks: 0, feel: "hard" }), "0 breaks · Hard · not yet")
assert.ok(sprayNotes(M, 2).startsWith(`Rule: *${M.levels[1].cue}*`))
assert.equal(sprayNotes(M, 1).split("\n").length, 1 + M.spraySteps.length)

// what unlocks next, on the block intro
const p0 = freshModuleProgress()
// (a level up waits for the coach, who watches the video: Federico 2026-12-07)
assert.equal(passLine(M, p0), "To move up to Level 2: 2 sessions in a row with 0–1 breaks that felt OK or easy. Then your coach checks your video.")
assert.equal(passLine(M, { ...p0, streak: 1 }), "To move up to Level 2: 2 sessions in a row with 0–1 breaks that felt OK or easy. Then your coach checks your video. You have 1 of 2.")
assert.equal(passLine(M, { ...p0, level: 3 }), "To finish the module: 2 sessions in a row with 0–1 breaks that felt OK or easy.")
assert.equal(passLine(M, { ...p0, level: 3, mastered: true }), "All 3 levels done. Today is for practice.")
assert.equal(passLine(M, { ...p0, pending: { level: 2, since: D1 } }), "Level 2 is waiting for your coach: they watch your video and move you up.")

// the result card, for every outcome
const out = (o: Partial<ModuleResultData>) => outcomeText(M, { outcome: "not_yet", streak: 0, nextLevel: null, nextColour: null, level: 1, ...o })
assert.equal(out({ outcome: "level_up", nextLevel: 2 }).title, "Ready for Level 2")
assert.equal(out({ outcome: "level_up", nextLevel: 2 }).text, "You passed 2 sessions in a row. Your coach watches your video and moves you up to Level 2 · Opposite foot. Until then, keep practising this level.")
assert.ok(out({ outcome: "colour_up", nextColour: "blue" }).text.includes("blue routes"))
assert.equal(out({ outcome: "mastered", level: 3 }).title, "Module done")
assert.equal(out({ outcome: "streak", streak: 1 }).title, "1 of 2 passed")
assert.equal(out({ outcome: "streak", streak: 1 }).text, "Pass your next session too, then your coach checks your video for Level 2.")
assert.equal(out({ outcome: "streak", streak: 1, level: 3 }).text, "Pass your next session too to finish the module.")
const out2 = (o: Partial<ModuleResultData>) => outcomeText(M2, { outcome: "not_yet", streak: 0, nextLevel: null, nextColour: null, level: 1, ...o })
assert.equal(out2({ outcome: "streak", streak: 1 }).text, "Pass 1 more route in a row, then your coach checks your video for Level 2.")
assert.ok(out2({ outcome: "level_up", nextLevel: 2 }).text.startsWith("You passed 2 routes in a row."))
assert.equal(out({ outcome: "not_yet" }).title, "Not yet")
assert.equal(out({ outcome: "waiting", nextLevel: 2 }).title, "Level 2 is waiting")
assert.equal(out({ outcome: "waiting", nextLevel: 2 }).text, "Your coach is checking your video. Until then, keep practising this level.")
assert.equal(out({ outcome: "done_before", level: 3 }).title, "Practice")

// start check and retest lines
assert.equal(checkLines(M, "level", null, []).length, 0)
assert.equal(checkLines(M, "start_check", null, []).length, 1)
const started: ModuleProgress = logSession(p0, M, [{ breaks: 3, feel: "hard" }], D1, "start_check", "orange")
assert.deepEqual(checkLines(M, "retest", started.startCheck, [{ breaks: 0, feel: "ok" }]), [
  "First session (Level 1): 3+ breaks, hard",
  "Today: 0 breaks, OK",
])

// ─── Session history ──────────────────────────────────────────────────────────

assert.equal(moduleSessionSummary(M, []), null)
const sum = moduleSessionSummary(M, [route(1, 1, "ok"), route(2, 0, "easy"), result, { technique: { kind: "answer", chips: ["wall", "swing"], cards: ["smear", "pogo"], fresh: [] } }])
assert.deepEqual(sum, {
  head: "Session · Level 1 · Free foot · Orange",
  routes: [{ text: "Route 1 · 1 break · OK · passed", clip: null }, { text: "Route 2 · 0 breaks · Easy · passed", clip: null }],
  answer: "What did your free leg do most? Pressed on the bare wall, Swung to give me a push",
  result: "Level 2 ready for the coach",
})
// the route filmed with the rule keeps its clip, for the coach to watch
const filmed = moduleSessionSummary(M, [{ ...route(1, 0, "ok"), videoId: "vid1" }, { ...result, videoId: "x" }, { technique: null, videoId: "y" }])
assert.deepEqual(filmed?.routes, [{ text: "Route 1 · 0 breaks · OK · passed · filmed", clip: "vid1" }])
assert.equal(moduleSessionSummary(M, [{ ...route(1, 0, "ok"), videoId: "" }])?.routes[0].clip, null)
assert.equal(moduleSessionSummary(M, [{ technique: { ...result.technique, outcome: "waiting" } }])?.result, "Level 2 waiting for the coach")
const startSum = moduleSessionSummary(M, [{ technique: { ...route(1, 2, "hard").technique, session: "start_check" } }])
assert.equal(startSum?.head, "Start check · Level 1 · Free foot · Orange")
assert.equal(startSum?.result, null)
assert.equal(moduleSessionSummary(M, [{ technique: { ...result.technique, outcome: "colour_up", nextColour: "blue" } }])?.result, "Too easy: Blue next")

console.log("techniqueSession: all tests passed")
