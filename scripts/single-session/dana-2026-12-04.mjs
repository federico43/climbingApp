// One-off session for Dana (coach 2026-12-03):
//   1. One foot only   constraint, 1 orange route, 4 attempts, 20 min, she films herself
//   2. Project bouldering ×3 (athlete picks the colour, 20 min each)
// Created as a coach protocol and assigned as her active workout.
// Usage (dry run by default):
//   node --env-file=.env.local scripts/single-session/dana-2026-12-04.mjs [--apply]
// Options: --username=<name> (default: finds a username containing "dana"), --no-assign

const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID } = process.env
const APPLY = process.argv.includes("--apply")
const ASSIGN = !process.argv.includes("--no-assign")
const USERNAME = (process.argv.find((a) => a.startsWith("--username=")) ?? "--username=").slice(11)
const WORKOUT_NAME = "One foot + 3 projects"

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
const ONE_FOOT_RULE =
  "Rule: while a hand moves, only ONE foot can touch the wall (the other one smears). After the hand lands you can re-adjust your feet for the next move."
const DANA_DESC =
  "Pick one orange route and climb it 4 times in 20 minutes. Film yourself on every attempt so we can check it later.\n" +
  "1) Free — climb it as you like.\n" +
  "2) Your choice — one foot only on the wall, the other one smears. You choose which foot smears on each move.\n" +
  "3) Opposite — smear with the opposite side (the foot opposite to the moving hand).\n" +
  "4) Same side — smear with the foot on the same side as the moving hand.\n" + ONE_FOOT_RULE

// ── 1. Athlete ──
const { rows: all = [] } = await api("GET", `${db}/users/rows?${q({ method: "limit", values: [500] })}`)
const matches = USERNAME
  ? all.filter((u) => same(u.username, USERNAME))
  : all.filter((u) => /dana/i.test(JSON.stringify([u.username, u.name])))
if (matches.length !== 1) {
  console.error(`${matches.length} users match${USERNAME ? ` "${USERNAME}"` : ' "dana"'}: ${matches.map((u) => u.username).join(", ") || "(none)"}. Re-run with --username=<name>.`)
  process.exit(1)
}
const athlete = matches[0]
console.log(`Athlete: ${athlete.username} (${athlete.$id})`)

// ── 2. Library blocks ──
const { rows: library = [] } = await api("GET", `${db}/blocks/rows?${q({ method: "limit", values: [500] })}`)
const oneFoot = library.find((b) => b.type === "constraint_warmup" && same(b.name, "One foot only"))
if (!oneFoot) console.log('Library: "One foot only" not found — blocks will be created without a library link.')
const link = (row) => (row ? { libraryBlockId: row.$id } : {})

// ── 3. The workout ──
const project = (n) => ({ type: "project_bouldering", blockName: n === 1 ? "Project bouldering" : `Project bouldering ${n}`, description: "", grade: "", timeLimit: 20, restTime: 180, reviewPrompts: true })
const blocks = [
  { type: "constraint_warmup", blockName: "One foot only", description: DANA_DESC, level: "orange", targetAttempts: 4, timeLimit: 20, adaptation: "technique", ...link(oneFoot) },
  project(1), project(2), project(3),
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
