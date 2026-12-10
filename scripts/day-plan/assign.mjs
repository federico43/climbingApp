// Puts one of an athlete's workouts on a day (utils/dayPlan.ts), until the
// coach screen for it exists: for one of their classes, or on their own at
// the gym or at home. Or takes it off its day (--clear).
//
// Dry run by default (prints what it would change). Needs the columns from
// scripts/day-plan/create-columns.mjs.
//
//   # for their class on that day (the class start: 8, 8:00, 9:30, 18:30, 6:30pm)
//   node --env-file=.env.local scripts/day-plan/assign.mjs --username=AleFuego --workout="Workout 12" --date=2026-12-11 --class=8:00
//   # on their own (place: gym or home)
//   node --env-file=.env.local scripts/day-plan/assign.mjs --username=AleFuego --workout="Jump rope" --date=2026-12-13 --place=home
//   # off its day again
//   node --env-file=.env.local scripts/day-plan/assign.mjs --username=AleFuego --workout="Workout 12" --clear
//   # see their workouts and what's planned
//   node --env-file=.env.local scripts/day-plan/assign.mjs --username=AleFuego
// Add --apply to write. --workout also takes the row id.

const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID } = process.env
for (const [name, value] of Object.entries({ APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID })) {
  if (!value) { console.error(`Missing env var: ${name}`); process.exit(1) }
}

const arg = (name) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`))
  return a ? a.slice(name.length + 3) : null
}
const APPLY = process.argv.includes("--apply")
const CLEAR = process.argv.includes("--clear")
const USERNAME = arg("username")
const WORKOUT = arg("workout")
const DATE = arg("date")
const CLASS = arg("class")
const PLACE = arg("place")

if (!USERNAME) { console.error("Give --username=NAME"); process.exit(1) }
if (DATE && !/^\d{4}-\d{2}-\d{2}$/.test(DATE)) { console.error("--date must be YYYY-MM-DD"); process.exit(1) }
if (PLACE && !["gym", "home"].includes(PLACE)) { console.error("--place must be gym or home"); process.exit(1) }
if (CLASS && PLACE) { console.error("Give --class or --place, not both (a class is always at the gym)"); process.exit(1) }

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
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
const db = `/tablesdb/${APPWRITE_DATABASE_ID}/tables`
async function rows(table, queries = []) {
  const out = []
  let cursor = null
  for (;;) {
    const qs = [...queries, { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const { rows: page = [] } = await api("GET", `${db}/${table}/rows?${qs.map(q).join("&")}`)
    out.push(...page)
    if (page.length < 100) return out
    cursor = page[page.length - 1].$id
  }
}

// "8" "8:00" "9:30" "18:30" "6:30pm" → hours (8, 9.5, 18.5).
function parseStart(s) {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(s.trim())
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  if (m[3]?.toLowerCase() === "pm" && h < 12) h += 12
  if (m[3]?.toLowerCase() === "am" && h === 12) h = 0
  return h + min / 60
}
const clock = (h) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const weekday = (d) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7
const mondayOf = (d) => {
  const t = new Date(`${d}T12:00:00Z`)
  t.setUTCDate(t.getUTCDate() - weekday(d))
  return t.toISOString().slice(0, 10)
}
const when = (w) => !w.plannedDate ? "no day"
  : `${w.plannedDate} (${DAYS[weekday(w.plannedDate)]}) ${w.plannedClassStart != null ? `class ${clock(w.plannedClassStart)}` : `own time${w.place ? ` · ${w.place}` : ""}`}`

// ── The athlete ──
const users = await rows("users", [{ method: "select", values: ["$id", "username"] }])
const user = users.find((u) => (u.username ?? "").toLowerCase() === USERNAME.toLowerCase())
if (!user) {
  const near = users.filter((u) => (u.username ?? "").toLowerCase().includes(USERNAME.toLowerCase().slice(0, 3))).map((u) => u.username)
  console.error(`No user "${USERNAME}".${near.length ? ` Did you mean: ${near.join(", ")}?` : ""} (override with --username=)`)
  process.exit(1)
}

// ── Their workouts ──
const workouts = (await rows("protocol", [{ method: "equal", attribute: "athleteId", values: [user.$id] }]))
  .filter((w) => w.source !== "library")
  .sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
if (!WORKOUT) {
  console.log(`${user.username}: ${workouts.length} workouts from the coach (newest first)`)
  for (const w of workouts.slice(0, 25)) console.log(`  ${w.$id}  ${w.name}${w.planPart ? ` [${w.planPart}]` : ""}  → ${when(w)}`)
  process.exit(0)
}
const matches = workouts.filter((w) => w.$id === WORKOUT || (w.name ?? "").trim().toLowerCase() === WORKOUT.trim().toLowerCase())
if (!matches.length) {
  console.error(`${user.username} has no workout "${WORKOUT}". Their newest: ${workouts.slice(0, 8).map((w) => `"${w.name}"`).join(", ")}`)
  process.exit(1)
}
const w = matches[0]
if (matches.length > 1) console.log(`${matches.length} workouts are called "${WORKOUT}": using the newest (${w.$id}, ${w.$createdAt.slice(0, 10)}). Pass its id to pick another.`)
if (w.planPart) console.log(`Note: "${w.name}" is a ${w.planPart} part. Planning it on a day works, but ${w.planPart === "homework" ? "homework already has the athlete's own day" : "it rides along with its main workout"}.`)

// ── What changes ──
let data
if (CLEAR) {
  data = { plannedDate: null, plannedClassStart: null, place: null }
} else {
  if (!DATE) { console.error("Give --date=YYYY-MM-DD (or --clear)"); process.exit(1) }
  const start = CLASS ? parseStart(CLASS) : null
  if (CLASS && start == null) { console.error(`Can't read the class start "${CLASS}" (try 8:00 or 18:30)`); process.exit(1) }
  data = { plannedDate: DATE, plannedClassStart: start, place: CLASS ? "gym" : (PLACE ?? null) }
  if (start != null) {
    // Is there such a class, and is the athlete in it?
    const week = await rows("classes", [{ method: "equal", attribute: "weekStart", values: [mondayOf(DATE)] }])
    const cls = week.find((c) => c.day === weekday(DATE) && Math.abs(c.start - start) < 0.01)
    if (!cls) console.log(`Heads-up: no class on ${DAYS[weekday(DATE)]} ${DATE} at ${clock(start)} yet (that week has ${week.length} classes). The workout still shows on that day at that time.`)
    else if (!(cls.roster ?? []).includes(user.$id)) console.log(`Heads-up: ${user.username} isn't in the ${DAYS[weekday(DATE)]} ${clock(start)} class (yet). The workout still shows on that day at that time.`)
    else console.log(`${user.username} is in the ${DAYS[weekday(DATE)]} ${clock(start)} class.`)
  }
}

console.log(`\n${user.username} · "${w.name}" (${w.$id})`)
console.log(`  now:   ${when(w)}`)
console.log(`  after: ${when({ ...w, ...data })}`)
if (!APPLY) { console.log("\nDry run. Re-run with --apply to save it."); process.exit(0) }
await api("PATCH", `${db}/protocol/rows/${w.$id}`, { data })
console.log("\nSaved.")
