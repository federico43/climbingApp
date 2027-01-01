// Read-only: builds one HTML page to look at every saved session by athlete,
// block type, block, exercise, length, month or weekday. Reads Appwrite (GET
// only) and writes scripts/diagnose/out/session-explorer.html, which git
// ignores: this repo is public and the page holds athletes' names. Run it
// again to refresh the page.
//   node --env-file=.env.local scripts/session-explorer/build.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { shapeSessions } from "./shape.mjs"

const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
async function rows(table, columns) {
  const out = []
  for (let cursor; ;) {
    const qs = [{ method: "select", values: columns }, { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const r = await fetch(`${E}/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`GET ${table} → ${r.status} ${j.message ?? ""}`)
    out.push(...j.rows)
    if (j.rows.length < 100) return out
    cursor = j.rows.at(-1).$id
  }
}

const users = await rows("users", ["$id", "username", "role", "active", "gymAccess", "gymId"])
// userId is a relationship: ask for its id.
const sessions = await rows("workoutsession", ["$id", "$createdAt", "userId.$id", "protocol", "attempts", "blockDurations"])
const library = await rows("exercises", ["$id", "name", "movementType"])
// Boulder colours: some logs point at a project, a sequence or a level row;
// own gyms rename the colours.
const optional = (table, columns) => rows(table, columns).catch((e) => { console.log(`Skipped ${table}: ${e.message}`); return [] })
const projects = await optional("projects", ["$id", "grade"])
const gyms = await optional("gyms", ["$id", "$createdAt", "colours"])
const routes = await optional("spray_routes", ["$id", "level", "gymId"])
const levels = await optional("niveles_boulder", ["$id", "label"])
const data = shapeSessions(sessions, users, new Date(), library, { projects, gyms, routes, levels })

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const out = here("../diagnose/out/session-explorer.html")
mkdirSync(here("../diagnose/out/"), { recursive: true })
// "<" is escaped so no name can close the script tag.
const json = JSON.stringify(data).replace(/</g, "\\u003c")
writeFileSync(out, readFileSync(here("./template.html"), "utf8").replace("__DATA__", () => json))

const secs = data.sessions.map((s) => s[3].reduce((n, b) => n + b[2], 0))
const timed = secs.filter((s) => s > 0).sort((a, b) => a - b)
const at = (p) => Math.round((timed[Math.floor((timed.length - 1) * p)] ?? 0) / 60)
console.log(`${data.sessions.length} sessions (${sessions.length} rows) · ${data.athletes.length} people · page ${Math.round(json.length / 1024)} KB of data`)
console.log(`No block done: ${data.sessions.filter((s) => !s[3].length).length} · no time saved: ${secs.filter((s) => !s).length} · over 4 h: ${secs.filter((s) => s > 14400).length}`)
console.log(`Session minutes: 10% ${at(0.1)} · half ${at(0.5)} · 90% ${at(0.9)} · longest ${at(1)}`)
for (const [i, t] of data.types.entries()) console.log(`  ${t}: ${data.sessions.filter((s) => s[3].some((b) => b[0] === i)).length} sessions`)
console.log("Blocks with a boulder colour, by type:")
for (const [i, t] of data.types.entries()) {
  const blocks = data.sessions.flatMap((s) => s[3].filter((b) => b[0] === i)), coloured = blocks.filter((b) => b[4])
  const each = data.colours.map(([name], c) => [name, coloured.filter((b) => b[4].includes(c)).length]).filter(([, n]) => n).map(([name, n]) => `${name} ${n}`)
  console.log(`  ${t}: ${coloured.length} of ${blocks.length}${each.length ? ` (${each.join(", ")})` : ""}`)
}
console.log(`Exercises done: ${data.exercises.length} · without a movement pattern: ${data.exercises.filter((_, i) => !data.patterns[i]).join(", ") || "none"}`)
console.log(`Page: ${out}`)
