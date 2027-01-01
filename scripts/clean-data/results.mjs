// Step 6 of cleaning the session data: what "sent", "finished", "swapped", "skipped"
// and "planned" mean. Only rules, so each one is changed in one place. The repo is
// public: no athlete goes in here.
import { blockName, key } from "./names.mjs"
import { blockTimes, hoursLate, parse } from "./sessions.mjs"

// ─── Sent ────────────────────────────────────────────────────────────────────
// The app writes "success" on nearly every entry, a strength set, a warm-up boulder
// or a note too. It is a send only where the athlete says how a boulder went, and not
// when it stands alone: that only closes a block where nothing was logged.
const DETAILS = ["level", "routeId", "projectId", "tries", "highPoint", "rpe", "part", "notes", "videoId", "video", "pe", "scData", "scReview"]
export const isTick = (a) => a?.success === true && DETAILS.every((k) => a[k] == null || a[k] === "")
const count = (list, test) => list.filter(test).length
const sent = (a) => a.success === true

// What the entries of a climbing block say, in the unit that fits it. null when the
// block has no results: none are asked for, none were logged, or it was typed in
// later (there every entry is a success).
//   project   one boulder a block, sent or not. goes: null on the new project screen
//             (since Dec 9), where an entry is a tap and not a go
//   go        a go on a spray wall sequence
//   boulder   one each. tried: null before November, when only the ones sent were kept
//   4x4       boulders too, four a set. clean: sets with no fall
export function climbed(block, entries, typed = false) {
  if (typed || !entries.length || (entries.length === 1 && isTick(entries[0]))) return null
  switch (block?.type) {
    case "project_bouldering":
      return { unit: "project", tried: 1, sent: entries.some(sent) ? 1 : 0, goes: entries.some((a) => a.pe) ? null : entries.length }
    case "sequence":
    case "free_session": { // a note or a clip of a free session isn't a go
      const goes = block.type === "sequence" ? entries : entries.filter((a) => a.routeId)
      return goes.length ? { unit: "go", tried: goes.length, sent: count(goes, sent) } : null
    }
    case "exploration_session":
      return { unit: "boulder", tried: entries.every((a) => a.tries != null) ? entries.length : null, sent: count(entries, sent), flashed: count(entries, (a) => sent(a) && (a.tries === 1 || / · Flash$/.test(a.notes ?? ""))) }
    case "route_exploration": { // part 2 is what they wrote about the block
      const boulders = entries.filter((a) => a.level)
      return boulders.length ? { unit: "boulder", tried: boulders.length, sent: count(boulders, sent), flashed: count(boulders, (a) => sent(a) && a.tries === 1) } : null
    }
    case "four_by_four": {
      const sets = entries.filter((a) => a.scData?.tops != null), each = block.bouldersPerSet ?? 4
      return sets.length ? { unit: "4x4", tried: sets.length * each, sent: sets.reduce((n, a) => n + a.scData.tops, 0), sets: sets.length, clean: count(sets, (a) => a.scData.tops >= each) } : null
    }
    default:
      return null
  }
}

// ─── Finished ────────────────────────────────────────────────────────────────
// How much a block asks for. null when it only has a time (climb for 20 minutes), or a
// project, which ends when it is sent.
export function asked(block) {
  const [unit, planned] = { strength_conditioning: ["set", block.rounds * block.exercises?.length], constraint_warmup: ["boulder", block.targetAttempts], four_by_four: ["set", block.sets], sequence: ["go", block.timeLimit ? 0 : block.targetAttempts] }[block?.type] ?? []
  return planned > 0 ? { unit, planned } : null
}

// And how much of it was done. null when nothing was logged, or it was typed in later.
export function amount(block, entries, sets, typed = false) {
  const of = asked(block)
  if (!of || typed || !entries.length || (block.type !== "constraint_warmup" && entries.length === 1 && isTick(entries[0]))) return null
  const done = block.type === "strength_conditioning" ? sets.length : entries.length
  return { ...of, done, finished: done >= of.planned }
}

// The minutes a block was given, all its parts together. null when it had no limit.
export const minutesPlanned = (b) => (b?.timeLimit > 0 ? b.timeLimit + (b.type === "route_exploration" ? (b.projectTime || 0) + (b.warmupTime || 0) + (b.breathingTime || 0) : 0) : null)

// ─── Planned ─────────────────────────────────────────────────────────────────
// The blocks the app lets an athlete change for the other one (utils/mainSwap.ts).
const PAIR = { "Project bouldering": "Max bouldering", "Max bouldering": "Project bouldering", "4x4": "Base 1", "Base 1": "4x4" }
const same = (a, b) => a?.type === b?.type && key(a?.blockName) === key(b?.blockName)
const ownTask = (b) => !!(b?.focusTask || b?.taskIntro) // the app adds the athlete's own tasks

// Pairs [planned, in the session] of the same block, in order, as many as possible.
function inOrder(P, S) {
  const most = Array.from({ length: P.length + 1 }, () => Array(S.length + 1).fill(0)), pairs = []
  for (let i = P.length - 1; i >= 0; i--) for (let j = S.length - 1; j >= 0; j--) most[i][j] = same(P[i], S[j]) ? most[i + 1][j + 1] + 1 : Math.max(most[i + 1][j], most[i][j + 1])
  for (let i = 0, j = 0; i < P.length && j < S.length;) {
    if (same(P[i], S[j])) pairs.push([i++, j++])
    else if (most[i + 1][j] >= most[i][j + 1]) i++
    else j++
  }
  return pairs
}

// A block with nothing logged and no time isn't always one they didn't do. Before May
// 27 the app saved no times, and when a workout is left open without Finish it loses
// the block that was open: the one after the last that was done.
const lastDone = (times) => times.map((t) => t.done).lastIndexOf(true)
export const isLost = (x, j, times = blockTimes(x)) => !times[j].done && !Number(x.secs[j]) && (!x.total || (hoursLate(x) > 1 && j === lastDone(times) + 1))

// What happened with each block of the saved workout a session was started from
// (the app keeps that link since Oct 7). null without one, or when the workout was
// changed after the session and isn't what the athlete saw any more.
//   done      that day, as planned
//   swapped   that day, as its pair
//   homework  left as homework, and done later
//   unknown   the app lost it (isLost)
//   skipped   not done: skipped, not reached, or closed within a minute
// `homework(block, x)` says if the block was left that day, and the session it was done in.
export function plannedBlocks(workout, x, { exercise, homework = () => null }) {
  const P = parse(workout?.blocks) ?? []
  if (!P.length) return null
  const S = x.blocks, times = blockTimes(x), name = (b) => blockName(b, exercise), to = new Map(inOrder(P, S)), used = new Set(to.values()), swapped = new Set()
  for (const i of P.keys()) {
    if (to.has(i)) continue
    const free = [...S.keys()].filter((j) => !used.has(j) && !ownTask(S[j])), moved = free.find((j) => same(P[i], S[j])), pair = free.find((j) => PAIR[name(P[i])] === name(S[j]))
    const j = moved ?? pair
    if (j == null) continue
    if (moved == null) swapped.add(i)
    to.set(i, j); used.add(j)
  }
  if (Date.parse(workout.$updatedAt) > x.start && to.size < count(S, (b) => !ownTask(b)) / 2) return null
  const blocks = P.map((b, i) => {
    const j = to.get(i), at = { i, j: j ?? null, of: P.length, block: b, name: name(b) }
    if (j != null && times[j].done) return { ...at, what: swapped.has(i) ? "swapped" : "done", as: name(S[j]) }
    const hw = homework(b, x)
    if (hw?.done) return { ...at, what: "homework", later: hw.done }
    if (j != null && isLost(x, j, times)) return { ...at, what: "unknown" }
    return { ...at, what: "skipped", how: hw ? "homework, not done yet" : j == null ? "skipped" : !Number(x.secs[j]) && j > lastDone(times) ? "not reached" : "closed within a minute" }
  })
  return { blocks, added: [...S.keys()].filter((j) => !used.has(j) && times[j].done).map((j) => ({ j, name: name(S[j]), own: ownTask(S[j]) })) }
}

// The same for every session that came from a saved workout: a Map, session to blocks
// (null when the workout is gone or was changed).
export function plansOf(workouts, sessions, exercise) {
  const byId = new Map(workouts.map((w) => [w.$id, w]))
  const left = workouts.flatMap((w) => (parse(w.blocks) ?? []).filter((b) => b.leftAsHomework).map((b) => ({
    uid: w.athleteId?.$id ?? w.athleteId, on: b.leftAsHomework.on, key: key(b.blockName),
    done: sessions.find((x) => x.s.protocolId === w.$id && blockTimes(x).some((t) => t.done && key(t.name) === key(b.blockName))) ?? null,
  })))
  const homework = (b, x) => left.find((h) => h.uid === x.uid && h.on === x.day && h.key === key(b.blockName)) ?? null
  return new Map(sessions.filter((x) => x.s.protocolId).map((x) => [x, plannedBlocks(byId.get(x.s.protocolId), x, { exercise, homework })]))
}
