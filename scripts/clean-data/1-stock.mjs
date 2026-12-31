// Step 1 of cleaning the session data: take stock of the raw copy made by
// snapshot.mjs. Counts only, changes nothing, needs no Appwrite key.
// Prints account names: never commit the output.
//   node scripts/clean-data/1-stock.mjs <raw-YYYY-MM-DD.json>
import { readFileSync } from "node:fs"

const { takenAt, data } = JSON.parse(readFileSync(process.argv[2], "utf8"))
const parse = (s) => { try { return JSON.parse(s) } catch { return undefined } }
const list = (s) => { const v = parse(s); return Array.isArray(v) ? v : [] }
const local = (t) => new Date(new Date(t).getTime() - 5 * 3600e3).toISOString() // Bogota
const tally = (xs) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1])
const show = (t) => t.map(([k, n]) => `${k} ${n}`).join(" · ")

console.log(`Raw copy of ${takenAt}`)
for (const [t, r] of Object.entries(data)) console.log(`  ${t}: ${r.length}`)

const users = new Map(data.users.map((u) => [u.$id, u]))
const sessions = data.workoutsession.map((s) => {
  const attempts = list(s.attempts), blocks = list(s.protocol), secs = parse(s.blockDurations) ?? {}
  const stamps = attempts.map((a) => new Date(a?.timestamp).getTime()).filter((t) => t > 0)
  const done = blocks.filter((b, i) => b?.type && (attempts.some((a) => a?.blockIndex === i) || Number(secs[i]) >= 60)).length
  return {
    s, attempts, blocks, uid: s.userId?.$id ?? s.userId ?? null, done, stamps,
    total: Object.values(secs).reduce((n, x) => n + (Number(x) || 0), 0),
    day: local(stamps.length ? Math.min(...stamps) : s.$createdAt).slice(0, 10),
  }
})
const n = (f) => sessions.filter(f).length

console.log(`\nSESSIONS ${sessions.length}`)
const days = sessions.map((x) => x.day).sort()
console.log(`  first ${days[0]} · last ${days.at(-1)}`)
console.log(`  by month: ${show(tally(days.map((d) => d.slice(0, 7))).sort())}`)
console.log(`  blocks ${sessions.reduce((a, x) => a + x.blocks.length, 0)} (done ${sessions.reduce((a, x) => a + x.done, 0)}) · logged entries ${sessions.reduce((a, x) => a + x.attempts.length, 0)}`)
console.log(`  block types: ${show(tally(sessions.flatMap((x) => x.blocks.map((b) => b?.type ?? "none"))))}`)

console.log("\nACCOUNTS (sessions, with something done, first to last day)")
for (const uid of new Set([...sessions.map((x) => x.uid), ...users.keys()])) {
  const u = users.get(uid), own = sessions.filter((x) => x.uid === uid), d = own.map((x) => x.day).sort()
  console.log(`  ${u ? u.username?.trim() || "(no name)" : `no such account ${uid}`} | role ${u?.role ?? "-"} | active ${u?.active ?? "-"} | ${own.length} | ${own.filter((x) => x.done).length} | ${d[0] ?? "-"} → ${d.at(-1) ?? "-"}`)
}

console.log("\nPROBLEMS SEEN (a session can be in several)")
const twins = tally(sessions.filter((x) => x.attempts.length).map((x) => `${x.uid}|${x.s.attempts}`)).filter(([, c]) => c > 1)
const sameDay = tally(sessions.filter((x) => x.done).map((x) => `${x.uid}|${x.day}`)).filter(([, c]) => c > 1)
for (const [label, c] of [
  ["no account", n((x) => !users.has(x.uid))],
  ["blocks unreadable or missing", n((x) => !x.blocks.length)],
  ["entries unreadable", n((x) => x.s.attempts && parse(x.s.attempts) === undefined)],
  ["nothing done", n((x) => !x.done)],
  ["something done, no time saved", n((x) => x.done && !x.total)],
  ["over 4 hours", n((x) => x.total > 14400)],
  ["done, but no entry has a time of day", n((x) => x.done && !x.stamps.length)],
  ["saved a day or more after it happened", n((x) => x.stamps.length && new Date(x.s.$createdAt) - Math.max(...x.stamps) > 864e5)],
  ["entries spread over more than one day", n((x) => x.stamps.length && Math.max(...x.stamps) - Math.min(...x.stamps) > 864e5)],
  ["entry pointing at a block that isn't there", n((x) => x.attempts.some((a) => !x.blocks[a?.blockIndex]))],
  ["exact copies of another session's entries", twins.reduce((a, [, c]) => a + c - 1, 0)],
  ["athlete-days with 2+ sessions", sameDay.length],
  ["not linked to a saved workout", n((x) => !x.s.protocolId)],
]) console.log(`  ${label}: ${c}`)
