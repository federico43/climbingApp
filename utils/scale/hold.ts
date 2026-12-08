// A hold on the portable scale (utils/scale/whc06.ts), reading by reading.
// The athlete pulls on the scale instead of lifting a weight; the app does
// the clock so their hands stay on the edge:
//
// - Target hold (warm-up sets, main sets): the clock starts by itself when
//   the pull reaches the target, and counts only while it stays near it.
//   Done at the target's seconds; letting go for a moment ends it early.
// - Either way a hold only starts after the scale has read low once (let go):
//   at the end of the left side the athlete is still pulling, and the right
//   side's hold mustn't start (and end on the switch) on that pull.
// - Max pull (the max test): the clock starts when the pull starts and runs
//   the test's seconds; the max is the average force over it (the first
//   second, the ramp up, left out) — what they could hold the whole time,
//   like the heaviest weight held 10 s. The peak is kept too.
//
// Pure: readings come in as (time ms, kg) — no timers, Bluetooth or UI.

export const HOLD = {
  startPct: 0.95,    // reaching this share of the target starts the clock
  keepPct: 0.85,     // …and it keeps counting down to this share
  letGoPct: 0.5,     // under this share…
  letGoMs: 1500,     // …this long after starting = let go (the hold ends)
  maxGapMs: 1000,    // a gap between readings counts at most this much
  maxStartKg: 5,     // max pull: the clock starts past this force
  maxRampMs: 1000,   // max pull: the first second isn't averaged
  staleMs: 3000,     // no reading this long = the scale is out of reach
} as const

export type HoldMode =
  | { kind: "target"; targetKg: number; secs: number }
  | { kind: "max"; secs: number }

export interface HoldState {
  phase: "waiting" | "holding" | "done"
  armed: boolean             // the scale read low since this hold began, so a pull can start it
  startedAt: number | null   // first reading of the hold
  heldMs: number             // time counted on the clock
  last: { t: number; kg: number } | null
  lowSince: number | null    // under the let-go force since (holding only)
  sum: number                // force readings counted in the average
  count: number
  peak: number
  endedEarly: boolean        // let go before the clock was done
}

export function newHold(): HoldState {
  return { phase: "waiting", armed: false, startedAt: null, heldMs: 0, last: null, lowSince: null, sum: 0, count: 0, peak: 0, endedEarly: false }
}

function letGoKg(mode: HoldMode): number {
  return mode.kind === "target" ? mode.targetKg * HOLD.letGoPct : HOLD.maxStartKg
}

// The hold after one reading.
export function holdStep(s: HoldState, mode: HoldMode, t: number, kg: number): HoldState {
  if (s.phase === "done") return s
  const goalMs = mode.secs * 1000
  if (s.phase === "waiting") {
    if (!s.armed) return { ...s, armed: kg < letGoKg(mode), last: { t, kg } }
    const startKg = mode.kind === "target" ? mode.targetKg * HOLD.startPct : HOLD.maxStartKg
    if (kg < startKg) return { ...s, last: { t, kg } }
    const counted = mode.kind === "target"
    return {
      ...s, phase: "holding", startedAt: t, last: { t, kg }, peak: kg,
      sum: counted ? kg : 0, count: counted ? 1 : 0,
    }
  }

  const n: HoldState = { ...s, peak: Math.max(s.peak, kg), last: { t, kg } }
  if (mode.kind === "target") {
    const keepKg = mode.targetKg * HOLD.keepPct
    // The time since the last reading counts when that reading was on target.
    if (s.last && s.last.kg >= keepKg) n.heldMs += Math.min(HOLD.maxGapMs, Math.max(0, t - s.last.t))
    if (kg >= keepKg) {
      n.sum += kg
      n.count += 1
    }
  } else {
    n.heldMs = t - (s.startedAt ?? t)
    if (n.heldMs >= HOLD.maxRampMs) {
      n.sum += kg
      n.count += 1
    }
  }

  if (n.heldMs >= goalMs) return { ...n, heldMs: goalMs, phase: "done", lowSince: null }
  if (kg < letGoKg(mode)) {
    n.lowSince = s.lowSince ?? t
    if (t - n.lowSince >= HOLD.letGoMs) return { ...n, phase: "done", endedEarly: true }
  } else {
    n.lowSince = null
  }
  return n
}

// Paused: the next reading starts the count afresh, so the pause isn't
// counted (target holds). A max pull starts over instead — it has to be one
// effort.
export function holdPaused(s: HoldState, mode: HoldMode): HoldState {
  if (s.phase === "done") return s
  if (mode.kind === "max") return { ...newHold(), armed: s.armed }
  return { ...s, last: null, lowSince: null }
}

// Ended by hand (the athlete taps Stop): what was held stays.
export function holdStopped(s: HoldState): HoldState {
  return s.phase === "done" ? s : { ...s, phase: "done", endedEarly: true }
}

// The clock to show at `now` (ms), between readings: it keeps running from
// the last reading while that one was on target, at most a gap's worth.
export function holdShownMs(s: HoldState, mode: HoldMode, now: number): number {
  if (s.phase !== "holding" || !s.last) return s.heldMs
  const goalMs = mode.secs * 1000
  if (mode.kind === "max") return Math.min(goalMs, Math.max(s.heldMs, now - (s.startedAt ?? now)))
  const running = s.last.kg >= mode.targetKg * HOLD.keepPct
  const extra = running ? Math.min(HOLD.maxGapMs, Math.max(0, now - s.last.t)) : 0
  return Math.min(goalMs, s.heldMs + extra)
}

// Whole seconds held (what gets logged).
export function holdSecs(s: HoldState): number {
  return Math.floor(s.heldMs / 1000 + 1e-6)
}

// Average force over the counted readings (kg), or null with none.
export function holdAverage(s: HoldState): number | null {
  return s.count > 0 ? s.sum / s.count : null
}

// Where the pull is against the target, for the gauge's words and colour.
export type PullZone = "low" | "close" | "on"
export function pullZone(kg: number, targetKg: number, holding: boolean): PullZone {
  if (kg >= targetKg * (holding ? HOLD.keepPct : HOLD.startPct)) return "on"
  if (kg >= targetKg * 0.7) return "close"
  return "low"
}

// A force rounded to the load step (0.5 kg by default), for the log.
export function roundForce(kg: number, step = 0.5): number {
  return Math.round(Math.round(kg / step) * step * 100) / 100
}

// One max-pull try for the summary.
export interface MaxTry {
  avg: number   // kg
  peak: number  // kg
}

// The best try: the highest average.
export function bestTry(tries: MaxTry[]): MaxTry | null {
  return tries.reduce<MaxTry | null>((best, t) => (!best || t.avg > best.avg ? t : best), null)
}
