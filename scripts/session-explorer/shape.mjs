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

// The app's boulder colours, easiest first (utils/boulderColours.ts). An
// athlete's own gym keeps the same keys by position, with its own names and
// swatches (utils/gymScale.ts), so its row replaces them for that athlete, in
// sessions since that gym was set up: older ones were logged on these colours.
const SCALE = ["orange", "blue", "green", "yellow", "red", "black", "step7", "step8"]
const SOUL = [["Orange", "#CE8546"], ["Blue", "#517ABE"], ["Green", "#458C56"], ["Yellow", "#E3BB64"], ["Red", "#B14D50"], ["Black", "#1D1430"]]
  .map(([name, swatch]) => ({ name, swatch }))

const SPANISH = { naranja: "orange", azul: "blue", verde: "green", amarillo: "yellow", amarilla: "yellow", rojo: "red", roja: "red", negro: "black", negra: "black" }
const scaleKey = (v) => { const k = String(v ?? "").trim().toLowerCase(); return SCALE.includes(k) ? k : SPANISH[k] ?? null }
const keys = (values) => [...new Set(values.map(scaleKey).filter(Boolean))]
const firstKeys = (...sources) => sources.map(keys).find((k) => k.length) ?? []

// A sequence's level as a colour (utils/sprayBlocks.ts sequenceLevelColour):
// 1 orange, 2 blue, 3 green, 4 yellow, 5-6 red, 7-8 black; at an athlete's
// own gym level N is its Nth colour.
const LEVEL_KEYS = ["orange", "blue", "green", "yellow", "red", "red", "black", "black"]
const levelKey = (route) => (route?.gymId ? SCALE : LEVEL_KEYS)[Math.round(Number(route?.level)) - 1]

// The colours climbed in a block, as scale keys: what was logged, else what
// the coach set on the block. `refs` = the rows old logs only point at
// (projects, sequences, Boulder Logger levels), as maps by id. Strength
// blocks and intervals have none.
export function blockColours(block, attempts, refs = {}) {
  const at = (table, id) => refs[table]?.get(id)
  switch (block?.type) {
    case "project_bouldering":
      return firstKeys(attempts.map((a) => a.pe?.start?.colour), attempts.map((a) => a.level), attempts.map((a) => at("projects", a.projectId)?.grade), [block.grade])
    case "route_exploration":
      return keys(attempts.map((a) => a.level))
    case "four_by_four":
      return firstKeys(attempts.flatMap((a) => (Array.isArray(a.scData?.grades) ? a.scData.grades : [a.level])), Array.isArray(block.boulderGrades) ? block.boulderGrades : [])
    case "constraint_warmup":
      return firstKeys(attempts.map((a) => a.level), [block.level])
    case "exploration_session": // the level's row, or its name in the notes ("Green · Flash")
      return keys(attempts.map((a) => (a.level ? at("levels", a.level)?.label ?? String(a.notes ?? "").split(" · ")[0] : null)))
    case "sequence":
    case "free_session": // spray blocks: the sequences tried
      return firstKeys(attempts.map((a) => levelKey(at("routes", a.routeId))), block.type === "sequence" ? [levelKey(at("routes", block.routeId))] : [])
    default:
      return []
  }
}

// `library` = rows of the exercises table: where an exercise's movement
// pattern lives. The copy inside the workout is the fallback (deleted ones).
export function shapeSessions(rows, users, now, library = [], { projects = [], gyms = [], routes = [], levels = [] } = {}) {
  const libById = new Map(library.map((e) => [e.$id, e])), libByName = new Map(library.map((e) => [nameKey(e.name), e]))
  const patternOf = new Map() // exercise index → movement type
  const byRow = (list) => new Map(list.map((r) => [r.$id, r])), refs = { projects: byRow(projects), routes: byRow(routes), levels: byRow(levels) }
  const gymById = new Map(gyms.map((g) => [g.$id, g]))
  const colours = [], colourIndex = new Map() // [name, swatch, position]
  const colourId = (key, u, when) => {
    const at = SCALE.indexOf(key), gym = u?.gymAccess === "on" ? gymById.get(u.gymId) : null
    const own = gym && when >= gym.$createdAt ? list(gym.colours) : null
    const c = (own?.length ? own : SOUL)[at]
    if (!c?.name || !/^#[0-9a-f]{6}$/i.test(c.swatch)) return null
    const k = `${c.name}|${c.swatch}|${at}`
    if (!colourIndex.has(k)) { colourIndex.set(k, colours.length); colours.push([c.name, c.swatch, at]) }
    return colourIndex.get(k)
  }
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
      // The Boulder Logger lists the default colours for everyone.
      const climber = b.type === "exploration_session" ? null : byId.get(uid)
      const worked = blockColours(b, own, refs).map((c) => colourId(c, climber, s.$createdAt)).filter((c) => c !== null)
      return [[types.id(b.type), names.id(b.blockName || b.type.replaceAll("_", " ")), secs, [...done], ...(worked.length ? [worked] : [])]]
    })
    return [personIndex.get(uid), start.slice(0, 10), start.slice(11, 16), blocks]
  }).sort((a, b) => (b[1] + b[2]).localeCompare(a[1] + a[2]))
  return { updated: new Date(now.getTime() - 5 * 3600e3).toISOString().slice(0, 10), athletes: people, types: types.values, names: names.values, exercises: exercises.values, patterns: exercises.values.map((_, i) => patternOf.get(i) ?? ""), colours, sessions }
}
