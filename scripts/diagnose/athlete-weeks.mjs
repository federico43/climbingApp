// Read-only: week by week since a date, what the app holds for ONE athlete:
// gym classes on the roster (done / upcoming), virtual classes, class requests
// (skips, cancels), and workouts logged (workoutsession). Changes nothing.
//   node --env-file=.env.local scripts/diagnose/athlete-weeks.mjs --id=6a05bb5f001093ac29f6 [--since=2026-10-01]
import { CLASS_HOURS, WEEK_DAYS, addDays, classMs, formatTime, gymNow, mondayOfYmd } from "../../functions/aiProtocol/src/classRules.js"
const TZ = "America/Bogota"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const ID = arg("id"); const SINCE = arg("since") ?? "2026-10-01"
if (!ID) { console.error("Pass --id=<user id>"); process.exit(1) }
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
const maybe = (t, qs) => rows(t, qs).catch((e) => { console.log(`(could not read ${t}: ${e.message})`); return [] })
const at = gymNow(new Date(), TZ)
const ymdOf = (iso) => gymNow(new Date(iso), TZ).ymd
const from = mondayOfYmd(SINCE)
const [classes, reqs, virtual, sessions, pkgs] = await Promise.all([
  rows("classes", [{ method: "contains", attribute: "roster", values: [ID] }, { method: "greaterThanEqual", attribute: "weekStart", values: [from] }]),
  rows("class_requests", [{ method: "equal", attribute: "athleteId", values: [ID] }]),
  maybe("virtual_classes", [{ method: "equal", attribute: "athleteId", values: [ID] }]),
  maybe("workoutsession", [{ method: "equal", attribute: "userId", values: [ID] }]),
  rows("packages", [{ method: "equal", attribute: "athleteId", values: [ID] }]),
])
console.log(`Athlete ${ID} · today ${at.ymd} · weeks from ${from}\n`)
console.log("Packages:", pkgs.sort((a, b) => a.startsOn.localeCompare(b.startsOn)).map((p) => `${p.total} ${p.startsOn}→${p.useBy}`).join(" | "), "\n")
console.log("week (Mon)  | gym done | gym upcoming | virtual | skips/cancels | workouts logged (dates)")
for (let w = from; w <= mondayOfYmd(at.ymd); w = addDays(w, 7)) {
  const end = addDays(w, 6)
  const cs = classes.filter((c) => c.weekStart === w)
  const done = cs.filter((c) => classMs(c, CLASS_HOURS) <= at.ms)
  const v = virtual.filter((x) => x.date >= w && x.date <= end)
  const rq = reqs.filter((r) => r.weekStart === w && (r.kind === "skip" || r.kind === "cancel"))
  const ws = sessions.filter((s) => { const d = ymdOf(s.$createdAt); return d >= w && d <= end })
  console.log(`${w} | ${done.length ? done.map((c) => `${WEEK_DAYS[c.day]} ${formatTime(c.start)}`).join(", ") : "-"} | ${cs.length - done.length || "-"} | ${v.length || "-"} | ${rq.map((r) => `${r.kind}:${r.status}`).join(",") || "-"} | ${ws.length ? ws.length + " (" + ws.map((s) => ymdOf(s.$createdAt).slice(5)).join(",") + ")" : "-"}`)
}
console.log(`\nAll request kinds for her: ${[...new Set(reqs.map((r) => r.kind + ":" + r.status))].join(", ") || "none"}`)
console.log(`Workout sessions total: ${sessions.length}; first ${sessions.map((s) => s.$createdAt).sort()[0] ?? "-"}; last ${sessions.map((s) => s.$createdAt).sort().at(-1) ?? "-"}`)
