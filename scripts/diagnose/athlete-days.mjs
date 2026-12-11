// Read-only: every day one athlete trained, from logged workouts (workoutsession)
// AND gym classes on the roster, since the first data. Per day: workout block
// types/names, attempt count, any place-like field, class on that day.
// Then weeks with neither, and the count of distinct days since a package start.
// Changes nothing.
//   node --env-file=.env.local scripts/diagnose/athlete-days.mjs --id=<user id> [--pkgStart=2026-10-28] [--pkgTotal=11]
import { CLASS_HOURS, WEEK_DAYS, addDays, classMs, formatTime, gymNow, mondayOfYmd } from "../../functions/aiProtocol/src/classRules.js"
const TZ = "America/Bogota"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const ID = arg("id"); const START = arg("pkgStart") ?? "2026-10-28"; const TOTAL = Number(arg("pkgTotal") ?? 11)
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
const parse = (s) => { try { return JSON.parse(s || "[]") } catch { return [] } }
const at = gymNow(new Date(), TZ)
const ymdOf = (iso) => gymNow(new Date(iso), TZ).ymd
const sessions = (await rows("workoutsession", [{ method: "equal", attribute: "userId", values: [ID] }])).sort((a, b) => a.$createdAt.localeCompare(b.$createdAt))
const classes = await rows("classes", [{ method: "contains", attribute: "roster", values: [ID] }])
const virtual = await rows("virtual_classes", [{ method: "equal", attribute: "athleteId", values: [ID] }]).catch(() => [])
console.log(`Fields of a workoutsession row: ${sessions[0] ? Object.keys(sessions[0]).filter((k) => !k.startsWith("$")).join(", ") : "-"}\n`)
const days = new Map()
const day = (d) => { if (!days.has(d)) days.set(d, { w: [], c: [], v: [] }); return days.get(d) }
for (const s of sessions) {
  const blocks = parse(s.protocol)
  const att = parse(s.attempts)
  const extra = Object.entries(s).filter(([k, v]) => /place|location|gym|where|home|name|source/i.test(k) && typeof v === "string" && v.length < 60).map(([k, v]) => `${k}=${v}`).join(" ")
  // Day = when it was DONE (first attempt), not when it was saved (can be a day later, 2026-12-11).
  const firstTs = att.map((a) => a?.timestamp).filter(Boolean).map((t) => new Date(t).getTime()).sort((a, b) => a - b)[0]
  const doneOn = firstTs ? gymNow(new Date(firstTs), TZ).ymd : ymdOf(s.$createdAt)
  day(doneOn).w.push(`${doneOn}${doneOn !== ymdOf(s.$createdAt) ? ` (saved ${ymdOf(s.$createdAt)})` : ""} ${gymNow(new Date(s.$createdAt), TZ).hour.toFixed(1)}h blocks[${(Array.isArray(blocks) ? blocks : []).map((b) => b?.type ?? "?").join(",")}] attempts ${att.length} ${extra}`.trim())
}
for (const c of classes) day(addDays(c.weekStart, c.day)).c.push(`${WEEK_DAYS[c.day]} ${formatTime(c.start)}${classMs(c, CLASS_HOURS) > at.ms ? " (upcoming)" : ""}`)
for (const v of virtual) day(v.date).v.push("virtual")
console.log("Day | weekday | workouts logged | gym class | virtual")
for (const d of [...days.keys()].sort()) {
  const x = days.get(d)
  console.log(`${d} ${WEEK_DAYS[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7]} | ${x.w.join(" ; ") || "-"} | ${x.c.join(", ") || "-"} | ${x.v.join(",") || "-"}`)
}
const first = [...days.keys()].sort()[0]
console.log("\nWeeks (Mon) with NO workout and NO class, from the first data week to now:")
const empty = []
for (let w = mondayOfYmd(first); w <= mondayOfYmd(at.ymd); w = addDays(w, 7)) {
  let any = false; for (let i = 0; i < 7; i++) if (days.has(addDays(w, i))) any = true
  if (!any) empty.push(w)
}
console.log(empty.join(", ") || "none")
const used = [...days.keys()].filter((d) => d >= START && d <= at.ymd && (days.get(d).w.length || days.get(d).c.some((c) => !c.includes("upcoming")) || days.get(d).v.length)).sort()
console.log(`\nDistinct days from ${START} to today with a workout or a class: ${used.length}`)
console.log(used.join(", "))
console.log(`Package ${TOTAL} − ${used.length} = ${TOTAL - used.length} left if each such day = 1 class`)
