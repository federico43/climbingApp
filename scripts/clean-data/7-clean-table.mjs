// Step 7 of cleaning the session data: the clean tables, with every rule of steps 1 to 6.
// One row for each block of each session, the ones that were planned and not done too, and
// one for each strength exercise of a session. Then the gaps: what the data can't tell.
// Changes nothing. The rows have account names: never commit the output.
//   node scripts/clean-data/7-clean-table.mjs <raw-YYYY-MM-DD.json> [--more more-YYYY-MM-DD.json] [--leave-out name,name] [--json rows.json]
// --more: the check-ins and the classes (snapshot.mjs --only checkins,classes,class_requests).
import { readFileSync, writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { blockColours } from "../session-explorer/shape.mjs"
import { blockName, colourStep, COLOURS, constraintNames, edgeMm, exerciseNames, inKg, key, TRAINS } from "./names.mjs"
import { amount, asked, climbed, isLost, minutesPlanned, plansOf } from "./results.mjs"
import { blockTimes, hoursLate, inScope, intoTrainings, local, nameOf, quietMinutes, readRaw, rightDay, sessionsOut, setsOf, tally } from "./sessions.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { "leave-out": { type: "string", default: "" }, json: { type: "string" }, more: { type: "string" } } })
const raw = readRaw(file), more = o.more ? JSON.parse(readFileSync(o.more, "utf8")).data : {}
const all = inScope(raw, { leaveOut: o["leave-out"].split(",") }), out = sessionsOut(all), kept = all.filter((x) => !out.has(x))
const exercise = exerciseNames(raw.data.exercises), plans = plansOf(raw.data.protocol, kept, exercise)
for (const x of kept) x.day = rightDay(x)
const trainings = intoTrainings(kept).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
const byId = (rows) => new Map(rows.map((r) => [r.$id, r])), refs = { projects: byId(raw.data.projects), routes: byId(raw.data.spray_routes), levels: byId(raw.data.niveles_boulder) }
const who = (x) => nameOf(raw.users, x.uid), flash = (x) => colourStep(raw.users.get(x.uid)?.flashLevel)
const monday = (day) => { const t = Date.parse(day); return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10) }
const mean = (v) => (v.length ? Math.round(10 * v.reduce((a, b) => a + b, 0) / v.length) / 10 : null), number = (v) => { const t = String(v ?? "").trim().replace(",", "."); return /^\d+(\.\d+)?$/.test(t) && Number(t) ? Number(t) : null }

// How rested they came that day, 1 to 5. By the time it was saved, because the check-in
// takes its date from UTC too.
const rested = new Map((more.checkins ?? []).map((r) => [`${r.userId}|${local(r.$createdAt).slice(0, 10)}`, Number(r.restRating) || null]))
// The classes each athlete was in, without the ones they skipped. A training was in class
// when it lies within half an hour of one (they last two hours and a half; the first entry
// comes some 50 minutes after it starts). Before Nov 13 the calendar was hardly used.
const CALENDAR = "2026-11-13"
const skips = new Set((more.class_requests ?? []).filter((r) => r.kind === "skip" && r.status === "accepted").map((r) => `${r.athleteId}|${r.fromClassId}`))
const classes = (more.classes ?? []).filter((c) => /^\d{4}-\d\d-\d\d$/.test(c.weekStart)).flatMap((c) => (c.roster ?? []).filter((uid) => !skips.has(`${uid}|${c.$id}`)).map((uid) => ({ uid, start: Date.parse(c.weekStart) + (c.day * 24 + c.start + 5) * 3600e3 })))
  .map((c) => ({ ...c, day: local(c.start).slice(0, 10) })).filter((c) => c.day >= CALENDAR && kept.some((x) => x.uid === c.uid))
const inClass = (t) => (!classes.length || t.day < CALENDAR || t.sessions.every((x) => x.typed) ? null : classes.some((c) => c.uid === t.uid && t.start < c.start + 3 * 3600e3 && t.end > c.start - 1800e3) ? "Yes" : "No")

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
    const times = blockTimes(x), quiet = quietMinutes(x), sets = setsOf(x), last = times.map((d) => d.done).lastIndexOf(true), same = { athlete: who(x), day: x.day, week: monday(x.day), training: i + 1, session: x.n, rested: rested.get(`${x.uid}|${x.day}`) ?? null, inClass: inClass(t) }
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
        colour: colour && (COLOURS[colour - 1] ?? `Step ${colour}`), againstFlash: colour && flash(x) ? colour - flash(x) : null, type: b.type, how: time?.how ?? null, entries: entries.length, quiet: minutes && Math.round(quiet[j]), odd: null })
      if (done === "Can't tell") before = null
      else if (done === "Yes" && !x.typed) before = minutes == null || before == null ? null : before + minutes

      for (const [one, of] of Map.groupBy(own, (s) => exercise(s.exercise).name)) {
        const e = (b.exercises ?? []).find((e) => [one, exercise(of[0].swappedFrom?.exerciseName).name].includes(exercise(e.name).name)), series = of.some((s) => s.seriesDone != null), { pattern, unit } = exercise(one)
        const sides = (s) => [s.repsLeft, s.repsRight].map(number), value = (s) => number(s.seriesDone ?? s.repsCompleted) ?? mean(sides(s).filter(Boolean))
        const said = (s) => (sides(s).some(Boolean) ? sides(s).map((v) => v ?? "–").join("/") : String(s.seriesDone ?? s.repsCompleted ?? "").trim().replace(/^0$/, "") || "–")
        const kilos = of.flatMap((s) => [s.weight, s.weightLeft, s.weightRight].map((w) => inKg(w, s.weightUnit))).filter(Boolean), edge = edgeMm(of.find((s) => s.edge)?.edge ?? e?.edge), band = of.find((s) => s.band)?.band
        strength.push({ ...same, exercise: one, pattern, goal: of.find((s) => s.focus)?.focus ?? null, asked: b.rounds ? (e?.series || e?.reps ? `${b.rounds} × ${e.series ? `${e.series} series` : e.reps}` : `${b.rounds} sets`) : null, sets: of.length, each: of.map(said).join(" · "),
          average: mean(of.map(value).filter(Boolean)), unit: series ? "series" : unit, kg: kilos.length ? Math.max(...kilos) : null, setup: [edge && `${edge} mm`, band && `${band} band`].filter(Boolean).join(", ") || null,
          effort: mean(of.flatMap((s) => [s.rpe, s.rpeLeft, s.rpeRight].map(number)).filter(Boolean)), insteadOf: of[0].swappedFrom ? exercise(of[0].swappedFrom.exerciseName).name : null, odd: null })
      }
    }
  }
})

// ─── The odd ones ────────────────────────────────────────────────────────────
// Values that are probably wrong, found in the third part of Explore (scripts/explore-data/3-odd.mjs).
// They stay in the table with a mark, so that what comes after can leave them out.
const at = (v, p) => { const s = [...v].sort((a, b) => a - b), i = p * (s.length - 1), j = Math.floor(i); return s[j] + (s[Math.min(j + 1, s.length - 1)] - s[j]) * (i - j) }
// A block far longer than its kind: past the highest quarter by three times the middle half. With
// half an hour or more of it without touching the app, the clock was left running.
const FAR = 3, QUIET = 30
for (const own of Map.groupBy(blocks.filter((b) => b.minutes != null), (b) => b.block).values()) {
  const [low, high] = [0.25, 0.75].map((p) => at(own.map((b) => b.minutes), p))
  if (own.length >= 15) for (const b of own) if (b.minutes > high + FAR * (high - low)) b.odd = b.quiet >= QUIET ? "Clock left running" : "Very long"
}
// A number three times over or under all the others of that day, and not in the last set, where
// they get tired. Mobility at 2.5 times their own usual number, or 0.4: seconds and reps mixed up.
const slip = (each) => { const sets = each.split(" · ").map((s) => s.split("/").map(number).filter(Boolean)).filter((v) => v.length), all = sets.flat(); return all.length > 2 && sets.slice(0, -1).flat().some((n) => { const rest = all.toSpliced(all.indexOf(n), 1); return rest.every((m) => m >= 3 * n) || rest.every((m) => n >= 3 * m) }) }
for (const own of Map.groupBy(strength.filter((s) => s.average != null), (s) => [s.athlete, s.exercise, s.unit].join("|")).values()) {
  const usual = at(own.map((s) => s.average), 0.5)
  for (const s of own) s.odd = s.kg && s.kg < 1 ? "Half a kilo" : slip(s.each) ? "One set doesn't fit" : s.pattern === "mobility" && own.length > 2 && (s.average >= 2.5 * usual || s.average <= 0.4 * usual) ? "Seconds and reps mixed" : null
}

const count = (rows, f) => rows.filter(f).length, sum = (rows, k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0), list = (xs) => tally(xs).map(([k, n]) => `${k} ${n}`).join(", ")
const yes = blocks.filter((r) => r.done === "Yes"), mine = blocks.filter((r) => r.planned === "Yes")
console.log(`BLOCKS ${blocks.length} rows, ${new Set(blocks.map((r) => r.athlete)).size} athletes, ${new Set(blocks.map((r) => r.session)).size} sessions, ${trainings.length} trainings`)
console.log(`  done: ${list(blocks.map((r) => r.done))} | planned: ${list(blocks.map((r) => r.planned))}`)
console.log(`  of the ${mine.length} planned: ${list(mine.map((r) => r.done))} | ${list(mine.filter((r) => r.done === "No").map((r) => r.what))}`)
console.log(`  minutes on ${count(yes, (r) => r.minutes != null)}, minutes before on ${count(yes, (r) => r.before != null)} | sent ${sum(blocks.filter((r) => r.type !== "four_by_four"), "sent")} and ${sum(blocks.filter((r) => r.type === "four_by_four"), "sent")} boulders of a 4x4`)
console.log(`STRENGTH ${strength.length} rows, ${sum(strength, "sets")} sets`)
console.log(`ODD blocks: ${list(blocks.map((r) => r.odd).filter(Boolean))} | strength: ${list(strength.map((r) => r.odd).filter(Boolean))}`)

// ─── The gaps ────────────────────────────────────────────────────────────────
// Blocks climbed for a result, so one without it is a gap. Warm-ups and technique aren't.
const CLIMBED = new Set(["Project bouldering", "Max bouldering", "Power boulders", "Coordination boulders", "4x4", "Base 1", "Pyramid", "Route exploration", "Density test", "Benchmark", "Slab"])
// They can't be done without a weight.
const WEIGHED = new Set(["Edge Lifts", "Bench press", "Bar Row", "Deadlift", "KettleBell Deadlift", "KettleBell Squat", "Weighted pull-ups", "pinch lifts"])
const LAST = kept.at(-1).day.slice(0, 7), lastMonth = (rows) => rows.filter((r) => r.day.startsWith(LAST)), share = (rows, f) => ({ n: count(rows, f), of: rows.length, last: count(lastMonth(rows), f), lastOf: lastMonth(rows).length })
const climbing = yes.filter((r) => CLIMBED.has(r.block)), noResult = (r) => r.sent == null, sessions = kept.map((x) => ({ x, day: x.day, late: hoursLate(x) > 1, plan: !!plans.get(x) }))
const noLevel = [...new Set(kept.map((x) => x.uid))].filter((uid) => !raw.users.get(uid)?.flashLevel), lifts = strength.filter((r) => r.pattern !== "mobility")
const gaps = {
  month: LAST,
  plan: { ...share(sessions, (r) => !r.plan), since: count(sessions, (r) => !r.plan && r.day >= "2026-10-07") },
  open: { ...share(sessions, (r) => r.late), lost: count(blocks, (r) => r.done === "Can't tell"), early: count(blocks, (r) => r.what === "No times kept yet") },
  result: { ...share(climbing, noResult), free: count(climbing, (r) => noResult(r) && r.type === "free_session"), kinds: tally(climbing.filter(noResult).map((r) => r.block)) },
  misses: count(yes, (r) => r.sent != null && r.tried == null), taps: count(yes, (r) => r.block === "Project bouldering" && kept.find((x) => x.n === r.session).attempts.some((a) => a.pe && a.blockIndex != null)),
  minutes: { ...share(yes, (r) => r.minutes == null), why: tally(yes.filter((r) => r.minutes == null).map((r) => r.how)), may: count(yes, (r) => r.minutes == null && r.day < "2026-05-27") },
  colour: { ...share(climbing.filter((r) => !noResult(r)), (r) => !r.colour) },
  flash: { athletes: noLevel.map((uid) => nameOf(raw.users, uid)), sessions: count(kept, (x) => noLevel.includes(x.uid)) },
  kilos: { ...share(strength.filter((r) => WEIGHED.has(r.exercise)), (r) => r.kg == null), which: tally(strength.filter((r) => WEIGHED.has(r.exercise) && r.kg == null).map((r) => r.exercise)) },
  effort: share(lifts, (r) => r.effort == null),
  typed: kept.filter((x) => x.typed).map((x) => x.n),
  // Since the first check-in, and since the calendar is in use.
  rested: share(trainings.filter((t) => rested.size && t.day >= [...rested.keys()].map((k) => k.slice(-10)).sort()[0]), (t) => !rested.get(`${t.uid}|${t.day}`)),
  // Classes given (until the copy was made) with no training saved that day.
  classes: { ...share(classes.filter((c) => c.start < Date.parse(raw.takenAt)), (c) => !trainings.some((t) => t.uid === c.uid && t.day === c.day)), inClass: count(trainings, (t) => inClass(t) === "Yes"), alone: count(trainings, (t) => inClass(t) === "No") },
}
console.log("GAPS"); for (const [k, v] of Object.entries(gaps)) console.log(`  ${k}: ${JSON.stringify(k === "flash" ? { ...v, athletes: v.athletes.length } : v)}`)
// Each class an athlete was in, and if a training was saved that day.
const visits = classes.filter((c) => c.start < Date.parse(raw.takenAt)).map((c) => ({ athlete: nameOf(raw.users, c.uid), day: c.day, week: monday(c.day), saved: trainings.some((t) => t.uid === c.uid && t.day === c.day) }))
if (o.json) writeFileSync(o.json, JSON.stringify({ blocks, strength, trainings: trainings.length, gaps, visits }))
