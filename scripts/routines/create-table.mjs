// One-off script: the `routines` table for home routines (docs/routines.md,
// utils/routines.ts). One row per routine the coach gives an athlete
// (mobility every other day, a short conditioning session…). The coach
// writes the routine; the athlete writes their side on the same row (the
// deal and the "can't today" days), so every signed-in user may read and
// write rows, like cardio_sessions. Whether a day was done is NOT stored
// here: it comes from the athlete's sessions (workoutsession.protocolId =
// the routine's $id, or its easyId for the easy version).
//
//   athleteId   string 36   who does it
//   coachId     string 36   who sent it
//   name        string 80   "Mobility"
//   kind        string 16   mobility | conditioning | workout
//   every       string 20   every_other_day | three_a_week | daily
//   until       string 10   last day, "YYYY-MM-DD" (unset = no end)
//   blocks      text        JSON blocks, the full version
//   easyBlocks  text        JSON blocks, the easy version
//   easyId      string 36   the easy version's session link
//   deal        string 200  JSON { at, remind } — the athlete's "I'm in"
//   cantDays    text        JSON [{ day, reason }] — "can't today"
//   nudgedAt    string 30   ISO, the coach's last nudge
//
// Until the table exists the app shows no routines (and the coach's Send
// says to run this). Skips what already exists. No dependencies. Run it
// BEFORE the EAS update.
//
// Usage (dry run by default — prints what it would create):
//   node --env-file=.env.local scripts/routines/create-table.mjs [--apply]
// (.env.local: APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID)

const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID } = process.env
const APPLY = process.argv.includes("--apply")

for (const [name, value] of Object.entries({
  APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID,
})) {
  if (!value) { console.error(`Missing env var: ${name}`); process.exit(1) }
}

const str = (key, size, extra = {}) => ({ type: "string", key, size, required: false, ...extra })
const text = (key) => ({ type: "text", key, required: false })

const TABLE = "routines"
const COLUMNS = [
  str("athleteId", 36, { required: true }),
  str("coachId", 36),
  str("name", 80, { required: true }),
  str("kind", 16),
  str("every", 20),
  str("until", 10),
  text("blocks"),
  text("easyBlocks"),
  str("easyId", 36),
  str("deal", 200),
  text("cantDays"),
  str("nudgedAt", 30),
]
const INDEXES = [{ key: "idx_athleteId", columns: ["athleteId"] }, { key: "idx_until", columns: ["until"] }]

async function api(method, path, body) {
  const res = await fetch(`${APPWRITE_ENDPOINT}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Appwrite-Project": APPWRITE_PROJECT_ID,
      "X-Appwrite-Key": APPWRITE_API_KEY,
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(`${method} ${path} → ${res.status} ${json.message ?? ""}`), { status: res.status })
  return json
}

const db = `/tablesdb/${APPWRITE_DATABASE_ID}/tables`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function exists(path) {
  try { return await api("GET", path) } catch (e) { if (e.status === 404) return null; throw e }
}

console.log(TABLE)
const tableThere = !!(await exists(`${db}/${TABLE}`))
if (!tableThere) {
  const permissions = ['read("users")', 'create("users")', 'update("users")', 'delete("users")']
  if (!APPLY) console.log(`  would create table ${TABLE} (${permissions.join(", ")})`)
  else {
    await api("POST", db, { tableId: TABLE, name: "Routines", permissions, rowSecurity: false })
    console.log(`  created table ${TABLE}`)
  }
}

const { columns: have = [] } = (tableThere || APPLY ? await exists(`${db}/${TABLE}/columns`) : null) ?? {}
for (const { type, ...c } of COLUMNS) {
  if (have.some((h) => h.key === c.key)) { console.log(`  ${c.key}: already there`); continue }
  if (!APPLY) { console.log(`  ${c.key}: would create (${type}${c.size ? ` ${c.size}` : ""}${c.required ? ", required" : ""})`); continue }
  await api("POST", `${db}/${TABLE}/columns/${type}`, c)
  console.log(`  ${c.key}: created`)
}

if (APPLY) {
  for (let i = 0; ; i++) {
    const { columns = [] } = await api("GET", `${db}/${TABLE}/columns`)
    if (columns.every((c) => c.status === "available")) break
    if (i >= 30) throw new Error("columns still processing")
    await sleep(1000)
  }
  const { indexes = [] } = await api("GET", `${db}/${TABLE}/indexes`)
  for (const ix of INDEXES) {
    if (indexes.some((h) => h.key === ix.key)) { console.log(`  index ${ix.key}: already there`); continue }
    await api("POST", `${db}/${TABLE}/indexes`, { ...ix, type: "key" })
    console.log(`  index ${ix.key}: created`)
  }
  console.log("\nDone.")
} else {
  for (const ix of INDEXES) console.log(`  index ${ix.key}: would create`)
  console.log("\nDry run — pass --apply to create it.")
}
