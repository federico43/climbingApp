// Edits to EXISTING plan workouts (coach 2026-12-03). Dry run by default.
//   1. Paula Cadena, workout 11 (Strength): Project bouldering ×3 of 20 min,
//      plus an S&C block with Band Assisted Pull-Ups, 3 sets (rounds), at the front.
//   2. Felipebgmh workout 8 and AleFuego workout 9: the same climbing part, one
//      Project bouldering (20 min) + one Power boulders (15) + one
//      Coordination boulders (15), after their 1 on 1 off.
//   3. Ale's workout 9: Inverted Row (max force) added to the first S&C, the
//      second S&C removed.
// Rows are found by id from scripts/diagnose/edit-workouts-2026-12-03.mjs and
// checked by plan index and name before anything is patched.
//   node --env-file=.env.local scripts/single-session/edit-workouts-2026-12-03.mjs [--apply]
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const APPLY = process.argv.includes("--apply")
const api = async (method, path, body) => {
  const r = await fetch(E + path, { method, headers: { "Content-Type": "application/json", "X-Appwrite-Project": P, "X-Appwrite-Key": K }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.message ?? ""}`)
  return j
}
const t = `/tablesdb/${DB}/tables`
const json = (s, d) => { try { return typeof s === "string" ? JSON.parse(s) : (s ?? d) } catch { return d } }
const rid = () => Math.random().toString(36).slice(2)
const getProto = async (id, planIndex, nameStart) => {
  const row = await api("GET", `${t}/protocol/rows/${id}`)
  if (row.planIndex !== planIndex || !row.name.startsWith(nameStart)) throw new Error(`Row ${id} is "${row.name}" #${row.planIndex}, expected "${nameStart}" #${planIndex} — stopping.`)
  return { row, blocks: json(row.blocks, []) }
}
const sum = (b) => b.type === "strength_conditioning"
  ? `S&C(${b.exercises.map((e) => `${e.name}@${e.focus ?? "?"} ${e.reps ?? ""}`).join(" | ")}) ×${b.rounds}`
  : `${b.blockName ?? b.type}${b.timeLimit ? ` ${b.timeLimit}min` : ""}`
const show = (label, blocks) => console.log(`  ${label}: ${blocks.map(sum).join(" → ")}`)
const isMain = (b) => b.type === "project_bouldering" || /^(power|coordination) boulders/i.test((b.blockName ?? "").trim()) || b.blockName === "Base 1"
const copy = (b, over = {}) => ({ ...b, ...over, id: rid() })
const edits = []

const exercises = (await api("GET", `${t}/exercises/rows?${["limit"].map(() => "queries[]=" + encodeURIComponent(JSON.stringify({ method: "limit", values: [500] }))).join("&")}`)).rows
const libEx = (name) => { const r = exercises.find((x) => x.name === name); if (!r) throw new Error(`Exercise "${name}" not in the library`); return r }
const exFrom = (base, row, over = {}) => ({ ...base, id: rid(), name: row.name, exerciseId: row.$id, movementType: row.movementType, loadMode: row.loadMode ?? "weight", levels: json(row.levels, []), photoUri: row.photoUri, notes: row.notes, unit: row.unit ?? "reps", type: row.type, ...over })

// ── 1. Paula, workout 11 ──
{
  const { row, blocks } = await getProto("6b11ec3d0014ee6e5d42", 11, "Workout 11")
  const w10 = await getProto("6b0d5f7500014ec050c3", 10, "Workout 10")
  const scTemplate = w10.blocks.find((b) => b.type === "strength_conditioning")
  const project = blocks.find((b) => b.type === "project_bouldering")
  if (!scTemplate || !project) throw new Error("Paula: template S&C or project block missing")
  const pull = libEx("Band Assisted Pull-Ups")
  const sc = { ...scTemplate, id: rid(), rounds: 3, exercises: [exFrom(scTemplate.exercises[0], pull, { focus: "max_force", reps: "3-6" })] }
  const rest = blocks.filter((b) => b.type !== "project_bouldering")
  const next = [sc, ...rest, ...[0, 1, 2].map(() => copy(project, { timeLimit: 20 }))]
  edits.push({ who: "Paula Cadena W11", id: row.$id, before: blocks, after: next })
}

// ── 2. Workout 8 for Felipe, workout 9 for Ale ──
{
  const felipe = await getProto("6b11ecab0018361f73c2", 8, "Workout 8")
  const ale = await getProto("6b11ed1c00124f37740a", 9, "Workout 9")
  const ale7 = await getProto("6b07a8c6001cb4fce0c5", 7, "Workout 7")
  const project = ale7.blocks.find((b) => b.type === "project_bouldering")
  const power = felipe.blocks.find((b) => /^power boulders/i.test((b.blockName ?? "").trim()))
  const coord = felipe.blocks.find((b) => /^coordination boulders/i.test((b.blockName ?? "").trim()))
  if (!project || !power || !coord) throw new Error("Source project / power / coordination block missing")
  const main = () => [copy(project, { timeLimit: 20 }), copy(power, { timeLimit: 15 }), copy(coord, { timeLimit: 15 })]
  edits.push({ who: "Felipebgmh W8", id: felipe.row.$id, before: felipe.blocks, after: [...felipe.blocks.filter((b) => !isMain(b)), ...main()] })
  // Ale W9: keep the first S&C and add Inverted Row (max force) to it, drop
  // the second S&C, keep 1 on 1 off, then Project + Power + Coordination.
  const row = libEx("Inverted Row")
  const scs = ale.blocks.filter((b) => b.type === "strength_conditioning")
  if (scs.length < 2) throw new Error("Ale W9: expected two S&C blocks")
  const first = { ...scs[0], exercises: [...scs[0].exercises, exFrom(scs[0].exercises[0], row, { focus: "max_force", reps: "3-6" })] }
  const rest = ale.blocks.filter((b) => b.type !== "strength_conditioning" && !isMain(b))
  edits.push({ who: "AleFuego W9", id: ale.row.$id, before: ale.blocks, after: [first, ...rest, ...main()] })
}

for (const e of edits) {
  console.log(`\n${e.who} [${e.id}]`)
  show("before", e.before)
  show("after ", e.after)
}
if (!APPLY) { console.log("\nDry run only. Re-run with --apply to write."); process.exit(0) }
for (const e of edits) {
  await api("PATCH", `${t}/protocol/rows/${e.id}`, { data: { blocks: JSON.stringify(e.after) } })
  console.log(`Updated ${e.who}`)
}
