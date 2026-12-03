// Read-only. Dumps what the edit-workouts thread needs for Paula Cadena
// ("Pauli"), Felipe (felipebgmh) and AleFuego: the user row, the active plan
// (focus, start type, S&C patterns), every workout row of that athlete (plan
// workouts by index, saved/other ones, which is assigned) with a compact
// blocks summary, and the library rows that matter (pull-up / row ladders,
// Project / Power / Coordination blocks). Changes nothing.
//   node --env-file=.env.local scripts/diagnose/edit-workouts-2026-12-03.mjs
// Options: --username=a,b,c  (default: felipebgmh,alefuego + fuzzy match for Paula Cadena)
// Output also goes to scripts/diagnose/out/edit-workouts.txt (git-ignored).
import { mkdirSync, writeFileSync } from "node:fs"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const arg = process.argv.find((a) => a.startsWith("--username="))?.slice(11)
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
const get = async (path) => {
  const r = await fetch(E + path, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`GET ${path} → ${r.status} ${j.message ?? ""}`)
  return j
}
async function rows(table, queries = []) {
  const out = []
  for (let cursor; ;) {
    const qs = [...queries, { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const page = (await get(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`)).rows
    out.push(...page)
    if (page.length < 100) return out
    cursor = page.at(-1).$id
  }
}
const json = (s, d) => { try { return typeof s === "string" ? JSON.parse(s) : (s ?? d) } catch { return d } }
const lines = []
const log = (s = "") => { lines.push(s); console.log(s) }

const users = await rows("users")
const wanted = arg ? arg.split(",").map((s) => s.trim().toLowerCase()) : null
const looksLike = (u) => {
  const hay = JSON.stringify([u.username, u.name, u.fullName, u.displayName, u.email]).toLowerCase()
  if (wanted) return wanted.includes((u.username ?? "").toLowerCase())
  return /felipebgmh|alefuego|ale\s?fuego|cadena|paula|pauli/.test(hay)
}
const athletes = users.filter(looksLike)
log(`Matched users: ${athletes.map((u) => u.username).join(", ") || "none"}`)
if (!athletes.length) log(`All usernames: ${users.map((u) => u.username).join(", ")}`)

const lib = await rows("exercises")
log("\n=== Library exercises (pull / row ladders) ===")
for (const r of lib) {
  if (/pull|row|chin/i.test(r.name) || ["pull_vertical", "pull_horizontal"].includes(r.movementType)) {
    log(`  ${r.name} [${r.$id}] · ${r.movementType ?? "?"} · focuses ${json(r.focuses, []).join("/") || "all"} · levels ${json(r.levels, []).map((l) => l.name).join(" → ") || "-"}`)
  }
}
const blocksLib = await rows("blocks")
log("\n=== Library blocks (project / power / coordination / one foot) ===")
for (const b of blocksLib) if (/project|power|coordination|one foot|1 foot/i.test(b.name)) log(`  ${b.name} [${b.$id}] · ${b.type}`)

const summarise = (b) => {
  if (!b) return "?"
  if (b.type === "strength_conditioning") return `S&C(${(b.exercises ?? []).map((e) => `${e.name}@${e.focus ?? "?"}${e.reps ? " " + e.reps : ""}`).join(" | ")}) ×${b.rounds ?? "?"}`
  return `${b.blockName ?? b.type}[${b.type}${b.timeLimit ? ` ${b.timeLimit}min` : ""}${b.grade ? ` ${b.grade}` : ""}${b.level ? ` ${b.level}` : ""}]`
}

for (const u of athletes) {
  log(`\n\n######## ${u.username} (${u.$id}) ########`)
  log(`assignedProtocolId=${u.assignedProtocolId ?? "none"} assignedAt=${u.assignedAt ?? "?"} nextTasks=${u.nextTasks ?? "-"}`)
  const plans = (await rows("training_plans", [{ method: "equal", attribute: "athleteId", values: [u.$id] }])).sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
  for (const p of plans.slice(0, 2)) {
    log(`Plan ${p.$id} "${p.name ?? ""}" status=${p.status} kind=${p.kind ?? "climbing"} focus=${p.focus} startType=${p.startType ?? "strength(default)"} ${p.windowStart}…${p.windowEnd} scFocuses=${p.scFocuses ?? "all"}`)
    for (const s of json(p.scPatterns, [])) log(`   pattern ${s.movementType}: ${(s.exerciseIds ?? []).map((id) => lib.find((r) => r.$id === id)?.name ?? id).join(" + ")}`)
  }
  const protos = (await rows("protocol", [{ method: "equal", attribute: "athleteId", values: [u.$id] }])).sort((a, b) => (a.planIndex ?? 999) - (b.planIndex ?? 999) || a.$createdAt.localeCompare(b.$createdAt))
  log(`\nWorkout rows (${protos.length}):`)
  for (const w of protos) {
    log(`  #${w.planIndex ?? "-"}${w.planPart ? " (" + w.planPart + ")" : ""} [${w.$id}] ${w.$createdAt.slice(0, 10)} "${w.name}" source=${w.source ?? "?"}${w.$id === u.assignedProtocolId ? "  <== ASSIGNED" : ""}${w.planId ? " plan=" + w.planId.slice(-6) : " (not a plan workout)"}`)
    log(`      ${json(w.blocks, []).map(summarise).join(" → ")}`)
  }
}
mkdirSync(new URL("./out/", import.meta.url), { recursive: true })
writeFileSync(new URL("./out/edit-workouts.txt", import.meta.url), lines.join("\n"))
