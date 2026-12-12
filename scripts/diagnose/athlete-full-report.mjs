// Read-only: everything about one athlete since a date, in one paste:
// package rows, gym classes in the calendar (exact hours), and every workout
// session: day it was DONE (first attempt) and when it was saved, start/end
// of the attempts (Bogota), workout name, plan index, and per block: name,
// type, attempts, minutes, exercises/boulders summary. Changes nothing.
//   node --env-file=.env.local scripts/diagnose/athlete-full-report.mjs --username=MaxMan [--since=2026-10-01]
//   (or --id=<user id>)
import { CLASS_HOURS, WEEK_DAYS, addDays, formatTime } from "../../functions/aiProtocol/src/classRules.js"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const SINCE = arg("since") ?? "2026-10-01"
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
let ID = arg("id")
if (!ID) {
  const w = (arg("username") ?? "").toLowerCase()
  const us = (await rows("users", [{ method: "select", values: ["$id", "username"] }])).filter((u) => (u.username ?? "").toLowerCase() === w)
  if (us.length !== 1) { console.error(`username "${w}" matched ${us.length} users`); process.exit(1) }
  ID = us[0].$id
}
const parse = (s, d = []) => { try { return JSON.parse(s || "null") ?? d } catch { return d } }
const bog = (ms) => new Date(ms - 5 * 3600e3).toISOString().replace("T", " ").slice(0, 16)
const dow = (ymd) => WEEK_DAYS[(new Date(ymd + "T12:00:00Z").getUTCDay() + 6) % 7]
console.log(`Athlete ${ID} · since ${SINCE} · all times Bogota\n`)
console.log("PACKAGES")
for (const p of (await rows("packages", [{ method: "equal", attribute: "athleteId", values: [ID] }])).sort((a, b) => a.$createdAt.localeCompare(b.$createdAt)))
  console.log(`  ${p.total}${Number.isInteger(p.virtual) ? `+${p.virtual}v` : ""} sessions · ${p.startsOn} → ${p.useBy} · row added ${bog(Date.parse(p.$createdAt))}`)
console.log("\nGYM CLASSES IN THE CALENDAR (athlete on roster)")
for (const c of (await rows("classes", [{ method: "contains", attribute: "roster", values: [ID] }])).map((c) => ({ ...c, d: addDays(c.weekStart, c.day) })).filter((c) => c.d >= SINCE).sort((a, b) => a.d.localeCompare(b.d)))
  console.log(`  ${c.d} ${dow(c.d)} ${formatTime(c.start)}–${formatTime(c.start + CLASS_HOURS)} · ${c.roster.length} on roster`)
console.log("\nWORKOUT SESSIONS (by the day they were DONE)")
const sessions = await rows("workoutsession", [{ method: "equal", attribute: "userId", values: [ID] }])
const view = []
for (const s of sessions) {
  const att = parse(s.attempts)
  const ts = att.map((a) => a?.timestamp).filter(Boolean).map((t) => new Date(t).getTime()).sort((a, b) => a - b)
  const start = ts[0] ?? Date.parse(s.$createdAt)
  view.push({ s, att, ts, start, day: bog(start).slice(0, 10) })
}
const names = new Map()
for (const v of view.filter((v) => v.day >= SINCE).sort((a, b) => a.start - b.start)) {
  const { s, att, ts } = v
  if (s.protocolId && !names.has(s.protocolId)) names.set(s.protocolId, (await rows("protocol", [{ method: "equal", attribute: "$id", values: [s.protocolId] }]).catch(() => []))[0]?.name ?? "?")
  const prot = parse(s.protocol), dur = parse(s.blockDurations, {})
  const total = Object.values(dur).reduce((a, x) => a + (Number(x) || 0), 0)
  console.log(`\n${v.day} ${dow(v.day)} · attempts ${bog(ts[0] ?? v.start).slice(11)}–${ts.length ? bog(ts.at(-1)).slice(11) : "?"} · saved ${bog(Date.parse(s.$createdAt))} · "${names.get(s.protocolId) ?? "?"}" · plan index ${s.planIndex ?? "-"} · ${prot.length} blocks · ${att.length} attempts · ${Math.round(total / 60)} min`)
  prot.forEach((b, i) => {
    const mine = att.filter((a) => a?.blockIndex === i)
    const what = mine.slice(0, 4).map((a) => a?.scData?.exerciseName ?? a?.notes ?? a?.level ?? "").filter(Boolean).join("; ")
    console.log(`    ${i + 1}. ${b?.blockName ?? b?.name ?? ""} [${b?.type}] · ${mine.length} attempts · ${dur[i] != null ? Math.round(dur[i] / 60) + " min" : "-"}${what ? ` · ${what.slice(0, 90)}` : ""}`)
  })
}
