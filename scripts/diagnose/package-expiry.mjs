// Read-only: why a class package is expired / used up. For every athlete whose
// latest package is past its use-by date or has no gym sessions left (or only
// the ones named with --username=a,b), prints each package row, which gym
// classes / virtual classes / accepted skips consumed it (same rule as
// athletePackage in functions/aiProtocol/src/classes.js), and a verdict:
// EXPIRED BY DATE (sessions still left) / USED UP / BOTH. Also lists classes
// on the roster that did NOT count and why, and later package rows.
// Users are read if the key allows it; otherwise athletes show as ids.
//   node --env-file=.env.local scripts/diagnose/package-expiry.mjs [--username=MaxMan,Paula] [--all]
import { CLASS_HOURS, MAX_CARRY, WEEK_DAYS, addDays, classMs, currentPackage, formatTime, gymNow, mondayOfYmd, sessionsLeft } from "../../functions/aiProtocol/src/classRules.js"

const TZ = "America/Bogota"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) if (!v) { console.error("Missing env var", n); process.exit(1) }
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const WANT = (arg("username") ?? "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean)
const ALL = process.argv.includes("--all")

const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
async function get(path) {
  const r = await fetch(E + path, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`GET ${path.split("?")[0]} → ${r.status} ${j.message ?? ""}`)
  return j
}
async function rows(table, queries = []) {
  const out = []
  for (let cursor; ;) {
    const qs = [...queries, { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const page = (await get(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`)).rows
    out.push(...page)
    if (page.length < 100) return out
    cursor = page.at(-1).$id
  }
}
const maybe = (t, qs) => rows(t, qs).catch((e) => { console.log(`(could not read ${t}: ${e.message})`); return null })

const at = gymNow(new Date(), TZ)
const dateOf = (c) => addDays(c.weekStart, c.day)
const dow = (ymd) => WEEK_DAYS[(new Date(ymd + "T12:00:00Z").getUTCDay() + 6) % 7]
const bogota = (iso) => { const g = gymNow(new Date(iso), TZ); return `${g.ymd} ${String(Math.floor(g.hour)).padStart(2, "0")}:${String(Math.round((g.hour % 1) * 60)).padStart(2, "0")}` }

console.log(`Today in the gym: ${at.ymd} (${TZ})\n`)
const users = await maybe("users", [{ method: "select", values: ["$id", "username", "name", "defaultClasses"] }])
const nameOf = (id) => { const u = users?.find((x) => x.$id === id); return u ? `${u.username}${u.name ? ` (${u.name})` : ""}` : "(user not readable)" }
const allPkgs = await rows("packages")
const byAthlete = new Map()
for (const p of allPkgs) byAthlete.set(p.athleteId, [...(byAthlete.get(p.athleteId) ?? []), p])
console.log(`Package rows in total: ${allPkgs.length} for ${byAthlete.size} athletes. Users readable: ${users ? "yes" : "NO (ids only)"}\n`)

let shown = 0
for (const [id, list] of byAthlete) {
  const pkgs = list.sort((a, b) => (a.startsOn + a.$createdAt).localeCompare(b.startsOn + b.$createdAt))
  const label = nameOf(id)
  if (WANT.length && !WANT.some((w) => label.toLowerCase().includes(w) || id.toLowerCase() === w)) continue
  const pkg = currentPackage(pkgs, at.ymd)
  const [classes, reqs, virtual] = await Promise.all([
    rows("classes", [{ method: "contains", attribute: "roster", values: [id] }]),
    rows("class_requests", [{ method: "equal", attribute: "athleteId", values: [id] }]),
    maybe("virtual_classes", [{ method: "equal", attribute: "athleteId", values: [id] }]),
  ])
  const since = pkg?.$createdAt ? gymNow(new Date(pkg.$createdAt), TZ).ms : 0
  const counts = (c) => !!pkg && dateOf(c) >= pkg.startsOn && classMs(c, CLASS_HOURS) > since && classMs(c, CLASS_HOURS) <= at.ms
  const done = classes.filter(counts)
  const skips = reqs.filter((r) => r.kind === "skip" && r.status === "accepted" && r.weekStart >= mondayOfYmd(pkg?.startsOn ?? "0000-00-00") && (r.$createdAt ?? "") >= (pkg?.$createdAt ?? "")).length
  const vDone = (virtual ?? []).filter((x) => pkg && x.date >= pkg.startsOn && x.date <= at.ymd).length
  const split = !!pkg && Number.isInteger(pkg.virtual)
  const left = pkg ? sessionsLeft(pkg.total, done.length + (split ? 0 : vDone), skips) : null
  const byDate = !!pkg && pkg.useBy < at.ymd
  const usedUp = !!pkg && left <= 0
  if (!WANT.length && !ALL && !(byDate || usedUp)) continue
  shown++
  console.log("═".repeat(70))
  console.log(`${label} · id ${id}`)
  console.log(`Package rows (${pkgs.length}):`)
  for (const p of pkgs) console.log(`  ${p === pkg ? "→" : " "} total ${p.total}${Number.isInteger(p.virtual) ? ` gym + ${p.virtual} virtual` : ""} · starts ${p.startsOn} · use by ${p.useBy} · row added ${bogota(p.$createdAt)}${p.$updatedAt && p.$updatedAt !== p.$createdAt ? ` · edited ${bogota(p.$updatedAt)}` : ""}`)
  if (!pkg) { console.log("No package started yet.\n"); continue }
  console.log(`Counting from ${pkg.startsOn}, classes ended after ${bogota(pkg.$createdAt)}:`)
  for (const c of classes.sort((a, b) => classMs(a) - classMs(b))) {
    const d = dateOf(c)
    const ended = classMs(c, CLASS_HOURS) <= at.ms
    const why = counts(c) ? "COUNTED" : !ended ? "upcoming" : d < pkg.startsOn ? "before package start" : "ended before the row was added"
    if (d < addDays(pkg.startsOn, -14) && !counts(c)) continue
    console.log(`  ${d} ${dow(d)} ${formatTime(c.start)} · gym · ${why}`)
  }
  for (const x of (virtual ?? []).sort((a, b) => a.date.localeCompare(b.date))) {
    if (x.date < addDays(pkg.startsOn, -14)) continue
    console.log(`  ${x.date} ${dow(x.date)} · virtual · ${pkg && x.date >= pkg.startsOn && x.date <= at.ymd ? (split ? "counted on virtual" : "COUNTED (same total)") : "not counted"} · logged ${bogota(x.$createdAt)}`)
  }
  for (const r of reqs.filter((r) => r.kind === "skip" && r.weekStart >= addDays(pkg.startsOn, -14)).sort((a, b) => a.$createdAt.localeCompare(b.$createdAt)))
    console.log(`  skip request ${bogota(r.$createdAt)} · ${r.status} · week ${r.weekStart}`)
  console.log(`Result: total ${pkg.total}${split ? " gym" : ""} − gym done ${done.length}${split ? "" : ` − virtual ${vDone}`} − paid skips ${Math.max(0, skips - MAX_CARRY)} (of ${skips} accepted, ${MAX_CARRY} free) = ${left} left`)
  console.log(`Use by ${pkg.useBy} → ${byDate ? "PAST" : "not past"}`)
  console.log(`VERDICT: ${byDate && usedUp ? "BOTH: past use-by AND no sessions left" : byDate ? `EXPIRED BY DATE with ${left} session(s) unused` : usedUp ? "USED UP before the date" : "still valid"}`)
  console.log(`Upcoming gym classes still booked: ${classes.filter((c) => classMs(c) > at.ms).length}`)
  console.log("")
}
if (!shown) console.log("No matching athlete (none expired/used up, or no username match). Try --all or --username=.")
