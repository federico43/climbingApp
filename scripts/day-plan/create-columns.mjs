// One-off script: the protocol columns that put a workout on a day
// (utils/dayPlan.ts, docs/day-plan.md). All optional, so existing rows need no
// backfill: a workout with no plannedDate keeps the old Home rule.
//   plannedDate        string(10)  "YYYY-MM-DD", the day it's for (Bogotá time)
//   plannedClassStart  float       the class start in hours (8, 9.5, 18.5);
//                                  empty = on their own, not at a class
//   place              string(16)  "gym" or "home" (on their own)
//   classId            string(36)  the class row (table classes) it's for, so
//                                  it follows the class when it moves
// Plus key indexes on plannedDate (the server's missed-workout check) and
// classId (a class's workouts, in the coach's calendar and when it moves).
// Skips what is already there. Run it BEFORE the EAS update.
//
// Usage (dry run by default — prints what it would create):
//   node --env-file=.env.local scripts/day-plan/create-columns.mjs [--apply]
// (.env.local: APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID)

const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID } = process.env
const APPLY = process.argv.includes("--apply")

for (const [name, value] of Object.entries({
  APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID,
})) {
  if (!value) { console.error(`Missing env var: ${name}`); process.exit(1) }
}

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
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${json.message ?? ""}`)
  return json
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const table = `/tablesdb/${APPWRITE_DATABASE_ID}/tables/protocol`

const WANT = [
  { key: "plannedDate", kind: "string", body: { key: "plannedDate", size: 10, required: false } },
  { key: "plannedClassStart", kind: "float", body: { key: "plannedClassStart", required: false, min: 0, max: 24 } },
  { key: "place", kind: "string", body: { key: "place", size: 16, required: false } },
  { key: "classId", kind: "string", body: { key: "classId", size: 36, required: false } },
]

const { columns = [] } = await api("GET", `${table}/columns`)
const strings = columns.filter((c) => c.type === "string")
console.log(`protocol: ${columns.length} columns, ${strings.length} strings`)
for (const c of columns) console.log(`  ${c.key}: ${c.type}${c.size ? ` ${c.size}` : ""}${c.status && c.status !== "available" ? ` (${c.status})` : ""}`)

let created = 0
for (const w of WANT) {
  if (columns.some((c) => c.key === w.key)) { console.log(`protocol.${w.key}: already there`); continue }
  if (!APPLY) { console.log(`protocol.${w.key}: would create (${w.kind}, optional)`); continue }
  await api("POST", `${table}/columns/${w.kind}`, w.body)
  console.log(`protocol.${w.key}: created`)
  created++
}

// An index needs its column to be available first.
const { indexes = [] } = await api("GET", `${table}/indexes`)
const cols = (ix) => ix.columns ?? ix.attributes ?? []
for (const [key, length] of [["plannedDate", 10], ["classId", 36]]) {
  const indexed = indexes.find((ix) => cols(ix)[0] === key)
  if (indexed) { console.log(`protocol: ${key} already indexed by "${indexed.key}"`); continue }
  if (!APPLY) { console.log(`protocol: would create key index idx_${key} on ${key}`); continue }
  for (let i = 0; i < 30; i++) {
    const col = (await api("GET", `${table}/columns`)).columns.find((c) => c.key === key)
    if (col?.status === "available") break
    await sleep(1000)
  }
  const ix = await api("POST", `${table}/indexes`, { key: `idx_${key}`, type: "key", columns: [key], lengths: [length] })
  console.log(`protocol: created ${ix.key} (${ix.status})`)
}

if (!APPLY) console.log("\nDry run. Re-run with --apply to create them.")
else console.log(`\nDone (${created} column${created === 1 ? "" : "s"} created).`)
