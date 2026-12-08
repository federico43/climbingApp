// One technique module session, inside its workout block
// (components/TechniqueModuleBlock.tsx, docs/technique-modules.md): what each
// step logs on the workout's attempts, where a reopened block picks up, and
// the words on its screens that depend on the athlete's progress. Pure, no
// React Native, so the Node tests can read it.
//
// The session: first-time intro (once per phone) → block intro → spray wall
// (timed, explore) → for each route: climb it normally → again with the rule
// → two taps (rule breaks, feel) → one question → what they found.

import { colourIndex, colourLabel } from "@/utils/boulderColours"
import {
  MAX_BREAKS_TAP, moduleLevel, type ModuleLevel, type RouteFeel, type TechniqueId, type TechniqueModule,
} from "@/utils/techniqueModules"
import type { CheckResult, ModuleProgress, ModuleSessionKind, RouteLog, SessionOutcome } from "@/utils/techniqueProgress"

// ─── What the block logs ──────────────────────────────────────────────────────
// Each is one attempt's `technique` field. The route logs are the evidence;
// the result is saved when the routes are done and the progress is updated
// (so a reopened block never counts them twice); the answer is the question.

export interface ModuleRouteData {
  kind: "route"
  route: number // 1-based, in the order climbed
  session: ModuleSessionKind
  level: number // the level rule the session used
  colour: string
  breaks: number // 0…MAX_BREAKS_TAP (3 = "3 or more")
  feel: RouteFeel
}

export interface ModuleResultData {
  kind: "result"
  session: ModuleSessionKind
  level: number
  colour: string
  outcome: SessionOutcome
  streak: number             // outcome "streak": passing routes in a row now
  nextLevel: number | null   // outcome "level_up" / "waiting"
  nextColour: string | null  // outcome "colour_up"
}

export interface ModuleAnswerData {
  kind: "answer"
  chips: string[]
  cards: TechniqueId[] // the cards the answer points to
  fresh: TechniqueId[] // the ones found for the first time
}

export type ModuleAttemptData = ModuleRouteData | ModuleResultData | ModuleAnswerData

export interface ModuleSessionLog {
  routes: ModuleRouteData[]
  result: ModuleResultData | null
  answer: ModuleAnswerData | null
}

const FEELS: RouteFeel[] = ["hard", "ok", "easy"]
const KINDS: ModuleSessionKind[] = ["start_check", "level", "retest"]
const OUTCOMES: SessionOutcome[] = ["level_up", "colour_up", "mastered", "streak", "not_yet", "waiting", "done_before"]

const num = (v: unknown, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : dflt)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])

// The block's attempts (as saved, so anything) → its session. Junk is skipped.
export function moduleSessionLog(attempts: { technique?: unknown }[]): ModuleSessionLog {
  const log: ModuleSessionLog = { routes: [], result: null, answer: null }
  for (const a of attempts) {
    const t: any = a?.technique
    if (!t || typeof t !== "object") continue
    if (t.kind === "route" && FEELS.includes(t.feel)) {
      log.routes.push({
        kind: "route", route: num(t.route, log.routes.length + 1),
        session: KINDS.includes(t.session) ? t.session : "level", level: num(t.level, 1),
        colour: typeof t.colour === "string" ? t.colour : "orange",
        breaks: Math.max(0, Math.min(MAX_BREAKS_TAP, num(t.breaks, 0))), feel: t.feel,
      })
    } else if (t.kind === "result" && OUTCOMES.includes(t.outcome)) {
      log.result = {
        kind: "result", session: KINDS.includes(t.session) ? t.session : "level", level: num(t.level, 1),
        colour: typeof t.colour === "string" ? t.colour : "orange", outcome: t.outcome, streak: num(t.streak, 0),
        nextLevel: typeof t.nextLevel === "number" ? t.nextLevel : null,
        nextColour: typeof t.nextColour === "string" ? t.nextColour : null,
      }
    } else if (t.kind === "answer") {
      log.answer = { kind: "answer", chips: strings(t.chips), cards: strings(t.cards) as TechniqueId[], fresh: strings(t.fresh) as TechniqueId[] }
    }
  }
  return log
}

export const routeLogs = (log: ModuleSessionLog): RouteLog[] => log.routes.map((r) => ({ breaks: r.breaks, feel: r.feel }))

// Where a reopened block picks up. "question" with `apply`: the routes are
// all logged but the progress wasn't updated yet — do that first.
export type ResumeStep =
  | { at: "intro" }
  | { at: "normal"; route: number }
  | { at: "question"; apply: boolean }
  | { at: "reveal" }

export function resumeStep(log: ModuleSessionLog, routesPerSession: number): ResumeStep {
  if (log.answer) return { at: "reveal" }
  if (log.result) return { at: "question", apply: false }
  if (log.routes.length >= routesPerSession) return { at: "question", apply: true }
  if (log.routes.length > 0) return { at: "normal", route: log.routes.length + 1 }
  return { at: "intro" }
}

// The block's steps, in order (components/TechniqueModuleBlock.tsx).
export type SessionStepAt = "intro" | "spray" | "normal" | "rule" | "log" | "question" | "reveal"

// How far through the block a step is (0–1), for the line under the workout
// header's buttons. null on the block intro (not started yet) and on the
// spray wall, whose timer pill fills the line; the routes' steps take it from
// half way, the question and what they found end it.
export function stepProgress(at: SessionStepAt, route: number, routesPerSession: number): number | null {
  if (at === "intro" || at === "spray") return null
  if (at === "question") return 0.9
  if (at === "reveal") return 1
  const routes = Math.max(1, routesPerSession)
  const n = Math.min(Math.max(1, route), routes)
  const within = at === "normal" ? 0 : at === "rule" ? 1 / 3 : 2 / 3
  return 0.5 + 0.4 * ((n - 1 + within) / routes)
}

// ─── The question ─────────────────────────────────────────────────────────────

// A tap on a chip: on/off, at most the question's maxPicks (a new pick past
// it replaces the oldest). "Not sure" (no technique) goes alone.
export function pickChip(module: TechniqueModule, picked: string[], id: string): string[] {
  const chip = module.reflection.chips.find((c) => c.id === id)
  if (!chip) return picked
  if (picked.includes(id)) return picked.filter((p) => p !== id)
  if (!chip.technique) return [id]
  const keep = picked.filter((p) => module.reflection.chips.find((c) => c.id === p)?.technique)
  return [...keep, id].slice(-module.reflection.maxPicks)
}

// ─── Words ────────────────────────────────────────────────────────────────────

export const BREAK_OPTIONS = Array.from({ length: MAX_BREAKS_TAP + 1 }, (_, n) => ({ breaks: n, label: n === MAX_BREAKS_TAP ? `${n}+` : String(n) }))
export const FEEL_OPTIONS: { feel: RouteFeel; label: string }[] = [
  { feel: "hard", label: "Hard" }, { feel: "ok", label: "OK" }, { feel: "easy", label: "Easy" },
]

export function breaksLabel(n: number): string {
  if (n >= MAX_BREAKS_TAP) return `${MAX_BREAKS_TAP}+ breaks`
  return n === 1 ? "1 break" : `${n} breaks`
}

export const feelLabel = (f: RouteFeel) => FEEL_OPTIONS.find((o) => o.feel === f)?.label ?? f
// In a sentence: "hard", "OK", "easy".
const feelWord = (f: RouteFeel) => (f === "ok" ? "OK" : f)

// "an orange route", "a blue route"
export function colourRoute(colour: string): string {
  const label = colourLabel(colour).toLowerCase()
  return `${/^[aeiou]/.test(label) ? "an" : "a"} ${label} route`
}

// "Level 2 · Opposite foot"
export function levelTitle(level: ModuleLevel): string {
  return `Level ${level.number} · ${level.name}`
}

const or = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} or ${parts.at(-1)}`)

// What the pass rule counts: with 1 route a session, a passing route in a
// row is a passing session in a row.
function passUnit(module: TechniqueModule, n: number): string {
  const unit = module.routesPerSession === 1 ? "session" : "route"
  return n === 1 ? unit : `${unit}s`
}

// "2 sessions in a row with 0–1 breaks that felt OK or easy"
export function passRuleText(module: TechniqueModule): string {
  const r = module.passRule
  const breaks = r.maxBreaks === 0 ? "no breaks" : `0–${r.maxBreaks} breaks`
  return `${r.routesInARow} ${passUnit(module, r.routesInARow)} in a row with ${breaks} that felt ${or(r.passFeels.map(feelWord))}`
}

// The block intro's line on what unlocks next. A level up waits for the
// coach, who watches the video (Federico 2026-12-07).
export function passLine(module: TechniqueModule, p: ModuleProgress): string {
  const total = module.levels.length
  if (p.mastered) return `All ${total} levels done. Today is for practice.`
  if (p.pending) return `Level ${p.pending.level} is waiting for your coach: they watch your video and move you up.`
  const need = module.passRule.routesInARow
  const sofar = p.streak > 0 ? ` You have ${p.streak} of ${need}.` : ""
  if (p.level >= total) return `To finish the module: ${passRuleText(module)}.${sofar}`
  return `To move up to Level ${p.level + 1}: ${passRuleText(module)}. Then your coach checks your video.${sofar}`
}

// "1 break · OK · passed"
export function routeLine(module: TechniqueModule, r: RouteLog): string {
  const passed = r.breaks <= module.passRule.maxBreaks && module.passRule.passFeels.includes(r.feel)
  return `${breaksLabel(r.breaks)} · ${feelLabel(r.feel)} · ${passed ? "passed" : "not yet"}`
}

// The running spray wall screen's steps (BlockNotes compact): the level's cue,
// then the module's spray steps.
export function sprayNotes(module: TechniqueModule, level: number): string {
  return [`Rule: *${moduleLevel(module, level).cue}*`, ...module.spraySteps].join("\n")
}

// The last screen's result card.
export function outcomeText(module: TechniqueModule, r: Pick<ModuleResultData, "outcome" | "streak" | "nextLevel" | "nextColour" | "level">): { title: string; text: string } {
  const total = module.levels.length
  const need = module.passRule.routesInARow
  switch (r.outcome) {
    case "level_up": {
      const next = moduleLevel(module, r.nextLevel ?? r.level + 1)
      return {
        title: `Ready for Level ${next.number}`,
        text: `You passed ${need} ${passUnit(module, need)} in a row. Your coach watches your video and moves you up to ${levelTitle(next)}. Until then, keep practising this level.`,
      }
    }
    case "colour_up":
      return {
        title: "Too easy",
        text: `No breaks and it felt easy. Next time climb ${r.nextColour ? `${colourLabel(r.nextColour).toLowerCase()} routes` : "one colour up"}, same level.`,
      }
    case "mastered":
      return { title: "Module done", text: `You passed all ${total} levels. Keep the rule in your warm-ups.` }
    case "streak": {
      const left = Math.max(1, need - r.streak)
      const more = left === 1 && module.routesPerSession === 1
        ? "Pass your next session too"
        : `Pass ${left} more ${passUnit(module, left)} in a row`
      const text = r.level < total
        ? `${more}, then your coach checks your video for Level ${r.level + 1}.`
        : `${more} to finish the module.`
      return { title: `${r.streak} of ${need} passed`, text }
    }
    case "waiting":
      return { title: `Level ${r.nextLevel ?? r.level + 1} is waiting`, text: "Your coach is checking your video. Until then, keep practising this level." }
    case "done_before":
      return { title: "Practice", text: `All ${total} levels are done. Nice work keeping the rule.` }
    case "not_yet":
    default:
      return { title: "Not yet", text: "That's normal at the start. Stay on this level and go slower: foot on the wall first, then the hand." }
  }
}

// Start check / retest: the extra lines on the last screen. The retest
// compares with the start check.
export function checkLines(module: TechniqueModule, kind: ModuleSessionKind, start: CheckResult | null, today: RouteLog[]): string[] {
  if (kind === "start_check") return ["Saved as your starting point. In your plan's last week you do it again and compare."]
  if (kind !== "retest") return []
  const list = (routes: RouteLog[]) => routes.map((r) => `${breaksLabel(r.breaks)}, ${feelWord(r.feel)}`).join(" · ") || "no routes"
  const lines: string[] = []
  if (start) lines.push(`First session (Level ${start.level}): ${list(start.routes)}`)
  lines.push(`Today: ${list(today)}`)
  return lines
}

// ─── Session history ──────────────────────────────────────────────────────────

const KIND_LABEL: Record<ModuleSessionKind, string> = { start_check: "Start check", level: "Session", retest: "Retest" }

function resultLabel(module: TechniqueModule, r: ModuleResultData): string {
  switch (r.outcome) {
    case "level_up": return `Level ${r.nextLevel ?? r.level + 1} ready for the coach`
    case "colour_up": return `Too easy: ${r.nextColour ? colourLabel(r.nextColour) : "one colour up"} next`
    case "mastered": return "Module done"
    case "streak": return `${r.streak} of ${module.passRule.routesInARow} passed in a row`
    case "waiting": return `Level ${r.nextLevel ?? r.level + 1} waiting for the coach`
    case "done_before": return "Practice (module done)"
    default: return "Not passed yet"
  }
}

// The block in session history (coach and athlete): what was climbed, the
// answer and what it led to. null when nothing was logged. Each route keeps
// the video id of its clip (filmed with the rule, for the coach to watch).
export interface ModuleSummaryRoute { text: string; clip: string | null }

export function moduleSessionSummary(module: TechniqueModule, attempts: { technique?: unknown; videoId?: unknown }[]): {
  head: string; routes: ModuleSummaryRoute[]; answer: string | null; result: string | null
} | null {
  const log = moduleSessionLog(attempts)
  const clips = new Map<number, string>()
  for (const a of attempts) {
    const t = a?.technique as { kind?: unknown; route?: unknown } | undefined
    if (t?.kind === "route" && typeof t.route === "number" && typeof a.videoId === "string" && a.videoId) clips.set(Math.round(t.route), a.videoId)
  }
  const first = log.routes[0] ?? log.result
  if (!first && !log.answer) return null
  const parts = first
    ? [KIND_LABEL[first.session], levelTitle(moduleLevel(module, first.level)), colourIndex(first.colour) >= 0 ? colourLabel(first.colour) : null]
    : [module.name]
  const labels = log.answer?.chips.map((id) => module.reflection.chips.find((c) => c.id === id)?.label).filter(Boolean) ?? []
  return {
    head: parts.filter(Boolean).join(" · "),
    routes: log.routes.map((r) => {
      const clip = clips.get(r.route) ?? null
      return { text: `Route ${r.route} · ${routeLine(module, r)}${clip ? " · filmed" : ""}`, clip }
    }),
    answer: log.answer ? `${module.reflection.question} ${labels.join(", ") || "—"}` : null,
    result: log.result ? resultLabel(module, log.result) : null,
  }
}
