import { noteSteps, type NoteChip } from "@/utils/blockNotes"
import { StepDeck, StepList } from "@/components/workout/Steps"
import React from "react"

// The coach's instructions on a block: one step per line or sentence, the
// key numbers (plus *starred* text and any `words`) heavy.
// `compact` is for running screens: every step at once, numbered, with any
// colour chips under their step. Otherwise the steps are cards to swipe.
export function BlockNotes({ text, title = "Coach notes", compact = false, words, chips }: {
  text: string | null | undefined
  title?: string
  compact?: boolean
  /** Extra words to highlight (e.g. CONSTRAINT_WORDS). */
  words?: string[]
  /** Running screens: colour chips under a step, by step index (0 = first). */
  chips?: Record<number, NoteChip[]>
}) {
  const steps = noteSteps(text)
  if (steps.length === 0) return null
  // The Home style (restyle canvas batch 2): a short numbered list while a
  // part runs, cards to swipe before it (the screens around it give the
  // side margin for the list; the deck runs edge to edge).
  if (compact) return <StepList steps={steps} words={words} chips={chips} style={{ paddingHorizontal: 0 }} />
  return <StepDeck steps={steps} words={words} eyebrow={(i, n) => (n > 1 ? `${title} · ${i + 1} of ${n}` : title)} style={{ marginHorizontal: -16 }} />
}
