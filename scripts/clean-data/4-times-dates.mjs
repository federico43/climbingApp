// Step 4 of cleaning the session data: the right day of each training, and which
// times can be used. Changes nothing. Prints account names: never commit the output.
//   node scripts/clean-data/4-times-dates.mjs <raw-YYYY-MM-DD.json> [--leave-out name,name] [--json rows.json]
import { writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { blockName, exerciseNames, NOT_CLIMBING, TRAINS } from "./names.mjs"
import { blockTimes, hoursLate, inScope, intoTrainings, local, nameOf, readRaw, rightDay, sessionsOut, tally, trainingTime } from "./sessions.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { "leave-out": { type: "string", default: "" }, json: { type: "string" } } })
const raw = readRaw(file)
const all = inScope(raw, { leaveOut: o["leave-out"].split(",") }), out = sessionsOut(all), kept = all.filter((x) => !out.has(x))
const exercise = exerciseNames(raw.data.exercises), who = (x) => nameOf(raw.users, x.uid), at = (t) => local(t).slice(0, 16).replace("T", " ")
const quantile = (xs, p) => [...xs].sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))]
const before = intoTrainings(kept).length

console.log("DAYS")
const moved = kept.filter((x) => rightDay(x) !== x.day)
for (const x of moved) console.log(`  ${x.n} | ${who(x)} | typed in on ${at(x.saved)} | says ${x.day}, was ${rightDay(x)}`)
for (const x of kept) x.day = rightDay(x)
const late = kept.filter((x) => hoursLate(x) > 12), days = late.map((x) => hoursLate(x) / 24)
// Pressing Finish gives the last block its time. Left halfway, it has none.
const unfinished = late.filter((x) => !(Number(x.secs[x.blocks.length - 1]) > 0))
console.log(`  saved on another day than trained: ${kept.filter((x) => !x.typed && x.stamps.length && local(x.saved).slice(0, 10) !== x.day).length}`)
console.log(`  saved 12 hours or more after the last entry: ${late.length} (half within ${quantile(days, 0.5).toFixed(1)} days, the last one ${Math.max(...days).toFixed(0)} days). Left without pressing Finish: ${unfinished.length}`)
console.log(`  entries on two days: ${kept.filter((x) => new Set(x.stamps.map((t) => local(t).slice(0, 10))).size > 1).map((x) => x.n).join(", ")}`)

const blocks = kept.flatMap((x) => blockTimes(x).filter((b) => b.done).map((b) => ({ ...b, x })))
console.log(`\nBLOCKS DONE ${blocks.length}: ${tally(blocks.map((b) => b.how)).map(([k, n]) => `${k} ${n}`).join(", ")}`)
const types = tally(blocks.map((b) => b.type)).map(([type, done]) => {
  const own = blocks.filter((b) => b.type === type), timed = own.filter((b) => b.how === "timed").map((b) => b.minutes), n = (how) => own.filter((b) => b.how === how).length
  return { type, done, timed: timed.length, entries: n("entries"), ticked: n("ticked"), none: n("none"), typed: n("typed"), open: n("open"), typical: Math.round(quantile(timed, 0.5)), from: Math.round(quantile(timed, 0.25)), to: Math.round(quantile(timed, 0.75)) }
})
console.table(types)

const trainings = intoTrainings(kept).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start).map((t) => ({ ...t, ...trainingTime(t) }))
console.log(`TRAININGS ${trainings.length} (${before} before moving the days). Length: ${tally(trainings.map((t) => t.length)).map(([k, n]) => `${k} ${n}`).join(", ")}`)
const doneTypes = (t) => t.sessions.flatMap((x) => blockTimes(x).filter((b) => b.done).map((b) => b.type))
const climbed = (t) => t.sessions.some((x) => blockTimes(x).some((b, j) => b.done && !NOT_CLIMBING.has(TRAINS[blockName(x.blocks[j], exercise)])))
for (const [label, some] of [["with climbing", climbed], ["without climbing", (t) => !climbed(t)]]) {
  const full = trainings.filter((t) => t.length === "full" && some(t)).map((t) => t.minutes)
  console.log(`  ${label}: ${trainings.filter(some).length}, full length ${full.length}, typical ${Math.round(quantile(full, 0.5))} min, half between ${Math.round(quantile(full, 0.25))} and ${Math.round(quantile(full, 0.75))}`)
}

if (o.json) writeFileSync(o.json, JSON.stringify({
  before, types, moved: moved.map((x) => ({ n: x.n, athlete: who(x), saved: at(x.saved), right: x.day, blocks: blockTimes(x).map((b) => b.name) })),
  trainings: trainings.map((t) => ({
    athlete: who(t), day: t.day, sessions: t.sessions.map((x) => x.n), minutes: Math.round(t.minutes), length: t.length,
    blocks: doneTypes(t).length, climbed: climbed(t),
    // Days the workout stayed open before the app saved it.
    open: Math.max(0, ...t.sessions.filter((x) => unfinished.includes(x)).map((x) => hoursLate(x) / 24)),
  })),
}))
