import type { TechniqueDrill } from "@/utils/planTraits"

// The plan's built-in free-session blocks (plan redesign, Federico
// 2026-12-10): the Technique drills — one per plan, 15 minutes as the
// warm-up, just instructions — and Mental's Fall practice — 15 minutes
// right after the warm-up, which the athlete can skip ("Not today"). The
// text lives here; a library block with the same name (type free_session)
// overrides it, so the coach can reword it in Templates without a release,
// like Route exploration. Each block carries its key (planBlock) so the
// rotation can tell them apart whatever their text. Pure.

export type DrillKey = "foot_swaps" | "feet_use" | "dynos_a" | "dynos_b"
export type PlanBlockKey = DrillKey | "fall_practice"

export const PLAN_BLOCK_MINUTES = 15

export interface PlanBlockText {
  name: string
  adaptation: "technique" | "fear_management"
  description: string
  notePrompt?: string
  noteExample?: string
}

const lines = (...l: string[]) => l.join("\n")

// Draft app text from the plan doc (bold = highlighted on the athlete's
// screen, see utils/blockNotes.ts).
export const PLAN_BLOCK_TEXT: Record<PlanBlockKey, PlanBlockText> = {
  foot_swaps: {
    name: "Foot swaps",
    adaptation: "technique",
    description: lines(
      "**2–3 traverses** on the slab.",
      "On each traverse, pick one foothold and **swap feet on it without using your hands**.",
      "Too hard? Do the swap **holding on with your hands**.",
      "The goal is practising the foot swap.",
    ),
  },
  feet_use: {
    name: "Feet use",
    adaptation: "technique",
    description: lines(
      "Pick an **orange route**, or another one below your flash level.",
      "**Go 1:** climb it normally.",
      "**Go 2:** climb it with **opposite foot**: every time a hand moves, the foot on the other side presses flat on the bare wall.",
      "Stay on that rule until you get it. Got it easily? Move on to **same foot**: the foot on the same side as the hand that moves.",
      "Too easy? Do it on a route **one colour up**.",
    ),
  },
  dynos_a: {
    name: "Dynos · Max reach",
    adaptation: "technique",
    description: lines(
      "Warm up: **10 easy moves** on the spray wall.",
      "Start from a **jug** and reach for the **farthest hold you can**. One side, then the other.",
      "Then start from **smaller and smaller holds**. How far can you still get?",
    ),
  },
  dynos_b: {
    name: "Dynos · One hand, straight arm",
    adaptation: "technique",
    description: lines(
      "Warm up: **10 easy moves** on the spray wall.",
      "**One-hand lances:** climb as if you had only one hand, moving jug to jug. Jugs close together, **3–4 moves**. Learn to drive with the hip.",
      "**Straight arm:** **3–4 moves** without bending the arm. Moves go **diagonal or sideways**, never straight up.",
    ),
  },
  fall_practice: {
    name: "Fall practice",
    adaptation: "fear_management",
    description: lines(
      "Pick a move you haven't done because **the fall scares you**.",
      "Set a goal that **doesn't overwhelm you**. It doesn't have to be the move: jump off from the start holds, jump off from lower down, or do the move and let go.",
      "The point is **getting used to falling from that height**. Too much? Start lower.",
      "**Learn to fall well:** a good fall protects your knees.",
      "Not ready today? Tap **Not today**.",
    ),
    notePrompt: "What was your goal, and how did it go?",
    noteExample: "e.g. Let go from halfway up, 3 times",
  },
}

const DRILL_KEYS: DrillKey[] = ["foot_swaps", "feet_use", "dynos_a", "dynos_b"]
const PLAN_BLOCK_KEYS: PlanBlockKey[] = [...DRILL_KEYS, "fall_practice"]

export function planBlockKeyOf(b: unknown): PlanBlockKey | null {
  const key = (b as { planBlock?: unknown } | null | undefined)?.planBlock
  return PLAN_BLOCK_KEYS.includes(key as PlanBlockKey) ? (key as PlanBlockKey) : null
}

export function isDrillBlock(b: unknown): boolean {
  const key = planBlockKeyOf(b)
  return !!key && key !== "fall_practice"
}

export function isFallPracticeBlock(b: unknown): boolean {
  return planBlockKeyOf(b) === "fall_practice"
}

function parseBlocks(blocksJson: string | undefined): any[] {
  if (!blocksJson) return []
  try {
    const parsed = JSON.parse(blocksJson)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

// The drill a built workout ran, if any.
export function builtDrill(blocksJson: string | undefined): DrillKey | null {
  for (const b of parseBlocks(blocksJson)) {
    const key = planBlockKeyOf(b)
    if (key && key !== "fall_practice") return key
  }
  return null
}

// The drill a workout gets. Dynos alternate day A and day B from one
// technique workout to the next (Federico 2026-12-10): the other one than
// the newest earlier workout with Dynos, else day A. `earlier`: the blocks
// of the plan's earlier built workouts, newest first.
export function drillKeyFor(technique: TechniqueDrill, earlier: (string | undefined)[]): DrillKey {
  if (technique !== "dynos") return technique
  for (const blocks of earlier) {
    const d = builtDrill(blocks)
    if (d === "dynos_a") return "dynos_b"
    if (d === "dynos_b") return "dynos_a"
  }
  return "dynos_a"
}
