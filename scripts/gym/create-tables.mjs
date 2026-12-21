// One-off script for "Your own gym" (docs/own-gym.md):
//   gyms                 new table: one row per gym (name, ownerId, colours JSON, shared)
//   users.gymAccess      TEXT — "on" when the coach switched "Own gym" on
//   users.gymId          TEXT — the athlete's gym ("soul" = Soul's own colours)
//   spray_walls.gymId    string — which gym a wall belongs to (empty = Soul)
//   spray_walls.ownerId  string — the athlete who photographed it
//   spray_routes.gymId   string — so Soul's lists don't read other gyms' rows
//   + table permissions so athletes can add a wall (spray_walls: create/update
//     for signed-in users) and the coach can delete a gym (gyms: delete,
//     Settings › Gyms; the app shows Delete to coaches only, like the other
//     tables). Existing permissions are kept; only missing ones are added.
// Safe to run again (2026-12-21: run it again for the gyms delete permission).
// users columns are TEXT: the users table's string-column row budget is full.
// Skips what already exists.
//
// Usage (dry run by default — prints what it would change):
//   node --env-file=.env.local scripts/gym/create-tables.mjs [--apply]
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
const bool = (key) => ({ type: "boolean", key, required: false })

const GYMS = "gyms"
const GYM_COLUMNS = [
  str("name", 80, { required: true }),
  str("ownerId", 36),
  str("colours", 2000), // JSON [{ name, swatch }] easiest first, 2–8 (utils/gymScale.ts)
  bool("shared"),
]
const PLAN = [
  ["users", [text("gymAccess"), text("gymId")]],
  ["spray_walls", [str("gymId", 36), str("ownerId", 36)]],
  ["spray_routes", [str("gymId", 36)]],
]
const INDEXES = [
  ["spray_routes", { key: "idx_gymId", columns: ["gymId"] }],
  ["gyms", { key: "idx_shared", columns: ["shared"] }],
]
// Signed-in users may add walls (their own gym's) and edit them.
const WALL_PERMISSIONS = ['read("users")', 'create("users")', 'update("users")']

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

async function columns(table, wanted) {
  const { columns: have = [] } = (await exists(`${db}/${table}/columns`)) ?? {}
  for (const { type, ...c } of wanted) {
    if (have.some((h) => h.key === c.key)) { console.log(`  ${table}.${c.key}: already there`); continue }
    if (!APPLY) { console.log(`  ${table}.${c.key}: would create (${type})`); continue }
    await api("POST", `${db}/${table}/columns/${type}`, c)
    console.log(`  ${table}.${c.key}: created`)
  }
}

async function waitColumns(table) {
  for (let i = 0; ; i++) {
    const { columns = [] } = await api("GET", `${db}/${table}/columns`)
    if (columns.every((c) => c.status === "available")) return
    if (i >= 30) throw new Error(`${table}: columns still processing`)
    await sleep(1000)
  }
}

// Adds the permissions a table is missing, keeping the ones it has.
async function addPermissions(table, wanted) {
  const info = await api("GET", `${db}/${table}`)
  const have = info.$permissions ?? []
  const missing = wanted.filter((p) => !have.includes(p))
  console.log(`  ${table} permissions now: ${have.length ? have.join(", ") : "(none)"}`)
  if (!missing.length) console.log("  nothing to add")
  else if (!APPLY) console.log(`  would add: ${missing.join(", ")}`)
  else {
    await api("PUT", `${db}/${table}`, { name: info.name, permissions: [...have, ...missing], rowSecurity: info.rowSecurity ?? false })
    console.log(`  added: ${missing.join(", ")}`)
  }
}

console.log(GYMS)
// Anyone signed in reads the gyms (to pick one) and adds one; editing a gym
// is limited in the app to its owner and the coach, deleting to the coach.
const GYM_PERMISSIONS = ['read("users")', 'create("users")', 'update("users")', 'delete("users")']
if (!(await exists(`${db}/${GYMS}`))) {
  if (!APPLY) console.log(`  would create table ${GYMS} (${GYM_PERMISSIONS.join(", ")})`)
  else {
    await api("POST", db, { tableId: GYMS, name: "Gyms", permissions: GYM_PERMISSIONS, rowSecurity: false })
    console.log(`  created table ${GYMS}`)
  }
} else {
  await addPermissions(GYMS, GYM_PERMISSIONS)
}
await columns(GYMS, GYM_COLUMNS)

for (const [table, cols] of PLAN) {
  console.log(table)
  await columns(table, cols)
}

console.log("spray_walls permissions")
await addPermissions("spray_walls", WALL_PERMISSIONS)

if (APPLY) {
  for (const [table, ix] of INDEXES) {
    await waitColumns(table)
    const { indexes = [] } = await api("GET", `${db}/${table}/indexes`)
    if (indexes.some((h) => h.key === ix.key)) { console.log(`  index ${table}.${ix.key}: already there`); continue }
    await api("POST", `${db}/${table}/indexes`, { ...ix, type: "key" })
    console.log(`  index ${table}.${ix.key}: created`)
  }
} else {
  console.log("\nDry run. Re-run with --apply.")
}
