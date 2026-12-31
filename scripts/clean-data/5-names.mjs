// Step 5 of cleaning the session data: one name for each exercise, block, warm-up
// constraint, colour and wall (the lists are in names.mjs). Changes nothing.
//   node scripts/clean-data/5-names.mjs <raw-YYYY-MM-DD.json> [--leave-out name,name] [--json rows.json]
import { writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { blockColours } from "../session-explorer/shape.mjs"
import { blockName, colourStep, constraintNames, exerciseNames, key, TO_CONFIRM, TRAINS, wallName } from "./names.mjs"
import { blockTimes, inScope, readRaw, sessionsOut, setsOf, tally } from "./sessions.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { "leave-out": { type: "string", default: "" }, json: { type: "string" } } })
const raw = readRaw(file)
const all = inScope(raw, { leaveOut: o["leave-out"].split(",") }), out = sessionsOut(all), kept = all.filter((x) => !out.has(x))
const exercise = exerciseNames(raw.data.exercises), noRule = new Set()
const blocks = kept.flatMap((x) => blockTimes(x).map((t, j) => ({ x, b: x.blocks[j], done: t.done, entries: x.attempts.filter((a) => a?.blockIndex === j) }))).filter((r) => r.b?.type)

// rows: [one name, written name, counts here?] → one row per name, the most used first.
function group(rows) {
  const by = new Map()
  for (const [name, written, times] of rows) {
    const g = by.get(name) ?? { name, times: 0, renamed: 0, also: new Map() }, other = key(written) !== key(name)
    g.times += times
    if (other) { g.renamed += times; g.also.set(key(written), { n: (g.also.get(key(written))?.n ?? 0) + times, as: g.also.get(key(written))?.as ?? String(written ?? "").trim() }) }
    by.set(name, g)
  }
  return [...by.values()].map((g) => ({ ...g, also: [...g.also.values()].sort((a, b) => b.n - a.n).map((a) => a.as || "(no name)") })).sort((a, b) => b.times - a.times)
}
const print = (title, rows, extra = () => "") => { console.log(`\n${title}`); for (const g of rows) console.log(`  ${g.name} | ${g.times}, ${g.renamed} under another name${extra(g)} | ${g.also.slice(0, 8).join(", ")}${g.also.length > 8 ? ` and ${g.also.length - 8} more` : ""}`) }
const written = (names) => new Set(names.map(key).filter(Boolean)).size

const sets = kept.flatMap((x) => setsOf(x)), planned = blocks.flatMap((r) => (r.b.exercises ?? []).map((e) => e.name))
for (const n of [...sets.map((s) => s.exercise), ...planned]) if (!exercise(n).known) noRule.add(`exercise: ${n}`)
const exercises = group([...sets.map((s) => [exercise(s.exercise).name, s.exercise, 1]), ...planned.map((n) => [exercise(n).name, n, 0])]).map((g) => ({ ...g, pattern: exercise(g.name).pattern }))
print(`EXERCISES ${written([...sets.map((s) => s.exercise), ...planned])} names, ${exercises.length} exercises, ${sets.length} sets`, exercises, (g) => ` | ${g.pattern}`)

for (const r of blocks) { r.name = blockName(r.b, exercise); if (!r.name) noRule.add(`block: ${r.b.type} ${r.b.blockName}`) }
const kinds = group(blocks.map((r) => [r.name, r.b.blockName, r.done ? 1 : 0])).map((g) => ({ ...g, trains: TRAINS[g.name], free: blocks.filter((r) => r.done && r.name === g.name && r.b.type === "free_session").length }))
print(`BLOCKS ${written(blocks.map((r) => r.b.blockName))} names, ${kinds.length} kinds, ${blocks.filter((r) => r.done).length} done, ${blocks.filter((r) => r.done && r.b.type === "free_session").length} of them saved as a free session`, kinds, (g) => ` | ${g.free} free sessions | ${g.trains}`)

const warm = blocks.filter((r) => r.b.type === "constraint_warmup"), constraints = group(warm.flatMap((r) => constraintNames(r.b.blockName).map((n) => [n, r.b.blockName, r.done ? 1 : 0])))
print(`WARM-UP CONSTRAINTS ${written(warm.map((r) => r.b.blockName))} names, ${constraints.length} constraints`, constraints)

const byId = (rows) => new Map(rows.map((r) => [r.$id, r])), refs = { projects: byId(raw.data.projects), routes: byId(raw.data.spray_routes), levels: byId(raw.data.niveles_boulder) }
const colours = [["project_bouldering"], ["exploration_session"], ["route_exploration"], ["four_by_four"], ["constraint_warmup"], ["sequence", "free_session"]].map((types) => {
  // Of the free sessions only the ones on a spray wall sequence have a colour, that
  // of the sequence climbed or else of the one the coach put in the block.
  const own = blocks.filter((r) => r.done && types.includes(r.b.type) && (r.b.type !== "free_session" || r.b.routeId || r.entries.some((a) => a.routeId)))
  const steps = own.map((r) => blockColours({ ...r.b, type: types[0] }, r.entries, refs).map(colourStep).filter(Boolean))
  return { type: types[0], done: own.length, coloured: steps.filter((s) => s.length).length, byStep: [1, 2, 3, 4, 5, 6].map((n) => steps.filter((s) => s.includes(n)).length) }
})
console.log("\nCOLOURS, blocks done with at least one, and how many had each step (1 Orange to 6 Black)"); console.table(colours.map(({ byStep, ...c }) => ({ ...c, ...Object.fromEntries(byStep.map((n, i) => [i + 1, n])) })))

const walls = blocks.flatMap((r) => r.entries.flatMap((a) => [a.pe?.start?.wall ?? a.wall ?? refs.projects.get(a.projectId)?.location ?? null])).filter(Boolean)
for (const w of walls) if (!wallName(w)) noRule.add(`wall: ${w}`)
console.log("WALLS", tally(walls.map((w) => `${w} = ${wallName(w)}`)).map(([k, n]) => `${k} ${n}`).join(", "))

const confirm = TO_CONFIRM.map((n) => { const e = exercises.find((g) => g.also.some((a) => key(a) === key(n))), k = kinds.find((g) => g.also.some((a) => key(a) === key(n))); return { written: n, one: (e ?? k)?.name, what: e ? "Exercise" : "Block", times: e ? sets.filter((s) => key(s.exercise) === key(n)).length : blocks.filter((r) => r.done && key(r.b.blockName) === key(n)).length } })
console.log("\nTO CONFIRM"); console.table(confirm)
console.log("NO RULE YET:", [...noRule].join(", ") || "none")
if (o.json) writeFileSync(o.json, JSON.stringify({ counts: { exercises: written([...sets.map((s) => s.exercise), ...planned]), blocks: written(blocks.map((r) => r.b.blockName)), constraints: written(warm.map((r) => r.b.blockName)), walls: written(walls) }, exercises, kinds, constraints, colours, confirm }))
