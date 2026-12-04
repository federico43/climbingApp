// One-off session for Dana (coach 2026-12-03):
//   1. One foot only       constraint, 1 orange route, 4 attempts, 20 min, film yourself
//   2-4. Project bouldering ×3 (athlete picks the colour, 20 min each)
//
// Uses the existing "One foot only" library warm-up (constraint_warmup): it already
// has the attempts counter and the Record button, so no app change is needed.
//
// Usage (dry run by default — prints what it would do):
//   node --env-file=.env.local scripts/single-session/dana-2026-12-03.mjs [--apply]
// Options: --username=<name> (default dana), --no-assign

const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID } = process.env
const APPLY = process.argv.includes("--apply")
const ASSIGN = !process.argv.includes("--no-assign")
const USERNAME = (process.argv.find((a) => a.startsWith("--username=")) ?? "--username=dana").slice(11)
const WORKOUT_NAME = "One foot only + 3 projects"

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
const ONE_FOOT_DESC =
  "Pick ONE orange route and climb it 4 times, each attempt different. You have 20 minutes in total.\n" +
  "THE RULE: before every hand move, one of your feet must be smearing — pressed flat against the wall on friction, with no hold under it. " +
  "You can re-adjust your feet anywhere you want between moves. But at the moment your hand moves, one foot has to be smearing.\n" +
  "1) Free feet — climb it as you like, no rule.\n" +
  "2) Your choice — apply the rule, and choose which foot smears on every move.\n" +
  "3) Opposite foot — the smearing foot is the one opposite to the hand that moves. Right hand moves → left foot smears. Left hand moves → right foot smears.\n" +
  "4) Same foot — the smearing foot is on the same side as the hand that moves. Right hand moves → right foot smears. Left hand moves → left foot smears.\n" +
  "Film yourself on every attempt (Record button) so your coach can check it later."

// ── 1. Athlete ──
const { rows: found = [] } = await api("GET", `${db}/users/rows?${q({ method: "equal", attribute: "username", values: [USERNAME] })}`)
if (found.length === 0) {
  const { rows: all = [] } = await api("GET", `${db}/users/rows?${q({ method: "limit", values: [500] })}&${q({ method: "select", values: ["$id", "username"] })}`)
  const near = all.map((u) => u.username).filter((u) => u && /dan|ana|dna/i.test(u))
  console.error(`No user with username "${USERNAME}". Similar: ${near.join(", ") || "(none)"}. Re-run with --username=<name>.`)
  process.exit(1)
}
const athlete = found[0]
console.log(`Athlete: ${athlete.username} (${athlete.$id})`)

// ── 2. Library blocks ──
const { rows: library = [] } = await api("GET", `${db}/blocks/rows?${q({ method: "limit", values: [500] })}`)
const oneFoot = library.find((b) => b.type === "constraint_warmup" && same(b.name, "One foot only"))
if (!oneFoot) console.log('Library: "One foot only" not found — blocks will be created without a library link.')
const link = (row) => (row ? { libraryBlockId: row.$id } : {})

// ── 3. The workout ──
const blocks = [
  { type: "constraint_warmup", blockName: "One foot only", description: ONE_FOOT_DESC, level: "orange", targetAttempts: 4, timeLimit: 20, adaptation: "technique", ...link(oneFoot) },
  { type: "project_bouldering", blockName: "Project bouldering", description: "", grade: "", timeLimit: 20, restTime: 180, reviewPrompts: true },
  { type: "project_bouldering", blockName: "Project bouldering 2", description: "", grade: "", timeLimit: 20, restTime: 180, reviewPrompts: true },
  { type: "project_bouldering", blockName: "Project bouldering 3", description: "", grade: "", timeLimit: 20, restTime: 180, reviewPrompts: true },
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
