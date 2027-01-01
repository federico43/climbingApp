// Read-only: does the way training is structured go with progress? Reads
// every saved session, plan and built workout (GET only) and prints: which
// planned work gets done, what improved and how often it was trained, how
// project bouldering goes by its place in the session, and one line per
// athlete. Progress is read with the app's own code (utils/athleteStatsData.ts).
// Prints athletes' names: this repo is public, never commit the output.
//   node --env-file=.env.local --import ./scripts/progression-tests/alias-hook.mjs scripts/diagnose/training-structure.mjs
import { densitySessions, fourByFourValues, intervalsValues, parseSessions, scPatternStats } from "@/utils/athleteStatsData"
import { colourIndex } from "@/utils/boulderColours"
import { explorationDays } from "@/utils/explorationStats"
import { builtMainType, planWeek } from "@/utils/planRotation"
import { donePlanWorkouts } from "@/utils/planProgress"

const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
async function rows(table, columns) {
  const out = []
  for (let cursor; ;) {
    const qs = [...(columns ? [{ method: "select", values: columns }] : []), { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const r = await fetch(`${E}/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`GET ${table} → ${r.status} ${j.message ?? ""}`)
    out.push(...j.rows)
    if (j.rows.length < 100) return out
    cursor = j.rows.at(-1).$id
  }
}
const json = (s, d) => { try { return (typeof s === "string" ? JSON.parse(s) : s) ?? d } catch { return d } }
const arr = (s) => { const v = json(s, []); return Array.isArray(v) ? v : [] }
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN }
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const r1 = (n) => Math.round(n * 10) / 10
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}% (${a}/${b})` : "–")
const add = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v)
const dayNo = (d) => Date.parse(d) / 864e5
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const labelDay = (l) => { const [m, d] = l.split(" "); return Date.UTC(2026, MON.indexOf(m), +d) / 864e5 } // every session is from 2026
const today = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10)

const [users, raw, plans, workouts, library, levels] = await Promise.all([
  rows("users"),
  rows("workoutsession", ["$id", "$createdAt", "userId.$id", "protocol", "attempts", "blockDurations", "protocolId", "planId", "planIndex"]),
  rows("training_plans"), rows("protocol"), rows("exercises"), rows("niveles_boulder"),
])
const lib = library.map((e) => ({ ...e, levels: arr(e.levels) }))
const difficulty = Object.fromEntries(levels.map((l) => [l.$id, Number(l.difficulty) || 0]))
const athletes = users.filter((u) => u.role !== "coach")
const byUser = new Map()
for (const s of raw) add(byUser, s.userId?.$id ?? s.userId, s)
const protocols = new Map(workouts.map((w) => [w.$id, w]))

const blocksOf = (s) => {
  const attempts = arr(s.attempts), secs = json(s.blockDurations, {})
  return arr(s.protocol).map((b, i) => {
    const own = attempts.filter((a) => a?.blockIndex === i), t = Number(secs?.[i]) || 0
    const start = Math.min(...own.map((a) => a.timestamp).filter((x) => typeof x === "number"))
    return { b, i, own, secs: t, start, done: own.length > 0 || t >= 60 }
  }).filter((x) => x.b?.type)
}
const keyOf = (b) => `${b.type}|${String(b.blockName ?? "").trim().toLowerCase()}`
const nameOf = (b) => (b.type === "strength_conditioning" ? "S&C" : b.type === "constraint_warmup" ? "Constraint warm-up" : b.blockName || b.type)

// ─── 1. Planned work that gets done ───
console.log(`Sessions ${raw.length} · athletes ${athletes.length} · plans ${plans.length} · built workouts ${workouts.length}`)
console.log("\n1. PLANNED WORK")
const byType = new Map(), bySize = new Map(), byBlock = new Map(), byPlace = new Map(), bySc = new Map(), planWeeks = new Map()
const athletePlans = new Map()
for (const p of plans) {
  const u = athletes.find((a) => a.$id === p.athleteId)
  if (!u || p.windowStart > today) continue
  const ws = workouts.filter((w) => w.planId === p.$id), sessions = byUser.get(u.$id) ?? []
  const done = donePlanWorkouts(p.$id, ws, sessions)
  add(athletePlans, u.$id, { p, done: done.size, built: ws.filter((w) => !w.planPart && w.planIndex).length })
  const pauses = arr(p.pauses)
  for (const d of done.values()) add(planWeeks, Math.min(6, Math.max(1, planWeek(p.windowStart, d, pauses))), 1)
  for (const w of ws) {
    if (w.planPart || !w.planIndex || w.$createdAt.slice(0, 10) > new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10)) continue
    add(byType, builtMainType(w.planIndex, w.blocks), done.has(w.planIndex) ? 1 : 0)
  }
}
for (const [t, v] of byType) console.log(`  ${t} workouts done (built 10+ days ago): ${pct(v.filter(Boolean).length, v.length)}`)
console.log("  done plan workouts by plan week: " + [1, 2, 3, 4, 5, 6].map((w) => `W${w} ${(planWeeks.get(w) ?? []).length}`).join(" · "))
let linked = 0
for (const u of athletes) for (const s of byUser.get(u.$id) ?? []) {
  const w = protocols.get(s.protocolId)
  if (!w || w.planPart === "homework") continue
  const planned = arr(w.blocks).filter((b) => b?.type), done = blocksOf(s).filter((x) => x.done)
  if (planned.length < 2 || !done.length) continue
  linked++
  const left = done.map((x) => keyOf(x.b))
  const hit = planned.map((b) => { const at = left.indexOf(keyOf(b)); if (at < 0) return false; left.splice(at, 1); return true })
  add(bySize, Math.min(planned.length, 7), hit.filter(Boolean).length / planned.length)
  planned.forEach((b, i) => {
    add(byBlock, nameOf(b), hit[i] ? 1 : 0)
    add(byPlace, i === 0 ? "first" : i === planned.length - 1 ? "last" : i === planned.length - 2 ? "second to last" : "middle", hit[i] ? 1 : 0)
    if (b.type === "strength_conditioning") add(bySc, i === 0 ? "first" : i >= planned.length - 2 ? "end" : "middle", hit[i] ? 1 : 0)
  })
}
console.log(`  ${linked} sessions started from a saved workout (several blocks):`)
for (const [n, v] of [...bySize].sort((a, b) => a[0] - b[0])) console.log(`    ${n}${n === 7 ? "+" : ""} blocks planned: ${Math.round(100 * mean(v))}% of blocks done (${v.length} sessions, all done in ${pct(v.filter((x) => x === 1).length, v.length)})`)
for (const [n, m] of [["by place", byPlace], ["S&C by place", bySc]]) console.log(`    ${n}: ` + [...m].map(([k, v]) => `${k} ${pct(v.filter(Boolean).length, v.length)}`).join(" · "))
console.log("    by block (8+ planned): " + [...byBlock].filter(([, v]) => v.length >= 8).sort((a, b) => mean(a[1]) - mean(b[1])).map(([k, v]) => `${k} ${pct(v.filter(Boolean).length, v.length)}`).join(" · "))

// ─── 2. Strength: gain against how often ───
const series = [], lines = []
const change = (pts) => { // [day, value] → % from the first two to the last two
  const k = pts.length >= 6 ? 2 : 1
  const a = mean(pts.slice(0, k).map((x) => x[1])), b = mean(pts.slice(-k).map((x) => x[1]))
  return a > 0 ? (100 * (b - a)) / a : 0
}
const project = [], routes = []
for (const u of athletes) {
  const mine = byUser.get(u.$id) ?? []
  if (!mine.length) continue
  const parsed = parseSessions(mine), name = u.username?.trim() || "?"
  const own = []
  for (const pat of scPatternStats(parsed, lib, "2026-01-01", today)) for (const ex of pat.exercises) for (const [focus, pts] of Object.entries(ex.byFocus)) {
    const p = (pts ?? []).map((x) => [labelDay(x.label), x.value]).sort((a, b) => a[0] - b[0])
    const weeks = p.length > 1 ? (p.at(-1)[0] - p[0][0]) / 7 : 0
    if (p.length < 3 || weeks < 2) continue
    const s = { name, pattern: pat.pattern, ex: ex.name, unit: ex.unit, focus, n: p.length, weeks, perWeek: (p.length - 1) / weeks, gain: change(p), from: p[0][1], to: p.at(-1)[1] }
    series.push(s); own.push(s)
  }
  // Project bouldering: one row per block with a real try.
  const flash = colourIndex(u.flashLevel)
  for (const s of mine) {
    const bl = blocksOf(s), first = Math.min(...bl.map((x) => x.start).filter(Number.isFinite))
    for (const x of bl) {
      if (x.b.type !== "project_bouldering" || x.b.focusTask) continue
      // The newer project coach logs one row per tap (attempt.pe), the older
      // block one row per try; either way success = topped.
      const pe = x.own.filter((a) => a.pe), start = pe.find((a) => a.pe.start)?.pe.start, log = pe.flatMap((a) => a.pe.e ?? [])
      const tries = pe.length ? pe : x.own.filter((a) => !a.coached && (a.level || a.pbv != null || a.routeId))
      if (!tries.length) continue
      const colour = start ? colourIndex(start.colour) : tries.map((a) => colourIndex(a.level)).filter((c) => c >= 0).at(-1) ?? colourIndex(x.b.grade)
      const before = bl.filter((y) => y.done && y.start < x.start)
      project.push({ name, id: start?.pid ?? tries.find((a) => a.projectId)?.projectId, when: x.start, sent: tries.some((a) => a.success), tries: pe.length ? null : tries.length, moved: pe.length ? log.some((e) => ["went", "pastMove", "allMoves", "topped"].includes(e.k)) : null, colour, rel: flash >= 0 && colour >= 0 ? colour - flash : null, at: (x.start - first) / 6e4, sc: before.some((y) => y.b.type === "strength_conditioning"), explore: before.some((y) => y.b.type === "route_exploration"), climb: before.filter((y) => !["strength_conditioning", "intervals", "constraint_warmup"].includes(y.b.type)).length, falls: tries.flatMap((a) => a.fallReasons ?? []) })
    }
  }
  const ed = explorationDays(mine, 99)
  for (const d of ed) for (const r of [...d.sent.map((x) => ({ ...x, ok: true })), ...d.missed.map((x) => ({ ...x, ok: false }))]) routes.push({ name, ...r, rel: flash >= 0 ? colourIndex(r.colour) - flash : null })
  // One line per athlete.
  const dayList = [...new Set(parsed.map((s) => s.date))].sort(), span = Math.max(1, (dayNo(dayList.at(-1)) - dayNo(dayList[0]) + 1) / 7)
  const week = new Map(); for (const d of dayList) add(week, Math.floor((dayNo(d) + 3) / 7), d)
  const secs = { climb: 0, sc: 0 }; for (const s of mine) for (const x of blocksOf(s)) secs[x.b.type === "strength_conditioning" ? "sc" : "climb"] += Math.min(x.secs, 7200)
  const den = densitySessions(parsed, "2026-01-01", today, difficulty), four = fourByFourValues(parsed, "2026-01-01", today), int = intervalsValues(parsed, "2026-01-01", today)
  const edge = arr(u.edgeLiftMaxLog).sort((a, b) => (a.date < b.date ? -1 : 1))
  const ends = (v, f = (x) => x) => (v.length > 1 ? `${f(v[0])}→${f(v.at(-1))} (${v.length})` : v.length ? `${f(v[0])} (1)` : "–")
  const pr = project.filter((x) => x.name === name)
  lines.push([own.filter((s) => s.gain > 2).length / Math.max(1, own.length), `  ${name}: ${dayList.length} days in ${r1(span)} wk = ${r1(dayList.length / span)}/wk, 2+ days in ${pct([...week.values()].filter((v) => v.length > 1).length, Math.ceil(span))} of weeks, longest gap ${Math.max(0, ...dayList.slice(1).map((d, i) => dayNo(d) - dayNo(dayList[i])))} d, S&C ${pct(Math.round(secs.sc / 3600), Math.round((secs.sc + secs.climb) / 3600))} of hours, flash ${u.flashLevel ?? "?"}
      plans ${(athletePlans.get(u.$id) ?? []).sort((a, b) => (a.p.windowStart < b.p.windowStart ? -1 : 1)).map(({ p, done, built }) => `${p.windowStart.slice(5)} ${p.focus ?? json(p.traits, {}).cycle?.map((c) => c === "power_endurance" ? "PE" : c === "power" ? "P" : "S").join("") ?? p.kind ?? "?"} ${done}/${built} built`).join(", ") || "none"}
      S&C series ${own.length}: ${own.filter((s) => s.gain > 2).length} up, ${own.filter((s) => s.gain < -2).length} down, median ${r1(median(own.map((s) => s.gain)))}% · edge ${ends(edge, (e) => e.kg)} · density ${ends(den, (d) => d.score)} · 4x4 colour ${ends(four, (f) => r1(f.value))} · intervals s ${ends(int, (f) => f.value)}
      exploration points ${ed.map((d) => d.points).join(" ") || "–"} · project blocks ${pr.length}, sent ${pr.filter((x) => x.sent).length}`])
}
console.log(`\n2. STRENGTH: ${series.length} exercise+focus histories (3+ sessions over 2+ weeks), ${new Set(series.map((s) => s.name)).size} athletes`)
const show = (title, groups) => { console.log("  " + title); for (const [k, v] of groups) if (v.length) console.log(`    ${k}: ${v.length} histories, ${new Set(v.map((s) => s.name)).size} athletes · went up ${pct(v.filter((s) => s.gain > 2).length, v.length)} · median ${r1(median(v.map((s) => s.gain)))}% · per 4 weeks ${r1(median(v.map((s) => (s.gain * 4) / Math.max(2, s.weeks))))}%`) }
const group = (list, f) => { const m = new Map(); for (const x of list) add(m, f(x), x); return [...m].sort((a, b) => String(a[0]).localeCompare(String(b[0]))) }
const freq = (s) => (s.perWeek < 0.5 ? "a less than every 2 weeks" : s.perWeek < 0.85 ? "b every 8 to 14 days" : s.perWeek < 1.3 ? "c about weekly" : "d more than weekly")
const kg = series.filter((s) => s.unit === "kg")
show("weights (kg) by how often", group(kg, freq))
show("bodyweight/seconds by how often", group(series.filter((s) => s.unit !== "kg"), freq))
show("by number of sessions", group(series, (s) => (s.n <= 4 ? "a 3-4" : s.n <= 7 ? "b 5-7" : "c 8+")))
show("by focus", group(series, (s) => s.focus))
show("by pattern", group(series, (s) => s.pattern))
console.log("  histories with 5+ sessions: " + series.filter((s) => s.n >= 5).sort((a, b) => b.gain - a.gain).map((s) => `${s.name} ${s.ex} [${s.focus}] ${s.from}→${s.to}${s.unit} ${s.n}x/${Math.round(s.weeks)}wk`).join("; "))

// ─── 3. Project bouldering ───
console.log(`\n3. PROJECT BOULDERING: ${project.length} blocks with tries`)
const sends = (title, groups) => { console.log("  " + title); for (const [k, v] of groups) console.log(`    ${k}: sent ${pct(v.filter((x) => x.sent).length, v.length)} · ${new Set(v.map((x) => x.name)).size} athletes · median tries ${median(v.map((x) => x.tries).filter((n) => n != null))}`) }
sends("colour against flash level (0 = flash colour)", group(project, (x) => (x.rel == null ? "z unknown" : String(x.rel))))
sends("minutes into the session", group(project, (x) => (!Number.isFinite(x.at) ? "z unknown" : x.at < 15 ? "a 0-15" : x.at < 40 ? "b 15-40" : x.at < 70 ? "c 40-70" : "d 70+")))
sends("S&C before it", group(project, (x) => (x.sc ? "yes" : "no")))
sends("climbing blocks before it", group(project, (x) => String(Math.min(x.climb, 3))))
sends("tries in the block (older block only)", group(project.filter((x) => x.tries != null), (x) => (x.tries <= 3 ? "a 1-3" : x.tries <= 7 ? "b 4-7" : "c 8+")))
const byProject = new Map(); for (const x of project) if (x.id) add(byProject, x.id, x)
const visits = [...byProject.values()].map((v) => { const s = v.sort((a, b) => a.when - b.when), at = s.findIndex((x) => x.sent); return { n: s.length, at: at < 0 ? null : at + 1 } })
console.log(`  saved projects: ${visits.length} · sent ${pct(visits.filter((v) => v.at).length, visits.length)} · sent in session ` + [1, 2, 3, 4].map((n) => `${n}: ${visits.filter((v) => v.at === n).length}`).join(", ") + ` · tried once, never sent or revisited: ${visits.filter((v) => !v.at && v.n === 1).length} · tried 3+ sessions, not sent: ${visits.filter((v) => !v.at && v.n >= 3).length}`)
const falls = new Map(); for (const x of project) for (const f of x.falls) add(falls, f, 1)
const coached = project.filter((x) => x.moved != null)
console.log(`  newer project coach: ${coached.length} blocks, sent ${pct(coached.filter((x) => x.sent).length, coached.length)}, a new move or link in ${pct(coached.filter((x) => x.moved).length, coached.length)}`)
console.log("  why they fell: " + ([...falls].sort((a, b) => b[1].length - a[1].length).map(([k, v]) => `${k} ${v.length}`).join(", ") || "none"))

console.log(`\n4. ROUTE EXPLORATION: ${routes.length} routes`)
for (const [k, v] of group(routes, (r) => (r.rel == null ? "z unknown" : String(r.rel)))) console.log(`    colour vs flash ${k}: topped ${pct(v.filter((r) => r.ok).length, v.length)} · first go ${pct(v.filter((r) => r.ok && r.tries === 1).length, v.length)}`)

console.log("\n5. EACH ATHLETE")
for (const [, l] of lines) console.log(l)
