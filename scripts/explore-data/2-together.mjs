// Explore, part 2: what goes together. Three results (planned blocks done, boulders sent, an
// exercise going up) against what could go with each one, always as one group against another.
// Reads the clean table and changes nothing. Prints no names.
//   node scripts/explore-data/2-together.mjs <clean-YYYY-MM-DD.json> [--json together.json]
import { writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { mean, readClean } from "./trainings.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { json: { type: "string" } } })
const { blocks, strength } = readClean(file)

// ─── A gap, and how often luck alone gives one as big ───
// The results are shuffled 10,000 times, but only inside the same athlete and the same months,
// or inside the same workout. So neither an athlete who trains more than the others nor a month
// with other work can make the gap. The months split where the data does: block times are kept
// since the end of May, and the work in the trainings changed in November.
//   Clear     luck gives a gap as big less than 1 time in 100
//   Maybe     1 to 10 times in 100: with this many links, one or two of these can be luck
//   No sign   more often than that
//   Too few   inside the same athlete and months, fewer cases than 15 against 15
const TIMES = 10000, FEW = 7.5, months = (day) => (day < "2026-06" ? "May" : day < "2026-11" ? "Jun to Oct" : "Nov and Dec"), same = (r) => `${r.athlete}|${months(r.day)}`, workout = (b) => b.session
let seed = 20270101
const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
function link(result, what, rows, first, yes, within = same) {
  const y = rows.map((r) => Number(yes(r))), a = rows.map((r) => Boolean(first(r))), n = a.filter(Boolean).length, m = rows.length - n
  const split = (v) => { let p = 0, q = 0; for (let i = 0; i < v.length; i++) if (a[i]) p += v[i]; else q += v[i]; return [p, q] }, gap = (v) => { const [p, q] = split(v); return p / n - q / m }
  const groups = [...Map.groupBy(rows.map((_, i) => i), (i) => within(rows[i])).values()].filter((g) => g.length > 1), v = [...y], luck = []
  for (let k = 0; k < TIMES; k++) {
    for (const g of groups) for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)), x = v[g[i]]; v[g[i]] = v[g[j]]; v[g[j]] = x }
    luck.push(gap(v))
  }
  const real = gap(y), usual = mean(luck), chance = luck.filter((g) => Math.abs(g - usual) >= Math.abs(real - usual) - 1e-9).length / TIMES, [p, q] = split(y)
  // How much there is to compare inside the groups (15 against 15 is 7.5), and the gap in there.
  const size = groups.reduce((s, g) => { const c = g.filter((i) => a[i]).length; return s + (c * (g.length - c)) / g.length }, 0), inside = (real - usual) / (1 / n + 1 / m) / size
  const sure = size < FEW ? "Too few" : chance < 0.01 ? "Clear" : chance < 0.1 ? "Maybe" : "No sign"
  return { result, what, yes: p, of: n, share: p / n, otherYes: q, otherOf: m, otherShare: q / m, athletes: new Set(rows.map((r) => r.athlete)).size, size, inside, chance, sure }
}
const bins = (rows, edges, yes) => edges.map(([label, f]) => { const own = rows.filter(f); return [label, own.filter(yes).length, own.length] })

// ─── 1. Planned blocks done ───
// Without the ones that can't be told. Homework done later counts as done, as in the cleaning.
const planned = blocks.filter((b) => b.planned === "Yes" && b.done !== "Can't tell"), done = (b) => b.done === "Yes" || b.done === "Later"
const long = planned.filter((b) => b.of >= 3), climbs = (b) => !["Conditioning", "Mobility", "Cardio"].includes(b.trains), isLast = (b) => b.place === b.of
const workouts = [...Map.groupBy(planned, workout).values()].map((v) => ({ ...v[0], all: v.every(done), share: v.filter(done).length / v.length, done: v.filter(done).length }))
// Minutes already trained that day when a block came up, known only if every done block before it was timed.
const byTraining = Map.groupBy(blocks, (b) => b.training)
const already = (b) => { const own = byTraining.get(b.training), before = own.slice(0, own.indexOf(b)); return before.some((x) => x.done === "Can't tell" || (x.done === "Yes" && x.minutes == null)) ? null : before.reduce((n, x) => n + (x.done === "Yes" ? x.minutes : 0), 0) }
const lasts = long.filter(isLast).map((b) => ({ ...b, already: already(b) })).filter((b) => b.already != null)

// ─── 2. Boulders sent ───
const projects = blocks.filter((b) => b.block === "Project bouldering" && b.done === "Yes" && b.sent != null).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.training - b.training)), sent = (b) => b.sent > 0
const seen = new Map(), again = new Set()
for (const b of projects) if (b.detail) { const id = `${b.athlete}|${b.detail}`; if (seen.has(id) && seen.get(id) !== b.day) again.add(b); else seen.set(id, b.day) }
const hard = blocks.filter((b) => ["Max bouldering", "Power boulders"].includes(b.block) && b.done === "Yes" && b.tried && b.sent != null && b.before != null)

// ─── 3. An exercise going up ───
// The same athlete, exercise, goal and edge or band. Without mobility, and without the ones
// counted in series, where the plan says how many. A day with kilos is compared only with a day
// with kilos. Up: more kilos, or the same kilos for more reps or seconds.
const best = (rows) => rows.reduce((a, b) => ((b.kg ?? 0) > (a.kg ?? 0) || ((b.kg ?? 0) === (a.kg ?? 0) && b.average > a.average) ? b : a))
const wentUp = (a, b) => (b.kg ?? 0) > (a.kg ?? 0) || ((b.kg ?? 0) === (a.kg ?? 0) && b.average > a.average * 1.02)
const histories = [...Map.groupBy(strength.filter((s) => s.average != null && s.pattern !== "mobility" && s.unit !== "series"), (s) => [s.athlete, s.exercise, s.unit, s.goal, s.setup].join("|")).values()].map((rows) => [...Map.groupBy(rows, (s) => s.day)].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, v]) => best(v)))
const offWall = (b) => ["strength_conditioning", "intervals"].includes(b.type) || b.trains === "Mobility" || b.trains === "Warm-up"
const afterClimbing = (s) => { const own = byTraining.get(s.training).filter((b) => b.done === "Yes"), i = own.findIndex((b) => b.type === "strength_conditioning" && b.trains !== "Mobility"); return i < 0 ? null : own.slice(0, i).some((b) => !offWall(b)) }
const steps = histories.flatMap((h) => h.slice(1).map((s, i) => ({ ...s, from: h[i], apart: (Date.parse(s.day) - Date.parse(h[i].day)) / 864e5 }))).filter((s) => (s.kg == null) === (s.from.kg == null)).map((s) => ({ ...s, up: wentUp(s.from, s), after: afterClimbing(s) }))
const whole = histories.map((h) => { const kilos = h.filter((s) => s.kg != null), own = 2 * kilos.length >= h.length ? kilos : h.filter((s) => s.kg == null); return { ...own.at(-1), days: own.length, up: own.length > 1 && wentUp(own[0], own.at(-1)) } }).filter((h) => h.days > 1)

const trained = Map.groupBy(blocks.filter((b) => b.done === "Yes"), (b) => b.athlete)
const daysOff = (r) => { const day = trained.get(r.athlete).map((b) => b.day).filter((d) => d < r.day).sort().at(-1); return day ? (Date.parse(r.day) - Date.parse(day)) / 864e5 : null }, known = (r) => daysOff(r) != null, sameWeek = (r) => daysOff(r) <= 7
const P = "Planned blocks done", S = "Boulders sent", U = "Strength going up", up = (s) => s.up
const links = [
  link(P, "A climbing block that comes last | that comes earlier", long.filter(climbs), isLast, done, workout),
  link(P, "S&C, mobility or cardio that comes last | that comes earlier", long.filter((b) => !climbs(b)), isLast, done),
  link(P, "Coordination boulders | the other climbing blocks", planned.filter(climbs), (b) => b.block === "Coordination boulders", done, workout),
  link(P, "Everything done in a workout of 4 blocks or more | of up to 3", workouts, (w) => w.of >= 4, (w) => w.all),
  // With more blocks there is more to miss, so also the share of them that gets done.
  link(P, "Share of the workout done with 4 blocks or more | with up to 3", workouts, (w) => w.of >= 4, (w) => w.share),
  link(P, "The last block, after 90 minutes of training | before that", lasts, (b) => b.already >= 90, done),
  link(P, "Share of the workout done in class | alone", workouts.filter((w) => w.inClass), (w) => w.inClass === "Yes", (w) => w.share),
  link(P, "Share of the workout done, rested 5 of 5 | 4 or less", workouts.filter((w) => w.rested), (w) => w.rested === 5, (w) => w.share),
  link(P, "Everything done, trained in the 7 days before | longer ago", workouts.filter(known), sameWeek, (w) => w.all),
  link(S, "A project started in the first 40 minutes | later", projects.filter((b) => b.before != null), (b) => b.before < 40, sent),
  link(S, "A project two or more colours over flash | one over", projects.filter((b) => b.againstFlash >= 1), (b) => b.againstFlash >= 2, sent),
  link(S, "A project they came back to another day | the first day on it", projects.filter((b) => b.detail), (b) => again.has(b), sent),
  link(S, "A project in class | alone", projects.filter((b) => b.inClass), (b) => b.inClass === "Yes", sent),
  link(S, "A project, rested 5 of 5 | 4 or less", projects.filter((b) => b.rested), (b) => b.rested === 5, sent),
  link(S, "A project, trained in the 7 days before | longer ago", projects.filter(known), sameWeek, sent),
  link(S, "Something sent in max or power, first 40 minutes | later", hard, (b) => b.before < 40, sent),
  link(U, "An exercise done on 5 days or more | 3 or 4 days", whole.filter((h) => h.days >= 3), (h) => h.days >= 5, up),
  link(U, "An exercise repeated within 8 days | after more days", steps, (s) => s.apart <= 8, up),
  link(U, "An exercise done after climbing | before it, or without it", steps.filter((s) => s.after != null), (s) => s.after, up),
  link(U, "An exercise that felt 9 of 10 or harder last time | easier", steps.filter((s) => s.from.effort != null), (s) => s.from.effort >= 9, up),
  link(U, "An exercise in class | alone", steps.filter((s) => s.inClass), (s) => s.inClass === "Yes", up),
  link(U, "An exercise, rested 5 of 5 | 4 or less", steps.filter((s) => s.rested), (s) => s.rested === 5, up),
  link(U, "An exercise, trained in the 7 days before | longer ago", steps.filter(known), sameWeek, up),
]

const kinds = [...Map.groupBy(planned, (b) => b.block)].filter(([, v]) => v.length >= 20).map(([k, v]) => [k, v.filter(done).length, v.length, v.filter((b) => b.of >= 3 && isLast(b)).filter(done).length, v.filter((b) => b.of >= 3 && isLast(b)).length]).sort((a, b) => a[1] / a[2] - b[1] / b[2])
const between = (k, from, to) => (r) => r[k] >= from && r[k] < to
const charts = {
  last: [["Climbing, earlier", climbs, false], ["Climbing, last", climbs, true], ["S&C or mobility, earlier", (b) => !climbs(b), false], ["S&C or mobility, last", (b) => !climbs(b), true]].map(([label, f, end]) => { const own = long.filter((b) => f(b) && isLast(b) === end); return [label, own.filter(done).length, own.length] }),
  minutes: bins(lasts, [["Under 45", between("already", 0, 45)], ["45 to 59", between("already", 45, 60)], ["60 to 74", between("already", 60, 75)], ["75 to 89", between("already", 75, 90)], ["90 to 104", between("already", 90, 105)], ["105 or more", between("already", 105, 1e9)]], done),
  sizes: [["1 or 2", 1, 2], ["3", 3, 3], ["4", 4, 4], ["5", 5, 5], ["6 or more", 6, 99]].map(([label, from, to]) => { const own = workouts.filter((w) => w.of >= from && w.of <= to); return [label, own.filter((w) => w.all).length, own.length, Math.round(10 * mean(own.map((w) => w.done))) / 10] }),
  kinds,
  projects: bins(projects.filter((b) => b.before != null), [["Under 20", between("before", 0, 20)], ["20 to 39", between("before", 20, 40)], ["40 to 59", between("before", 40, 60)], ["60 or more", between("before", 60, 1e9)]], sent),
  after: bins(steps, [["Before climbing, or without it", (s) => s.after === false], ["After climbing", (s) => s.after === true]], up),
  strength: bins(whole, [["2 days", between("days", 2, 3)], ["3 or 4 days", between("days", 3, 5)], ["5 or more", between("days", 5, 1e9)]], up),
}
const people = (rows) => new Set(rows.map((r) => r.athlete)).size, early = projects.filter((b) => b.before != null)
const checks = {
  workouts: workouts.length, planned: planned.length, plannedDone: planned.filter(done).length, athletes: people(planned), lasts: lasts.length, lastsAll: long.filter(isLast).length,
  projects: projects.length, sent: projects.filter(sent).length, projectAthletes: people(projects), projectsTimed: early.length,
  // The early projects again in each part of the year, to see that it isn't only one of them.
  earlyByMonths: Object.fromEntries([...Map.groupBy(early, (b) => months(b.day))].map(([m, v]) => [m, bins(v, [["early", (b) => b.before < 40], ["later", (b) => b.before >= 40]], sent).map(([, y, n]) => `${y} of ${n}`).join(" | ")])),
  coordination: bins(planned.filter((b) => b.block === "Coordination boulders"), [["last", isLast], ["earlier", (b) => !isLast(b)]], done).map(([l, y, n]) => `${l} ${y} of ${n}`).join(", "),
  lastWithoutCoordination: bins(long.filter((b) => climbs(b) && b.block !== "Coordination boulders"), [["last", isLast], ["earlier", (b) => !isLast(b)]], done).map(([l, y, n]) => `${l} ${y} of ${n}`).join(", "),
  histories: whole.length, steps: steps.length, stepsUp: steps.filter(up).length, strengthAthletes: people(steps),
}
const pct = (x) => `${Math.round(100 * x)}%`
console.log("compared | the first | the second | the gap inside the same athlete and months | how often luck gives it | how sure")
for (const l of links) console.log(`  [${l.result}] ${l.what}: ${pct(l.share)} of ${l.of} | ${pct(l.otherShare)} of ${l.otherOf} | ${pct(l.inside)} | ${l.chance} | ${l.sure} (${l.athletes} athletes)`)
for (const [k, v] of Object.entries(charts)) console.log(k, v.map(([l, y, n, ...more]) => `${l}: ${y} of ${n}${n ? ` (${pct(y / n)})` : ""}${more.length ? ` [${more.join(", ")}]` : ""}`).join(", "))
console.log(checks)
if (o.json) writeFileSync(o.json, JSON.stringify({ links, charts, checks }))
