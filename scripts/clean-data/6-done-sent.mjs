// Step 6 of cleaning the session data: what counts as done, sent, finished, swapped
// and skipped (the rules are in results.mjs). Changes nothing.
//   node scripts/clean-data/6-done-sent.mjs <raw-YYYY-MM-DD.json> [--leave-out name,name] [--json rows.json]
import { writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { blockName, exerciseNames, key } from "./names.mjs"
import { amount, climbed, isLost, isTick, minutesPlanned, plannedBlocks } from "./results.mjs"
import { blockTimes, inScope, parse, readRaw, rightDay, sessionsOut, setsOf, tally } from "./sessions.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { "leave-out": { type: "string", default: "" }, json: { type: "string" } } })
const raw = readRaw(file)
const all = inScope(raw, { leaveOut: o["leave-out"].split(",") }), out = sessionsOut(all), kept = all.filter((x) => !out.has(x))
const exercise = exerciseNames(raw.data.exercises), sum = (list, f) => list.reduce((n, x) => n + (f(x) ?? 0), 0), pct = (a, b) => (b ? `${Math.round(100 * a / b)}%` : "")
const rows = kept.flatMap((x) => {
  const sets = setsOf(x), times = blockTimes(x)
  return x.blocks.map((b, j) => {
    const entries = x.attempts.filter((a) => a?.blockIndex === j), own = sets.filter((s) => s.block === j)
    return { x, b, j, entries, sets: own, name: blockName(b, exercise), done: times[j].done, time: times[j], climbed: climbed(b, entries, x.typed), amount: amount(b, entries, own, x.typed), lost: isLost(x, j, times) }
  })
}).filter((r) => r.b?.type)
const done = rows.filter((r) => r.done), kinds = [...new Set(tally(done.map((r) => r.name)).map(([k]) => k))]

console.log(`BLOCKS IN THE SESSIONS ${rows.length}: done ${done.length}, can't tell ${rows.filter((r) => r.lost).length}, not done ${rows.filter((r) => !r.done && !r.lost).length}`)
const entries = kept.flatMap((x) => x.attempts), successes = entries.filter((a) => a?.success === true)
const real = done.flatMap((r) => (!r.climbed || r.climbed.unit === "4x4" ? [] : r.entries.filter((a) => a.success === true && (r.b.type !== "free_session" || a.routeId))))
console.log(`ENTRIES ${entries.length}, marked success ${successes.length}, of them a send ${real.length}`)
const means = (r) => ({ strength_conditioning: "strength set, or its review", constraint_warmup: "warm-up boulder", intervals: "1 on 1 off finished", four_by_four: "4x4 set finished" })[r.b.type]
const meaning = tally(rows.flatMap((r) => r.entries.filter((a) => a.success === true).map((a) => means(r) ?? (r.x.typed ? "typed in later" : real.includes(a) ? "boulder or sequence sent" : isTick(a) ? "block closed, nothing logged" : "note or clip of a free session"))))
console.log("  " + meaning.map(([k, n]) => `${k} ${n}`).join(" · "))
console.log(`BLOCKS DONE WITH ONLY A TICK ${done.filter((r) => !r.x.typed && r.entries.length === 1 && isTick(r.entries[0]) && !means(r)).length}, with no entry at all ${done.filter((r) => !r.entries.length).length}`)

const results = kinds.map((name) => {
  const of = done.filter((r) => r.name === name && r.climbed), tried = of.filter((r) => r.climbed.tried != null)
  return { name, unit: of[0]?.climbed.unit, blocks: of.length, done: done.filter((r) => r.name === name).length, tried: sum(tried, (r) => r.climbed.tried), sent: sum(tried, (r) => r.climbed.sent), sentInAll: sum(of, (r) => r.climbed.sent), flashed: of.some((r) => r.climbed.flashed != null) ? sum(of, (r) => r.climbed.flashed) : null, clean: sum(of, (r) => r.climbed.clean), sets: sum(of, (r) => r.climbed.sets), withSend: of.filter((r) => r.climbed.sent > 0).length }
}).filter((r) => r.blocks)
console.log("\nSENT"); console.table(results.map((r) => ({ ...r, share: pct(r.sent, r.tried) })))

const finished = kinds.map((name) => { const of = done.filter((r) => r.name === name && r.amount); return { name, unit: of[0]?.amount.unit, blocks: of.length, finished: of.filter((r) => r.amount.finished).length, planned: sum(of, (r) => r.amount.planned), got: sum(of, (r) => Math.min(r.amount.done, r.amount.planned)) } }).filter((r) => r.blocks)
console.log("FINISHED, of the blocks that ask for an amount"); console.table(finished.map((r) => ({ ...r, share: pct(r.finished, r.blocks) })))

// Only the times of the app itself (step 4), and blocks given the same minutes ten times or more.
const quarter = (v, q) => [...v].sort((a, b) => a - b)[Math.round((v.length - 1) * q)]
const minutes = [...Map.groupBy(done.filter((r) => r.time.how === "timed" && minutesPlanned(r.b)), (r) => `${r.name}|${minutesPlanned(r.b)}`)].filter(([, of]) => of.length >= 10)
  .map(([k, of]) => { const real = of.map((r) => r.time.minutes), [name, planned] = k.split("|"); return { name, planned: Number(planned), times: of.length, real: Math.round(quarter(real, 0.5)), from: Math.round(quarter(real, 0.25)), to: Math.round(quarter(real, 0.75)) } }).sort((a, b) => b.real - b.planned - (a.real - a.planned) || b.times - a.times)
console.log("MINUTES, planned and real (the middle one, and the middle half)"); console.table(minutes)

const sets = rows.flatMap((r) => r.sets), logged = kept.reduce((n, x) => n + x.attempts.filter((a) => a?.type === "strength_conditioning" && !a.scReview && (a.scData?.exerciseName || a.notes)).length, 0)
const numbers = (s) => [s.repsCompleted, s.repsLeft, s.repsRight, s.seriesDone].map((v) => String(v ?? "").trim()).filter((v) => v && v !== "0")
const changed = sets.filter((s) => s.swappedFrom)
console.log(`SETS ${sets.length} (${logged} entries, ${logged - sets.length} of them logged again), no reps or seconds on ${sets.filter((s) => !numbers(s).length).length}`)
console.log(`EXERCISES SWAPPED ${changed.length} sets in ${rows.filter((r) => r.sets.some((s) => s.swappedFrom)).length} blocks: ${tally(changed.map((s) => `${exercise(s.swappedFrom.exerciseName).name} → ${exercise(s.exercise).name}`)).map(([k, n]) => `${k} ${n}`).join(", ")}`)

// ─── Planned against done, since Oct 7 ───────────────────────────────────────
const workouts = new Map(raw.data.protocol.map((p) => [p.$id, p])), ownerOf = (p) => p.athleteId?.$id ?? p.athleteId
const left = raw.data.protocol.flatMap((p) => (parse(p.blocks) ?? []).filter((b) => b.leftAsHomework).map((b) => ({ uid: ownerOf(p), on: b.leftAsHomework.on, key: key(b.blockName), done: done.some((r) => r.x.s.protocolId === p.$id && key(r.b.blockName) === key(b.blockName)) })))
const homework = (b, x) => left.find((h) => h.uid === x.uid && h.on === x.day && h.key === key(b.blockName)) ?? null
const linked = kept.filter((x) => x.s.protocolId), plans = linked.map((x) => ({ x, plan: plannedBlocks(workouts.get(x.s.protocolId), x, { exercise, homework }) })).filter((p) => p.plan)
// A block left as homework comes back as a workout of its own. It was planned once, so
// it counts where it was left and not again in the session it was done in.
const planned = plans.flatMap(({ x, plan }) => plan.blocks.filter((b) => !b.block.leftAsHomework).map((b) => ({ ...b, x }))), OUTCOMES = ["done", "swapped", "homework", "unknown", "skipped"]
const split = (list) => Object.fromEntries(OUTCOMES.map((k) => [k, list.filter((b) => b.what === k).length]))
console.log(`\nPLANNED ${planned.length} blocks in ${plans.length} sessions (${linked.length} came from a saved workout; ${linked.length - plans.length} without it: deleted or changed later)`, split(planned))
console.log("  skipped:", tally(planned.filter((b) => b.what === "skipped").map((b) => b.how)).map(([k, n]) => `${k} ${n}`).join(", "), "| swapped:", planned.filter((b) => b.what === "swapped").map((b) => `#${b.x.n} ${b.name} → ${b.as}`).join(", "))
console.log("  added:", tally(plans.flatMap((p) => p.plan.added.map((a) => `${a.own ? "the athlete's own task" : "other"}`))).map(([k, n]) => `${k} ${n}`).join(", "))
const byKind = [...new Set(tally(planned.map((b) => b.name)).map(([k]) => k))].map((name) => { const of = planned.filter((b) => b.name === name); return { name, planned: of.length, ...split(of) } })
console.table(byKind.map((r) => ({ ...r, share: pct(r.done + r.swapped + r.homework, r.planned - r.unknown) })))
const whole = plans.filter((p) => p.plan.blocks.every((b) => ["done", "swapped", "homework"].includes(b.what))), open = plans.filter((p) => p.plan.blocks.some((b) => b.what === "unknown"))
console.log(`WHOLE WORKOUTS ${whole.length} of ${plans.length} with every block done, ${open.length} can't tell`)

// Workouts of a plan, since the session keeps the plan too (Nov 4). A place in the plan can be built twice.
const athletes = new Set(all.map((x) => x.uid)), place = (r) => `${r.planId}|${r.planIndex}`
const places = Map.groupBy(raw.data.protocol.filter((p) => p.planId && !p.planPart && athletes.has(ownerOf(p)) && p.$createdAt >= "2026-11-04T05"), place)
const started = [...places].filter(([k, ps]) => kept.some((x) => place(x.s) === k || ps.some((p) => p.$id === x.s.protocolId))).map(([k]) => k)
const passed = [...places.keys()].filter((k) => !started.includes(k) && started.some((s) => s.split("|")[0] === k.split("|")[0] && Number(s.split("|")[1]) > Number(k.split("|")[1])))
console.log(`WORKOUTS OF A PLAN since Nov 4: ${places.size} made, ${started.length} started, ${passed.length} passed over, ${places.size - started.length - passed.length} not yet`)

if (o.json) writeFileSync(o.json, JSON.stringify({
  blocks: { all: rows.length, done: done.length, lost: rows.filter((r) => r.lost).length }, entries: { all: entries.length, success: successes.length, sent: real.length, meaning }, results, finished, minutes,
  sets: { all: sets.length, logged, blank: sets.filter((s) => !numbers(s).length).length, swapped: changed.length, swappedBlocks: rows.filter((r) => r.sets.some((s) => s.swappedFrom)).length },
  planned: { sessions: plans.length, linked: linked.length, all: planned.length, ...split(planned), byKind, own: sum(plans, (p) => p.plan.added.filter((a) => a.own).length), whole: whole.length, open: open.length }, workouts: { made: places.size, started: started.length, passed: passed.length },
  rows: planned.map((b) => ({ n: b.x.n, day: rightDay(b.x), uid: b.x.uid, i: b.i + 1, of: b.of, name: b.name, what: b.what, how: b.how ?? null, as: b.as ?? null })),
}))
