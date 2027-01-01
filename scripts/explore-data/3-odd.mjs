// Explore, part 3: the odd ones. The values that don't look like the rest, which of them are probably
// wrong, and if parts 1 and 2 still hold without those. The marks come from the clean table
// (7-clean-table.mjs, "The odd ones"). Reads it and changes nothing. Prints no names.
//   node scripts/explore-data/3-odd.mjs <clean-YYYY-MM-DD.json> [--json odd.json] [--without clean-without-odd.json]
// --without writes the same table without them, to run parts 1 and 2 on it again.
import { writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { at, readClean, trainingsOf } from "./trainings.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { json: { type: "string" }, without: { type: "string" } } })
const clean = readClean(file), { blocks, strength, visits } = clean, trainings = trainingsOf(clean), round = (x) => Math.round(10 * x) / 10, CLOCK = "Clock left running"
const spread = (v) => ({ n: v.length, low: round(at(v, 0.25)), middle: round(at(v, 0.5)), high: round(at(v, 0.75)), from: Math.min(...v), to: Math.max(...v) })

// ─── 1. The minutes of a block ───
const timed = blocks.filter((b) => b.minutes != null), far = timed.filter((b) => b.odd).sort((a, b) => b.minutes - a.minutes), clocks = far.filter((b) => b.odd === CLOCK)
const kinds = [...Map.groupBy(timed, (b) => b.block)].filter(([, v]) => v.length >= 15).map(([kind, v]) => ({ kind, ...spread(v.map((b) => b.minutes)), odd: v.filter((b) => b.odd === CLOCK).length, without: spread(v.filter((b) => b.odd !== CLOCK).map((b) => b.minutes)) })).sort((a, b) => b.middle - a.middle)

// ─── 2. The minutes of a training ───
// The ones part 1 first counted as climbing because they had a warm-up: no climbing in them.
const length = trainings.filter((t) => t.minutes != null), done = Map.groupBy(blocks.filter((b) => b.done === "Yes"), (b) => b.training)
const warmUp = (t) => t.climbing === "No" && done.get(t.training).some((b) => !["strength_conditioning", "intervals"].includes(b.type)), shown = length.filter((t) => t.climbing === "Yes" || warmUp(t)), what = (t) => (warmUp(t) ? "Only a warm-up" : t.odd ?? "Climbing")
const STEP = 10, bins = Array.from({ length: Math.floor(Math.max(...shown.map((t) => t.minutes)) / STEP) + 1 }, (_, i) => { const own = shown.filter((t) => Math.floor(t.minutes / STEP) === i); return [i * STEP, ...["Climbing", "Only a warm-up", CLOCK].map((k) => own.filter((t) => what(t) === k).length)] })

// ─── 3. The days between two trainings ───
const days = (from, to) => (Date.parse(to) - Date.parse(from)) / 864e5, LONG = 30
const gaps = [...Map.groupBy(trainings, (t) => t.athlete)].flatMap(([athlete, v]) => { const own = [...new Set(v.map((t) => t.day))].sort(); return own.slice(1).map((to, i) => ({ athlete, from: own[i], to, days: days(own[i], to) })) })
const breaks = gaps.filter((g) => g.days >= LONG).map((g) => ({ ...g, classes: visits.filter((c) => c.athlete === g.athlete && c.day > g.from && c.day < g.to).length })).sort((a, b) => b.days - a.days)

// ─── 4. Does any athlete go against the clearest link of part 2? ───
// A climbing block that comes last is done less than the ones before it, in workouts of 3 blocks or more.
const FEW = 4, planned = blocks.filter((b) => b.planned === "Yes" && b.done !== "Can't tell" && b.of >= 3 && !["Conditioning", "Mobility", "Cardio"].includes(b.trains)), ok = (b) => b.done === "Yes" || b.done === "Later"
const athletes = [...Map.groupBy(planned, (b) => b.athlete)].map(([athlete, v]) => { const last = v.filter((b) => b.place === b.of), early = v.filter((b) => b.place !== b.of); return { athlete, early: early.filter(ok).length, earlyOf: early.length, last: last.filter(ok).length, lastOf: last.length } })
const enough = athletes.filter((a) => a.lastOf >= FEW && a.earlyOf >= FEW).sort((a, b) => b.last / b.lastOf - a.last / a.lastOf)

// ─── 5. Strength ───
const slips = strength.filter((s) => s.odd), comparable = strength.filter((s) => s.average != null && s.pattern !== "mobility" && s.unit !== "series")
const steps = [...Map.groupBy(comparable, (s) => [s.athlete, s.exercise, s.unit, s.goal, s.setup].join("|")).values()].flatMap((v) => { const own = [...Map.groupBy(v, (s) => s.day)].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, d]) => d.reduce((a, b) => ((b.kg ?? 0) > (a.kg ?? 0) ? b : a))); return own.slice(1).map((s, i) => [own[i], s]) })
const kilos = steps.filter(([a, b]) => a.kg && b.kg).map(([a, b]) => ({ from: a, to: b, change: b.kg / a.kg - 1 }))

const checks = {
  timed: timed.length, far: far.length, clocks: clocks.length, clockSessions: new Set(clocks.map((b) => b.session)).size, clockAthletes: new Set(clocks.map((b) => b.athlete)).size,
  // The S&C ones once the quiet stretch is taken out: back to a normal length.
  strengthWithoutQuiet: clocks.filter((b) => b.block === "S&C").map((b) => `${b.minutes} → ${b.minutes - b.quiet}`).join(", "),
  shown: shown.length, warmUps: shown.filter(warmUp).length, clockTrainings: shown.filter((t) => what(t) === CLOCK).length, under30: `${shown.filter((t) => t.minutes < 30 && warmUp(t)).length} of ${shown.filter((t) => t.minutes < 30).length}`,
  before: spread(shown.map((t) => t.minutes)), climbing: spread(length.filter((t) => t.climbing === "Yes").map((t) => t.minutes)), withoutClocks: spread(length.filter((t) => t.climbing === "Yes" && !t.odd).map((t) => t.minutes)),
  gaps: gaps.length, gap: spread(gaps.map((g) => g.days)), breaks: breaks.map((b) => b.days).join(", "), breakAthletes: new Set(breaks.map((b) => b.athlete)).size, breaksInClass: breaks.filter((b) => b.classes).length,
  lastFalls: `${enough.filter((a) => a.last / a.lastOf < a.early / a.earlyOf).length} of ${enough.length} athletes with ${FEW} or more`, slips: slips.length, kiloSteps: kilos.length, kiloMissing: steps.filter(([a, b]) => !a.kg !== !b.kg).length, kiloJumps: kilos.filter((k) => Math.abs(k.change) >= 0.4).length,
}
console.log("BLOCKS far longer than their kind: session | block | minutes | limit | entries | longest without touching the app | mark")
for (const b of far) console.log(`  #${b.session} ${b.block} | ${b.minutes} | ${b.minutesPlanned ?? "–"} | ${b.entries} | ${b.quiet} | ${b.odd}`)
for (const k of kinds) console.log(`  ${k.kind}: ${k.n}, half between ${k.low} and ${k.high}, middle ${k.middle}, up to ${k.to} | clocks ${k.odd}, without them the middle is ${k.without.middle}`)
console.log(`TRAININGS by ${STEP} minutes: climbing / only a warm-up / clock left running\n  ${bins.map(([m, ...n]) => `${m}: ${n.join("/")}`).join(", ")}`)
console.log("STRENGTH values that are probably wrong"); for (const s of slips) console.log(`  #${s.session} ${s.exercise} | asked ${s.asked} | saved ${s.each} ${s.unit}${s.kg ? `, ${s.kg} kg` : ""} | ${s.odd}`)
console.log(checks)

// The same table without them: no minutes where the clock was left running, and no "minutes before"
// for what came after it that day.
if (o.without) {
  const off = new Set(); let after = null
  for (const b of blocks) { if (b.training !== after) after = null; if (after != null) off.add(b); if (b.odd === CLOCK) after = b.training }
  writeFileSync(o.without, JSON.stringify({ ...clean, blocks: blocks.map((b) => ({ ...b, minutes: b.odd === CLOCK ? null : b.minutes, before: off.has(b) ? null : b.before })), strength: strength.filter((s) => !s.odd) }))
}
if (o.json) writeFileSync(o.json, JSON.stringify({ far, kinds, bins, breaks, athletes, enough, slips, kilos, checks }))
