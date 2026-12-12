// Read-only: one athlete's usual classes (users.defaultClasses), every class
// request (skips, moves, extras: kind, status, when asked, which class), and
// the class rows on the usual days since a date with whether he is on the roster
// (who was on the class), plus the training_plans windows and pauses.
//   node --env-file=.env.local scripts/diagnose/athlete-requests.mjs --id=<user id> [--since=2026-10-19]
import { WEEK_DAYS, addDays, formatTime, parseSlot } from "../../functions/aiProtocol/src/classRules.js"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const ID = arg("id"), SINCE = arg("since") ?? "2026-10-19"
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
async function rows(table, queries = []) {
  const out = []
  for (let cursor; ;) {
    const qs = [...queries, { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const r = await fetch(`${E}/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
    const j = await r.json(); if (!r.ok) throw new Error(`${table}: ${r.status} ${j.message}`)
    out.push(...j.rows); if (j.rows.length < 100) return out; cursor = j.rows.at(-1).$id
  }
}
const bog = (iso) => new Date(Date.parse(iso) - 5 * 3600e3).toISOString().replace("T", " ").slice(0, 16)
const user = (await rows("users", [{ method: "equal", attribute: "$id", values: [ID] }]))[0]
const usual = (user?.defaultClasses ?? []).map(parseSlot).filter(Boolean)
console.log(`Usual classes (${user?.username}): ${usual.map((s) => `${WEEK_DAYS[s.day]} ${formatTime(s.start)}`).join(", ") || "none"}\n`)
const classes = await rows("classes", [{ method: "greaterThanEqual", attribute: "weekStart", values: [SINCE] }])
const reqs = (await rows("class_requests", [{ method: "equal", attribute: "athleteId", values: [ID] }])).sort((a, b) => a.$createdAt.localeCompare(b.$createdAt))
const byId = new Map(classes.map((c) => [c.$id, c]))
const lab = (id) => { const c = byId.get(id); return c ? `${addDays(c.weekStart, c.day)} ${WEEK_DAYS[c.day]} ${formatTime(c.start)}` : id ? `class ${id}` : "" }
console.log(`CLASS REQUESTS (${reqs.length})`)
for (const r of reqs) console.log(`  asked ${bog(r.$createdAt)} · ${r.kind} · ${r.status} · week ${r.weekStart}${r.fromClassId ? ` · from ${lab(r.fromClassId)}` : ""}${r.toClassId ? ` · to ${lab(r.toClassId)}` : ""}${r.kind === "propose" ? ` · new ${addDays(r.weekStart, r.day)} ${formatTime(r.start)}` : ""}`)
console.log("\nCLASSES ON HIS USUAL SLOTS (calendar rows that exist), is he on the roster?")
for (const c of classes.sort((a, b) => addDays(a.weekStart, a.day).localeCompare(addDays(b.weekStart, b.day)))) {
  if (!usual.some((s) => s.day === c.day && s.start === c.start)) continue
  console.log(`  ${addDays(c.weekStart, c.day)} ${WEEK_DAYS[c.day]} ${formatTime(c.start)} · ${(c.roster ?? []).includes(ID) ? "HE IS ON IT" : "not on it"} · ${(c.roster ?? []).length} on roster`)
}
console.log("\nTRAINING PLANS")
for (const p of await rows("training_plans", [{ method: "equal", attribute: "athleteId", values: [ID] }])) console.log(`  ${p.windowStart} → ${p.windowEnd} · ${p.status} · pauses ${p.pauses ?? "none"}`)
