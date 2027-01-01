// One row for each training (one athlete, one visit), from the clean table that
// scripts/clean-data/7-clean-table.mjs writes with --json. Shared by the scripts here.
import { readFileSync } from "node:fs"

export const WORK = ["Strength", "Conditioning", "Power endurance", "Mental", "Warm-up", "Power", "Technique", "Test", "Mobility", "Cardio"]
// A training with only these is not climbing, as in step 4 of the cleaning.
const OFF_WALL = new Set(["strength_conditioning", "intervals"])

export const readClean = (file) => JSON.parse(readFileSync(file, "utf8"))
export const sum = (v) => v.reduce((a, b) => a + b, 0), mean = (v) => (v.length ? sum(v) / v.length : null)
// The value a share p of the way from the lowest to the highest: 0.5 is the middle one.
export const at = (v, p) => { const s = [...v].sort((a, b) => a - b), i = p * (s.length - 1), j = Math.floor(i); return s.length ? s[j] + (s[Math.min(j + 1, s.length - 1)] - s[j]) * (i - j) : null }

export function trainingsOf({ blocks, strength }) {
  return [...Map.groupBy(blocks, (b) => b.training)].map(([training, rows]) => {
    const { athlete, day, week, rested, inClass } = rows[0], done = rows.filter((b) => b.done === "Yes"), planned = rows.filter((b) => b.planned === "Yes")
    const lifts = strength.filter((s) => s.training === training), efforts = lifts.map((s) => s.effort).filter((e) => e != null), timed = done.length > 0 && done.every((b) => b.minutes != null)
    const per = Object.fromEntries(WORK.map((w) => [w, sum(done.filter((b) => b.trains === w).map((b) => b.minutes ?? 0))]))
    return {
      athlete, day, week, training, workouts: new Set(rows.map((b) => b.session)).size, blocks: done.length,
      planned: planned.length || null, plannedDone: planned.length ? planned.filter((b) => b.done === "Yes" || b.done === "Later").length : null,
      climbing: done.some((b) => !OFF_WALL.has(b.type)) ? "Yes" : "No",
      // Only when the app timed every block of it.
      minutes: timed ? sum(done.map((b) => b.minutes)) : null, per,
      sent: done.some((b) => b.sent != null && b.block !== "4x4") ? sum(done.filter((b) => b.block !== "4x4").map((b) => b.sent ?? 0)) : null,
      exercises: lifts.length || null, movements: lifts.length ? new Set(lifts.map((s) => s.pattern)).size : null, effort: efforts.length ? Math.round(10 * mean(efforts)) / 10 : null, rested, inClass,
    }
  })
}
