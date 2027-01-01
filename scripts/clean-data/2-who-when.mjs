// Step 2 of cleaning the session data: who and when. Reads the raw copy made by
// snapshot.mjs, keeps the athletes' sessions between two days, and shows how
// long a history each athlete has and since when the app saved each thing.
// Changes nothing. Prints account names: never commit the output.
//   node scripts/clean-data/2-who-when.mjs <raw-YYYY-MM-DD.json> [--from 2026-05-01] [--to 2026-12-31] [--leave-out name,name]
import { parseArgs } from "node:util"
import { inScope, nameOf, readRaw } from "./sessions.mjs"

const { values: o, positionals: [file] } = parseArgs({
  allowPositionals: true,
  options: { from: { type: "string" }, to: { type: "string" }, "leave-out": { type: "string", default: "" } },
})
const raw = readRaw(file)
const kept = inScope(raw, { from: o.from, to: o.to, leaveOut: o["leave-out"].split(",") })
const done = kept.filter((x) => x.done)

// Weeks with training, Monday to Sunday: at least 12 to see progress, 8 with care.
const GROUPS = [["long", 12], ["medium", 8], ["short", 0]]
const DAY = 864e5
const week = (day) => { const t = Date.parse(day); return t - ((new Date(t).getUTCDay() + 6) % 7) * DAY }
const months = [...new Set(done.map((x) => x.day.slice(0, 7)))].sort()
const short = (m) => new Date(`${m}-15`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })

const athletes = [...new Set(kept.map((x) => x.uid))].map((uid) => {
  const all = kept.filter((x) => x.uid === uid), own = all.filter((x) => x.done)
  const days = [...new Set(own.map((x) => x.day))].sort()
  const weeks = new Set(days.map(week)).size
  return {
    athlete: nameOf(raw.users, uid), group: GROUPS.find(([, min]) => weeks >= min)[0], weeks, sessions: own.length,
    ...Object.fromEntries(months.map((m) => [short(m), own.filter((x) => x.day.startsWith(m)).length])),
    first: days[0], last: days.at(-1),
    longestBreak: Math.max(0, ...days.slice(1).map((d, i) => (Date.parse(d) - Date.parse(days[i])) / DAY)),
    nothingDone: all.length - own.length, accountOff: raw.users.get(uid)?.active === false,
  }
}).sort((a, b) => b.weeks - a.weeks || b.sessions - a.sessions)

console.log(`Raw copy of ${raw.takenAt}: ${raw.sessions.length} sessions`)
console.log(`Kept: ${kept.length} sessions of ${athletes.length} athletes, ${done.length} with something done`)
console.table(athletes)

const pct = (n) => `${Math.round((n / done.length) * 100)}%`
const sum = (xs) => xs.reduce((n, a) => n + a.sessions, 0)
console.log("\nHOW LONG A HISTORY (weeks with training)")
for (const [g, min] of GROUPS) {
  const own = athletes.filter((a) => a.group === g)
  console.log(`  ${g}, ${min}+ weeks: ${own.length} athletes, ${sum(own)} sessions (${pct(sum(own))})`)
}
const top = [...athletes].sort((a, b) => b.sessions - a.sessions).slice(0, 6)
console.log(`  the 6 athletes with most sessions: ${sum(top)} of ${done.length} (${pct(sum(top))})`)

console.log("\nSINCE WHEN (sessions with something done)")
for (const [label, has] of [
  ["done or skipped", () => true],
  ["strength sets by exercise", (x) => x.attempts.some((a) => a?.scData?.exerciseName)],
  ["time per block", (x) => x.total > 0],
  ["which saved workout", (x) => x.s.protocolId],
  ["which plan", (x) => x.s.planId],
]) {
  const own = done.filter(has), since = own.map((x) => x.day).sort()[0]
  console.log(`  ${label}: from ${since}, ${own.length} sessions (${pct(own.length)}), ${done.filter((x) => x.day >= since).length} since then`)
}
