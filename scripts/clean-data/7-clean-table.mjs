// Step 7 of cleaning the session data: the clean tables, with every rule of steps 1 to 6.
// One row for each block of each session, the ones that were planned and not done too, and
// one for each strength exercise of a session. Then the gaps: what the data can't tell.
// Changes nothing. The rows have account names: never commit the output.
//   node scripts/clean-data/7-clean-table.mjs <raw-YYYY-MM-DD.json> [--leave-out name,name] [--json rows.json]
import { writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { blockColours } from "../session-explorer/shape.mjs"
import { blockName, colourStep, COLOURS, constraintNames, edgeMm, exerciseNames, inKg, key, TRAINS } from "./names.mjs"
import { amount, asked, climbed, isLost, minutesPlanned, plansOf } from "./results.mjs"
import { blockTimes, hoursLate, inScope, intoTrainings, nameOf, readRaw, rightDay, sessionsOut, setsOf, tally } from "./sessions.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { "leave-out": { type: "string", default: "" }, json: { type: "string" } } })
const raw = readRaw(file)
const all = inScope(raw, { leaveOut: o["leave-out"].split(",") }), out = sessionsOut(all), kept = all.filter((x) => !out.has(x))
const exercise = exerciseNames(raw.data.exercises), plans = plansOf(raw.data.protocol, kept, exercise)
for (const x of kept) x.day = rightDay(x)
const trainings = intoTrainings(kept).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
const byId = (rows) => new Map(rows.map((r) => [r.$id, r])), refs = { projects: byId(raw.data.projects), routes: byId(raw.data.spray_routes), levels: byId(raw.data.niveles_boulder) }
const who = (x) => nameOf(raw.users, x.uid), flash = (x) => colourStep(raw.users.get(x.uid)?.flashLevel)
const monday = (day) => { const t = Date.parse(day); return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10) }
const mean = (v) => (v.length ? Math.round(10 * v.reduce((a, b) => a + b, 0) / v.length) / 10 : null), number = (v) => { const t = String(v ?? "").trim().replace(",", "."); return /^\d+(\.\d+)?$/.test(t) && Number(t) ? Number(t) : null }

// ─── One row for each block ──────────────────────────────────────────────────
// What the block was about, where its one name doesn't say it. For these the written name does.
const NAMED = new Set(["Technique", "Slab", "Route exploration", "Base 1", "S&C", "Mobility", "Other"])
function detail(b, entries, sets, name) {
  if (b.type === "constraint_warmup") return constraintNames(b.blockName).join(" and ")
  if (b.type === "strength_conditioning") return [...new Set((sets.length ? sets.map((s) => s.exercise) : (b.exercises ?? []).map((e) => e.name)).map((n) => exercise(n).name))].join(", ")
  if (b.type === "project_bouldering") return entries.map((a) => a.pe?.start?.name ?? refs.projects.get(a.projectId)?.name).find(Boolean)?.trim() ?? null
  if (b.type === "intervals") { const s = entries.find((a) => a.scData?.series)?.scData; return s ? `${s.series} × ${s.workTime} s, ${s.restTime} s rest` : null }
  const written = String(b.blockName ?? "").trim().replace(/\s+/g, " ")
  return NAMED.has(name) && key(written) !== key(name) ? written || null : null
}

// The blocks of the session, and the planned ones that it doesn't have, each after the one
// before it in the workout.
function blocksOf(x) {
  const planned = plans.get(x)?.blocks ?? [], rows = x.blocks.map((b, j) => ({ j, b, p: planned.find((p) => p.j === j) })).filter((r) => r.b?.type)
  rows.forEach((r, i) => { r.place = r.p ? r.p.i + 1 : plans.get(x) ? null : i + 1; r.of = r.p ? r.p.of : plans.get(x) ? null : rows.length })
  planned.forEach((p, i) => { if (p.j == null) rows.splice(rows.findIndex((r) => r.p && r.p === planned[i - 1]) + 1, 0, { j: null, b: p.block, p, place: p.i + 1, of: p.of }) })
  return rows
}
const SAY = { skipped: "Skipped", "not reached": "Not reached", "closed within a minute": "Closed within a minute", "homework, not done yet": "Left as homework, not done yet" }

const blocks = [], strength = []
trainings.forEach((t, i) => {
  let before = 0 // minutes of training done so far that day; null once one of them isn't known
  for (const x of t.sessions) {
    const times = blockTimes(x), sets = setsOf(x), last = times.map((d) => d.done).lastIndexOf(true), same = { athlete: who(x), day: x.day, week: monday(x.day), training: i + 1, session: x.n }
    for (const { j, b, p, place, of } of blocksOf(x)) {
      const time = times[j], entries = x.attempts.filter((a) => j != null && a?.blockIndex === j), own = sets.filter((s) => s.block === j), name = blockName(b, exercise)
      const done = time?.done ? "Yes" : p?.what === "homework" ? "Later" : j != null && isLost(x, j, times) ? "Can't tell" : "No"
      const planned = !plans.get(x) ? "Not known" : p ? (p.block.leftAsHomework ? "Homework" : "Yes") : b.focusTask || b.taskIntro ? "Own task" : "Added"
      const what = done === "Yes" ? (x.typed ? "Typed in later" : p?.what === "swapped" ? `In place of ${p.name}` : planned === "Homework" ? `Left on ${p.block.leftAsHomework.on}` : null)
        : done === "Later" ? `Left as homework, done in #${p.later.n}` : done === "Can't tell" ? (hoursLate(x) > 1 ? "Left without Finish" : "No times kept yet")
        : SAY[p?.how] ?? (!Number(x.secs[j]) && j > last ? SAY["not reached"] : SAY["closed within a minute"])
      const minutes = done === "Yes" && time.how === "timed" ? time.minutes : null, result = done === "Yes" ? climbed(b, entries, x.typed) : null
      const did = done === "Yes" ? amount(b, entries, own, x.typed) : done === "No" && asked(b) ? { ...asked(b), done: 0 } : null
      const colour = done === "Yes" && !x.typed ? Math.max(0, ...blockColours(b, entries, refs).map(colourStep)) || null : null
      blocks.push({ ...same, place, of, block: name, trains: TRAINS[name] || null, detail: detail(b, entries, own, name), planned, done, what, minutesPlanned: minutesPlanned(b), minutes: minutes && Math.round(minutes),
        before: done !== "Yes" || x.typed || before == null ? null : Math.round(before), asked: did?.planned ?? null, did: did?.done ?? null, tried: result?.tried ?? null, sent: result?.sent ?? null, flashed: result?.flashed ?? null,
        colour: colour && (COLOURS[colour - 1] ?? `Step ${colour}`), againstFlash: colour && flash(x) ? colour - flash(x) : null, type: b.type, how: time?.how ?? null, entries: entries.length })
      if (done === "Yes" && !x.typed) before = minutes == null || before == null ? null : before + minutes

      for (const [one, of] of Map.groupBy(own, (s) => exercise(s.exercise).name)) {
        const e = (b.exercises ?? []).find((e) => [one, exercise(of[0].swappedFrom?.exerciseName).name].includes(exercise(e.name).name)), series = of.some((s) => s.seriesDone != null), { pattern, unit } = exercise(one)
        const sides = (s) => [s.repsLeft, s.repsRight].map(number), value = (s) => number(s.seriesDone ?? s.repsCompleted) ?? mean(sides(s).filter(Boolean))
        const said = (s) => (sides(s).some(Boolean) ? sides(s).map((v) => v ?? "–").join("/") : String(s.seriesDone ?? s.repsCompleted ?? "").trim().replace(/^0$/, "") || "–")
        const kilos = of.flatMap((s) => [s.weight, s.weightLeft, s.weightRight].map((w) => inKg(w, s.weightUnit))).filter(Boolean), edge = edgeMm(of.find((s) => s.edge)?.edge ?? e?.edge), band = of.find((s) => s.band)?.band
        strength.push({ ...same, exercise: one, pattern, goal: of.find((s) => s.focus)?.focus ?? null, asked: b.rounds ? (e?.series || e?.reps ? `${b.rounds} × ${e.series ? `${e.series} series` : e.reps}` : `${b.rounds} sets`) : null, sets: of.length, each: of.map(said).join(" · "),
          average: mean(of.map(value).filter(Boolean)), unit: series ? "series" : unit, kg: kilos.length ? Math.max(...kilos) : null, setup: [edge && `${edge} mm`, band && `${band} band`].filter(Boolean).join(", ") || null,
          effort: mean(of.flatMap((s) => [s.rpe, s.rpeLeft, s.rpeRight].map(number)).filter(Boolean)), insteadOf: of[0].swappedFrom ? exercise(of[0].swappedFrom.exerciseName).name : null })
      }
    }
  }
})

const count = (rows, f) => rows.filter(f).length, sum = (rows, k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0), list = (xs) => tally(xs).map(([k, n]) => `${k} ${n}`).join(", ")
const yes = blocks.filter((r) => r.done === "Yes"), mine = blocks.filter((r) => r.planned === "Yes")
console.log(`BLOCKS ${blocks.length} rows, ${new Set(blocks.map((r) => r.athlete)).size} athletes, ${new Set(blocks.map((r) => r.session)).size} sessions, ${trainings.length} trainings`)
console.log(`  done: ${list(blocks.map((r) => r.done))} | planned: ${list(blocks.map((r) => r.planned))}`)
console.log(`  of the ${mine.length} planned: ${list(mine.map((r) => r.done))} | ${list(mine.filter((r) => r.done === "No").map((r) => r.what))}`)
console.log(`  minutes on ${count(yes, (r) => r.minutes != null)}, minutes before on ${count(yes, (r) => r.before != null)} | sent ${sum(blocks.filter((r) => r.type !== "four_by_four"), "sent")} and ${sum(blocks.filter((r) => r.type === "four_by_four"), "sent")} boulders of a 4x4`)
console.log(`STRENGTH ${strength.length} rows, ${sum(strength, "sets")} sets`)
if (o.json) writeFileSync(o.json, JSON.stringify({ blocks, strength, trainings: trainings.length }))
