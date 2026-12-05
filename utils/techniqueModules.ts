// Technique modules (docs/technique-modules.md): a ~6-week course that a
// Technique-focus plan can run in its warm-up slot. Each module has levels the
// athlete unlocks one at a time. Pure data, no React Native imports, so the
// rules in utils/techniqueProgress.ts and their Node tests can read it.
//
// Text follows the instruction types (Coach notes / How it works / Cue):
//   level.rule      → Coach notes on the block intro. Never names a technique:
//                     the athlete finds the solution first (Experiment).
//   module.howItWorks → How it works: app mechanics only, ≤ 4 steps.
//   level.cue       → Cue: one line on the running screen.
//   technique.note  → Coach notes on the reveal card (Identify), shown only
//                     after the athlete's answer points to it.
//   module.intro    → the first-time slides, before anything else of the
//                     module (Federico 2026-11-28): new → name → why → how.
//
// Written for a beginner on their own, with no coach there to explain
// (Federico 2026-12-05): every screen says what to do next in plain words.

export type TechniqueModuleId = "footwork"

export type TechniqueId = "smear" | "flag" | "leg_tension" | "pogo"

export interface TechniqueCard {
  id: TechniqueId
  name: string
  note: string
}

export interface ModuleLevel {
  number: number        // 1-based, in unlock order
  name: string
  rule: string
  cue: string
  // What the coach usually sees appear at this level. Coach-only (plan card,
  // session history), never shown to the athlete before Identify.
  expected: TechniqueId[]
}

export interface ReflectionChip {
  id: string
  label: string
  technique: TechniqueId | null // null = no card (e.g. "Not sure")
}

export interface PassRule {
  routesInARow: number           // passing routes in a row, across sessions
  maxBreaks: number              // rule breaks allowed on a passing route
  passFeels: RouteFeel[]         // feels that count as a pass
  maxColourStep: number          // colours above the level's base colour
}

export type RouteFeel = "hard" | "ok" | "easy"

// One first-time slide. `step` keeps Federico's order for feature intros
// (2026-11-28): there's something new → its name → why → how to use it.
export type IntroStep = "new" | "name" | "why" | "how"

export interface ModuleSlide {
  step: IntroStep
  poster: string
  icon: string // an Ionicons name
  title: string
  text: string
  demo?: boolean // shows the module's demo video (components/techniqueDemo.ts)
}

export interface TechniqueModule {
  id: TechniqueModuleId
  name: string
  goal: string
  levels: ModuleLevel[]
  techniques: TechniqueCard[]
  intro: ModuleSlide[]
  howItWorks: string[]
  // The spray wall's running screen, after the level's cue.
  spraySteps: string[]
  // How to keep the rule, on the "with the rule" screen.
  ruleTip: string
  // What counts as a rule break, on the two-tap log.
  breakHint: string
  reflection: { question: string; chips: ReflectionChip[]; maxPicks: number }
  startCheck: string
  retest: string
  sprayMinutes: number
  routesPerSession: number
  // The whole module block, start to reveal (the plan's warm-up slot).
  sessionMinutes: number
  passRule: PassRule
}

// Highest value of the "rule breaks" tap: 3 means "3 or more".
export const MAX_BREAKS_TAP = 3

export const FOOTWORK: TechniqueModule = {
  id: "footwork",
  name: "Footwork",
  goal: "Use your feet to climb with less effort.",
  levels: [
    {
      number: 1,
      name: "Free foot",
      rule: "Every time you move a hand, one foot presses flat on the bare wall, not on a hold. You pick which foot. Between hand moves, place your feet however you like.",
      cue: "Hand moves → one foot on the bare wall",
      expected: ["smear"],
    },
    {
      number: 2,
      name: "Opposite foot",
      rule: "Every time you move a hand, the foot on the other side presses flat on the bare wall. Left hand moves, right foot on the wall. Right hand moves, left foot. Between hand moves, place your feet however you like.",
      cue: "Left hand → right foot on the wall",
      expected: ["smear", "leg_tension"],
    },
    {
      number: 3,
      name: "Same foot",
      rule: "Every time you move a hand, the foot on the same side presses flat on the bare wall. Left hand moves, left foot on the wall. Right hand moves, right foot. Between hand moves, place your feet however you like.",
      cue: "Left hand → left foot on the wall",
      expected: ["flag", "pogo"],
    },
  ],
  techniques: [
    {
      id: "smear",
      name: "Smearing",
      note: "Pressing the sole flat on the wall where there's no hold. Heel low, weight over the toes, push into the wall rather than down.",
    },
    {
      id: "flag",
      name: "Flagging",
      note: "Putting the free leg out to the side or behind you to balance instead of on a hold. It stops you swinging open when both contact points are on one side.",
    },
    {
      id: "leg_tension",
      name: "Leg tension",
      note: "Pushing with the leg to keep your hips close to the wall, so your arms do less of the work.",
    },
    {
      id: "pogo",
      name: "Pogo",
      note: "Swinging the free leg to build momentum, then driving off the standing foot to reach the next hold.",
    },
  ],
  intro: [
    {
      step: "new", poster: "New", icon: "sparkles",
      title: "New in your plan",
      text: "Once a week, your warm-up is a footwork course. It runs through the six weeks of your plan, at your own pace.",
    },
    {
      step: "name", poster: "Footwork", icon: "footsteps",
      title: "The footwork module",
      text: "One rule, three levels: every time a hand moves, one foot presses flat on the bare wall. Show you can do a level and the next one unlocks.",
    },
    {
      step: "why", poster: "Why", icon: "battery-charging",
      title: "Climb with less effort",
      text: "New climbers pull with their arms and tire fast. The rule makes your legs hold your balance, so every move costs less energy.",
    },
    {
      step: "how", poster: "How", icon: "play", demo: true,
      title: "Watch the rule",
      text: "Each time a hand goes to a new hold, one foot is pressed flat on the wall, not on a hold.",
    },
    {
      step: "how", poster: "How", icon: "list",
      title: "Each session, 20 min",
      text: "10 min on the spray wall to explore. Then 2 routes: once the normal way, once with the rule. Two taps after each route and one question at the end. The app takes you through every step.",
    },
  ],
  howItWorks: [
    "Spray wall, 10 min: climb low on any holds, with the rule.",
    "Then 2 routes: climb each one the normal way, then again with the rule.",
    "After each route, tap how many times you broke the rule and how it felt.",
    "One question at the end shows you what your legs were doing.",
  ],
  spraySteps: [
    "Stay low, so you can step off any time.",
    "Find two ways to do your hardest move.",
    "No spray wall? Any easy wall with lots of holds works.",
  ],
  ruleTip: "Go slow: press the foot on the wall first, then move the hand.",
  breakHint: "A break: a hand moved without the right foot flat on the bare wall.",
  reflection: {
    question: "What did your free leg do most?",
    maxPicks: 2,
    chips: [
      { id: "wall", label: "Pressed on the bare wall", technique: "smear" },
      { id: "side", label: "Went out to the side for balance", technique: "flag" },
      { id: "push", label: "Pushed hard to keep me close", technique: "leg_tension" },
      { id: "swing", label: "Swung to give me a push", technique: "pogo" },
      { id: "unsure", label: "Not sure", technique: null },
    ],
  },
  startCheck: "Today the app keeps how your routes go, so you can compare in your plan's last week. Just climb as well as you can.",
  retest: "Same colour as your first session. Climb a route once normally, then again with your level's rule, and compare with your start.",
  sprayMinutes: 10,
  routesPerSession: 2,
  sessionMinutes: 20,
  passRule: { routesInARow: 2, maxBreaks: 1, passFeels: ["ok", "easy"], maxColourStep: 1 },
}

export const TECHNIQUE_MODULES: Record<TechniqueModuleId, TechniqueModule> = {
  footwork: FOOTWORK,
}

export const TECHNIQUE_MODULE_IDS = Object.keys(TECHNIQUE_MODULES) as TechniqueModuleId[]

export function isTechniqueModuleId(v: unknown): v is TechniqueModuleId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(TECHNIQUE_MODULES, v)
}

// null for anything unknown (an old or mistyped id on a plan).
export function getTechniqueModule(id: string | null | undefined): TechniqueModule | null {
  return isTechniqueModuleId(id) ? TECHNIQUE_MODULES[id] : null
}

export function moduleLevel(module: TechniqueModule, level: number): ModuleLevel {
  const i = Math.max(1, Math.min(module.levels.length, Math.round(level))) - 1
  return module.levels[i]
}

// Until the module screen exists (PR 4 of docs/technique-modules.md), the
// block runs as a free session: the goal and the Level 1 rule, the session's
// minutes, and the chip question as the notes prompt.
export function moduleStandIn(module: TechniqueModule, blockName?: string) {
  const level = module.levels[0]
  return {
    type: "free_session" as const,
    blockName: blockName || moduleBlockName(module),
    description: `${module.goal}\n\nLevel ${level.number} · ${level.name}: ${level.rule}`,
    timeLimit: module.sessionMinutes,
    notePrompt: module.reflection.question,
  }
}

// The block's name in workouts and summaries: "Footwork module".
export function moduleBlockName(module: TechniqueModule): string {
  return `${module.name} module`
}

export function techniqueCard(module: TechniqueModule, id: TechniqueId): TechniqueCard | null {
  return module.techniques.find((t) => t.id === id) ?? null
}
