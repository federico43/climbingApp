// Read-only: what one athlete did in the workouts logged on given days, so you
// can tell a class from homework: when it started/finished (first/last attempt,
// saved time), per-block time and attempts, the workout row it came from (name,
// source = coach/plan/…), planId/planIndex, and any gym class on the roster
// that day. Changes nothing.
//   node --env-file=.env.local scripts/diagnose/athlete-workouts-on-days.mjs --id=<user id> --days=2026-10-26,2026-10-31
import { CLASS_HOURS, WEEK_DAYS, addDays, classMs, formatTime, gymNow, mondayOfYmd } from "../../functions/aiProtocol/src/classRules.js"
const TZ = "America/Bogota"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const ID = arg("id"); const DAYS = (arg("days") ?? "").split(",").filter(Boolean)
if (!ID || !DAYS.length) { console.error("Pass --id= and --days=YYYY-MM-DD,..."); process.exit(1) }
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
const parse = (s, d = []) => { try { return JSON.parse(s || "null") ?? d } catch { return d } }
const hm = (ms) => { const g = gymNow(new Date(ms), TZ); return `${String(Math.floor(g.hour)).padStart(2, "0")}:${String(Math.round((g.hour % 1) * 60) % 60).padStart(2, "0")}` }
const ymdOf = (iso) => gymNow(new Date(iso), TZ).ymd
const sessions = (await rows("workoutsession", [{ method: "equal", attribute: "userId", values: [ID] }])).sort((a, b) => a.$createdAt.localeCompare(b.$createdAt))
const classes = await rows("classes", [{ method: "contains", attribute: "roster", values: [ID] }])
for (const d of DAYS) {
  console.log("═".repeat(60))
  console.log(`${d} ${WEEK_DAYS[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7]}`)
  const cl = classes.filter((c) => addDays(c.weekStart, c.day) === d)
  console.log(`Gym class on roster: ${cl.map((c) => `${formatTime(c.start)}–${formatTime(c.start + CLASS_HOURS)}`).join(", ") || "none"}`)
  for (const s of sessions.filter((s) => ymdOf(s.$createdAt) === d)) {
    const protocol = parse(s.protocol), attempts = parse(s.attempts), dur = parse(s.blockDurations, {})
    const ts = attempts.map((a) => a?.timestamp).filter(Boolean).map((t) => new Date(t).getTime()).sort((a, b) => a - b)
    const pr = s.protocolId ? (await rows("protocol", [{ method: "equal", attribute: "$id", values: [s.protocolId] }]).catch(() => []))[0] : null
    console.log(`  Session saved ${hm(Date.parse(s.$createdAt))} · first attempt ${ts[0] ? hm(ts[0]) : "-"} · last attempt ${ts.length ? hm(ts.at(-1)) : "-"} · ${attempts.length} attempts`)
    console.log(`  Workout row: ${pr ? `"${pr.name}" · source ${pr.source ?? "-"} · created ${pr.$createdAt?.slice(0, 10)} · athleteId ${pr.athleteId === ID ? "his own" : pr.athleteId ?? "none (shared/library)"}${pr.plannedDate ? ` · plannedDate ${pr.plannedDate}` : ""}` : `protocolId ${s.protocolId ?? "none"} (row not found)`} · planId ${s.planId ?? "-"} planIndex ${s.planIndex ?? "-"}`)
    const inClass = cl.some((c) => ts.length && ts[0] >= classMs(c) - 3600000 && ts[0] <= classMs(c, CLASS_HOURS) + 3600000)
    console.log(`  Overlaps a gym class window (±1h): ${cl.length ? (inClass ? "yes" : "no") : "no class that day"}`)
    protocol.forEach((b, i) => {
      const n = attempts.filter((a) => a?.blockIndex === i).length
      console.log(`    block ${i + 1}: ${b?.blockName ?? b?.name ?? b?.type} (${b?.type}) · ${n} attempts · ${dur[i] != null ? Math.round(dur[i] / 60) + " min" : "no time saved"}`)
    })
  }
}
