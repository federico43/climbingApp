// Read-only: every class one athlete has in the app, to check against the
// coach's tracker (Class Tracker 2026). Lists the gym classes whose roster
// holds them (past and upcoming), the virtual classes the coach logged, their
// class requests (skips, moves, extras), their usual classes and every
// package row, and counts the current package the same way the climbingApp
// function does (athletePackage in functions/aiProtocol/src/classes.js).
// Changes nothing.
//   node --env-file=.env.local scripts/diagnose/athlete-classes.mjs [--username=alefuego] [--id=<user id>]
import {
  CLASS_HOURS, MAX_CARRY, WEEK_DAYS, addDays, classMs, currentPackage, formatTime, gymNow, mondayOfYmd, parseSlot, sessionsLeft,
} from "../../functions/aiProtocol/src/classRules.js"

const TZ = "America/Bogota"
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB })) {
  if (!v) { console.error("Missing env var", n); process.exit(1) }
}
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3)
const USERNAME = arg("username") ?? "alefuego"
const ID = arg("id")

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
// A table that may not exist yet (virtual_classes before create-tables --apply).
const maybe = (table, queries) => rows(table, queries).catch((e) => { console.log(`(could not read ${table}: ${e.message})`); return null })

const at = gymNow(new Date(), TZ)
const dateOf = (c) => addDays(c.weekStart, c.day)
const dow = (ymd) => WEEK_DAYS[(new Date(ymd + "T12:00:00Z").getUTCDay() + 6) % 7]
const bogota = (iso) => { const g = gymNow(new Date(iso), TZ); return `${g.ymd} ${String(Math.floor(g.hour)).padStart(2, "0")}:${String(Math.round((g.hour % 1) * 60)).padStart(2, "0")}` }

// ── Find the athlete ─────────────────────────────────────────────────────────
let user
if (ID) {
  user = (await rows("users", [{ method: "equal", attribute: "$id", values: [ID] }]))[0] ?? { $id: ID, username: "(not found in users)" }
} else {
  const users = await rows("users", [{ method: "select", values: ["$id", "username", "role", "defaultClasses"] }])
  const want = USERNAME.toLowerCase()
  user = users.find((u) => (u.username ?? "").toLowerCase() === want)
  if (!user) {
    const like = users.filter((u) => { const n = (u.username ?? "").toLowerCase(); return n.includes(want.slice(0, 4)) || want.includes(n.slice(0, 4)) })
    console.log(`No user named "${USERNAME}". Close matches: ${like.map((u) => `${u.username} (${u.$id})`).join(", ") || "none"}`)
    console.log("Run again with --username=<name> or --id=<user id>.")
    process.exit(1)
  }
}
const me = user.$id
console.log(`Athlete: ${user.username} (${me}) · today in the gym ${at.ymd} (${TZ})\n`)

// ── Read everything about them ───────────────────────────────────────────────
const [classes, requests, packages, virtual, weeks] = await Promise.all([
  rows("classes", [{ method: "contains", attribute: "roster", values: [me] }]),
  rows("class_requests", [{ method: "equal", attribute: "athleteId", values: [me] }]),
  rows("packages", [{ method: "equal", attribute: "athleteId", values: [me] }]),
  maybe("virtual_classes", [{ method: "equal", attribute: "athleteId", values: [me] }]),
  rows("class_weeks", [{ method: "select", values: ["$id", "published"] }]),
])
const published = new Map(weeks.map((w) => [w.$id, !!w.published]))

const usual = (user.defaultClasses ?? []).map(parseSlot).filter(Boolean)
console.log(`Usual classes: ${usual.map((s) => `${WEEK_DAYS[s.day]} ${formatTime(s.start)}`).join(", ") || "none"}\n`)

// ── Packages ─────────────────────────────────────────────────────────────────
const pkgs = packages.sort((a, b) => (a.startsOn + a.$createdAt).localeCompare(b.startsOn + b.$createdAt))
const pkg = currentPackage(pkgs, at.ymd)
console.log(`Package rows: ${pkgs.length}`)
for (const p of pkgs) {
  console.log(`  ${p === pkg ? "→" : " "} ${p.total} gym${Number.isInteger(p.virtual) ? ` + ${p.virtual} virtual` : ""} · starts ${p.startsOn} · use by ${p.useBy} · added ${bogota(p.$createdAt)}`)
}
console.log("")

// A class counts against the current package if it ended after the package
// row was added, on or after its start day, and before now (function rule).
const since = pkg?.$createdAt ? gymNow(new Date(pkg.$createdAt), TZ).ms : 0
const counts = (c) => !!pkg && dateOf(c) >= pkg.startsOn && classMs(c, CLASS_HOURS) > since && classMs(c, CLASS_HOURS) <= at.ms

// ── Gym classes ──────────────────────────────────────────────────────────────
const gym = classes.sort((a, b) => classMs(a) - classMs(b))
const past = gym.filter((c) => classMs(c, CLASS_HOURS) <= at.ms)
const ahead = gym.filter((c) => classMs(c, CLASS_HOURS) > at.ms)
console.log(`Gym classes with them on the roster: ${gym.length} (${past.length} done, ${ahead.length} upcoming)`)
for (const c of gym) {
  const d = dateOf(c)
  const status = classMs(c, CLASS_HOURS) <= at.ms ? "done" : classMs(c) <= at.ms ? "in progress" : `upcoming${published.get(c.weekStart) ? "" : " (week not published)"}`
  console.log(`  ${d} ${dow(d)} ${formatTime(c.start).padStart(8)} · gym · ${status.padEnd(30)} · ${counts(c) ? "counts on current package" : ""} · ${c.roster.length} on roster · class ${c.$id}`)
}
console.log("")

// ── Virtual classes ──────────────────────────────────────────────────────────
if (virtual) {
  const v = virtual.sort((a, b) => a.date.localeCompare(b.date))
  console.log(`Virtual classes logged by the coach: ${v.length}`)
  for (const x of v) {
    const n = pkg && x.date >= pkg.startsOn && x.date <= at.ymd
    console.log(`  ${x.date} ${dow(x.date)} · virtual · logged ${bogota(x.$createdAt)}${x.protocolId ? ` · workout ${x.protocolId}` : ""}${n ? " · counts on current package" : ""}`)
  }
  console.log("")
}

// ── Requests ─────────────────────────────────────────────────────────────────
const byId = new Map(gym.map((c) => [c.$id, c]))
const label = (id) => { const c = byId.get(id); return c ? `${dateOf(c)} ${formatTime(c.start)}` : id ? `class ${id} (not theirs now)` : "" }
const reqs = requests.sort((a, b) => a.$createdAt.localeCompare(b.$createdAt))
console.log(`Class requests: ${reqs.length}`)
for (const r of reqs) {
  const what = r.kind === "propose" ? `new time ${addDays(r.weekStart, r.day)} ${formatTime(r.start)}`
    : [r.fromClassId && `from ${label(r.fromClassId)}`, r.toClassId && `to ${label(r.toClassId)}`].filter(Boolean).join(" ")
  console.log(`  ${bogota(r.$createdAt)} · ${r.kind} · ${r.status} · week ${r.weekStart} · ${what}`)
}
console.log("")

// ── Current package, counted like the app ────────────────────────────────────
if (!pkg) {
  console.log("Current package: none (the app doesn't lock without one).")
} else {
  const done = gym.filter(counts)
  const skips = reqs.filter((r) => r.kind === "skip" && r.status === "accepted" && r.weekStart >= mondayOfYmd(pkg.startsOn) && (r.$createdAt ?? "") >= (pkg.$createdAt ?? "")).length
  const vDone = (virtual ?? []).filter((x) => x.date >= pkg.startsOn && x.date <= at.ymd).length
  const split = Number.isInteger(pkg.virtual)
  const left = sessionsLeft(pkg.total, done.length + (split ? 0 : vDone), skips)
  console.log(`Current package (as the app counts it): ${pkg.total}${split ? ` gym + ${pkg.virtual} virtual` : ""} from ${pkg.startsOn}, use by ${pkg.useBy}`)
  console.log(`  gym classes used: ${done.length}${done.length ? ` (${done.map((c) => dateOf(c)).join(", ")})` : ""}`)
  console.log(`  virtual used: ${vDone}${split ? " (own count)" : " (out of the same total)"}`)
  console.log(`  accepted skips: ${skips} (only skips past the first ${MAX_CARRY} cost a session)`)
  console.log(`  LEFT: ${left}${split ? ` gym, ${Math.max(0, pkg.virtual - vDone)} virtual` : ""}${pkg.useBy < at.ymd ? " · EXPIRED" : ""}`)
  console.log(`  upcoming gym classes booked: ${ahead.length}`)
}
