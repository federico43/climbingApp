// One-off script for plans without a focus (docs/training-plan.md §1.1,
// plan redesign 2026-12-10):
//  - creates `training_plans.traits` (string, optional, JSON: the session
//    cycle and the switches, see utils/planTraits.ts). Plans saved before it
//    have none and are read from their old focus, so nothing needs a
//    backfill;
//  - makes `training_plans.focus` optional if it's still required (new plans
//    save no focus).
// Skips whatever is already right. Run it BEFORE the EAS update: without the
// column, saving a plan fails with a message that names this script.
//
// Usage (dry run by default — prints what it would change):
//   node --env-file=.env.local scripts/plan-traits/create-column.mjs [--apply]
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

// The longest value today is ~240 characters (4 sessions, every option
// set); 500 leaves room for a new switch.
const SIZE = 500
const path = `/tablesdb/${APPWRITE_DATABASE_ID}/tables/training_plans/columns`
const { columns = [] } = await api("GET", path)

const traits = columns.find((c) => c.key === "traits")
if (traits) console.log(`training_plans.traits: already there (${traits.type}${traits.size ? " " + traits.size : ""}, ${traits.status ?? "?"})`)
else if (!APPLY) console.log(`training_plans.traits: would create (string ${SIZE}, optional).`)
else {
  await api("POST", `${path}/string`, { key: "traits", size: SIZE, required: false })
  console.log("training_plans.traits: created (Appwrite takes a few seconds to make it available)")
}

const focus = columns.find((c) => c.key === "focus")
if (!focus) console.log("training_plans.focus: not found (nothing to do)")
else if (!focus.required) console.log("training_plans.focus: already optional")
else if (!APPLY) console.log(`training_plans.focus: would make optional (${focus.format === "enum" ? "enum" : focus.type}).`)
else if (focus.format === "enum") {
  await api("PATCH", `${path}/enum/focus`, { elements: focus.elements, required: false, default: null })
  console.log("training_plans.focus: now optional")
} else {
  await api("PATCH", `${path}/string/focus`, { required: false, default: null })
  console.log("training_plans.focus: now optional")
}

if (!APPLY) console.log("Dry run. Re-run with --apply.")
