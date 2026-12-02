// One-off EASY workout for Nalguete (coach 2026-12-02): "Leticia 6 easy version".
// She was ill and skipped Leticia 6 and is still ill, so this is a gentle
// replacement: mobility + very easy conditioning + a short stretch/breathing
// finish, with a note telling her not to push.
//   1. Mobility      pancake, lunge stretch, frogs — 2 rounds
//   2. Easy S&C      Assisted Pistol Squat, Inverted Row, Trx core — 2 rounds, 60 s rest
//   3. Stretch/breathe  free session, 5 min
// A standalone coach workout; NOT assigned by default (Leticia 6 stays her plan
// workout; use --assign to make it her active one). Exercises come from the
// live library, so photos and cues are current. Nothing is added to rotations.
//
// Usage (dry run by default — prints what it would do):
//   node --env-file=.env.local scripts/single-session/nalguete-2026-12-02-easy.mjs [--apply]
// Options: --username=<name> (default Nalguete), --assign, --again

const ENV = {
  APPWRITE_ENDPOINT: process.env.APPWRITE_ENDPOINT,
  APPWRITE_PROJECT_ID: process.env.APPWRITE_PROJECT_ID,
  APPWRITE_API_KEY: process.env.APPWRITE_API_KEY,
  APPWRITE_DATABASE_ID: process.env.APPWRITE_DATABASE_ID,
}
for (const [name, value] of Object.entries(ENV)) {
  if (!value) { console.error(`Missing env var: ${name}`); process.exit(1) }
}
const APPLY = process.argv.includes("--apply")
const ASSIGN = process.argv.includes("--assign")
const AGAIN = process.argv.includes("--again")
const USERNAME = (process.argv.find((a) => a.startsWith("--username=")) ?? "--username=Nalguete").slice(11)
const WORKOUT_NAME = "Leticia 6 easy version"

async function api(method, path, body) {
  const res = await fetch(`${ENV.APPWRITE_ENDPOINT}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Appwrite-Project": ENV.APPWRITE_PROJECT_ID, "X-Appwrite-Key": ENV.APPWRITE_API_KEY },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path.split("?")[0]} → ${res.status} ${json.message ?? ""}`)
  return json
}
const db = `/tablesdb/${ENV.APPWRITE_DATABASE_ID}/tables`
const q = (o) => `queries[]=${encodeURIComponent(JSON.stringify(o))}`
const newId = () => Date.now().toString(16) + Math.random().toString(16).slice(2, 10)
const norm = (s) => String(s ?? "").trim().toLowerCase()
const parseJson = (s) => {
  if (typeof s !== "string") return s ?? undefined
  try { return JSON.parse(s) } catch { return undefined }
}
async function all(table, queries = []) {
  const out = []; let cursor = null
  for (;;) {
    const qs = [...queries, q({ method: "limit", values: [100] })]
    if (cursor) qs.push(q({ method: "cursorAfter", values: [cursor] }))
    const { rows = [] } = await api("GET", `${db}/${table}/rows?${qs.join("&")}`)
    out.push(...rows)
    if (rows.length < 100) return out
    cursor = rows[rows.length - 1].$id
  }
}

// ── What goes in ──
const NOTE = "You're still recovering, so don't push. Everything here is at half effort. Stop if you feel bad. Doing it gently is the goal."
const MOBILITY = [
  { key: "pancake", re: /pancake/i },
  { key: "lunge",   re: /lunge/i },
  { key: "frogs",   re: /frog/i },
]
const EASY = [
  { key: "pistol", id: "", name: "Assisted Pistol Squat", reps: "8-12" },
  { key: "row",    id: "", name: "Inverted Row",          reps: "8-12" },
  { key: "core",   id: "", name: "Trx core",              reps: "8-12" },
]
const FOCUS_LABEL = { max_force: "Max force", hypertrophy: "Hypertrophy", explosiveness: "Explosiveness" }
const FOCUS = "hypertrophy"

// ── 1. Athlete ──
let { rows: found = [] } = await api("GET", `${db}/users/rows?${q({ method: "equal", attribute: "username", values: [USERNAME] })}`)
if (found.length === 0) {
  const everyone = await all("users", [q({ method: "select", values: ["$id", "username"] })])
  found = everyone.filter((u) => norm(u.username) === norm(USERNAME))
  if (found.length === 0) {
    const near = everyone.map((u) => u.username).filter((u) => u && /alg|nal|leti/i.test(u))
    console.error(`No user with username "${USERNAME}". Similar: ${near.join(", ") || "(none)"}. Re-run with --username=<name>.`)
    process.exit(1)
  }
}
const athlete = await api("GET", `${db}/users/rows/${found[0].$id}`)
console.log(`Athlete: ${athlete.username} (${athlete.$id})`)

// ── 2. Her workouts: no duplicate, same permissions as the coach's others ──
const theirs = (await all("protocol", [q({ method: "equal", attribute: "athleteId", values: [athlete.$id] })]))
  .sort((a, b) => (a.$createdAt < b.$createdAt ? 1 : -1))
const existing = theirs.find((p) => norm(p.name) === norm(WORKOUT_NAME))
if (existing && !AGAIN) {
  console.log(`"${WORKOUT_NAME}" already exists for ${athlete.username} (${existing.$id}, created ${existing.$createdAt.slice(0, 10)}). Nothing to do; --again creates another one.`)
  process.exit(0)
}
const sibling = theirs.find((p) => p.source !== "library" && p.$permissions?.length)
const permissions = sibling?.$permissions ?? []
console.log(sibling ? `Permissions: same as "${sibling.name}" (${permissions.join(", ")})` : "Permissions: none found on her other workouts; the row gets the table's defaults.")

// ── 3. Library exercises ──
const exercises = await all("exercises")
const norm2 = (x) => String(x ?? "").trim().toLowerCase()
const problems = []
const mob = MOBILITY.map((m) => {
  const hits = exercises.filter((e) => m.re.test(e.name))
  const pref = hits.find((e) => e.movementType === "mobility") ?? hits[0]
  if (!pref) problems.push(`No library exercise matches ${m.re} (mobility exercises there: ${exercises.filter((e) => e.movementType === "mobility").map((e) => e.name).join(", ") || "none"}).`)
  else if (hits.length > 1) console.log(`Note: several match ${m.re}: ${hits.map((e) => e.name).join(", ")} — using "${pref.name}".`)
  return pref
})
const easy = EASY.map((x) => {
  const hits = exercises.filter((e) => norm2(e.name) === norm2(x.name))
  const r = hits[0]
  if (!r) problems.push(`Not in the exercise library: ${x.name}.`)
  return r
})
if (problems.length) { console.error(`Nothing was written:\n  ${problems.join("\n  ")}`); process.exit(1) }

const mismatches = []
function draft(ex, focus, reps) {
  const unit = ex.unit ?? "reps"
  const focuses = parseJson(ex.focuses)
  if (focus && Array.isArray(focuses) && focuses.length && !focuses.includes(focus)) {
    mismatches.push(`"${ex.name}" is set to ${FOCUS_LABEL[focus]}, but the library only allows ${focuses.map((f) => FOCUS_LABEL[f] ?? f).join(", ")}.`)
  }
  return {
    type: ex.type, name: ex.name, exerciseId: ex.$id, unit,
    photoUri: ex.photoUri ?? null, notes: ex.notes ?? undefined,
    movementType: ex.movementType ?? undefined, loadMode: ex.loadMode ?? "weight",
    levels: parseJson(ex.levels), loadStep: ex.loadStep ?? undefined,
    settingHarder: ex.settingHarder || undefined, settingEasier: ex.settingEasier || undefined,
    reps: reps ?? ex.defaultReps ?? "30",
    ...(focus ? { focus, libraryFocuses: Array.isArray(focuses) && focuses.length ? focuses : null } : {}),
  }
}
const sc = (blockName, description, rounds, rest, exs) => ({ type: "strength_conditioning", blockName, description, rounds, restBetweenRounds: rest, exercises: exs })

// ── 4. The workout ──
const blocks = [
  sc("Mobility", NOTE, 2, 30, mob.map((e) => draft(e, null, e.defaultReps || "30-45 s"))),
  sc("Easy conditioning", "Half effort. Do the low end of the reps (8) or stop earlier if you feel tired. Short range is fine.", 2, 60, easy.map((e, i) => draft(e, FOCUS, EASY[i].reps))),
  { type: "free_session", blockName: "Stretch and breathe", description: "Do 4 or 5 gentle stretches, whichever feel good, and hold each one slowly. Then breathe slowly to calm down, and treat it as a short meditation. The goal is to calm your body after the exercise. Finish whenever you like.", timeLimit: 5 },
]
if (mismatches.length) { console.error(`Wrong focus, nothing was written:\n  ${mismatches.join("\n  ")}`); process.exit(1) }
const shown = blocks.map((b) => (b.exercises ? { ...b, exercises: b.exercises.map((e) => ({ ...e })) } : b))
for (const b of blocks) if (b.exercises) for (const e of b.exercises) delete e.libraryFocuses

const data = { name: WORKOUT_NAME, blocks: JSON.stringify(blocks), athleteId: athlete.$id, source: "coach" }
const home = athlete.homeWorkoutId ? theirs.find((p) => p.$id === athlete.homeWorkoutId) : null
if (!APPLY) {
  console.log(`\nWould create "${WORKOUT_NAME}" with ${blocks.length} blocks:`)
  for (const [i, b] of shown.entries()) {
    if (b.exercises) {
      console.log(`  ${i + 1}. ${b.blockName}: ${b.rounds} rounds, ${b.restBetweenRounds} s rest${b.description ? `  — "${b.description}"` : ""}`)
      for (const e of b.exercises) console.log(`       - ${e.name}: ${e.reps}${e.unit === "seconds" ? " s" : ""}${e.type === "both_sides" ? " per side" : ""}${e.focus ? `, ${FOCUS_LABEL[e.focus]}` : " (mobility)"}`)
    } else console.log(`  ${i + 1}. ${b.blockName}: ${b.timeLimit} min free session`)
  }
  console.log(ASSIGN ? `Would also set it as ${athlete.username}'s ACTIVE workout (the one the app shows her to do next).` : `Would NOT set it as her active workout: it is only saved in her workout list, and her current active workout stays "${athlete.assignedProtocolId === theirs.find((p) => p.$id === athlete.assignedProtocolId)?.$id ? theirs.find((p) => p.$id === athlete.assignedProtocolId).name : "(none)"}". Add --assign to make it the active one.`)
  if (home) console.log(`Note: her Home is pinned to "${home.name}".`)
  console.log("\nDry run only. Re-run with --apply to write.")
  process.exit(0)
}

const body = { rowId: newId(), data }
if (permissions.length) body.permissions = permissions
const created = await api("POST", `${db}/protocol/rows`, body)
console.log(`Created workout "${WORKOUT_NAME}" (${created.$id})`)
if (ASSIGN) {
  const today = new Date().toISOString().slice(0, 10)
  try { await api("PATCH", `${db}/users/rows/${athlete.$id}`, { data: { assignedProtocolId: created.$id, assignedAt: today } }) }
  catch { await api("PATCH", `${db}/users/rows/${athlete.$id}`, { data: { assignedProtocolId: created.$id } }) }
  console.log(`Assigned as ${athlete.username}'s active workout.`)
}
