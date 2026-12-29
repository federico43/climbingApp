import { ADAPTATION_COLOR } from "@/utils/adaptations"
import { CONSTRAINT_WORDS } from "@/utils/blockNotes"
import { colourLabel } from "@/utils/boulderColours"
import { intervalsDescription, intervalsMinutes, type IntervalsKind } from "@/utils/progression/intervals"
import { normalizeProjectBlock } from "@/utils/progression/projectBouldering"
import {
  EXPLORATION_BREATHING_MIN, EXPLORATION_INTRO_NOTES, EXPLORATION_PART_MIN, EXPLORATION_WARMUP_MIN,
  explorationDescription, explorationNotes,
} from "@/utils/routeExploration"
import { ROUTE_TYPE_LABEL } from "@/utils/sequenceVariations"
import { sprayBlockSteps, spraySettings, sprayShowsAttempts, sprayShowsCoachNotes } from "@/utils/sprayBlocks"
import type { ColumnPart } from "@/utils/timeColumn"
import { clockText } from "@/utils/timerDial"

// Block intro screen (mock-ups 2026-11-25): the mono meta line above the
// Start bar ("4 MIN · 6 ROUNDS · NOSE IN · MOUTH OUT"). Pure.

// A coach note short enough to ride on the meta line instead of a notes
// card: one line, at most SHORT_NOTE_MAX characters. Split at commas,
// semicolons and full stops into the line's parts. null = too long (it goes
// in the notes card).
export const SHORT_NOTE_MAX = 48

export function shortNoteParts(text: string | null | undefined): string[] | null {
  const t = (text ?? "").trim()
  if (!t || t.length > SHORT_NOTE_MAX || /\n/.test(t)) return null
  const parts = t.split(/[,;.]\s*|\s+·\s+/).map((p) => p.trim()).filter(Boolean)
  return parts.length ? parts : null
}

// "4 min", "1h 30 min"; 0 / unset → null.
export function minutesLabel(min: number | null | undefined): string | null {
  const m = Math.round(min ?? 0)
  if (m <= 0) return null
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h}h ${m % 60} min` : `${h}h`
}

// The meta line: the facts first, then the short note (if any), "·"-joined.
export function introMeta(facts: (string | null | undefined | false)[], note?: string | null): string {
  const parts = facts.filter((f): f is string => !!f)
  const short = shortNoteParts(note)
  return [...parts, ...(short ?? [])].join(" · ")
}

// ─── What each block's first screen says ─────────────────────────────────────

// From the block alone. The athlete's screen and the phone beside the
// coach's "New block" form (components/blockForm/AthletePhone.tsx) both read
// these, so that phone always says what the athlete will see.

/** BlockIntro's texts (components/BlockIntro.tsx). */
export interface FirstScreen {
  title: string
  facts: (string | null)[]
  note?: string | null
  words?: string[]
  startLabel?: string
  startSub: string
  startIcon?: "play" | "arrow-forward"
}

interface AnyBlock {
  type?: string
  blockName?: string
  description?: string | null
  timeLimit?: number
}

const line = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ")

export function freeSessionScreen(b: AnyBlock): FirstScreen {
  const minutes = minutesLabel(b.timeLimit)
  return { title: b.blockName || "Free session", facts: [minutes], note: b.description, startSub: line("Free session", minutes) }
}

/** The free session while it runs (components/ActiveScreen.tsx). `dial`: with no limit, a dial counts up. */
export function freeSessionRunning(b: AnyBlock & { recordVideo?: boolean; notePrompt?: string }): { title: string; meta: string | null; notes?: string | null; dial: string | null; next: string } {
  const limit = (b.timeLimit ?? 0) * 60
  return {
    title: b.blockName || "Free session",
    meta: limit > 0 ? `${clockText(limit)} total` : null,
    notes: b.description,
    dial: limit > 0 ? null : b.recordVideo ? "So far" : "Session · so far",
    next: b.notePrompt || "notes",
  }
}

export const PROJECT_HOW = "Tap the big button every time you come off (or top out). Rest starts on its own — use it to note what happened."

export function projectScreen(b: AnyBlock): FirstScreen {
  const { grade, timeLimit, restTime } = normalizeProjectBlock(b)
  const minutes = minutesLabel(timeLimit)
  return {
    title: b.blockName || "Project bouldering",
    facts: [minutes, `${clockText(restTime)} rest`, grade ? null : "You pick the grade"],
    note: b.description,
    startLabel: grade ? "Start" : "Next",
    startSub: grade ? line(colourLabel(grade), minutes) : "Pick the grade",
    startIcon: grade ? "play" : "arrow-forward",
  }
}

export function constraintScreen(b: AnyBlock): FirstScreen {
  const minutes = minutesLabel(b.timeLimit)
  return {
    title: b.blockName || "Constraint warmup", facts: [minutes], note: b.description, words: CONSTRAINT_WORDS,
    startSub: line("Constraint warm-up", minutes),
  }
}

export const LOGGER_HOW = "Log every boulder you try during this session: the wall, its grade and the go it went on (or not sent). Only tops score.\n\nHave fun!"

export function loggerScreen(b: AnyBlock): FirstScreen {
  return {
    title: b.blockName || "Boulder Logger",
    facts: [(b.timeLimit ?? 0) > 0 ? `${b.timeLimit} min timer` : null],
    note: b.description?.trim() || LOGGER_HOW,
    startSub: line("Boulder logger", minutesLabel(b.timeLimit)),
  }
}

/** "Power endurance - 4x4" → "4x4" big and "Power endurance" small (Federico 2026-12-12). */
export function splitFourByFourName(name: string): { hero: string; rest: string | null } {
  const m = name.match(/^(.*?)[\s·:–—-]*\b(4\s*[x×]\s*4)\b[\s·:–—-]*(.*)$/i)
  if (!m) return { hero: name, rest: null }
  const rest = [m[1], m[3]].map((x) => x.trim()).filter(Boolean).join(" · ")
  return { hero: m[2].replace(/\s+/g, ""), rest: rest || null }
}

export function fourByFourScreen(b: AnyBlock & { sets?: number; bouldersPerSet?: number; restTime?: number }): FirstScreen {
  const name = splitFourByFourName(b.blockName || "4×4")
  const rest = b.restTime ?? 240
  return {
    title: name.hero,
    facts: [name.rest ?? `${b.sets ?? 4} sets of ${b.bouldersPerSet ?? 4}`],
    note: b.description,
    startSub: `${rest >= 60 ? `${Math.round(rest / 60)} min` : `${rest} s`} rest between sets`,
  }
}

// "45s", "1:30".
export function shortClock(seconds: number): string {
  return seconds >= 60 ? clockText(seconds) : `${seconds}s`
}

/** `shape`: the rounds, the time on the wall and the rest, as three facts. */
export function intervalsScreen(b: AnyBlock & { kind?: IntervalsKind; series: number; workTime: number; restTime: number }): FirstScreen & { shape: { value: string; label: string }[] } {
  const minutes = `${intervalsMinutes(b)} min`
  return {
    title: b.blockName || "Intervals",
    facts: [`About ${minutes}`],
    note: [intervalsDescription(b), b.description].filter((x) => !!x?.trim()).join("\n"),
    startSub: `Intervals · about ${minutes}`,
    shape: [
      { value: String(b.series), label: b.series === 1 ? "Round" : "Rounds" },
      { value: shortClock(b.workTime), label: "On the wall" },
      { value: shortClock(b.restTime), label: "Rest" },
    ],
  }
}

interface ExplorationMinutes { warmupTime?: number; breathingTime?: number; projectTime?: number }

export function explorationMinutes(b: AnyBlock & ExplorationMinutes) {
  return {
    warmup: b.warmupTime || EXPLORATION_WARMUP_MIN,
    breathing: b.breathingTime || EXPLORATION_BREATHING_MIN,
    explore: b.timeLimit || EXPLORATION_PART_MIN,
    project: b.projectTime || EXPLORATION_PART_MIN,
  }
}

/** `colour`: the athlete's flash colour, for "{colour}" in the texts. */
export function explorationScreen(b: AnyBlock & ExplorationMinutes, colour: string): FirstScreen & { parts: ColumnPart[] } {
  const { warmup, breathing, explore, project } = explorationMinutes(b)
  const total = minutesLabel(warmup + breathing + explore + project)
  const color = ADAPTATION_COLOR.fear_management
  return {
    title: b.blockName || "Route exploration",
    facts: [total],
    note: explorationNotes(EXPLORATION_INTRO_NOTES, colour),
    parts: [
      { title: "Warm-up", detail: `Easy routes · ${warmup} min`, minutes: warmup, color },
      { title: "Breathe", detail: `${breathing} min`, minutes: breathing, color },
      { title: "Explore", detail: `New routes · ${explore} min`, minutes: explore, color },
      { title: "Project", detail: `${project} min`, minutes: project, color },
    ],
    startLabel: "Start warm-up",
    startSub: line("Route exploration", total),
  }
}

/** Before its part 1, where the coach's instructions are. */
export function exploreScreen(b: AnyBlock & ExplorationMinutes, colour: string): FirstScreen {
  const { explore } = explorationMinutes(b)
  return {
    title: "Explore",
    facts: ["Part 1", `${explore} min`, "Log every route"],
    note: explorationNotes(explorationDescription(b.description), colour),
    startLabel: "Start part 1",
    startSub: minutesLabel(explore) ?? "",
  }
}

/** The spray-wall blocks (components/SprayBlock.tsx). `steps`: what they do, always shown. */
export function sprayScreen(b: AnyBlock & { targetAttempts?: number; restTime?: number }, locked = false): FirstScreen & { steps: string[] } {
  const settings = spraySettings(b)
  const minutes = settings.mode === "time" ? settings.minutes : settings.timeCap
  const rest = settings.rest % 60 === 0 ? `${settings.rest / 60} min` : clockText(settings.rest)
  return {
    title: b.blockName || "Spray wall",
    facts: [
      `${(settings.routeType && ROUTE_TYPE_LABEL[settings.routeType]) || "Spray wall"} sequences`,
      sprayShowsAttempts(b, settings) ? `${settings.attempts} attempts` : null,
      minutes != null ? `${minutes} min` : null,
      `${rest} rest`,
    ],
    note: sprayShowsCoachNotes(b) ? b.description : null,
    startLabel: locked ? "Start" : "Choose sequence",
    startSub: line("Spray wall", minutes != null ? `${minutes} min` : null),
    startIcon: locked ? "play" : "arrow-forward",
    steps: sprayBlockSteps(b, settings).map((x) => `*${x.title}.* ${x.text}`),
  }
}
