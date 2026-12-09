// Read-only: how long athletes actually spend on each block type.
// Reads every row of `workoutsession` (protocol + blockDurations) and prints,
// per block type (and per sub-group where the type is a grab-bag), the count,
// mean, median, quartiles and spread of the real time per block, next to the
// planned time when the block has one. Changes nothing.
//   node --env-file=.env.local scripts/diagnose/block-durations.mjs [--json]
//
// How the number is recorded (verified in code): hooks/WorkoutHook.tsx
// recordElapsed() adds the wall-clock seconds between entering a block and
// leaving it (Continue / Back / finish) to blockDurations[blockIndex] — rests,
// pauses and time spent on the block's intro included. Sessions saved through
// "Log a past session" (workout-log.tsx) instead store the block's *planned*
// timeLimit as its duration: those are detected (every attempt shares one
// timestamp) and left out, since they say nothing about real time.
// Same filters the app uses for its own estimates (utils/workoutSummary.ts):
// under 60 s = skipped/not timed → dropped. Over 3 h = app left open → dropped
// (counted separately).
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const AS_JSON = process.argv.includes("--json")
const MIN_SECS = 60
const MAX_SECS = 3 * 3600
const THIN = 10 // fewer samples than this = flagged as too little data

const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
const get = async (path) => {
  const r = await fetch(E + path, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`GET ${path} → ${r.status} ${j.message ?? ""}`)
  return j
}
async function rows(table) {
  const out = []
  for (let cursor; ;) {
    const qs = [{ method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const page = (await get(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`)).rows
    out.push(...page)
    if (page.length < 100) return out
    cursor = page.at(-1).$id
  }
}
const json = (s, d) => { try { return typeof s === "string" ? JSON.parse(s) : (s ?? d) } catch { return d } }

const sessions = await rows("workoutsession")

// type → label → { secs: [], planned: [] }
const groups = new Map()
const add = (label, secs, plannedSecs) => {
  const g = groups.get(label) ?? { secs: [], planned: [] }
  g.secs.push(secs)
  if (plannedSecs > 0) g.planned.push({ secs, plannedSecs })
  groups.set(label, g)
}

let usedSessions = 0, retro = 0, noDur = 0, tooShort = 0, tooLong = 0, coached = 0, used = 0
const mode = (list) => {
  const c = new Map(); for (const x of list) c.set(x, (c.get(x) ?? 0) + 1)
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}
for (const s of sessions) {
  const blocks = json(s.protocol, [])
  const durs = json(s.blockDurations, null)
  const attempts = json(s.attempts, [])
  if (!Array.isArray(blocks) || !durs) { noDur++; continue }
  // "Log a past session": every attempt stamped with the same instant.
  if (attempts.length > 0 && new Set(attempts.map((a) => a.timestamp)).size === 1) { retro++; continue }
  let any = false
  blocks.forEach((b, i) => {
    const secs = Number(durs[i])
    if (!b?.type || !secs) return
    if (b.coached) { coached++; return }
    if (secs < MIN_SECS) { tooShort++; return }
    if (secs > MAX_SECS) { tooLong++; return }
    const planned = b.type === "project_bouldering" ? (b.timeLimit ?? 20) * 60
      : b.type === "route_exploration" ? ((b.timeLimit ?? 0) + (b.projectTime ?? 0)) * 60
      : b.type === "intervals" ? (b.series ?? 0) * ((b.workTime ?? 0) + (b.restTime ?? 0))
      : (b.timeLimit ?? 0) * 60
    any = true; used++
    add(b.type, secs, planned)
    if (b.type === "strength_conditioning") {
      const f = mode((b.exercises ?? []).map((e) => e.focus).filter(Boolean))
      add(`strength_conditioning › focus ${f ?? "none set"}`, secs, 0)
    }
    if (b.type === "intervals" && b.kind) add(`intervals › ${b.kind}`, secs, planned)
    if (b.adaptation) add(`adaptation › ${b.adaptation}`, secs, 0)
  })
  if (any) usedSessions++
}

const pct = (sorted, p) => {
  const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
}
const min = (s) => +(s / 60).toFixed(1)
const out = [...groups.entries()].map(([label, g]) => {
  const v = [...g.secs].sort((a, b) => a - b)
  const mean = v.reduce((a, b) => a + b, 0) / v.length
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length)
  const ratios = g.planned.map((x) => x.secs / x.plannedSecs).sort((a, b) => a - b)
  return {
    group: label, n: v.length, meanMin: min(mean), medianMin: min(pct(v, 0.5)), p25Min: min(pct(v, 0.25)), p75Min: min(pct(v, 0.75)),
    minMin: min(v[0]), maxMin: min(v.at(-1)), sdMin: min(sd),
    plannedN: ratios.length, actualVsPlannedMedian: ratios.length ? +pct(ratios, 0.5).toFixed(2) : null,
    thin: v.length < THIN,
  }
}).sort((a, b) => a.group.localeCompare(b.group))

if (AS_JSON) { console.log(JSON.stringify({ out }, null, 2)); process.exit(0) }

console.log(`Sessions read: ${sessions.length} · with usable block times: ${usedSessions}`)
console.log(`Left out: ${retro} sessions logged retroactively (planned time, not real) · ${noDur} without durations`)
console.log(`Blocks left out: ${tooShort} under ${MIN_SECS}s (skipped) · ${tooLong} over ${MAX_SECS / 3600}h (app left open) · ${coached} legacy coached`)
console.log(`Blocks counted: ${used}   (rows below marked * have fewer than ${THIN} samples)\n`)
const pad = (s, n) => String(s).padEnd(n)
console.log(pad("group", 44) + pad("n", 6) + pad("mean", 8) + pad("median", 8) + pad("p25–p75", 12) + pad("min–max", 12) + pad("sd", 7) + "actual/planned (n)")
for (const r of out) {
  console.log(
    pad(r.group + (r.thin ? " *" : ""), 44) + pad(r.n, 6) + pad(r.meanMin, 8) + pad(r.medianMin, 8) +
    pad(`${r.p25Min}–${r.p75Min}`, 12) + pad(`${r.minMin}–${r.maxMin}`, 12) + pad(r.sdMin, 7) +
    (r.actualVsPlannedMedian != null ? `${r.actualVsPlannedMedian}× (${r.plannedN})` : "–"),
  )
}
console.log("\nAll times in minutes. actual/planned = median of (real ÷ the block's own time setting), only for blocks that have one.")
