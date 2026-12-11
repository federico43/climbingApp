// Read-only: every session an athlete saved between two days, raw: row id,
// $createdAt/$updatedAt (UTC and Bogota), workout, plan id/index, attempt
// timestamps (UTC and Bogota), per-block attempts. For duplicate / re-save /
// time-zone questions. Changes nothing.
//   node --env-file=.env.local scripts/diagnose/athlete-session-compare.mjs --id=<user id> --from=2026-11-29 --to=2026-12-02
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const ID = arg("id"), FROM = arg("from"), TO = arg("to")
const bog = (ms) => new Date(ms - 5 * 3600e3).toISOString().replace("T", " ").slice(0, 19)
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
const qs = [{ method: "equal", attribute: "userId", values: [ID] }, { method: "limit", values: [200] }]
const r = await fetch(`${E}/tablesdb/${DB}/tables/workoutsession/rows?${qs.map(q).join("&")}`, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
const j = await r.json(); if (!r.ok) { console.error(j.message); process.exit(1) }
const parse = (s, d = []) => { try { return JSON.parse(s || "null") ?? d } catch { return d } }
for (const s of j.rows.sort((a, b) => a.$createdAt.localeCompare(b.$createdAt))) {
  const c = Date.parse(s.$createdAt)
  if (bog(c).slice(0, 10) < FROM || bog(c).slice(0, 10) > TO) continue
  const att = parse(s.attempts), prot = parse(s.protocol), dur = parse(s.blockDurations, {})
  const ts = att.map((a) => a?.timestamp).filter(Boolean).map((t) => new Date(t).getTime()).sort((a, b) => a - b)
  console.log("─".repeat(60))
  console.log(`Session ${s.$id} · protocolId ${s.protocolId ?? "-"} · planId ${s.planId ?? "-"} planIndex ${s.planIndex ?? "-"}`)
  console.log(`  created ${s.$createdAt} (Bogota ${bog(c)}) · updated ${s.$updatedAt} (Bogota ${bog(Date.parse(s.$updatedAt))})`)
  console.log(`  attempts ${att.length}: first ${ts[0] ? new Date(ts[0]).toISOString() + " (Bogota " + bog(ts[0]) + ")" : "-"} · last ${ts.length ? new Date(ts.at(-1)).toISOString() + " (Bogota " + bog(ts.at(-1)) + ")" : "-"}`)
  prot.forEach((b, i) => console.log(`    block ${i + 1} ${b?.blockName ?? b?.name ?? ""} (${b?.type}): ${att.filter((a) => a?.blockIndex === i).length} attempts, ${dur[i] != null ? Math.round(dur[i] / 60) + " min" : "-"}`))
}
