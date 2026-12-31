// Shared by the clean-data steps: turns the raw copy made by snapshot.mjs into
// one object per session, and holds the rules agreed so far. Changes nothing,
// needs no Appwrite key.
import { readFileSync } from "node:fs"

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
    const saved = Date.parse(s.$createdAt), start = stamps.length ? Math.min(...stamps) : saved - total * 1000
    return {
      s, attempts, blocks, stamps, total, saved, start, uid: s.userId?.$id ?? s.userId ?? null,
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
// training: a list of its sessions, in the order they were done.
export function intoTrainings(sessions, breakMinutes = 120) {
  const trainings = [], open = new Map()
  for (const x of [...sessions].sort((a, b) => a.start - b.start)) {
    const key = `${x.uid}|${x.day}`, last = open.get(key)
    if (last && x.start - last.end < breakMinutes * 60e3) {
      last.breaks.push(Math.max(0, Math.round((x.start - last.end) / 60e3)))
      last.sessions.push(x)
      last.end = Math.max(last.end, x.end)
    } else {
      const t = { uid: x.uid, day: x.day, sessions: [x], breaks: [], start: x.start, end: x.end, after: last ? Math.round((x.start - last.end) / 60e3) : null }
      trainings.push(t)
      open.set(key, t)
    }
  }
  return trainings
}
