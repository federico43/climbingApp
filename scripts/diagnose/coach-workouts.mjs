// Read-only: what the coach's workout screens show today, with real data.
// Per athlete: role, active plan, Home pick, assigned workout, usual classes
// and their newest workouts (blocks with type, name, minutes, first note
// line). Also the block library and this week's classes. Changes nothing
// (only GET requests). Prints compact JSON.
//   node --env-file=.env.local scripts/diagnose/coach-workouts.mjs
//   options: --per=6 (newest workouts per athlete) --athlete=USERNAME
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const arg = (name, d) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? d
const PER = Number(arg("per", 6))
const ONLY = arg("athlete", null)

const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
const get = async (path) => {
  const r = await fetch(E + path, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`GET ${path} → ${r.status} ${j.message ?? ""}`)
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
const first = (s) => (s ?? "").toString().trim().split("\n")[0].slice(0, 90)
function blocksOf(raw) {
  try {
    return JSON.parse(raw ?? "[]").map((b) => [b.type, b.blockName ?? "", b.timeLimit ?? null, first(b.description),
      b.type === "strength_conditioning" ? (b.exercises ?? []).map((e) => e.name ?? e.exerciseName).filter(Boolean).slice(0, 6) : undefined].filter((x) => x !== undefined))
  } catch { return "bad json" }
}
function mondayOf(d) { const x = new Date(d); const k = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - k); return x.toISOString().slice(0, 10) }

const [users, plans, protos, lib, classes] = await Promise.all([
  rows("users"),
  rows("training_plans", [{ method: "equal", attribute: "status", values: ["active"] }]),
  rows("protocol", [{ method: "orderDesc", attribute: "$createdAt" }]),
  rows("blocks"),
  rows("classes", [{ method: "equal", attribute: "weekStart", values: [mondayOf(new Date())] }]).catch(() => []),
])
const name = Object.fromEntries(users.map((u) => [u.$id, u.username ?? u.$id]))
const out = { athletes: [], library: {}, globalWorkouts: [], thisWeekClasses: [] }
for (const u of users) {
  if (ONLY && u.username !== ONLY) continue
  const mine = protos.filter((p) => p.athleteId === u.$id)
  const plan = plans.find((p) => p.athleteId === u.$id)
  if (!mine.length && !plan) continue
  out.athletes.push({
    username: u.username, role: u.role ?? null, active: u.active !== false,
    plan: plan ? { name: plan.name, window: `${plan.windowStart} → ${plan.windowEnd}`, focus: plan.focus ?? plan.kind ?? null } : null,
    homeWorkout: u.homeWorkoutId ? (protos.find((p) => p.$id === u.homeWorkoutId)?.name ?? u.homeWorkoutId) : null,
    assigned: u.assignedProtocolId ? (protos.find((p) => p.$id === u.assignedProtocolId)?.name ?? u.assignedProtocolId) : null,
    assignedAt: u.assignedAt ?? null,
    defaultClasses: u.defaultClasses ?? [],
    workoutsTotal: mine.length,
    newest: mine.slice(0, PER).map((p) => ({ name: p.name, created: p.$createdAt.slice(0, 10), part: p.planPart ?? null, planIndex: p.planIndex ?? null, dueBy: p.dueBy ?? null, source: p.source ?? null, blocks: blocksOf(p.blocks) })),
  })
}
out.athletes.sort((a, b) => b.workoutsTotal - a.workoutsTotal)
for (const b of lib) (out.library[b.type] ??= []).push(b.name)
out.globalWorkouts = protos.filter((p) => !p.athleteId).slice(0, 12).map((p) => ({ name: p.name, source: p.source ?? null, blocks: blocksOf(p.blocks).map((b) => b[1] || b[0]) }))
out.thisWeekClasses = classes.map((c) => ({ day: c.day, start: c.start, roster: (c.roster ?? []).map((id) => name[id] ?? id) }))
console.log(JSON.stringify(out))
