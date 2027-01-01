// Step 5 of cleaning the session data: one name for each thing. Only lists and
// look-ups, so a name is added or corrected in one place. The repo is public:
// no athlete goes in here.

// Capitals, accents, spaces and signs aside: "No Re-Adjustment " = "no readjustment".
export const key = (s) => String(s ?? "").normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "")
const tidy = (s) => String(s ?? "").trim().replace(/\s+/g, " ")
const lookUp = (lists) => new Map(Object.entries(lists).flatMap(([one, others]) => [one, ...others].map((n) => [key(n), one])))

// ─── Exercises ───────────────────────────────────────────────────────────────
// The one name is the one in the coach's library. The name that was written goes
// before the library id: a library exercise was sometimes used as the base for
// another one ("Wrist flexion with bar" has the id of Wrist Extensions).
const EXERCISES = lookUp({
  repeaters: ["7/3s"],
  pancake: ["Pancake stretch", "Pancake stretch with hold", "pancake stretch + 10 sec hold"],
  "kneeling lunge stretch": ["Lunge stretch with knee", "Lunge stretch with knew"],
  "Single Leg good morning": ["Single leg good mornings", "Standing Hamstring stretch"],
  "Arm Bar Roll Over": ["shoulder stretch"],
  "Cosack Squat": ["Cossack Squats", "Cossack Squat's", "Cosack Squat with Weight"],
  "Assisted Pistol Squat": ["Pistol Squat (assited)"],
  "Box Step-Ups": ["step up's", "High step"],
  "explosive Squats": ["Salto con mancuerna"],
  "Jumps to Catch": ["Salto a presas", "ladder jumps"],
  "Max Hangs": ["hangBoard"],
  "wrist rotations": ["Arepas (wrist)"],
  "Wrist flexion": ["Wrist curls", "Wrist flexion with bar"],
  "Pull Ups": ["tracciones"],
  "Band Assisted Pull-Ups": ["Assisted Pullups", "Dominadas asistidas"],
  "Bar Row": ["rows"],
})
// No longer in the library, so their movement pattern is kept here.
const RETIRED = { "explosive pull-ups": "pull_vertical", "Bar Row": "pull_horizontal", "Campus board": "carry_grip" }

// Reps in the library, but held for 30 to 45 seconds.
const HELD = new Set(["deepsquat", "kneelinglungestretch"])

export function exerciseNames(library) {
  const inLibrary = new Map(library.map((e) => [key(e.name), e])), retired = lookUp(Object.fromEntries(Object.keys(RETIRED).map((n) => [n, []])))
  return (written) => {
    const k = key(EXERCISES.get(key(written)) ?? written), row = inLibrary.get(k), old = retired.get(k)
    return { name: tidy(row?.name ?? old ?? written), pattern: row?.movementType ?? RETIRED[old] ?? null, unit: HELD.has(k) || row?.unit === "seconds" ? "seconds" : "reps", known: !!(row || old) }
  }
}

// ─── Blocks ──────────────────────────────────────────────────────────────────
// What each block trains is the plan's own rule (docs/training-plan.md).
export const TRAINS = {
  // 1 on 1 off: nearly always before the climbing.
  "Constraint warm-up": "Warm-up", "Warm-up": "Warm-up", "1 on 1 off": "Warm-up", Technique: "Technique", Slab: "Technique",
  "Route exploration": "Mental", "Fall practice": "Mental",
  "Project bouldering": "Strength", "Max bouldering": "Strength",
  "Power boulders": "Power", "Coordination boulders": "Power",
  "4x4": "Power endurance", "Base 1": "Power endurance", Pyramid: "Power endurance",
  "S&C": "Conditioning", Mobility: "Mobility", Cardio: "Cardio", "Density test": "Test", Benchmark: "Test", Other: "",
}
// A training with only these is not climbing. A warm-up alone isn't either: part 3 of Explore
// found 36 trainings that were only a warm-up with S&C or cardio, and counted as climbing.
export const NOT_CLIMBING = new Set(["Warm-up", "Conditioning", "Mobility", "Cardio"])
// Whatever the block's type is.
const ANY_TYPE = lookUp({
  Benchmark: [], "Density test": ["Boulder Density Test"], "Fall practice": ["Falling Practice", "Fear falling"], Cardio: ["HIIT Cardio", "jump Rope", "Jump rope 2"],
})
const BY_TYPE = {
  constraint_warmup: "Constraint warm-up", strength_conditioning: "S&C", project_bouldering: "Project bouldering", four_by_four: "4x4",
  intervals: "1 on 1 off", route_exploration: "Route exploration", exploration_session: "Route exploration",
}
// Free sessions and spray wall sequences: only the name tells what they were.
const BY_NAME = lookUp({
  "Warm-up": ["Calentamiento", "free warm up", "Spraywall warmup", "Warmup sequence"],
  Technique: [
    "One-Foot-Only", "Feet use", "El juego de pies", "Traverse", "Slab traverse", "Precision Swap Traverse", "Quita Presas", "Monkey Sloth", "Creating smaller circles",
    "Technique on spraywall", "Technique Spraywall", "Technique Under Pressure", "Partner Constraint Challenge", "Blindfolded Climbing Partner Drill", "Show de talentos",
  ],
  Slab: ["Slab Made Up Block", "Bloque slab - no hands", "No hand boulder", "200 mov"],
  "Route exploration": ["Flashes", "Maratón de verdes"],
  "Project bouldering": ["Project Bouldering (none interactive", "Simple Project Bouldering", "proyecto slab"],
  "Max bouldering": ["project sequence in spraywall", "Bloque puesto spray"],
  "Power boulders": ["Power boulder on Spray Wall", "Power-boulder", "Power boulder session", "Made up power boulder", "Lances"],
  "Coordination boulders": ["Coordinación", "Coordinacion en spray", "Coodination boulders", "coordi Boulder", "Coordination sequence - Medellín", "Show talentos version coordinacion"],
  "Base 1": ["Hard sequences", "Spray sequence", "sequence in the overhang", "secuencias en el desplome", "secuencias", "Resistencia en spray", "Creacion de Rutas"],
  Pyramid: ["Piramidal"],
  "S&C": ["S/C", "Físico", "physio", "Block lifts", "Wrist extension exercise", "Finger test"],
  Mobility: ["Circuito Movilidad", "estiramiento", "Stretching", "stretch routine", "Stretch and breathe"],
  Other: ["Free climbing", "Tareas"],
})

// `exercise` comes from exerciseNames(): S&C with nothing but mobility is Mobility.
export function blockName(block, exercise) {
  const k = key(block?.blockName), one = ANY_TYPE.get(k) ?? BY_TYPE[block?.type] ?? BY_NAME.get(k)
  if (one !== "S&C" || !block.exercises?.length) return one ?? null
  return block.exercises.every((e) => exercise(e.name).pattern === "mobility") ? "Mobility" : one
}

// ─── Warm-up constraints ─────────────────────────────────────────────────────
// A list, as two of them can go in one block.
const CONSTRAINTS = lookUp({
  "Double hands": ["Double hands Level 2"], "One hand only": [], "Ghost holds": [], "Hover hands": [], Sloth: [], "Feet on air": [],
  "No re-adjustment": [], "Silent feet": ["Silent Feet Warm Up"], "Relax the hand": ["Relax the Hand V2"], "One foot only": [], "Foot moves": [],
  "Fall practice": ["Falling Practice"],
})
const TWO = { silentfeetnoreadjustment: ["Silent feet", "No re-adjustment"], relaxthehandnoreadjustment: ["Relax the hand", "No re-adjustment"] }
export const constraintNames = (written) => TWO[key(written)] ?? [CONSTRAINTS.get(key(written)) ?? tidy(written)]

// ─── Colours and walls ───────────────────────────────────────────────────────
// Easiest first. A colour is kept as its step (1 = Orange), because at another gym
// the app saves the 1st colour as "orange" too, whatever its name is there.
export const COLOURS = ["Orange", "Blue", "Green", "Yellow", "Red", "Black"]
export const colourStep = (saved) => ["orange", "blue", "green", "yellow", "red", "black", "step7", "step8"].indexOf(key(saved)) + 1 || null

const WALLS = lookUp({ Slab: [], Vertical: ["placa1", "placa2", "vertical_wall_1", "vertical_wall_2"], Overhang: ["desplome"] })
export const wallName = (saved) => WALLS.get(key(saved)) ?? null

// Names whose match was a guess. The coach has seen these eight and left them (2026-12-31).
export const TO_CONFIRM = [
  "shoulder stretch", "Standing Hamstring stretch", "ladder jumps", "High step", "hangBoard", "Salto con mancuerna", "Exploration session", "project sequence in spraywall",
]

// Edges are "30mm", "30 mm (the left one)"…; weights are in kg but for a few in lb.
export const edgeMm = (saved) => Number(/^\s*(\d+)\s*mm/i.exec(saved ?? "")?.[1]) || null
export const inKg = (weight, unit) => { const w = parseFloat(String(weight ?? "").replace(",", ".")); return Number.isNaN(w) ? null : unit === "lb" ? Math.round(w * 4.536) / 10 : w }
