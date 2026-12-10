// Read-only: every training_plans row of the given athletes (window, status,
// pauses, number of weeks and every short field), for "how long was the plan".
//   node --env-file=.env.local scripts/diagnose/athlete-plans.mjs --ids=id1,id2
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const ids = (process.argv.find((a) => a.startsWith("--ids="))?.slice(6) ?? "").split(",").filter(Boolean)
for (const id of ids) {
  const qs = [{ method: "equal", attribute: "athleteId", values: [id] }, { method: "limit", values: [50] }].map((o) => "queries[]=" + encodeURIComponent(JSON.stringify(o)))
  const r = await fetch(`${E}/tablesdb/${DB}/tables/training_plans/rows?${qs.join("&")}`, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
  const j = await r.json(); if (!r.ok) { console.log(id, "error", j.message); continue }
  console.log(`\nAthlete ${id}: ${j.rows.length} plan(s)`)
  for (const p of j.rows.sort((a, b) => (a.windowStart ?? "").localeCompare(b.windowStart ?? ""))) {
    const days = p.windowStart && p.windowEnd ? Math.round((Date.parse(p.windowEnd) - Date.parse(p.windowStart)) / 86400000) + 1 : null
    console.log(`  plan ${p.$id} · ${p.windowStart} → ${p.windowEnd} (${days} days = ${days ? (days / 7).toFixed(1) : "?"} weeks)`)
    for (const [k, v] of Object.entries(p)) if (!k.startsWith("$") && !k.startsWith("window") && v != null && v !== "") console.log(`     ${k}: ${String(typeof v === "string" ? v : JSON.stringify(v)).slice(0, 200)}`)
  }
}
