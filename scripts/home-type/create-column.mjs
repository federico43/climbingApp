// One-off script for the coach's Home type switch: creates
// `users.homeType` (TEXT, optional) — which Home the athlete sees, picked by
// the coach on the athlete's page (utils/homeType.ts). Empty = the default.
// TEXT, not string: the users table's string-column row budget is full (docs: appwrite-users-columns).
// Skips what already exists.
//
// Usage (dry run by default — prints what it would change):
//   node --env-file=.env.local scripts/home-type/create-column.mjs [--apply]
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

const path = `/tablesdb/${APPWRITE_DATABASE_ID}/tables/users/columns`
const { columns = [] } = await api("GET", path)

if (columns.some((c) => c.key === "homeType")) console.log("users.homeType: already there")
else if (!APPLY) console.log("users.homeType: would create (text, optional).")
else {
  await api("POST", `${path}/text`, { key: "homeType", required: false })
  console.log("users.homeType: created")
}

if (!APPLY) console.log("Dry run. Re-run with --apply.")
