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
    return {
      s, attempts, blocks, stamps, uid: s.userId?.$id ?? s.userId ?? null,
      // Done: it has an entry or at least a minute of time.
      done: blocks.filter((b, j) => b?.type && (attempts.some((a) => a?.blockIndex === j) || Number(secs[j]) >= 60)).length,
      total: Object.values(secs).reduce((a, x) => a + (Number(x) || 0), 0), // seconds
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
