// The number under the timer (restyle canvas: jump rope "Series 4 of 10",
// intervals "Round 2 of 4"; Federico 2026-12-12 22:12). Pure: tested in
// scripts/progression-tests/countLeft.test.ts.

export type CountPhase = "prepare" | "work" | "rest"

export interface CountModel {
  left: number
  words: [string, string]
  done: number
  now: number      // the one running (0-based), -1 when none
}

// `round`: the current (work) or just finished (rest) one, 0-based.
// `unit`: "series" (jump rope) or "rounds" (intervals).
export function countModel(phase: CountPhase, round: number, total: number, unit: "series" | "rounds"): CountModel {
  const n = Math.max(0, total)
  if (phase === "work") {
    return { left: Math.max(0, n - round - 1), words: ["more after", "this one"], done: round, now: round }
  }
  if (phase === "rest") {
    return { left: Math.max(0, n - round - 1), words: [unit, "to go"], done: Math.min(n, round + 1), now: -1 }
  }
  return { left: n, words: [unit, "to go"], done: 0, now: -1 }
}
