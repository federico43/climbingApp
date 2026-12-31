// Step 3 of cleaning the session data: copies, empties and trainings saved in
// pieces. Says which sessions don't count and which ones are one training.
// Changes nothing. Prints account names: never commit the output.
//   node scripts/clean-data/3-copies-empties.mjs <raw-YYYY-MM-DD.json> [--leave-out name,name]
import { parseArgs } from "node:util"
import { inScope, intoTrainings, local, nameOf, readRaw, sessionsOut } from "./sessions.mjs"

const { values: o, positionals: [file] } = parseArgs({ allowPositionals: true, options: { "leave-out": { type: "string", default: "" } } })
const raw = readRaw(file)
const all = inScope(raw, { leaveOut: o["leave-out"].split(",") })
const out = sessionsOut(all), kept = all.filter((x) => !out.has(x)), trainings = intoTrainings(kept)
const who = (x) => nameOf(raw.users, x.uid), at = (t) => local(t).slice(0, 16).replace("T", " ")
const empties = [...out].filter(([, w]) => w.empty), copies = [...out].filter(([, w]) => w.copyOf)

console.log(`Athletes' sessions ${all.length}`)
console.log(`  nothing done   -${empties.length} (${empties.filter(([x]) => !x.blocks.length).length} without any block)`)
console.log(`  saved twice    -${copies.length}`)
console.log(`Sessions that count ${kept.length}`)
console.log(`  pieces joined  -${kept.length - trainings.length}`)
console.log(`Trainings ${trainings.length}`)

console.log("\nDON'T COUNT")
for (const [x, w] of [...out].sort((a, b) => a[0].n - b[0].n))
  console.log(`  ${x.n} | ${who(x)} | ${x.day} | saved ${at(x.saved)} | ${w.empty ? `nothing done, ${x.blocks.length} blocks` : `copy of ${w.copyOf.n}${x.s.attempts === w.copyOf.s.attempts ? "" : ", typed in again"}`}${x.s.protocolId ? " | opened from a saved workout" : ""}`)

console.log("\nDAYS WITH MORE THAN ONE SESSION")
const days = new Map()
for (const t of trainings) days.set(`${t.uid}|${t.day}`, [...(days.get(`${t.uid}|${t.day}`) ?? []), t])
for (const ts of [...days.values()].filter((ts) => ts.flatMap((t) => t.sessions).length > 1))
  console.log(`  ${who(ts[0])} | ${ts[0].day} | ${ts.map((t) => t.sessions.map((x) => x.n).join(" + ")).join("  and  ")} | breaks ${ts.flatMap((t) => [...(t.after === null ? [] : [t.after]), ...t.breaks]).join(", ") || "?"} min`)

// How sure the two hours are: the answer is the same wherever the line goes in a wide gap.
console.log("\nTRAININGS IF THE BREAK WERE (minutes): " + [30, 60, 90, 120, 180, 240, 300, 360].map((m) => `${m} → ${intoTrainings(kept, m).length}`).join(" · "))
