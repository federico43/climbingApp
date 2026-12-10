# Coach: put a workout on a day

Federico, 2026-12-10. The coach picks the day a workout is for: one of the athlete's classes, or a date on their own at Home / the gym (Trepa). Data and day logic are the Home thread's (`docs/day-plan` notes, `utils/dayPlan.ts`); this adds the coach screen.

- Data: `protocol.plannedDate`, `plannedClassStart` (null = on their own), `place` ("gym" | "home"). Columns: `scripts/day-plan/create-columns.mjs --apply` (run it before using the panel).
- Panel: `components/coach/AssignPanel.tsx` (version B of the canvas, Desk3b). Seven days from today, the athlete's classes from the weekly calendar (`class_weeks` rosters), "On their own" with Home / Trepa, "Show next week".
- Entry points: PlanCard "Add to a class" (creates the next plan workout on that day) and the builder's "When" card (any workout; Change / Remove date).
- Rules (defaults, all his OK): applies to this athlete only, optional "Also for the others in this class" (a copy per athlete); picking a taken class replaces it (the old workout loses its day, it isn't deleted); no push to the athlete; no function change.
- Pure logic + tests: `utils/assignWorkout.ts`, `scripts/progression-tests/assignWorkout.test.ts`. Writes: `services/assignWorkout.ts`.
