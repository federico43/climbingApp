// Tests for joints and balance by reps only (utils/scRepsOnly.ts, coach
// 2026-12-09, OK 2026-12-10): no focus, one more rep than every set reached
// last time, up to 15, no weight or level change, a coach-only flag at 15.
// Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/scRepsOnly.test.ts

import assert from "node:assert/strict"
import { atRepsTop, hitRepsTarget, isRepsOnly, repsOnlyNext, repsOnlyNote, repsOnlyStart, REPS_ONLY_MAX } from "@/utils/scRepsOnly"
import { basisLine, planNextForFocus, type FocusEntry } from "@/utils/scNext"
import { planFromHistory } from "@/utils/scPrefill"
import { coachExerciseView } from "@/utils/scCoach"
import { exerciseDraftFromLibrary } from "@/utils/scPlanBuilder"
import { focusesFor } from "@/utils/scProgression"

const sets = (...reps: number[]) => reps.map((amount) => ({ amount }))

// Which exercises: joints and balance with no focus (not core, not mobility)
assert.equal(isRepsOnly({ movementType: "wrist" }), true)
assert.equal(isRepsOnly({ movementType: "balance" }), true)
assert.equal(isRepsOnly({ movementType: "ankle", focus: "max_force" }), false)   // built before the rule: old rules
assert.equal(isRepsOnly({ movementType: "core" }), false)
assert.equal(isRepsOnly({ movementType: "mobility" }), false)
assert.deepEqual(["wrist", "elbow", "shoulder", "ankle", "balance"].map(focusesFor), [[], [], [], [], []])

// The rule: what every set reached + 1, up to 15
assert.equal(repsOnlyNext(sets(3, 3, 3)), 4)
assert.equal(repsOnlyNext(sets(4, 4, 3)), 4)          // a set under → stays
assert.equal(repsOnlyNext(sets(6, 6, 7)), 7)
assert.equal(repsOnlyNext(sets(14, 15, 15)), 15)
assert.equal(repsOnlyNext(sets(15, 15, 15)), REPS_ONLY_MAX)
assert.equal(repsOnlyNext(sets(20)), 15)
assert.equal(repsOnlyNext([]), null)
assert.equal(atRepsTop(sets(15, 15, 15)), true)
assert.equal(atRepsTop(sets(15, 14, 15)), false)
assert.equal(hitRepsTarget(sets(4, 4, 4), "4"), true)
assert.equal(hitRepsTarget(sets(4, 4, 3), "4"), false)
assert.equal(hitRepsTarget(sets(4), undefined), false)
assert.equal(repsOnlyStart("12"), "12")
assert.equal(repsOnlyStart(undefined), "8")
assert.equal(repsOnlyStart(" "), "8")

// The words
assert.equal(repsOnlyNote(4, false, "last time"), "Try 4 reps")
assert.equal(repsOnlyNote(15, true, "last time"), "Stay at 15 reps: the top for this exercise")
assert.equal(repsOnlyNote(5, false, "today", true), "Well done. Next time: try 5 reps")
assert.equal(repsOnlyNote(4, false, "today", false), "Next time: try 4 reps")
assert.equal(repsOnlyNote(15, true, "today", true), "Well done. Next time: stay at 15 reps, the top")
assert.equal(repsOnlyNote(5, false, "that day", true), "Next time: try 5 reps")   // the coach's history: no "Well done"

// ─── planNextForFocus ────────────────────────────────────────────────────────
const entry = (amounts: number[], extra: Partial<FocusEntry> = {}, weight?: number, exerciseId = "wc"): FocusEntry => ({
  date: "2026-12-01T10:00:00Z", prescribed: "8", unit: "reps",
  summary: { exerciseId, ...(weight != null ? { weight } : {}), sets: sets(...amounts) }, ...extra,
})
const wrist = { reps: "8", unit: "reps" as const, movementType: "wrist" }

// "Last time 3 · Try 4": same weight, the reps go up
let next = planNextForFocus(wrist, undefined, undefined, "kg", [entry([3, 3, 3], {}, 5)], "last time")
assert.equal(next.reps, 4)
assert.equal(next.weight, 5)
assert.equal(next.note, "Try 4 reps")
assert.deepEqual(next.flags, {})
assert.equal(next.decision, undefined)
assert.equal(basisLine(next, undefined, "Wrist curl", "kg"), "Last time · Dec 1 · 5 kg · 3, 3, 3 reps")
// No history → nothing (the workout's own reps)
assert.deepEqual(planNextForFocus(wrist, undefined, undefined, "kg", [], "last time"), { note: "", flags: {} })
// 15 on every set: stays at 15, the coach's flag
next = planNextForFocus(wrist, undefined, undefined, "kg", [entry([15, 15, 15])], "last time")
assert.equal(next.reps, 15)
assert.equal(next.flags.topReps, true)
assert.equal(next.weight, undefined)                        // bodyweight stays bodyweight
// No deload / stalled: the load never moves on purpose
next = planNextForFocus(wrist, undefined, undefined, "kg", [entry([8, 8], {}, 5), entry([8, 7], {}, 5), entry([7, 7], {}, 5)], "last time")
assert.deepEqual(next.flags, {})
assert.equal(next.reps, 9)
// The last session at any focus counts (an old hypertrophy one too)
assert.equal(planNextForFocus(wrist, undefined, undefined, "kg", [entry([10, 9, 9], { focus: "hypertrophy", prescribed: "8-12" }, 4)], "last time").reps, 10)
// A ladder: the level stays where the athlete was
const chain = { chain: [{ exerciseId: "w1", name: "Wrist curl" }, { exerciseId: "w2", name: "Wrist curl, 3 s down" }], prescribedIdx: 0 }
next = planNextForFocus(wrist, chain, undefined, "kg", [entry([12, 12, 12], {}, undefined, "w2")], "last time")
assert.equal(next.level?.name, "Wrist curl, 3 s down")
assert.equal(next.reps, 13)
// The end of the block: today on top of the history
const today = (amounts: number[]) => entry(amounts, { date: "2026-12-10T10:00:00Z" })
assert.equal(planNextForFocus({ ...wrist, reps: "4" }, undefined, undefined, "kg", [today([4, 4, 4]), entry([3, 3, 3])], "today").note, "Well done. Next time: try 5 reps")
assert.equal(planNextForFocus({ ...wrist, reps: "4" }, undefined, undefined, "kg", [today([4, 4, 3]), entry([3, 3, 3])], "today").note, "Next time: try 4 reps")
// Timed (balance holds): the prescribed seconds stay, no note
next = planNextForFocus({ reps: "30", unit: "seconds", movementType: "balance" }, undefined, undefined, "kg", [entry([30, 30], { unit: "seconds" })], "last time")
assert.equal(next.reps, undefined)
assert.equal(next.note, "")
// With a focus (built before the rule): the old rules, a weight step
next = planNextForFocus({ focus: "hypertrophy", reps: "8-12", unit: "reps", movementType: "wrist" }, undefined, undefined, "kg",
  [entry([12, 12, 12], { focus: "hypertrophy", prescribed: "8-12" }, 5)], "last time")
assert.equal(next.reps, undefined)
assert.equal(next.weight, 5.5)

// ─── The workout's prefill and the plan's first time ─────────────────────────
const session = (id: string, date: string, reps: number[], weight?: string) => ({
  $id: id, $createdAt: date, userId: "a",
  protocol: JSON.stringify([{ type: "strength_conditioning", exercises: [{ name: "Wrist curl", exerciseId: "wc", movementType: "wrist", reps: "8" }] }]),
  attempts: JSON.stringify(reps.map((r, i) => ({
    type: "strength_conditioning", blockIndex: 0,
    scData: { exerciseId: "wc", exerciseName: "Wrist curl", round: i + 1, repsCompleted: String(r), ...(weight ? { weight, weightUnit: "kg" } : {}) },
  }))),
})
const sessions: any[] = [session("s2", "2026-12-08T10:00:00Z", [9, 9, 8], "5"), session("s1", "2026-12-04T10:00:00Z", [8, 8, 8], "5")]
const plan = planFromHistory({ name: "Wrist curl", exerciseId: "wc", reps: "8", unit: "reps", movementType: "wrist" }, sessions, null, "kg")
assert.equal(plan.next?.reps, 9)
assert.equal(plan.next?.weight, 5)
assert.equal(plan.next?.note, "Try 9 reps")
const row = (extra: any = {}) => ({ $id: "wc", $createdAt: "", name: "Wrist curl", type: "reps", movementType: "wrist", ...extra }) as any
assert.equal(exerciseDraftFromLibrary(row()).reps, "8")
assert.equal(exerciseDraftFromLibrary(row({ defaultReps: "12" })).reps, "12")
assert.equal(exerciseDraftFromLibrary(row({ unit: "seconds", defaultReps: "30" })).reps, "30")   // timed: its seconds
assert.equal(exerciseDraftFromLibrary(row({ movementType: "push" })).reps, "")                    // others: from the focus

// ─── The coach's view ────────────────────────────────────────────────────────
const top: any[] = [session("s4", "2026-12-12T10:00:00Z", [15, 15, 15]), session("s3", "2026-12-10T10:00:00Z", [14, 14, 14])]
const view = coachExerciseView([...top, ...sessions], "Wrist curl", [row()], "kg")
assert.equal(view.flags.topReps, true)
assert.equal(view.rows[0].suggested, "15 reps")             // 14 on every set → 15
assert.equal(view.rows[0].result, "Next time: stay at 15 reps, the top")
assert.equal(view.rows[2].suggested, "5 kg · 9 reps")
assert.equal(view.rows[2].result, "Next time: try 9 reps")
assert.equal(coachExerciseView(sessions, "Wrist curl", [row()], "kg").flags.topReps, undefined)

console.log("scRepsOnly tests: joints and balance by reps OK")
