// Explore, part 1: how each number of the trainings is spread. For each one how many there
// are, the lowest, the middle, where half of them lie, and the highest; then the counts
// behind each chart. Reads the clean table and changes nothing. Prints no names.
//   node scripts/explore-data/1-spread.mjs <clean-YYYY-MM-DD.json> [--json spread.json]
// --json has the trainings with their athletes: never commit it.
import { writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { at, mean, readClean, sum, trainingsOf, WORK } from "./trainings.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { json: { type: "string" } } })
const clean = readClean(file), { blocks, strength } = clean, trainings = trainingsOf(clean), done = blocks.filter((b) => b.done === "Yes")
const athletes = [...Map.groupBy(trainings, (t) => t.athlete).values()], round = (v) => Math.round(10 * v) / 10, WEEK = 7 * 864e5

// Every week from an athlete's first training to their last, the ones without any too. The
// week the copy was made in is not over, so it is left out.
const last = trainings.map((t) => t.week).sort().at(-1)
const weeks = athletes.flatMap((own) => {
  const from = Date.parse(own.map((t) => t.week).sort()[0]), to = Math.min(Date.parse(own.map((t) => t.week).sort().at(-1)), Date.parse(last) - WEEK)
  return Array.from({ length: Math.max(0, (to - from) / WEEK + 1) }, (_, i) => new Date(from + i * WEEK).toISOString().slice(0, 10)).map((week) => ({ athlete: own[0].athlete, week, n: own.filter((t) => t.week === week).length }))
})
// The same since the calendar is in use, with the classes where nothing was saved.
const FROM = "2026-11-16", missed = (w) => new Set((clean.visits ?? []).filter((v) => !v.saved && v.athlete === w.athlete && v.week === w.week).map((v) => v.day)).size
const recent = weeks.filter((w) => w.week >= FROM).map((w) => ({ ...w, n: w.n + missed(w) }))
const workouts = [...Map.groupBy(blocks.filter((b) => b.planned === "Yes"), (b) => b.session).values()]
// The days on which an athlete did the same exercise, for the ones started a month or more
// before their last training: the others had no time to be repeated.
const lastDay = new Map(athletes.map((a) => [a[0].athlete, a.map((t) => t.day).sort().at(-1)]))
const exercises = [...Map.groupBy(strength, (s) => `${s.athlete}|${s.exercise}`).values()].map((rows) => { const days = [...new Set(rows.map((s) => s.day))].sort(); return { days: days.length, weeks: (Date.parse(lastDay.get(rows[0].athlete)) - Date.parse(days[0])) / WEEK } })
const repeats = exercises.filter((e) => e.weeks >= 4).map((e) => e.days)
const climbing = trainings.filter((t) => t.climbing === "Yes" && t.minutes != null), other = trainings.filter((t) => t.climbing === "No" && t.minutes != null && t.blocks)
const projects = blocks.filter((b) => b.block === "Project bouldering" && b.againstFlash != null && b.sent != null)

const spread = (name, v, unit = "") => { const s = v.filter((x) => x != null); return { name, unit, n: s.length, low: Math.min(...s), from: round(at(s, 0.25)), middle: round(at(s, 0.5)), to: round(at(s, 0.75)), high: Math.max(...s) } }
const kinds = [...Map.groupBy(done.filter((b) => b.minutes != null), (b) => b.block)].filter(([, v]) => v.length >= 20).sort((a, b) => b[1].length - a[1].length)
// The blocks with a time limit: the middle limit, and the middle of the minutes those took.
const limit = (v) => { const own = v.filter((b) => b.minutesPlanned != null); return own.length < 10 ? {} : { limits: own.length, planned: at(own.map((b) => b.minutesPlanned), 0.5), real: at(own.map((b) => b.minutes), 0.5), over: own.filter((b) => b.minutes - b.minutesPlanned > 5).length } }
const table = [
  spread("Trainings of an athlete", athletes.map((a) => a.length)), spread("Trainings in a week", weeks.map((w) => w.n)),
  spread("Minutes of a training with climbing", climbing.map((t) => t.minutes), "min"), spread("Minutes of a training without climbing", other.map((t) => t.minutes), "min"),
  spread("Blocks in a planned workout", workouts.map((w) => w.length)), spread("Blocks done in a training", trainings.map((t) => t.blocks)),
  ...kinds.map(([k, v]) => ({ ...spread(k, v.map((b) => b.minutes), "min"), ...limit(v), group: "block" })),
  spread("Exercises in a training", trainings.map((t) => t.exercises)), spread("Movements in a training", trainings.map((t) => t.movements)),
  spread("Effort of an exercise", strength.map((s) => s.effort)), spread("Days an athlete did the same exercise", repeats), spread("How rested they came", trainings.map((t) => t.rested)),
]
const bins = (v, edges) => edges.map(([label, f]) => [label, v.filter(f).length])
// Each athlete counts the same: the share of their own time first, then the average of them.
// Only athletes with five hours or more in those months.
const SAY = { Strength: "Project and max", Conditioning: "S&C", "Power endurance": "4x4 and base", Mental: "Route exploration", "Warm-up": "Warm-ups", Power: "Power and coordination", Technique: "Technique", Test: "Tests", Mobility: "Mobility and cardio", Cardio: "Mobility and cardio" }
const mix = (from, to) => {
  const own = [...Map.groupBy(done.filter((b) => b.minutes != null && b.trains && b.day >= from && b.day < to), (b) => b.athlete).values()].filter((v) => sum(v.map((b) => b.minutes)) >= 300)
  return { athletes: own.length, share: Object.fromEntries([...new Set(WORK.map((w) => SAY[w]))].map((n) => [n, mean(own.map((v) => sum(v.filter((b) => SAY[b.trains] === n).map((b) => b.minutes)) / sum(v.map((b) => b.minutes))))])) }
}
const before = mix("2026-05", "2026-11"), since = mix("2026-11", "2027")
const time = Object.keys(since.share).map((n) => [n, before.share[n], since.share[n]]).sort((a, b) => b[2] - a[2])
const charts = {
  weeks: bins(weeks.map((w) => w.n), [["None", (n) => n === 0], ["1", (n) => n === 1], ["2", (n) => n === 2], ["3 or more", (n) => n >= 3]]),
  minutes: bins(climbing.map((t) => t.minutes), [["Under 30", (m) => m < 30], ["30 to 59", (m) => m >= 30 && m < 60], ["60 to 89", (m) => m >= 60 && m < 90], ["90 to 119", (m) => m >= 90 && m < 120], ["120 to 149", (m) => m >= 120 && m < 150], ["150 or more", (m) => m >= 150]]),
  workouts: bins(workouts.map((w) => w.length), [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => [String(k), (n) => n === k])),
  limits: table.filter((r) => r.limits >= 20).map((r) => [r.name, r.planned, r.real, r.limits, r.over]).sort((a, b) => b[2] / b[1] - a[2] / a[1]),
  time,
  repeats: bins(repeats, [["1 day", (n) => n === 1], ["2 days", (n) => n === 2], ["3 or 4", (n) => n === 3 || n === 4], ["5 to 9", (n) => n >= 5 && n <= 9], ["10 or more", (n) => n >= 10]]),
  effort: bins(strength.map((s) => s.effort).filter((e) => e != null), [["Under 6", (e) => e < 6], ["6", (e) => e >= 6 && e < 7], ["7", (e) => e >= 7 && e < 8], ["8", (e) => e >= 8 && e < 9], ["9", (e) => e >= 9 && e < 10], ["10", (e) => e >= 10]]),
  projects: bins(projects.map((b) => b.againstFlash), [["Flash colour", (c) => c <= 0], ["1 over", (c) => c === 1], ["2 over", (c) => c === 2], ["3 or more", (c) => c >= 3]]),
}
// The same counts with each athlete counting the same.
const perAthlete = (rows, f) => round(100 * mean([...Map.groupBy(rows, (r) => r.athlete).values()].filter((v) => v.length >= 5).map((v) => v.filter(f).length / v.length)))
const checks = { weeks: weeks.length, oneOrNone: weeks.filter((w) => w.n <= 1).length, perAthlete: perAthlete(weeks, (w) => w.n <= 1), recentWeeks: recent.length, recentOneOrNone: recent.filter((w) => w.n <= 1).length, exercises: exercises.length, athletesBefore: before.athletes, athletesSince: since.athletes }

console.log("how many | lowest | half are between | middle | highest")
for (const r of table) console.log(`  ${r.name}: ${r.n} | ${r.low} | ${r.from} to ${r.to} | ${r.middle} | ${r.high}${r.planned != null ? ` | with a limit: ${r.limits}, planned ${r.planned}, took ${r.real}, ${r.over} over by more than 5` : ""}`)
for (const [k, v] of Object.entries(charts)) console.log(k, v.map(([l, ...n]) => `${l}: ${n.map((x) => (x > 0 && x < 1 ? `${round(100 * x)}%` : x)).join(" / ")}`).join(", "))
console.log(checks)
if (o.json) writeFileSync(o.json, JSON.stringify({ trainings, table, charts, checks }))
