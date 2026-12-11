// (2026-12-11: Dec 1 removed, that workout was done Nov 30 in class and saved Dec 1; Nov 7 is Nov 6, done Fri and saved Sat.)
// Federico 2026-12-10: Paula Cadena trained these days in the gym but the
// classes were never on the calendar (so the app counted 7 of her 13 sessions
// and her 11-pack expired by date with "4 left"). This puts her on the roster
// of a class on each day: the class already there, or a new past class row
// (what "Add past class" does: weekStart, day, start, roster). Dry run by
// default; nothing changes without --apply. Safe to run twice (skips days she
// is already on). It does not touch her package, no push is sent.
//   node --env-file=.env.local scripts/class-fix/paula-missing-classes.mjs
//   node --env-file=.env.local scripts/class-fix/paula-missing-classes.mjs --apply
//   optional: --start=9.5 (start hour of NEW class rows, default 9 = 9:00)
import { CLASS_HOURS, WEEK_DAYS, addDays, classMs, formatTime, gymNow, mondayOfYmd } from "../../functions/aiProtocol/src/classRules.js"
const TZ = "America/Bogota"
const ATHLETE = "6a05bb5f001093ac29f6" // Paula Cadena
const DAYS = ["2026-11-04", "2026-11-06", "2026-11-09", "2026-11-12", "2026-11-14"]
const APPLY = process.argv.includes("--apply")
const START = Number(process.argv.find((a) => a.startsWith("--start="))?.slice(8) ?? 9)
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const H = { "X-Appwrite-Project": P, "X-Appwrite-Key": K, "Content-Type": "application/json" }
const T = `${E}/tablesdb/${DB}/tables/classes/rows`
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
async function call(method, url, body) {
  const r = await fetch(url, { method, headers: H, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${url.split("?")[0]} → ${r.status} ${j.message ?? ""}`)
  return j
}
const at = gymNow(new Date(), TZ)
console.log(`${APPLY ? "APPLYING" : "DRY RUN"} · today ${at.ymd} · new class rows start at ${formatTime(START)}\n`)
for (const d of DAYS) {
  const weekStart = mondayOfYmd(d)
  const day = Math.round((Date.parse(d) - Date.parse(weekStart)) / 86400000)
  const { rows } = await call("GET", `${T}?${q({ method: "equal", attribute: "weekStart", values: [weekStart] })}&${q({ method: "equal", attribute: "day", values: [day] })}&${q({ method: "limit", values: [50] })}`)
  const label = `${d} ${WEEK_DAYS[day]}`
  if (rows.some((c) => (c.roster ?? []).includes(ATHLETE))) { console.log(`${label}: she is already on a class — skip`); continue }
  const existing = rows.find((c) => classMs(c, CLASS_HOURS) <= at.ms)
  if (existing) {
    console.log(`${label}: add her to the existing ${formatTime(existing.start)} class (${(existing.roster ?? []).length} on it)`)
    if (APPLY) await call("PATCH", `${T}/${existing.$id}`, { data: { roster: [...(existing.roster ?? []), ATHLETE] } })
  } else {
    console.log(`${label}: new past class at ${formatTime(START)} with only her`)
    if (APPLY) await call("POST", T, { rowId: "unique()", data: { weekStart, day, start: START, roster: [ATHLETE] } })
  }
}
console.log(APPLY ? "\nDone. Run scripts/diagnose/package-expiry.mjs --username=Paula to confirm." : "\nNothing changed. Add --apply to do it.")
