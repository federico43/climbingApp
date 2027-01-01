// Shared by the clean-data steps: turns the raw copy made by snapshot.mjs into
// one object per session, and holds the rules agreed so far. Changes nothing,
// needs no Appwrite key.
import { readFileSync } from "node:fs"
import { key } from "./names.mjs"

export const parse = (s) => { try { return JSON.parse(s) } catch { return undefined } }
const list = (s) => { const v = parse(s); return Array.isArray(v) ? v : [] }
export const local = (t) => new Date(new Date(t).getTime() - 5 * 3600e3).toISOString() // Bogota
export const tally = (xs) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1])

export function readRaw(file) {
  const { takenAt, data } = JSON.parse(readFileSync(file, "utf8"))
  const users = new Map(data.users.map((u) => [u.$id, u]))
  const sessions = data.workoutsession.map((s) => {
    const attempts = list(s.attempts), blocks = list(s.protocol), secs = parse(s.blockDurations) ?? {}
    const stamps = attempts.map((a) => new Date(a?.timestamp).getTime()).filter((t) => t > 0)
    const total = Object.values(secs).reduce((a, x) => a + (Number(x) || 0), 0) // seconds
    // Typed in later on the "log a past session" screen: every entry says noon.
    const typed = stamps.length > 0 && stamps.every((t) => local(t).slice(11, 19) === "12:00:00")
    const saved = Date.parse(s.$createdAt), start = stamps.length ? Math.min(...stamps) : saved - total * 1000
    return {
      s, attempts, blocks, secs, stamps, typed, total, saved, start, uid: s.userId?.$id ?? s.userId ?? null,
      // Six hours at most: a block left open all night doesn't stretch the day.
      end: Math.max(stamps.length ? Math.max(...stamps) : saved, start + Math.min(total, 6 * 3600) * 1000),
      // Done: it has an entry or at least a minute of time.
      done: blocks.filter((b, j) => b?.type && (attempts.some((a) => a?.blockIndex === j) || Number(secs[j]) >= 60)).length,
      day: local(stamps.length ? Math.min(...stamps) : s.$createdAt).slice(0, 10),
    }
  }).sort((a, b) => a.day.localeCompare(b.day) || a.s.$createdAt.localeCompare(b.s.$createdAt))
  sessions.forEach((x, i) => { x.n = i + 1 }) // the "Session" number in the spreadsheet
  return { takenAt, data, users, sessions }
}

export const nameOf = (users, uid) => users.get(uid)?.username?.trim() || `(no name) ${uid}`

// Step 2 rule: athletes only (no coach, no test accounts), between two days.
export const inScope = ({ users, sessions }, { from = "2026-05-01", to = "2026-12-31", leaveOut = [] } = {}) =>
  sessions.filter((x) => users.get(x.uid)?.role !== "coach" && !leaveOut.includes(nameOf(users, x.uid)) && x.day >= from && x.day <= to)

// Step 3 rules. Nothing is deleted: this says which sessions don't count and why.
//   { empty: true }   no entry and no block with a minute on it
//   { copyOf: x }     x is the first one saved. Either the entries are exactly the
//                     same, times included, or the same four or more results were
//                     typed in again within half an hour of saving x.
export function sessionsOut(sessions) {
  const out = new Map(), kept = []
  const results = (x) => JSON.stringify(x.attempts.map(({ timestamp, notes, ...r }) => r))
  const same = (a, b) => a.uid === b.uid && (a.s.attempts === b.s.attempts ||
    (a.attempts.length >= 4 && b.saved - a.saved < 30 * 60e3 && results(a) === results(b)))
  for (const x of [...sessions].sort((a, b) => a.saved - b.saved)) {
    const first = x.attempts.length ? kept.find((k) => same(k, x)) : undefined
    if (!x.done) out.set(x, { empty: true })
    else if (first) out.set(x, { copyOf: first })
    else kept.push(x)
  }
  return out
}

// One visit can be saved as several sessions (strength first, then climbing).
// Those of one athlete and day with less than two hours between them are one
// training: a list of its sessions, in the order they were done. One typed in
// later has no real time, so it goes with whatever else there is that day.
export function intoTrainings(sessions, breakMinutes = 120) {
  const trainings = [], open = new Map()
  for (const x of [...sessions].sort((a, b) => a.typed - b.typed || a.start - b.start)) {
    const key = `${x.uid}|${x.day}`, last = open.get(key)
    if (last && (x.typed || x.start - last.end < breakMinutes * 60e3)) {
      last.sessions.push(x)
      if (x.typed) continue
      last.breaks.push(Math.max(0, Math.round((x.start - last.end) / 60e3)))
      last.end = Math.max(last.end, x.end)
    } else {
      const t = { uid: x.uid, day: x.day, sessions: [x], breaks: [], start: x.start, end: x.end, after: last ? Math.round((x.start - last.end) / 60e3) : null }
      trainings.push(t)
      open.set(key, t)
    }
  }
  return trainings
}

// Step 4 rules.
// The "log a past session" screen takes today from UTC, and after 7 PM in Bogota
// that is tomorrow. So a session typed in at that time goes one day back.
export const rightDay = (x) => x.typed && local(x.saved).slice(0, 10) !== new Date(x.saved).toISOString().slice(0, 10)
  ? new Date(Date.parse(x.day) - 24 * 3600e3).toISOString().slice(0, 10) : x.day

// Saved long after its last entry: the athlete left without pressing Finish, and
// the app saved it the next time it was opened (contexts/WorkoutContext.tsx).
export const hoursLate = (x) => x.stamps.length && !x.typed ? (x.saved - Math.max(...x.stamps)) / 3600e3 : 0

// Minutes from the first entry to the last, without pauses of over half an hour.
const activeMinutes = (stamps) => [...stamps].sort((a, b) => a - b)
  .reduce((sum, t, i, all) => (i && t - all[i - 1] <= 30 * 60e3 ? sum + (t - all[i - 1]) / 60e3 : sum), 0)

// The minutes of each block of a session, and where they come from:
//   timed    the app timed it: the only ones to use as the length of a block
//   entries  the app lost part of it (closed halfway, or before May 27), so from
//            the block's first entry to its last. Too short: next to the app's own
//            times that is about 3/4 of a strength block and half of a climbing one
//   ticked   under 3 minutes (a warm-up under 1): ticked off, not timed
//   open     over 2 hours: left open
//   none     nothing saved
//   typed    typed in later, so never timed
export function blockTimes(x) {
  const byHand = Date.parse(x.s.$updatedAt) - x.saved > 60e3 // corrected in the app afterwards
  return x.blocks.map((b, j) => {
    const stamps = x.attempts.filter((a) => a?.blockIndex === j).map((a) => new Date(a.timestamp).getTime())
    const saved = (Number(x.secs[j]) || 0) / 60, entries = byHand ? 0 : activeMinutes(stamps), minutes = Math.max(saved, entries)
    const how = x.typed ? "typed" : minutes > 120 ? "open" : minutes >= (b?.type === "constraint_warmup" ? 1 : 3) ? (entries > saved + 1 ? "entries" : "timed") : saved ? "ticked" : "none"
    return { block: j + 1, type: b?.type, name: b?.blockName?.trim() ?? "", done: !!b?.type && (stamps.length > 0 || saved >= 1), minutes, how }
  })
}

// The longest stretch of each block without touching the app, in minutes: before its first entry,
// between two, or after its last. The whole block when nothing was saved in it. The app keeps how
// long a block took but not when it started, so the workout starts at the latest moment that leaves
// every entry inside its own block. When there is none (a stop between two blocks), only the
// stretches between two entries are known.
export function quietMinutes(x) {
  const secs = x.blocks.map((_, j) => (Number(x.secs[j]) || 0) * 1000), from = secs.map((_, j) => secs.slice(0, j).reduce((a, s) => a + s, 0))
  const entries = x.attempts.map((a) => ({ j: a?.blockIndex, t: new Date(a?.timestamp).getTime() })).filter((a) => a.t > 0 && secs[a.j] != null).sort((a, b) => a.t - b.t)
  const start = Math.min(x.saved - x.total * 1000, ...entries.map((a) => a.t - from[a.j])), fits = entries.every((a) => a.t - from[a.j] - secs[a.j] <= start + 60e3)
  return secs.map((long, j) => {
    const own = entries.filter((a) => a.j === j).map((a) => a.t), edges = fits ? [start + from[j], ...own, start + from[j] + long] : own
    return (own.length ? Math.min(long, Math.max(0, ...edges.slice(1).map((t, i) => t - edges[i]))) : long) / 60e3
  })
}

// How long a training lasted: its blocks added up. "full" when the app timed every
// block done, "at least" when it missed one. "none" when it comes to under 5 minutes
// a block: the whole training was ticked off or typed in later.
export function trainingTime(t) {
  let minutes = 0, blocks = 0, full = true
  for (const x of t.sessions) {
    const times = blockTimes(x), done = times.filter((b) => b.done)
    if (x.total > 0 && !x.typed) minutes += times.reduce((sum, b) => sum + (b.how === "open" ? 0 : b.minutes), 0)
    // Before May 27 no time was saved: from the session's first entry to its last.
    else if (!x.typed) minutes += activeMinutes(x.stamps)
    blocks += done.filter((b) => !["open", "none", "typed"].includes(b.how)).length
    full &&= done.every((b) => b.how === "timed")
  }
  return { minutes, length: minutes < 5 || minutes < 5 * blocks ? "none" : full ? "full" : "at least" }
}

// Step 5: the strength sets of a session. Before May 14 the app wrote the whole set
// in the notes ("Bar Row · round 1 · 15 reps · 20kg · RPE 7"). The answers to the
// review at the end of a block are entries too, but not sets.
export function setsOf(x) {
  const sets = x.attempts.filter((a) => a?.type === "strength_conditioning" && !a.scReview).flatMap((a) => {
    const [exercise, round, ...rest] = String(a.notes ?? "").split("·").map((s) => s.trim())
    if (a.scData?.exerciseName) return [{ ...a.scData, exercise: a.scData.exerciseName, block: a.blockIndex }]
    if (!/^round \d/.test(round ?? "")) return exercise ? [{ exercise, block: a.blockIndex }] : []
    const read = (re) => rest.map((r) => re.exec(r)?.[1]).find(Boolean)
    return [{ exercise, block: a.blockIndex, round: Number(round.slice(6)), repsCompleted: read(/^([\d-]+) reps/), seriesDone: read(/^(\d+) series/), edge: read(/^(\d+ ?mm.*)/), weight: read(/^([\d.,]+) ?kg/), weightUnit: "kg", rpe: read(/^RPE ([\d.]+)/) }]
  })
  // Step 6: a set done again (Back, or the block opened again) replaces the first one,
  // as in the app (utils/scRedo.ts). A block can have the same exercise twice.
  const planned = (s) => s.swappedFrom?.exerciseName ?? s.exercise
  const place = (s) => `${s.block}|${s.round}|${s.slot ?? key(planned(s))}`, byPlace = Map.groupBy(sets.filter((s) => s.round != null), place)
  const times = (s) => (s.slot == null && x.blocks[s.block]?.exercises?.filter((e) => key(e.name) === key(planned(s))).length) || 1
  return sets.filter((s) => s.round == null || byPlace.get(place(s)).slice(-times(s)).includes(s))
}
