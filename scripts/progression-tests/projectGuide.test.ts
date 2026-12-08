// Tests for the project guide (utils/projectGuide.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/projectGuide.test.ts

import assert from "node:assert/strict"
import {
  EMPTY_RECORD, GUIDE_V, firstNotDone, goalMet, goalText, goEntry, goText, guideGoes, guideLine, newProject, nextGo,
  parseProjectRecord, recapLines, recordAfterSession, rememberChips, replay, serializeProjectRecord,
  sessionEvidence, sessionRecap, todaysGoal, withCurrent,
  type BlockGuide, type GoLike, type MoveState, type ParkedProject, type ProjectGo,
} from "@/utils/projectGuide"

const PID = "p1"
const fresh = (n = 6): MoveState[] => Array.from({ length: n }, () => "new")

// A tiny driver: log the next go the guide asks for, then answer it, like
// the block does (each answer goes on the go it's about).
function session(base: MoveState[], pid = PID) {
  const goes: (GoLike & { type: string })[] = []
  const state = () => replay(base, goes, pid)
  return {
    goes,
    state,
    go(videoId?: string) {
      const g = goEntry(nextGo(state()), pid)
      goes.push({ type: "project_bouldering", pg: g, ...(videoId ? { videoId } : {}) })
      return g
    },
    answer(patch: Partial<ProjectGo>) {
      const last = goes[goes.length - 1]
      last.pg = { ...last.pg!, ...patch }
    },
  }
}

// ── A new project: the start, then a move that stops them, worked 3 ways ──
{
  const s = session(fresh())
  let g = s.go()
  assert.deepEqual([g.go, g.from, g.move], ["link", 0, 0])
  assert.deepEqual(s.state().pending, { ask: "where", from: 0, expected: 0 })
  s.answer({ fell: 3 })                         // came off at move 3
  let st = s.state()
  assert.deepEqual(st.moves, ["done", "done", "done", "new", "new", "new"])
  assert.equal(st.high, 2)
  assert.deepEqual(st.pending, { ask: "idea", move: 3 })
  s.answer({ idea: false })                     // "No idea"
  st = s.state()
  assert.equal(st.pending, null)
  let next = nextGo(st)
  assert.deepEqual([next.go, next.move, next.kind, next.tryN, next.tries, next.easy], ["try", 3, "beta", 1, 3, true])
  g = s.go(); assert.equal(g.kind, "beta")
  assert.deepEqual(s.state().pending, { ask: "feel", move: 3, film: false })
  s.answer({ feel: "not" })
  next = nextGo(s.state()); assert.equal(next.kind, "focus"); assert.equal(next.tryN, 2)
  s.go(); s.answer({ feel: "closer" })
  next = nextGo(s.state()); assert.equal(next.kind, "closest"); assert.equal(next.tryN, 3)
  s.go(); s.answer({ feel: "got" })             // got it on try 3
  st = s.state()
  assert.equal(st.moves[3], "done")
  assert.deepEqual(st.worked, [{ move: 3, tries: 3 }])
  assert.equal(st.work, null)
  next = nextGo(st)
  assert.deepEqual([next.go, next.from, next.move], ["link", 0, 4])   // link it from the start
}

// ── With an idea: the idea first, then the beta, then the focus ──
{
  const s = session(fresh())
  s.go(); s.answer({ fell: 0 })                 // couldn't get off the ground
  assert.deepEqual(s.state().pending, { ask: "idea", move: 0 })
  s.answer({ idea: true })
  const kinds: string[] = []
  for (let i = 0; i < 3; i++) { const g = s.go(); kinds.push(g.kind!); s.answer({ feel: "not" }) }
  assert.deepEqual(kinds, ["idea", "beta", "focus"])
  assert.equal(nextGo(s.state()).easy, false)   // the start isn't high
  assert.deepEqual(s.state().pending, { ask: "film", move: 0 })
}

// ── Not yet: film it, skip it, go on from the next move ──
{
  const s = session(fresh())
  s.go(); s.answer({ fell: 4 }); s.answer({ idea: false })
  for (let i = 0; i < 3; i++) { s.go(); s.answer({ feel: "not" }) }
  assert.deepEqual(s.state().pending, { ask: "film", move: 4 })
  s.answer({ film: true })
  let next = nextGo(s.state())
  assert.deepEqual([next.go, next.move, next.easy], ["film", 4, true])
  assert.equal(goText(next, 6).title, "Film move 4")
  const g = s.go("vid-1"); assert.equal(g.go, "film")
  assert.deepEqual(s.state().pending, { ask: "feel", move: 4, film: true })
  s.answer({ feel: "not" })
  let st = s.state()
  assert.equal(st.moves[4], "stuck")
  assert.deepEqual(st.notYet, [4])
  assert.deepEqual(st.clips, [{ move: 4, videoId: "vid-1" }])
  next = nextGo(st)
  assert.deepEqual([next.go, next.from, next.move, next.easy], ["link", 5, 5, true])   // skip it: from move 5, the easy way
  assert.equal(goText(next, 6).title, "From move 5")
  s.go(); s.answer({ fell: 6 })                 // topped from move 5: not a send
  st = s.state()
  assert.equal(st.sent, false)
  assert.equal(st.moves[5], "done")
  assert.equal(st.high, 3)                      // only links from the start count
  next = nextGo(st)
  assert.deepEqual([next.go, next.from, next.move], ["link", 0, 4])
  // Linking from the start, they now pass the stuck move: it goes.
  s.go(); s.answer({ fell: 6 })
  st = s.state()
  assert.equal(st.sent, true)
  assert.deepEqual(st.moves, ["done", "done", "done", "done", "done", "done"])
  assert.deepEqual(st.worked, [{ move: 4, tries: 0 }])
  assert.deepEqual(st.notYet, [])
  assert.equal(nextGo(st).again, true)
  assert.equal(goText(nextGo(st), 6).title, "Send it again")
}

// ── Don't film it: skipped straight away ──
{
  const s = session(fresh())
  s.go(); s.answer({ fell: 2 }); s.answer({ idea: false })
  for (let i = 0; i < 3; i++) { s.go(); s.answer({ feel: "closer" }) }
  s.answer({ film: false })
  const st = s.state()
  assert.equal(st.moves[2], "stuck")
  assert.deepEqual(st.clips, [])
  assert.deepEqual(nextGo(st), { go: "link", from: 3, move: 3, easy: true })
}

// ── Twice off a move they can already do: start 2 moves lower ──
{
  const base: MoveState[] = ["done", "done", "done", "done", "done", "new"]
  const s = session(base)
  s.go(); s.answer({ fell: 4 })
  let st = s.state()
  assert.equal(st.work, null)                   // a link problem, not a move to work
  assert.deepEqual(nextGo(st), { go: "link", from: 0, move: 5, easy: false })
  s.go(); s.answer({ fell: 4 })
  st = s.state()
  assert.equal(st.from, 2)
  assert.deepEqual(nextGo(st), { go: "link", from: 2, move: 5, easy: false })
}

// ── Closed questions take the cautious default ──
{
  const goes: GoLike[] = [
    { pg: { v: GUIDE_V, pid: PID, go: "link", from: 0, move: 0 } },                // no "where" answer
    { pg: { v: GUIDE_V, pid: PID, go: "link", from: 0, move: 0, fell: 2 } },        // no idea answer
    { pg: { v: GUIDE_V, pid: PID, go: "try", from: 2, move: 2, kind: "beta" } },    // no feel answer
  ]
  // Last go still open: its question waits.
  let st = replay(fresh(), goes, PID)
  assert.deepEqual(st.pending, { ask: "feel", move: 2, film: false })
  assert.equal(st.work?.n, 0)
  assert.deepEqual(st.work?.tries, ["beta", "focus", "closest"])
  // Closed (e.g. the next block): the try counts as one that didn't go.
  st = replay(fresh(), goes, PID, false)
  assert.equal(st.pending, null)
  assert.equal(st.work?.n, 1)
  assert.equal(nextGo(st).kind, "focus")
  // Other projects' goes are ignored.
  assert.equal(replay(fresh(), goes, "other").goes, 0)
}

// ── firstNotDone ──
assert.equal(firstNotDone(["done", "stuck", "new"], 0), 1)
assert.equal(firstNotDone(["done", "done"], 0), 2)

// ── Today's success ──
{
  const def = newProject({ id: PID, colour: "blue", wall: "placa1", moves: 6, now: 1 })
  assert.deepEqual(todaysGoal(null), { kind: "find" })
  const p: ParkedProject = { project: def, moves: ["done", "done", "done", "stuck", "new", "new"], last: null }
  assert.deepEqual(todaysGoal(p), { kind: "find" })
  const last = sessionRecap(replay(fresh(), [], PID), null, 5)
  assert.deepEqual(todaysGoal({ ...p, last }), { kind: "move", move: 3 })
  assert.equal(goalText({ kind: "move", move: 3 }, 6), "Get move 3")
  assert.deepEqual(todaysGoal({ ...p, moves: ["done", "done", "new", "new", "new", "new"], last: { ...last, high: 1 } }), { kind: "further", from: 2 })
  assert.deepEqual(todaysGoal({ ...p, moves: ["done", "done", "done", "done", "done", "done"], last }), { kind: "send" })
  assert.equal(goalText({ kind: "find" }, 6), "Find the move that stops you")
}

// ── Evidence, recap, chips ──
{
  const s = session(["done", "done", "done", "stuck", "new", "new"])
  s.go(); s.answer({ fell: 3 }); s.answer({ idea: false })
  s.go(); s.answer({ feel: "got" })             // move 3 on try 1
  s.go(); s.answer({ fell: 5 }); s.answer({ idea: false })
  for (let i = 0; i < 3; i++) { s.go(); s.answer({ feel: "not" }) }
  s.answer({ film: true }); s.go("v9"); s.answer({ feel: "not" })
  const st = s.state()
  assert.ok(goalMet({ kind: "move", move: 3 }, st))
  assert.deepEqual(sessionEvidence(st, 6), [
    "Move 3: got it on try 1 (stuck last time).",
    "From the start you got to move 5.",
    "Move 5: not yet, filmed for your coach.",
  ])
  assert.deepEqual(rememberChips(st), ["Move 5: ", "Move 3: "])
  const recap = sessionRecap(st, { success: true, remember: "  Left foot high on move 5 ", lesson: "Commit to the move", at: 9 }, 10)
  assert.equal(recap.remember, "Left foot high on move 5")
  assert.deepEqual(recapLines(recap), [
    "Move 3: got it on try 1.",
    "Move 5: not yet, you filmed it.",
    "From the start: up to move 5.",
  ])
}

// ── The record: parse, park, after the session ──
{
  assert.deepEqual(parseProjectRecord("not json"), EMPTY_RECORD)
  assert.deepEqual(parseProjectRecord(null), EMPTY_RECORD)
  const a = newProject({ id: "a", name: "Blue cave", colour: "blue", wall: "placa1", moves: 40, now: 1 })
  assert.equal(a.moves, 15)                     // clamped
  const pa: ParkedProject = { project: a, moves: fresh(15), last: null }
  let r = withCurrent(EMPTY_RECORD, pa, 2)
  for (const id of ["b", "c", "d", "e"]) {
    r = withCurrent(r, { project: newProject({ id, colour: "green", now: 3 }), moves: fresh(), last: null }, 3)
  }
  assert.equal(r.current?.project.id, "e")
  assert.deepEqual(r.parked.map((p) => p.project.id), ["d", "c", "b"])   // newest first, 3 kept
  // Back to a parked one.
  const back = withCurrent(r, r.parked[1], 4)
  assert.equal(back.current?.project.id, "c")
  assert.deepEqual(back.parked.map((p) => p.project.id), ["e", "d", "b"])
  // Round trip.
  assert.deepEqual(parseProjectRecord(serializeProjectRecord(back)), back)

  // After a session: the new moves and the recap, with the answers.
  const def = newProject({ id: PID, colour: "blue", moves: 6, now: 1 })
  const guide: BlockGuide = {
    v: GUIDE_V, project: def, base: fresh(), goal: { kind: "find" },
    reflection: { success: true, remember: "Tension on the left foot", lesson: "Commit to the move", at: 50 },
  }
  const s = session(fresh())
  s.go(); s.answer({ fell: 2 })
  const after = recordAfterSession(EMPTY_RECORD, guide, guideGoes(s.goes), 60)
  assert.equal(after.current?.project.id, PID)
  assert.deepEqual(after.current?.moves, ["done", "done", "new", "new", "new", "new"])
  assert.equal(after.current?.last?.remember, "Tension on the left foot")
  assert.equal(after.current?.last?.success, true)
  assert.equal(after.updatedAt, 60)

  // The coach's list line.
  assert.equal(guideLine(guide, 1, s.goes), "Blue · 1 go · 2 of 6 moves")
  // A new project after a send: the first one is parked with its own recap.
  const sent = session(fresh(2))
  sent.go(); sent.answer({ fell: 2 })
  assert.equal(sent.state().sent, true)
  const other = newProject({ id: "p2", colour: "black", moves: 4, now: 70 })
  const two: BlockGuide = {
    v: GUIDE_V, project: other, base: fresh(4), goal: { kind: "find" },
    earlier: [{ project: { ...def, moves: 2 }, base: fresh(2), goal: { kind: "send" } }],
  }
  const both = recordAfterSession(EMPTY_RECORD, two, guideGoes(sent.goes), 80)
  assert.equal(both.current?.project.id, "p2")
  assert.deepEqual(both.parked.map((p) => [p.project.id, p.last?.sent]), [[PID, true]])
  // Projectless junk or another version's goes are left out.
  assert.deepEqual(guideGoes([{ type: "project_bouldering", pg: { ...goEntry(nextGo(replay(fresh(), [], PID)), PID), v: 99 } }, { type: "sequence" }]), [])
}

// ── The worst case fits the users.project TEXT column (16 383 characters) ──
{
  const all = Array.from({ length: 15 }, (_, i) => i)
  const big = (id: string): ParkedProject => {
    const project = newProject({ id: `${id}${"x".repeat(30)}`, name: '"'.repeat(40), colour: "black", wall: "placa1", moves: 99, now: 1795400000000 })
    return {
      project,
      moves: Array.from({ length: 15 }, () => "stuck" as MoveState),
      last: {
        at: 1795400000000, moves: Array.from({ length: 15 }, () => "stuck" as MoveState),
        worked: all.map((move) => ({ move, tries: 3 })), notYet: all, high: 14, sent: false,
        clips: all.map((move) => ({ move, videoId: "v".repeat(36) })),
        success: false, remember: '"'.repeat(200), lesson: '"'.repeat(200),
      },
    }
  }
  let r = EMPTY_RECORD
  for (const id of ["a", "b", "c", "d", "e"]) r = withCurrent(r, big(id), 1795400000000)
  const text = serializeProjectRecord(parseProjectRecord(serializeProjectRecord(r)))
  assert.ok(text.length < 12000, `${text.length}`)
}

console.log("projectGuide: all tests passed")
