// The rest's cards (components/sc/ScRestDeck.tsx, Federico's canvas
// "RestDeck", 2026-12-08): nothing is logged during the set; Done keeps the
// target's middle (or what the hold measured), and the card after the
// round fixes the number and adds an optional effort.

import type { Effort } from "@/utils/scProgression"

/** The numbers of a set that the rest's card can change. */
export interface DeckLog {
  repsCompleted?: string
  repsLeft?: string
  repsRight?: string
  seriesDone?: number
  effort?: Effort
  rpe?: string
  rpeLeft?: string
  rpeRight?: string
}

const num = (v?: string) => {
  const n = parseFloat(v ?? "")
  return Number.isFinite(n) ? n : 0
}

const split = (l: DeckLog) => l.repsLeft != null || l.repsRight != null

/** What Done keeps for a set of reps: the middle of the range ("8–12" → 10). */
export function middleOf(low: number, high: number): number {
  return Math.round((low + high) / 2)
}

/** The number on a set's wheel: its series, reps or seconds (each side: the weaker one). */
export function deckValue(l: DeckLog): number {
  if (l.seriesDone != null) return l.seriesDone
  if (split(l)) return Math.min(num(l.repsLeft), num(l.repsRight))
  return num(l.repsCompleted)
}

/** The wheel's last number: room over the range and over what was done. */
export function wheelTop(high: number, value: number): number {
  return Math.round(Math.max(high * 2, high + 10, value + 5))
}

/**
 * A card's change: the number (both sides get it; untouched, a hold keeps
 * what it measured per side) and the effort with its RPE.
 */
export function withDeckEdit<T extends DeckLog>(l: T, patch: { value?: number; effort?: Effort | null }, rpeOf: (e: Effort) => number): T {
  const next = { ...l }
  if (patch.value != null) {
    if (l.seriesDone != null) next.seriesDone = patch.value
    else if (split(l)) { next.repsLeft = String(patch.value); next.repsRight = String(patch.value) }
    else next.repsCompleted = String(patch.value)
  }
  if (patch.effort !== undefined) {
    const rpe = patch.effort ? String(rpeOf(patch.effort)) : undefined
    next.effort = patch.effort ?? undefined
    if (split(l)) { next.rpeLeft = rpe; next.rpeRight = rpe } else next.rpe = rpe
  }
  return next
}

/**
 * A set of reps done again (Back): the numbers its card already had stay,
 * when it's logged the same way (one number, or each side).
 */
export function keepCardNumbers<T extends DeckLog>(before: T | undefined, next: T): T {
  if (!before || split(before) !== split(next)) return next
  return {
    ...next,
    repsCompleted: before.repsCompleted ?? next.repsCompleted,
    repsLeft: before.repsLeft ?? next.repsLeft,
    repsRight: before.repsRight ?? next.repsRight,
    effort: before.effort,
    rpe: before.rpe,
    rpeLeft: before.rpeLeft,
    rpeRight: before.rpeRight,
  }
}
