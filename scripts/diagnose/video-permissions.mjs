// Read-only: may the coach's account save a clip for an athlete ("Add a
// video" on an athlete's Videos tab)? Prints who can create and read rows in
// `videos` and `video_feedback`, whether row security is on, and the columns
// the new clip fills. Changes nothing (two GET requests to Appwrite).
//   node --env-file=.env.local scripts/diagnose/video-permissions.mjs

const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }

const NEEDED = ["userId", "url", "key", "projectId", "projectName", "grade", "durationSec", "imported", "thumb"]

let ok = true
for (const table of ["videos", "video_feedback"]) {
  const r = await fetch(`${E}/tablesdb/${DB}/tables/${table}`, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
  const t = await r.json().catch(() => ({}))
  if (!r.ok) { console.error(`${table}: ${r.status} ${t.message ?? ""}`); process.exit(1) }
  const permissions = t.$permissions ?? []
  const roles = (action) => permissions
    .filter((p) => p.startsWith(`${action}(`))
    .map((p) => p.slice(action.length + 2, -2))
  console.log(`\n${table} · row security ${t.rowSecurity ? "on" : "off"}`)
  for (const action of ["create", "read", "update", "delete"]) console.log(`  ${action.padEnd(7)} ${roles(action).join(", ") || "nobody (table level)"}`)
  // "any", every signed-in user, or accounts labelled coach.
  const coachCan = (action) => roles(action).some((x) => x === "any" || x === "users" || x.startsWith("users/") || x === "label:coach")
  if (!coachCan("create") || !coachCan("read")) ok = false
  if (table === "videos") {
    const columns = new Map((t.columns ?? []).map((c) => [c.key, c]))
    for (const key of NEEDED) {
      const c = columns.get(key)
      console.log(`  column ${key.padEnd(12)} ${c ? `${c.type}${c.size ? ` (${c.size})` : ""}` : "MISSING"}`)
    }
  }
}
console.log(ok
  ? "\nOK: the coach's account can save a clip for an athlete."
  : "\nNOT OK: the coach's account may be refused. Send this output to the thread.")
