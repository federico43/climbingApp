// Read-only: every active training plan in the new plan model (plans
// without a focus, docs/training-plan.md §1.1, 2026-12-10). For each plan:
// what it saved (traits, or its old focus + first workout), how the app now
// reads it (utils/planTraits.ts: planTraits / traitsFromLegacy), and — for
// plans saved before traits — what changes from its next workout on.
// Also says whether training_plans.traits exists and focus is optional
// (scripts/plan-traits/create-column.mjs). Changes nothing.
//   node --env-file=.env.local scripts/diagnose/plan-traits.mjs
const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
const get = async (path) => {
  const r = await fetch(E + path, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`GET ${path} → ${r.status} ${j.message ?? ""}`)
  return j
}
async function rows(table, queries = []) {
  const out = []
  for (let cursor; ;) {
    const qs = [...queries, { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const page = (await get(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`)).rows
    out.push(...page)
    if (page.length < 100) return out
    cursor = page.at(-1).$id
  }
}
const json = (s, d) => { try { return typeof s === "string" ? JSON.parse(s) : (s ?? d) } catch { return d } }

// ─── The app's rules, copied from utils/planTraits.ts and planRotation.ts ──
const SESSION = { strength: "Strength", power_endurance: "Power endurance", power: "Power" }
const CYCLE = ["strength", "power_endurance", "power"]
const PRESETS = [
  ["Balanced", ["strength", "power_endurance", "power"]],
  ["Endurance", ["power_endurance", "power_endurance", "power"]],
  ["Strength", ["strength", "strength", "power"]],
  ["Power", ["power", "power", "strength"]],
]
const LIST = { session: "follow the session", strength_power_endurance: "Strength & PE", power: "Power", technique: "Technique", fear_management: "Mental" }
const DRILL = { foot_swaps: "Foot swaps", feet_use: "Feet use", dynos: "Dynos" }
const FOCUS = { strength: "Strength", power_endurance: "Power endurance", power: "Power", technique: "Technique", fear_management: "Mental" }
const DEFAULTS = { mainBlocks: "fixed", scPosition: "after_first", constraints: "session", technique: null, exploration: true, mental: false }

function parseTraits(raw) {
  const v = json(raw, null)
  if (!v || typeof v !== "object" || Array.isArray(v)) return null
  const cycle = Array.isArray(v.cycle) ? v.cycle.filter((t) => CYCLE.includes(t)).slice(0, 4) : []
  return {
    cycle: cycle.length ? cycle : [...CYCLE],
    mainBlocks: v.mainBlocks === "alternate" ? "alternate" : "fixed",
    scPosition: v.scPosition === "start" ? "start" : "after_first",
    constraints: v.constraints in LIST ? v.constraints : "session",
    technique: v.technique in DRILL ? v.technique : null,
    exploration: typeof v.exploration === "boolean" ? v.exploration : true,
    mental: v.mental === true,
  }
}
function legacy(focus, startType) {
  const at = Math.max(0, CYCLE.indexOf(startType ?? "strength"))
  return {
    ...DEFAULTS,
    cycle: [...CYCLE.slice(at), ...CYCLE.slice(0, at)],
    constraints: focus === "technique" ? "technique" : "session",
    mental: focus === "fear_management",
  }
}
const cycleText = (c) => {
  const preset = PRESETS.find(([, p]) => p.length === c.length && p.every((t, i) => t === c[i]))
  const text = c.map((t) => SESSION[t]).join(" → ")
  return preset ? `${preset[0]} (${text})` : `Custom (${text})`
}
// S&C blocks by number of patterns: before (pairs) and now (3 share a block).
const OLD_GROUPS = { 1: "1", 2: "2", 3: "2 + 1", 4: "2 + 2", 5: "2 + 2 + 1", 6: "2 + 2 + 2" }
const NEW_GROUPS = { 1: "1", 2: "2", 3: "3", 4: "2 + 2", 5: "3 + 2", 6: "3 + 3" }
const REPS_ONLY = ["balance", "wrist", "elbow", "shoulder", "ankle"]

// What a plan saved before traits did, and what it does from its next workout on.
function changes(plan, t, nextIndex) {
  if (plan.kind === "conditioning") return ["none: a conditioning plan keeps its S&C cycle"]
  const out = []
  const next = t.cycle[(nextIndex - 1) % t.cycle.length]
  out.push("each workout runs its session's 3 blocks once, in a fixed order (was one main block twice)")
  if (plan.hasSc) out.push("S&C goes right after the first block (was at the start)")
  if (plan.focus === "fear_management") {
    out.push("Fall practice, 15 min after the warm-up, except on the route exploration day (new)")
    out.push("on the other days constraints and 1 on 1 off take turns (was 1 on 1 off only)")
  } else out.push("route exploration once a week, never on a Monday, instead of the warm-up and one Project bouldering (new)")
  if (plan.focus === "strength" || plan.focus === "power_endurance") out.push("Power days use the Power constraint list (was Strength & PE)")
  if (plan.focus === "power") out.push("Strength and Power endurance days use the Strength & PE constraint list (was Power)")
  out.push(`next workout (#${nextIndex}) is ${SESSION[next]}`)
  return out
}

// ─── Columns ─────────────────────────────────────────────────────────────────
const { columns = [] } = await get(`/tablesdb/${DB}/tables/training_plans/columns`)
const traitsCol = columns.find((c) => c.key === "traits")
const focusCol = columns.find((c) => c.key === "focus")
console.log(`training_plans.traits: ${traitsCol ? `there (${traitsCol.type} ${traitsCol.size ?? ""}, ${traitsCol.status ?? "?"})` : "MISSING — run scripts/plan-traits/create-column.mjs --apply before the EAS update"}`)
console.log(`training_plans.focus: ${!focusCol ? "not found" : focusCol.required ? "REQUIRED — the same script makes it optional" : "optional"}`)

// ─── Active plans ────────────────────────────────────────────────────────────
const plans = await rows("training_plans", [{ method: "equal", attribute: "status", values: ["active"] }, { method: "orderDesc", attribute: "$createdAt" }])
if (!plans.length) { console.log("\nNo active plans."); process.exit(0) }
const ids = [...new Set(plans.map((p) => p.athleteId))]
const users = await rows("users", [{ method: "equal", attribute: "$id", values: ids }, { method: "select", values: ["username"] }])
const nameOf = new Map(users.map((u) => [u.$id, u.username]))
const built = await rows("protocol", [{ method: "equal", attribute: "planId", values: plans.map((p) => p.$id) }, { method: "select", values: ["planId", "planIndex", "planPart"] }])

console.log(`\n${plans.length} active plan${plans.length === 1 ? "" : "s"}:`)
for (const plan of plans) {
  const own = parseTraits(plan.traits)
  const t = own ?? legacy(plan.focus, plan.startType)
  // As the coach's plan card counts them: not split-off S&C or homework.
  const mine = built.filter((w) => w.planId === plan.$id && !w.planPart && w.planIndex)
  const nextIndex = mine.reduce((m, w) => Math.max(m, w.planIndex ?? 0), 0) + 1
  const patterns = json(plan.scPatterns, []).map((p) => p?.movementType).filter(Boolean)
  const kind = plan.kind === "conditioning" ? "conditioning" : "climbing"
  console.log(`\n${nameOf.get(plan.athleteId) ?? plan.athleteId} · "${plan.name}" · ${plan.windowStart} → ${plan.windowEnd} · ${kind} · ${nextIndex - 1} of 12 built`)
  console.log(own
    ? `  Saved: traits ${plan.traits}`
    : `  Saved before traits: focus ${plan.focus ? FOCUS[plan.focus] ?? plan.focus : "none"}, first workout ${SESSION[plan.startType] ?? "Strength"}`)
  const sc = plan.hasSc ? `S&C ${t.scPosition === "start" ? "at the start" : "after the first block"}` : "no S&C"
  console.log(kind === "conditioning"
    ? `  Reads as: ${cycleText(t.cycle)} · S&C only`
    : `  Reads as: ${cycleText(t.cycle)} · ${t.mainBlocks === "fixed" ? "Fixed order" : "Alternate"} · ${sc} · Technique ${t.technique ? DRILL[t.technique] : "off"} · constraints ${LIST[t.constraints]} · Route exploration ${t.exploration ? "on" : "off"} · Mental ${t.mental ? "on" : "off"}`)
  if (!own) for (const c of changes(plan, t, nextIndex)) console.log(`  Changes: ${c}`)
  if (plan.hasSc && patterns.length) {
    const n = patterns.length
    const blocks = OLD_GROUPS[n] === NEW_GROUPS[n] ? `S&C blocks ${NEW_GROUPS[n]}` : `S&C blocks ${NEW_GROUPS[n]} (was ${OLD_GROUPS[n]})`
    const repsOnly = patterns.filter((m) => REPS_ONLY.includes(m))
    console.log(`  S&C: ${n} pattern${n === 1 ? "" : "s"} · ${blocks}${repsOnly.length ? ` · reps only now: ${repsOnly.join(", ")}` : ""}`)
  }
}
