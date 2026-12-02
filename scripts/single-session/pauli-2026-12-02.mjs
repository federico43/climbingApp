// One-off session for Pauli (coach 2026-12-02), workout "2 December":
//   1. Cardio                    intervals, 5 × 40 s on / 30 s easy
//   2. Creating smaller circles  free_session, 10 min  (NEW library block)
//   3. Creating smaller circles  free_session, 10 min  (same block again)
//   4. Slab project              project_bouldering (white-hold slab from the day before, 20 min)
//
// "Creating smaller circles" is saved to the block library (if missing) and linked by
// libraryBlockId. It is not a warm-up, so it has nothing to do with the auto rotation.
// The workout is created as a coach protocol and assigned as the active workout.
//
// Usage (dry run by default):
//   node --env-file=.env.local scripts/single-session/pauli-2026-12-02.mjs [--apply]
// Options: --username=<name> (default pauli, case-insensitive match), --no-assign

const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID } = process.env
const APPLY = process.argv.includes("--apply")
const ASSIGN = !process.argv.includes("--no-assign")
const USERNAME = (process.argv.find((a) => a.startsWith("--username=")) ?? "--username=pauli").slice(11)
const WORKOUT_NAME = "2 December"

for (const [name, value] of Object.entries({ APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID })) {
  if (!value) { console.error(`Missing env var: ${name}`); process.exit(1) }
}

async function api(method, path, body) {
  const res = await fetch(`${APPWRITE_ENDPOINT}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Appwrite-Project": APPWRITE_PROJECT_ID, "X-Appwrite-Key": APPWRITE_API_KEY },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${json.message ?? ""}`)
  return json
}
const db = `/tablesdb/${APPWRITE_DATABASE_ID}/tables`
const q = (o) => `queries[]=${encodeURIComponent(JSON.stringify(o))}`
const newId = () => Date.now().toString(16) + Math.random().toString(16).slice(2, 10)
const same = (a, b) => (a ?? "").trim().toLowerCase() === b.toLowerCase()

// ── Texts ──
const CARDIO_DESC =
  "Use a treadmill or any other cardio machine. During the 40 s of work, run or move faster. " +
  "During the 30 s of rest, go easy: walk or move very gently. Don't stop completely."
const CIRCLES_DESC =
  "Inspired by Josh Waitzkin's principle of \"making smaller circles\": mastery comes from going deep into a small piece of a skill until it feels natural, not from broad, shallow practice.\n" +
  "The mindset is what matters here. Take this very mindfully, with an intention of exploration rather than simply topping the boulder.\n" +
  "What to do: pick a very easy boulder (a blue is fine, any style). Climb it again and again, " +
  "and each time refine ONE tiny detail: a foot placement, a weight shift, a breath, a hand grip. " +
  "Stay on the same boulder and keep going deeper until that detail becomes automatic."
const SLAB_DESC = "Slab project: the white-hold slab project we tried yesterday. Go back to it and keep working on it for the full time."

// ── 1. Athlete ──
const { rows: all = [] } = await api("GET", `${db}/users/rows?${q({ method: "limit", values: [500] })}&${q({ method: "select", values: ["$id", "username"] })}`)
const matches = all.filter((u) => same(u.username, USERNAME))
if (matches.length !== 1) {
  const near = all.map((u) => u.username).filter((u) => u && /pau|pol|pab/i.test(u))
  console.error(`${matches.length} users match "${USERNAME}". Similar: ${near.join(", ") || "(none)"}. Re-run with --username=<name>.`)
  process.exit(1)
}
const athlete = matches[0]
console.log(`Athlete: ${athlete.username} (${athlete.$id})`)

// ── 2. Library block ──
const { rows: library = [] } = await api("GET", `${db}/blocks/rows?${q({ method: "limit", values: [500] })}`)
let circles = library.find((b) => b.type === "free_session" && same(b.name, "Creating smaller circles"))
const circlesData = { type: "free_session", blockName: "Creating smaller circles", description: CIRCLES_DESC, timeLimit: 10 }
if (circles) {
  console.log(`Library: "Creating smaller circles" already there (${circles.$id}), using it as is.`)
} else if (!APPLY) {
  console.log('Library: would create free_session "Creating smaller circles".')
} else {
  const body = { rowId: newId(), data: { name: "Creating smaller circles", type: "free_session", data: JSON.stringify(circlesData) } }
  const template = library.find((b) => b.type === "free_session" && b.$permissions?.length)
  if (template) body.permissions = template.$permissions
  circles = await api("POST", `${db}/blocks/rows`, body)
  console.log(`Library: created "Creating smaller circles" (${circles.$id})`)
}
const link = (row) => (row ? { libraryBlockId: row.$id } : {})

// ── 3. The workout ──
const blocks = [
  { type: "intervals", blockName: "Cardio", description: CARDIO_DESC, series: 5, workTime: 40, restTime: 30 },
  { ...circlesData, ...link(circles) },
  { ...circlesData, ...link(circles) },
  { type: "project_bouldering", blockName: "Slab project", description: SLAB_DESC, grade: "", timeLimit: 20, restTime: 180, reviewPrompts: true },
]

const data = { name: WORKOUT_NAME, blocks: JSON.stringify(blocks), athleteId: athlete.$id, source: "coach" }
if (!APPLY) {
  console.log(`Would create workout "${WORKOUT_NAME}" with ${blocks.length} blocks:`)
  for (const b of blocks) console.log(`  - ${b.blockName} (${b.type}${b.level ? `, ${b.level}` : ""}${b.targetAttempts ? `, ${b.targetAttempts} attempts` : ""}${b.timeLimit ? `, ${b.timeLimit} min` : ""}${b.series ? `, ${b.series}×${b.workTime}s/${b.restTime}s` : ""})`)
  console.log(ASSIGN ? `Would assign it as ${athlete.username}'s active workout.` : "Would NOT assign it (--no-assign).")
  console.log("\nDry run only. Re-run with --apply to write.")
  process.exit(0)
}
const row = await api("POST", `${db}/protocol/rows`, { rowId: newId(), data })
console.log(`Created workout ${row.$id}`)
if (ASSIGN) {
  const today = new Date().toISOString().slice(0, 10)
  try {
    await api("PATCH", `${db}/users/rows/${athlete.$id}`, { data: { assignedProtocolId: row.$id, assignedAt: today } })
  } catch {
    await api("PATCH", `${db}/users/rows/${athlete.$id}`, { data: { assignedProtocolId: row.$id } })
  }
  console.log(`Assigned as ${athlete.username}'s active workout.`)
}
