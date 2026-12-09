// The S&C block's running flow (docs/sc-block-ux.md, Phase 8): how far
// through the block the athlete is, what the "Next · …" line says, the
// "Logged · …" note after Done, the timed-hold sequence and the rest's
// −15 / +15 s. Pure, so it's tested in Node
// (scripts/progression-tests/scFlow.test.ts).

/**
 * The workout's progress bar (0–1). A block that reports how far through it
 * the athlete is (`inBlock`, 0–1) fills its share as it goes; any other
 * block counts as done while it's on screen, as before.
 */
export function workoutProgress(blockIndex: number, totalBlocks: number, inBlock: number | null): number {
  const n = Math.max(1, totalBlocks)
  if (inBlock == null) return Math.min(1, (blockIndex + 1) / n)
  return Math.min(1, (blockIndex + Math.min(1, Math.max(0, inBlock))) / n)
}

/** Share of an S&C block's sets done: every exercise in every round is one set. */
export function scBlockFraction(setsDone: number, rounds: number, exercises: number): number {
  const total = Math.max(1, rounds * exercises)
  return Math.min(1, Math.max(0, setsDone / total))
}

// 90 → "1:30", 60 → "1:00", 45 → "0:45" (the rest as the dial shows it).
export function clockLabel(secs: number): string {
  const s = Math.max(0, Math.round(secs))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/**
 * What comes after the exercise on screen, for the bar's "Next · …" line:
 * the next exercise, the rest before the next round, or the review.
 */
export function nextAfter(opts: {
  exerciseIndex: number; exercises: number; round: number; rounds: number; restSecs: number; nextName?: string
}): string {
  const { exerciseIndex, exercises, round, rounds, restSecs, nextName } = opts
  if (exerciseIndex < exercises - 1) return nextName ?? "next exercise"
  if (round < rounds - 1) {
    const next = `round ${round + 2} of ${rounds}`
    return restSecs > 0 ? `rest ${clockLabel(restSecs)} · ${next}` : next
  }
  return "review"
}

export interface LoggedAmounts {
  timed: boolean
  /** One-sided exercises: `left` only. */
  left?: number | null
  right?: number | null
}

/** The "Logged · …" note after Done: "10 reps", "10 each side", "9 left · 10 right", "30 s", "30 s · 24 s". */
export function loggedText({ timed, left, right }: LoggedAmounts): string {
  const unit = (n: number) => (timed ? `${n} s` : `${n}`)
  if (left == null) return "Logged"
  if (right == null) return `Logged · ${timed ? `${left} s` : `${left} reps`}`
  if (left === right) return `Logged · ${unit(left)} each side`
  return `Logged · ${unit(left)} left · ${unit(right)} right`
}

export type Side = "left" | "right"

export type HoldStepKind = "prepare" | "hold" | "switch"

export interface HoldStep {
  kind: HoldStepKind
  side: Side
  secs: number
}

/** Get ready before the first hold, and before the second side. */
export const HOLD_PREP_SECS = 5
export const SWITCH_SECS = 10

/**
 * A timed hold, start to end, once the athlete taps Start: get ready, hold
 * the left (or only) side, and on both-sides exercises switch and hold the
 * right side. Every step runs into the next by itself.
 */
export function holdSteps(target: number, sides: boolean): HoldStep[] {
  const secs = Math.max(1, Math.round(target) || 30)
  const steps: HoldStep[] = [
    { kind: "prepare", side: "left", secs: HOLD_PREP_SECS },
    { kind: "hold", side: "left", secs },
  ]
  if (sides) steps.push({ kind: "switch", side: "right", secs: SWITCH_SECS }, { kind: "hold", side: "right", secs })
  return steps
}

/**
 * The rest's end after a −15 / +15 s tap (ms on the rest's clock). Never
 * below 1 s from now, so −15 s near the end doesn't skip the round's start
 * cue; `total` grows with it so the dial's fill stays honest.
 */
export function adjustRest(endsAt: number, now: number, total: number, deltaSecs: number): { endsAt: number; total: number } {
  const next = Math.max(now + 1000, endsAt + deltaSecs * 1000)
  const added = Math.round((next - endsAt) / 1000)
  return { endsAt: next, total: Math.max(1, total + added) }
}
