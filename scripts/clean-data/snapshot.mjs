// Read-only on Appwrite (GET only). Freezes one raw copy of the training data
// in a private folder, so every cleaning step works on the same numbers and
// Appwrite is read once. The copy holds athletes' names and this repo is
// public: it refuses to write inside a git repo.
//   node --env-file=.env.local scripts/clean-data/snapshot.mjs [folder]
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"

const E = process.env.APPWRITE_ENDPOINT, P = process.env.APPWRITE_PROJECT_ID
const K = process.env.APPWRITE_API_KEY, DB = process.env.APPWRITE_DATABASE_ID
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const folder = resolve(process.argv[2] ?? join(homedir(), "Documents/Proyectos_VS/soul-data"))
for (let d = folder; ; d = dirname(d)) {
  if (existsSync(join(d, ".git"))) { console.error(`${folder} is inside a git repo; pick another folder`); process.exit(1) }
  if (d === dirname(d)) break
}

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

const TABLES = {
  users: ["$id", "$createdAt", "username", "role", "active", "flashLevel", "gymAccess", "gymId"], // no emails or push tokens
  // userId is a relationship: ask for its id.
  workoutsession: ["$id", "$createdAt", "$updatedAt", "userId.$id", "protocol", "attempts", "blockDurations", "protocolId", "planId", "planIndex"],
  protocol: ["*"], training_plans: ["*"], cardio_sessions: ["*"],
  exercises: ["*"], projects: ["*"], gyms: ["*"], spray_routes: ["$id", "$createdAt", "level", "gymId"], niveles_boulder: ["*"],
}
const data = {}
for (const [table, columns] of Object.entries(TABLES)) {
  data[table] = await rows(table, columns)
  console.log(`  ${table}: ${data[table].length} rows`)
}
mkdirSync(folder, { recursive: true, mode: 0o700 })
const file = join(folder, `raw-${new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10)}.json`)
writeFileSync(file, JSON.stringify({ takenAt: new Date().toISOString(), data }), { mode: 0o600 })
console.log(`Saved ${file}`)
