// Tests for the coach's review of a finished workout (utils/sessionReview.ts,
// utils/projectChoices.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/sessionReview.test.ts

import assert from "node:assert/strict"
import { projectChoices } from "@/utils/projectChoices"
import { buildSessionReview, gradesText, hasUnlinkedWarmups, linkWarmupClips, roundsText, sessionsBefore } from "@/utils/sessionReview"

const DAY = 86400000
const NOW = Date.parse("2026-12-24T18:00:00Z")
let n = 0
const session = (daysAgo: number, blocks: any[], attempts: any[], durations: any = {}): any => ({
  $id: `s${++n}`, $createdAt: new Date(NOW - daysAgo * DAY).toISOString(), userId: "a1",
  protocol: JSON.stringify(blocks), blockDurations: JSON.stringify(durations),
  attempts: JSON.stringify(attempts.map((a) => ({ blockIndex: 0, success: true, timestamp: NOW - daysAgo * DAY, ...a }))),
})
const review = (s: any, before: any[] | null = [], flashLevel?: string) => buildSessionReview({ session: s, before, flashLevel })

// ── history: only what came before, newest first ──
{
  const a = session(9, [], []), b = session(3, [], []), now = session(0, [], []), later = session(-2, [], [])
  assert.deepEqual(sessionsBefore(now, [later, now, a, b]).map((s) => s.$id), [b.$id, a.$id])
}

// ── route exploration ──
const EX = [{ type: "route_exploration", blockName: "Route exploration" }]
const route = (level: string, wall: string, tries: number, success = true) => ({ type: "route_exploration", part: 1, level, wall, tries, success })
const today = session(0, EX, [
  route("blue", "placa1", 1), route("green", "placa1", 1), route("green", "placa2", 2), route("green", "desplome", 3, false),
  { type: "route_exploration", part: 2, fallReasons: ["beta", "commitment"], notes: "Same feet", wentWell: ["feet"], wellNotes: "Slab easy" },
], { 0: 3420 })
{
  const last = session(4, EX, [route("green", "slab", 1), route("blue", "slab", 1)])
  const r = review(today, [last], "green")
  assert.equal(r.blocks[0].line, "4.8 points, last time 3. Green 2/3, Blue 1/1.")
  assert.deepEqual(r.blocks[0].chip, { text: "▲ 1.8 pts", tone: "up" })
  assert.equal(r.blocks[0].seconds, 3420)
  assert.deepEqual(r.looks, [{ title: "Green in Desplome didn’t go", line: "Their flash colour, 3 goes. Wrong beta, didn't commit.", block: 0 }])
  assert.deepEqual(r.words.map((w) => w.text), ["Same feet", "Slab easy"])
  const body = r.blocks[0].body
  assert.equal(body.kind, "exploration")
  if (body.kind === "exploration") {
    assert.deepEqual(body.colours[0].lines, ["Flash: Placa 1.", "Go 2: Placa 2.", "Not sent: Desplome."])
    assert.deepEqual(body.well, ["Precise feet"])
  }
  // Above their flash colour, or no flash colour known: nothing to look at.
  assert.deepEqual(review(today, [last], "blue").looks, [])
  assert.deepEqual(review(today, [last]).looks, [])
  assert.match(review(today, [last], "yellow").looks[0].line, /^Easier than their flash colour/)
  // First time, and history that couldn't be read.
  assert.equal(review(today, []).blocks[0].chip?.text, "First time")
  assert.equal(review(today, null).blocks[0].chip, null)
}

// ── 4x4: the colours, per set ──
const FOUR = [{ type: "four_by_four", blockName: "4x4", bouldersPerSet: 4 }]
const set = (i: number, tops: number, grades: string[]) => ({ type: "four_by_four", level: grades[0], scData: { set: i, tops, grades } })
const Y = ["yellow", "yellow", "green", "green"], G = ["yellow", "green", "green", "green"]
{
  const s = session(0, FOUR, [set(1, 3, Y), set(2, 4, G), set(3, 4, G), set(4, 4, G)])
  const r = review(s, [session(7, FOUR, [1, 2, 3, 4].map((i) => set(i, 3, G)))]).blocks[0]
  assert.equal(r.line, "15 of 16 tops. 2 Yellow, 2 Green, then 1 Yellow, 3 Green.")
  assert.deepEqual(r.grades, G)
  assert.deepEqual(r.chip, { text: "▲ 3 tops", tone: "up" })
  assert.ok(r.body.kind === "fourByFour" && r.body.sets.length === 4 && r.body.last?.tops === "12 of 16")
  if (r.body.kind === "fourByFour") assert.deepEqual(r.body.sets[0], { label: "Set 1", grades: Y, tops: "3 of 4" })
  assert.equal(review(s, [session(7, FOUR, [set(1, 4, ["green", "green", "green", "green"])])]).blocks[0].chip?.text, "▲ Harder")
  // Logged before per-boulder colours: the one colour on every boulder.
  assert.deepEqual(review(session(0, FOUR, [{ type: "four_by_four", level: "blue", scData: { set: 1, tops: 4 } }])).blocks[0].grades, ["blue", "blue", "blue", "blue"])
  assert.equal(gradesText(["green", "red"]), "1 Red, 1 Green")
}

// ── Project bouldering: what they chose, and being stuck ──
const PB = [{ type: "project_bouldering", blockName: "Project bouldering" }]
const project = (daysAgo: number, sessionNo: number, move: number, extra: any[] = []) => {
  const ev = (to: string, e: any[] = [], x: any = {}) => ({ type: "project_bouldering", pe: { v: 1, to, e, ...x } })
  return session(daysAgo, PB, [
    ev("film", [], { start: { pid: "p1", name: "Black overhang", colour: "black", wall: "overhang", session: sessionNo, last: sessionNo > 1 ? { kind: "move", n: 4, keys: [] } : null } }),
    { ...ev("working", [{ k: "film", filmed: true }]), videoId: "v1" },
    ev("stepBack", [{ k: "stepBack" }]), ev("whichMove", [{ k: "single" }]), ev("single", [{ k: "move", n: move }]),
    ev("notice", [{ k: "aware", yes: true }]), ev("next", [{ k: "keys", keys: ["foot", "hip"] }]),
    ev("workingAgain", [{ k: "plan", plan: "adjust" }], { plan: "adjust" }), ...extra,
  ])
}
{
  const s = project(0, 3, 6)
  const r = review(s, [project(7, 2, 4)])
  assert.deepEqual(r.blocks[0].chip, { text: "▲ 2 moves", tone: "up" })
  assert.equal(r.blocks[0].line, "Black overhang. Next time, keep micro-adjusting.")
  assert.deepEqual(r.clips, [{ videoId: "v1", label: "First go", block: 0 }])
  assert.deepEqual(r.looks, [])
  assert.ok(r.blocks[0].body.kind === "project")
  if (r.blocks[0].body.kind === "project") {
    assert.deepEqual(r.blocks[0].body.steps.map((s) => ({ ...s, choices: s.choices.map(({ ask, answer }) => ({ ask, answer })) })), [
      { title: "First go", choices: [{ ask: "Film it", answer: "Filmed" }] },
      { title: "Step back 1", choices: [
        { ask: "Worked on", answer: "A single move: move 6" }, { ask: "Aware of their body", answer: "Yes" },
        { ask: "Key to the move", answer: "Foot tension, Hip position" }, { ask: "Tries next", answer: "Keep micro-adjusting" },
      ] },
    ])
  }
  if (r.blocks[0].body.kind === "project") {
    assert.deepEqual(r.blocks[0].body.steps.flatMap((s) => s.choices.map((c) => `${c.icon} ${c.tone}`)), ["film ink", "move soft", "eye soft", "key mint", "plan soft"])
  }
  // Three sessions in a row on move 6; two aren't enough, nor is a gap, and
  // twice the same day is one session.
  assert.equal(review(s, [project(5, 2, 6), project(9, 1, 6)]).looks[0]?.title, "Black overhang is stuck on move 6")
  assert.deepEqual(review(s, [project(5, 2, 6)]).looks, [])
  assert.deepEqual(review(s, [project(5, 2, 6), project(7, 2, 4), project(9, 1, 6)]).looks, [])
  assert.deepEqual(review(s, [project(5, 2, 6), project(5, 2, 6)]).looks, [])
  assert.equal(review(s, [project(5, 2, 6)]).blocks[0].chip?.text, "Same move")
  // The move went at the end: not stuck.
  const went = project(0, 3, 6, [{ type: "project_bouldering", pe: { v: 1, to: "workingAgain", e: [{ k: "went" }] } }])
  assert.deepEqual(review(went, [project(5, 2, 6), project(9, 1, 6)]).looks, [])
}
assert.deepEqual(projectChoices([
  { k: "stepBack" }, { k: "link" }, { k: "oneMissing" }, { k: "missing", n: 3 },
  { k: "stepBack" }, { k: "notYet" }, { k: "aware", yes: false }, { k: "plan", plan: "fewTries" },
  { k: "stepBack" }, { k: "plan", plan: "nextMove" }, { k: "move", n: 4 },
]).map((s) => s.choices.map((c) => c.answer)), [
  ["A link of moves", "No, move 3 is missing"], ["Not yet", "Not really"], ["Work the next move: move 4"],
])

// ── strength ──
const SC = [{ type: "strength_conditioning", blockName: "Base 1", exercises: [
  { name: "Split squat", exerciseId: "e1", reps: "8-12", type: "both_sides" }, { name: "Pull-ups", exerciseId: "e2", reps: "8-12" },
  { name: "Side plank", exerciseId: "e3", reps: "30", unit: "seconds" },
] }]
const sc = (exerciseId: string, exerciseName: string, round: number, o: any) => ({ type: "strength_conditioning", scData: { exerciseId, exerciseName, round, focus: "hypertrophy", ...o } })
const circuit = (daysAgo: number, kg: number, pulls: number[], extra: any[] = []) => session(daysAgo, SC, [
  ...[1, 2, 3].flatMap((r) => [
    sc("e1", "Split squat", r, { repsLeft: 12, repsRight: 12, weightLeft: kg, weightRight: kg, weightUnit: "kg", rpeLeft: 8, rpeRight: 8 }),
    sc("e2", "Pull-ups", r, { repsCompleted: pulls[r - 1], rpe: 9 }),
    sc("e3", "Side plank", r, { repsCompleted: 30, unit: "seconds", rpe: 7 }),
  ]), ...extra,
])
{
  const s = circuit(0, 12, [10, 9, 8], [{ type: "strength_conditioning", scReview: { exerciseId: "e2", exerciseName: "Pull-ups", verdict: "declined", form: "unsure", tired: true, improve: "Slower down" } }])
  const r = review(s, [circuit(4, 10, [10, 10, 9])])
  assert.equal(r.blocks[0].line, "1 better, 1 same, 1 lower.")
  assert.equal(r.blocks[0].chip?.text, "Mixed")
  assert.deepEqual(r.looks.map((l) => [l.title, l.line]), [["Pull-ups dropped", "10 · 9 · 8 reps · RPE 9, last time 10 · 10 · 9 reps · RPE 9. Tired. Not sure of their form."]])
  assert.ok(r.blocks[0].body.kind === "strength")
  if (r.blocks[0].body.kind === "strength") {
    const [squat, pull, plank] = r.blocks[0].body.exercises
    assert.equal(squat.today, "12 · 12 · 12 each side · 12 kg · RPE 8")
    assert.equal(squat.last, "Last time 12 · 12 · 12 each side · 10 kg · RPE 8")
    assert.deepEqual([squat.chip?.text, pull.chip?.text, plank.chip?.text], ["▲ 2 kg", "▼ 2 reps", "Same"])
    assert.equal(plank.today, "30 · 30 · 30 s · RPE 7") // seconds, not "reps"
  }
  assert.deepEqual(r.words, [{ text: "Slower down", from: "Pull-ups · to improve" }])
  // No history: what they did, no verdicts beyond the athlete's own.
  assert.equal(review(circuit(0, 12, [10, 9, 8]), null).blocks[0].line, "3 exercises done.")
  assert.equal(review(circuit(0, 12, [10, 9, 8]), []).blocks[0].chip?.text, "First time")
}
assert.equal(roundsText([{ repsCompleted: 12, weight: 10 }, { repsCompleted: 12, weight: 12 }, { repsCompleted: 11, weight: 12 }], false), "12 reps at 10 kg, 12 · 11 reps at 12 kg")
assert.equal(roundsText([{ repsLeft: 11, repsRight: 12 }], false), "11/12 each side")

// ── constraint warm-ups: their clips, named after the constraint ──
{
  const W = [{ type: "constraint_warmup", blockName: "Double hands", level: "blue" }, { type: "constraint_warmup", blockName: "Ghost holds", level: "green" }]
  const T = NOW, MIN = 60000
  const go = (blockIndex: number, min: number, o: any = {}) => ({ type: "constraint_warmup", blockIndex, timestamp: T + min * MIN, ...o })
  const linked = review(session(0, W, [go(0, 0, { video: "f", videoId: "w1" }), go(0, 1), go(1, 5, { video: "f", videoId: "w2" }), go(1, 6, { video: "f", videoId: "w3" })]))
  assert.deepEqual(linked.clips.map((c) => [c.videoId, c.label, c.block]), [["w1", "Double hands", 0], ["w2", "Ghost holds · 1", 1], ["w3", "Ghost holds · 2", 1]])
  assert.deepEqual(linked.blocks.map((b) => [b.line, b.body.kind]), [["2 Blue boulders. 1 clip.", "clips"], ["2 Green boulders. 2 clips.", "clips"]])

  // Filmed before clips were linked: paired in order, only when it's clear.
  const old = session(0, W, [go(0, 0, { video: "f" }), go(0, 1), go(1, 5, { video: "f" })])
  const v = ($id: string, min: number, grade: string, o: any = {}) => ({ $id, $createdAt: new Date(T + min * MIN).toISOString(), blockType: "constraint_warmup", grade, ...o })
  const ids = (videos: any[]) => review(linkWarmupClips(old, videos)).clips.map((c) => `${c.videoId} ${c.label}`)
  assert.ok(hasUnlinkedWarmups(old))
  assert.deepEqual(ids([v("b", 8, "green"), v("a", 6, "blue"), v("x", -9, "blue"), v("y", 7, "blue", { imported: true }), v("z", 7, "blue", { blockType: "sequence" })]), ["a Double hands", "b Ghost holds"])
  assert.deepEqual(ids([v("a", 6, "blue")]), []) // one never arrived
  assert.deepEqual(ids([v("b", 6, "green"), v("a", 8, "blue")]), []) // out of order
  assert.deepEqual(ids([v("a", 2, "blue"), v("b", 4, "green")]), []) // up before it was filmed
  assert.equal(review(old).blocks[0].line, "2 Blue boulders. 1 clip filmed, not found here.")
}

// ── the rest ──
{
  const r = review(session(0, [{ type: "constraint_warmup" }, { type: "sequence", coached: true, blockName: "Seq" }, { type: "intervals", blockName: "Intervals" }], [{ blockIndex: 2, type: "intervals", success: false }]))
  assert.deepEqual(r.blocks.map((b) => [b.line, b.body.kind]), [["Warm-up", "none"], ["Run by the coach", "none"], ["0 of 1 sent.", "log"]])
  assert.deepEqual(review({ $id: "x", $createdAt: "", protocol: "oops", attempts: "" } as any).blocks, [])
}
console.log("sessionReview: ok")

// ── density test: tops against the one before; its notes aren't their words ──
{
  const DT = [{ type: "exploration_session", blockName: "Density test" }]
  const b = (notes: string, success = true) => ({ type: "exploration_session", notes, success })
  const old = session(20, DT, [b("Blue · Flash")])
  const now = session(0, DT, [b("Blue · Flash"), b("Green · 2nd go"), b("Yellow · Not sent", false)])
  const r = review(now, [old])
  assert.equal(r.blocks[0].line, "2 of 3 sent, 1 flashed.")
  assert.deepEqual(r.blocks[0].chip, { text: "▲ 1 top", tone: "up" })
  assert.deepEqual(r.blocks[0].body, { kind: "log" })
  assert.deepEqual(r.words, [])
  assert.deepEqual(review(now).blocks[0].chip, { text: "First time", tone: "same" })
}
