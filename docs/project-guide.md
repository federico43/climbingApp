# Project guide: the guided Project bouldering block

Status: built on branch `claude/project-thread-x681xt` (2026-12-08), from Federico's request of 2026-12-07 and the design canvas (https://claude.ai/artifact/Pneod8yuCEHkBce1PNqEcg). The canvas questions were not answered; "let's build it" = the canvas defaults below.

The Project bouldering block stops being a passive "Rest" button. It walks the athlete through one boulder, move by move, across sessions: where did you come off, any idea why, try it 3 ways, got it → link it, not yet → film it for the coach and skip it. The session ends with 3 questions, and the next session opens with that recap.

Session-task blocks ("Your task", `block.focusTask`) and the first-task intro block are unchanged (`ProjectBoulderingRun`). A block resumed from before the guide with goes already logged also finishes in the old runtime.

## The flow

1. **Open** (first guided block of the workout)
   - A current project → **Last time** (`components/project/ProjectRecap.tsx`): the moves strip, what went and what didn't, the clips with the coach's feedback, what they wrote, and **Today's success** (improve what was left last time). "Continue project" or "New project".
   - No project yet, or "New project" → **New project** (`ProjectSetup.tsx`): colour (default: the coach's grade, else one above the flash level), wall, a rough move count (6 default, 2 to 15: Start, Move 1 … then the Top), an optional name. Up to 3 parked projects to go back to. A new project parks the current one.
   - The second block of the session (plans clone the main block twice): "Keep going" with the moves strip.
2. **Go**: what this go is about ("From the start", "Move 3 · Change the beta", "Film move 3", "From move 5"), the moves strip, the block clock (pausable), the big **Rest** button. High moves (move 3 and up) get "Get there the easy way" (easier holds or the downclimb holds, with technique). "Film this one" is always there.
3. **Rest**: the rest ring (pausable) and one question about the go just done. Rest ends into the next go only once it's answered.
   - A link (a go from somewhere): **Where did you come off?** The expected move is preselected; any move or "Top".
   - Off at a move not done yet: **Any idea why?** "I have an idea" → tries = idea, beta, focus. "No idea" → beta, focus, the one that felt closest.
   - A try: **How did move N go?** Got it / Closer / Not closer. Got it → link it from the start, through it, and keep going.
   - 3 tries, not yet: **Film it once for your coach, then skip it** (or "Don't film it"). The film go is the next go (titled "Review · <project> · move N", the usual upload and "New video" push), then go on from the next move.
   - Twice off a move they can already do: the next link starts 2 moves lower.
   - From the start to the top: **Sent it!** Then "Send it again" or "New project".
4. **Time's up** between goes: finish, or one more go.
5. **End of session** (after the session's last guided block only; skippable, the coach sees the skip): Was today a success (with the evidence: moves that went, the furthest from the start), what to remember next time, the general lesson (chips to start from).

Pure rules: `utils/projectGuide.ts` (tested in `scripts/progression-tests/projectGuide.test.ts`). The runtime: `components/project/ProjectGuideRun.tsx`.

## Data

- **No new tables, no function change.** One new column: `users.project` (TEXT, optional): `{ v, current, parked[≤3], updatedAt }`, each project with its moves (`new` / `done` / `stuck`) and the last session's recap (moves, worked, not yet, furthest, sent, clips, success, remember, lesson). Worst case under 10 000 characters (tested).
- Phone copy first (`projectGuide.<userId>` in AsyncStorage), the newer copy wins on load, saves one after another (`services/projectGuide.ts`). Read: one users-row read per app run, the first time a project block opens (it also gives the flash level).
- The project only moves on when a workout is **saved** (same rule as session tasks): a cancelled workout changes nothing.
- Per go, on the attempt: `pg = { v, pid, go: link|try|film, from, move, kind?, fell?, feel?, idea?, film? }` (`pbv: 2` as before, `success` = a send, `videoId` / `reviewClip` for clips).
- On every guided block of the session: `block.guide = { project, base, goal, reflection?, earlier? }`. The state is never stored: it is replayed from the session's goes on top of `base`, so the second block, a resumed workout, undo and the saved session (coach view) all work without more storage.

Run before the EAS update: `node --env-file=.env.local scripts/project-guide/create-column.mjs` (dry run), then with `--apply`. Until the column exists the app keeps the projects on the phone only.

## Coach view

- Session detail (`components/SessionDetailModal.tsx`): each guided block lists its goes in words ("Move 3 · Change the beta: closer", "From the start: off at move 5") with the clip's play button; the session's last guided block also shows the project, its moves after the session, today's success and the athlete's answers.
- Recent activity (`AthleteRecentSessionsSummary.tsx`): "Blue · Placa 1 · 9 goes · 4 of 6 moves · 🎥 1 to review".
- Workout summary (athlete): the project and its moves after the session.

## New-feature intro (rule from Federico, 2026-12-08)

A new feature's intro shows in the **workout preview, before starting**, never as a screen that pops up a second after the first block appears. `components/FeatureIntros.tsx`:
- The preview cards (Home slide 2 `HomeWorkoutCard`, no-plan Home `LatestWorkoutCard`) show a "New in this workout · Project guide · see how it works" row above Start when the workout has a guided block and the athlete hasn't seen it.
- Tapping Start with an unseen intro shows its slides first (new → name → why → how), then the workout opens ("Start workout" on the last slide).
- Seen once per phone (`feature-intro-seen:project-guide`), athletes only. Dev builds: "Dev · show the project guide intro again" on the block's done screen.
- The Edge Lifts scale intro (#140) moved here too: it used to pop up a second after the S&C block appeared, which is what the rule is against. Same seen-flag.
- Several due intros show one after the other, the last one ends on "Start workout".
- New features add a `FeatureIntro` entry to `FEATURE_INTROS` instead of building their own pop-up.

## Session tasks, editable outside a workout (Federico, 2026-12-08)

- Athletes already edit them on Home (the "Next session" card under the workout on slide 2, and on the no-plan Home) and on the workout summary.
- New: the coach edits them on the athlete's page (Overview, right under Homework: `components/coach/AthleteTasksCard.tsx`), same rows and sheet, saved on the athlete's `users.nextTasks`.
- Both can edit: a save reads the row first and, when the other side changed it meanwhile, makes the change again on that copy (`rebaseTasks` in `utils/sessionTasks.ts`), so neither edit is lost. Home hands its fresh user row to the tasks (`takeServerTasks`), so the athlete sees the coach's change without a new read.

## Defaults chosen (canvas questions, unanswered)

1. His "0" is shown as "Start", then Move 1, 2 … Top; a rough move count at project pick (6).
2. A plan day's two back-to-back Project blocks are one session; the questions come after the last one.
3. A stuck move gets 3 tries (no idea: change the beta, change the focus, repeat the closest; with an idea: the idea, the beta, the focus), then film it for the coach and skip it.
4. The fall-reason chips and the random "film your next attempt" prompt are gone from guided blocks.
5. Got it → link it from the start; 2 falls at a done move → start 2 moves lower; high moves (≥ move 3) → the easy way up; questions skippable; one active project, "New project" parks it (3 kept).
