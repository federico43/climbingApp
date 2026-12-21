// One-off script for the coach's own session structures (docs/training-plan.md
// §1.2, 2026-12-21): creates `training_plans.structures` (text, optional,
// JSON: the blocks of each session type the coach changed, see
// utils/sessionStructure.ts). Plans without it run the app's own sessions,
// so nothing needs a backfill. Skips it if it's already there. Run it BEFORE
// the EAS update: without the column, saving a plan with a custom session
// fails with a message that names this script (other plans save as usual).
//
// Usage (dry run by default — prints what it would change):
//   node --env-file=.env.local scripts/session-structures/create-column.mjs [--apply]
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

// A text column: Appwrite keeps it outside the row, so it takes no room from
// the table's string columns.
const path = `/tablesdb/${APPWRITE_DATABASE_ID}/tables/training_plans/columns`
const { columns = [] } = await api("GET", path)
const column = columns.find((c) => c.key === "structures")
if (column) console.log(`training_plans.structures: already there (${column.type}, ${column.status ?? "?"})`)
else if (!APPLY) console.log("training_plans.structures: would create (text, optional).")
else {
  await api("POST", `${path}/text`, { key: "structures", required: false })
  console.log("training_plans.structures: created (Appwrite takes a few seconds to make it available)")
}

if (!APPLY) console.log("Dry run. Re-run with --apply.")
