// Read-only: which athletes have the most saved sessions. One session = one
// row in `workoutsession` (a finished workout saved in the app). Also prints
// how many rows have no logged attempts, how many different days (Bogota)
// they fall on, possible double saves (same content, same athlete) and
// cardio sessions, which live in their own table and are NOT in the count.
// Changes nothing.
//   node --env-file=.env.local scripts/diagnose/session-ranking.mjs
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
async function rows(table, columns) {
  const out = []
  for (let cursor; ;) {
    const qs = [{ method: "select", values: columns }, { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const r = await fetch(`${E}/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`GET ${table} → ${r.status} ${j.message ?? ""}`)
    out.push(...j.rows)
    if (j.rows.length < 100) return out
    cursor = j.rows.at(-1).$id
  }
}
const day = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Bogota" })
const attemptsOf = (s) => { try { const a = JSON.parse(s.attempts ?? "[]"); return Array.isArray(a) ? a.length : 0 } catch { return 0 } }

// userId is a relationship here: select its id, it comes back as { $id }.
const sessions = await rows("workoutsession", ["$id", "$createdAt", "userId.$id", "attempts"])
const users = new Map((await rows("users", ["$id", "username", "role", "active"])).map((u) => [u.$id, u]))
const cardio = new Map()
try {
  for (const c of await rows("cardio_sessions", ["$id", "userId"])) cardio.set(c.userId, (cardio.get(c.userId) ?? 0) + 1)
} catch (e) { console.log(`(cardio sessions not read: ${e.message})`) }

const byUser = Map.groupBy(sessions, (s) => s.userId?.$id ?? s.userId ?? "none")
const ranking = [...byUser].map(([id, list]) => {
  const u = users.get(id)
  const dates = list.map((s) => day(s.$createdAt)).sort()
  const logged = list.filter((s) => attemptsOf(s) > 0)
  return {
    athlete: u?.username ?? `(no users row) ${id}`,
    role: u?.role ?? "",
    active: u ? u.active !== false : "",
    sessions: list.length,
    empty: list.length - logged.length,
    sameContent: logged.length - new Set(logged.map((s) => s.attempts)).size,
    days: new Set(dates).size,
    first: dates[0],
    last: dates.at(-1),
    cardio: cardio.get(id) ?? 0,
  }
}).sort((a, b) => b.sessions - a.sessions || b.days - a.days)

const all = sessions.map((s) => day(s.$createdAt)).sort()
console.log(`${sessions.length} saved sessions · ${ranking.length} people · ${all[0]} to ${all.at(-1)}`)
console.table(ranking)
