// Read-only: the Density test (exploration_session block) one athlete logged
// on a day: each boulder (colour, go, wall, sent), times, summary per colour,
// the workout it came from, other blocks of that session, and any gym class
// that day (own roster, and any class at all that day with who is on it).
//   node --env-file=.env.local scripts/diagnose/density-test-day.mjs --id=<user id> --day=2026-11-14
import { CLASS_HOURS, WEEK_DAYS, addDays, formatTime, gymNow, mondayOfYmd } from "../../functions/aiProtocol/src/classRules.js"
const TZ = "America/Bogota"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const ID = arg("id"), DAY = arg("day")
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
const sessions = (await rows("workoutsession", [{ method: "equal", attribute: "userId", values: [ID] }])).filter((s) => gymNow(new Date(s.$createdAt), TZ).ymd === DAY)
console.log(`Athlete ${ID} · ${DAY} · ${sessions.length} session(s)\n`)
for (const s of sessions) {
  const protocol = parse(s.protocol), attempts = parse(s.attempts), dur = parse(s.blockDurations, {})
  const pr = s.protocolId ? (await rows("protocol", [{ method: "equal", attribute: "$id", values: [s.protocolId] }]).catch(() => []))[0] : null
  console.log(`Session ${s.$id} saved ${hm(Date.parse(s.$createdAt))} · workout "${pr?.name ?? "?"}" · planId ${s.planId ?? "-"} planIndex ${s.planIndex ?? "-"}`)
  protocol.forEach((b, i) => console.log(`  block ${i + 1}: ${b?.blockName ?? b?.name ?? ""} (${b?.type}) · ${attempts.filter((a) => a?.blockIndex === i).length} attempts · ${dur[i] != null ? Math.round(dur[i] / 60) + " min" : "no time"}`))
  console.log("  Density test boulders (raw):")
  for (const a of attempts.filter((a) => a?.type === "exploration_session")) console.log(`    ${a.timestamp ? hm(new Date(a.timestamp).getTime()) : "--:--"} notes="${a.notes}" wall=${a.wall ?? "-"} tries=${a.tries ?? "-"} success=${a.success}`)
  const by = {}
  for (const a of attempts.filter((a) => a?.type === "exploration_session")) {
    const [colour, go = ""] = String(a.notes ?? "").split(" · ")
    const c = (by[colour] ??= { flash: 0, top: 0, tried: 0 })
    c.tried++
    if (a.success !== false) { c.top++; if (a.tries === 1 || /^flash/i.test(go)) c.flash++ }
  }
  console.log("  Per colour (flashes / tops / tried):", Object.entries(by).map(([k, c]) => `${k} ${c.flash}/${c.top}/${c.tried}`).join(" · ") || "none")
  console.log("  (the app gives a flash colour at 4+ flashes of one colour)")
  console.log("  Stored: workoutsession.attempts JSON, one entry per boulder with type=exploration_session; notes='<colour> · <go>', wall, tries, success.\n")
}
const monday = mondayOfYmd(DAY), day = Math.round((Date.parse(DAY) - Date.parse(monday)) / 86400000)
const cls = await rows("classes", [{ method: "equal", attribute: "weekStart", values: [monday] }, { method: "equal", attribute: "day", values: [day] }])
console.log(`Gym classes in the calendar that day (any athlete): ${cls.map((c) => `${formatTime(c.start)}–${formatTime(c.start + CLASS_HOURS)} roster ${(c.roster ?? []).length}${(c.roster ?? []).includes(ID) ? " (includes her/him)" : ""}`).join("; ") || "none"}`)
const others = await rows("workoutsession", [{ method: "greaterThanEqual", attribute: "$createdAt", values: [new Date(Date.parse(DAY + "T05:00:00Z")).toISOString()] }, { method: "lessThan", attribute: "$createdAt", values: [new Date(Date.parse(DAY + "T05:00:00Z") + 86400000).toISOString()] }])
console.log(`Other athletes' sessions saved that day (count): ${others.filter((s) => s.userId !== ID).length}`)
