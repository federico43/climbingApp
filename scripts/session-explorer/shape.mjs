// Pure: Appwrite rows → the small table the session explorer page reads.
// A block counts as done when something was logged in it or its clock ran for
// a minute or more (under a minute = skipped through, as in the app's
// workoutSummary.ts).
const MIN_SECS = 60
const parse = (s, d) => { try { return JSON.parse(s) ?? d } catch { return d } }
const list = (s) => { const v = parse(s, []); return Array.isArray(v) ? v : [] }

function dictionary() {
  const values = [], index = new Map()
  return {
    values,
    // Same name with other capitals or spaces is the same thing.
    id(label) {
      const text = String(label).trim().replace(/\s+/g, " ")
      const key = text.toLowerCase()
      if (!index.has(key)) { index.set(key, values.length); values.push(text) }
      return index.get(key)
    },
  }
}

const nameKey = (s) => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase()

// `library` = rows of the exercises table: where an exercise's movement
// pattern lives. The copy inside the workout is the fallback (deleted ones).
export function shapeSessions(rows, users, now, library = []) {
  const libById = new Map(library.map((e) => [e.$id, e])), libByName = new Map(library.map((e) => [nameKey(e.name), e]))
  const patternOf = new Map() // exercise index → movement type
  const byId = new Map(users.map((u) => [u.$id, u]))
  const people = [], personIndex = new Map()
  const types = dictionary(), names = dictionary(), exercises = dictionary()
  const sessions = rows.map((s) => {
    const uid = s.userId?.$id ?? s.userId ?? "none"
    if (!personIndex.has(uid)) {
      const u = byId.get(uid)
      personIndex.set(uid, people.length)
      people.push({ name: u?.username?.trim() || "Unknown", coach: u?.role === "coach" })
    }
    const attempts = list(s.attempts), secsOf = parse(s.blockDurations, {})
    // Bogota is UTC-5 all year. First logged attempt, else when it was saved.
    const first = attempts.find((a) => a?.timestamp)?.timestamp
    const start = new Date(new Date(first ?? s.$createdAt).getTime() - 5 * 3600e3).toISOString()
    const blocks = list(s.protocol).flatMap((b, i) => {
      if (!b?.type) return []
      const own = attempts.filter((a) => a?.blockIndex === i)
      const secs = Math.max(0, Math.round(Number(secsOf?.[i]) || 0))
      if (!own.length && secs < MIN_SECS) return []
      const programmed = Array.isArray(b.exercises) ? b.exercises : []
      const done = new Set(own.flatMap((a) => {
        // Workouts logged afterwards ("Log past session") keep the exercise's
        // name in the notes, with no scData.
        const name = a.scData?.exerciseName || (!a.scData && a.notes && programmed.some((e) => nameKey(e?.name) === nameKey(a.notes)) ? a.notes : null)
        if (!name) return []
        const id = exercises.id(name), from = a.scData?.swappedFrom
        const ex = programmed.find((e) => nameKey(e?.name) === nameKey(name) || (a.scData?.exerciseId && [e?.exerciseId, ...(e?.levels ?? []).map((l) => l?.exerciseId)].includes(a.scData.exerciseId)))
          ?? (from && programmed.find((e) => e?.exerciseId === from.exerciseId || e?.name === from.exerciseName))
        const pattern = libByName.get(nameKey(name))?.movementType || libById.get(a.scData?.exerciseId)?.movementType || ex?.movementType
        if (pattern && !patternOf.get(id)) patternOf.set(id, pattern)
        return [id]
      }))
      return [[types.id(b.type), names.id(b.blockName || b.type.replaceAll("_", " ")), secs, [...done]]]
    })
    return [personIndex.get(uid), start.slice(0, 10), start.slice(11, 16), blocks]
  }).sort((a, b) => (b[1] + b[2]).localeCompare(a[1] + a[2]))
  return { updated: new Date(now.getTime() - 5 * 3600e3).toISOString().slice(0, 10), athletes: people, types: types.values, names: names.values, exercises: exercises.values, patterns: exercises.values.map((_, i) => patternOf.get(i) ?? ""), sessions }
}
