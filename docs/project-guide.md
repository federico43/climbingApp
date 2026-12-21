# Project bouldering: Federico's design

Status: built on branch `claude/project-thread-x681xt` (draft PR #142), 2026-12-08.
Source of truth: Federico's design folder (`testApp/project-bouldering-design/`: `README.md`, the canvas files and `card-drawings.png`) and his answers of 2026-12-08. It replaces the first guided build of 2026-12-07 ("3 tries, then film it"), which he turned down.

## Every block: the workout header

These apply to **all** blocks (he said so):

- **Timer pill**: the block's clock sits in the header as a wide pill with a bar filling behind the time. Tap it to pause. It beeps at 0:00. The host owns the clock (`BlockTimerContext` in `utils/blockTimer.ts`: `start({ at?, total? })` is idempotent per block, `stop()`, `toggle()`; `useBlockSecondsLeft()` reads it). It replaces every block's own block clock: exploration session, route exploration (each part: warm-up, breathing, part 1, part 2), spray wall, free session with a limit, project bouldering, sequence, warm-up, 4x4. **Phase timers stay** where they were: rests, intervals work and rest, S&C holds, the untimed free session's count-up dial.
- **Untimed blocks**: no pill, the buttons sit on the right.
- **Back in the header**: one step back inside the block, else the previous block. A block registers its step with `useHeaderBack(fn)` (`undefined` = previous block, `null` = hidden; the last registration wins; unmount resets). `TopBar`, `BlockIntro` and `ActiveScreen` no longer draw a back button: they register theirs. `SetHeaderBack` does it from JSX for screens shown conditionally.
- The "Block 01 / 06" label and the progress bar become a **thin line with one segment per block**; the current segment fills as the block runs (its clock, or what the block reports through `BlockProgressContext`).
- Dark mode: the same layout in the app's dark colours.

Code: `components/WorkoutHeader.tsx`, `components/workOutState.tsx`.

## The block

1. **Strategy slides** (`components/project/StrategyIntro.tsx`): three swipeable cards (progress, the mindset, every attempt is information), then "Choose your project". Only on the **first** Project block of a workout.
2. **Choose your project** (`ChooseProject.tsx`, the "Project" title on the left): the name (a sheet lists the athlete's projects to continue, or takes a new name; a typed name that matches a project continues it), the hold colour, the wall angle. "Start project" / "Continue project" starts the pill.
3. **Session 1**: Film your first go (or skip) → Working the boulder ("Step back" to rest or think) → What did you work on? A single move ("Which hand move?": chips `1 · Start` to `8`, hand moves counted from the start; the link's "Which hand move is missing?" / "On which hand move did you fall?") or a link → Were you aware of what your body was doing? (drawn cards) → the key to the move → What will you try next? (one is marked Suggested: "Keep micro-adjusting", until it was picked twice for that hand move in the block, then "Try another beta"; picking another beta starts the count again) → back on the wall with the plan → Step back → the check-in for that plan ("Did the new beta work?", "Did the link go?") → … until "I topped it" → "You topped it": two big drawn cards, "Climb it again" / "Finish the block".
4. **Session 2 and later** on the same project: Welcome back (last time's "Next time, …" and keys) → one go from the start → How far did you get? → the same loop. Plan screens say "Remember <last time's keys>."
5. **5 min left** (blocks of 10 min or more): "Film a good go"; mid-answer, it waits for the answer. **0:00** → the summary.
   **⋯ Skip time** (the workout's ⋯ menu, once the project has started; Federico 2026-12-08): jumps the pill to 5:00 left and shows "Film a good go" right away; once that's done (or in a block under 10 min) it jumps to 0:00 and the summary. Back undoes it and gives the time back; a resumed block keeps it (the event stores the seconds skipped). Blocks add ⋯ items with `useBlockMenuItems` (`utils/blockTimer.ts`); the clock moves with `skip(seconds)`.
6. **Summary**: "Next time, *start with move 4*.", the keys, the moments of the session, Next block.

- **Two Project blocks in one workout are two separate projects** (Federico 2026-12-08), each with the whole flow (choose, film the first go, film a good go at 5 min left, its own summary). The second skips the strategy slides and already sees the first one's project as saved.
- No rest countdown between goes (answering is rest enough).
- Back undoes the last tap; from the first coach screen it goes back to Choose your project and stops the pill.
- Every screen's options fill the room under the title (cards, the choices). On a phone under 700 pt tall (iPhone SE) the title, circle and cards are a size smaller; if a long title still leaves no room for the options at their smallest, the screen scrolls rather than running under the session log. Card drawings grow with the card; labels wrap instead of shrinking.

Pure rules: `utils/projectCoach.ts` (steps, plans, keys, `screen()`, `autoStep`, `summarize`, `moments`) and `utils/projects.ts` (the project list, the Home cards and messages), tested in `scripts/progression-tests/projectCoach.test.ts`. Runtime: `components/project/ProjectCoachBlock.tsx`.

Session-task blocks (`block.focusTask`), the first-task intro block, and a block resumed with goes logged before this version still run the old runtime (`ProjectBoulderingRun`), now with the pill.

## Data

- Every tap is one attempt with `pe` (a `CoachEvent`: `{ v, to, e?, plan?, start?, auto? }`). The block's state is never stored: it is the events replayed, so a resumed workout, Back (undo) and the coach's view all work from the attempts.
- One new column: `users.project` (TEXT, optional): `{ v: 2, projects[≤10], recentAware[≤12], recentKeys[≤12], updatedAt }`. Each project: id, name, colour, wall, created, sessions[≤15] as `[day, colour, wall]`, count, how the last session ended, keys noticed (counts), awareness answers, micro-adjusting picks, topped, clips. Worst case 8,911 characters (tested).
- Phone copy first (`projects.<userId>` in AsyncStorage), the newer copy wins, saves run one after another (`services/projects.ts`). Home already reads the user row and hands the column over (`takeServerProjects`), so neither Home nor the block reads it again.
- The list only moves on when a workout is **saved**; a cancelled workout changes nothing.
- Clips: the usual local save and upload (`saveVideoLocally`, kind `project_bouldering`, named "<project> · first go" / "· a good go"), `videoId` on the attempt.

Run before the EAS update: `node --env-file=.env.local scripts/project-guide/create-column.mjs` (dry run), then with `--apply`. Until the column exists the app keeps the projects on the phone only.

## Coach

- Session detail (`components/SessionDetailModal.tsx`): per Project block, "Techo negro · Black · Overhang · session 3", the summary card (next time, keys), the moments, the clips ("First go", "A good go, at the end") and "Their answers".
- Recent activity: "Techo negro · next time, try another beta · 🎥 1".
- "Their home" shows the athlete's Home as they see it: Today and Upcoming workouts (since the restyle, 2026-12-12; the projects moved to the coach's Stats tab).

## Home

- The rotating message adds the coach's notes, after the nudge and before "You last climbed…": "You often climb without noticing your body. *Step back more often.*" (4 or more of the last 6 step-back answers, half or more "Not really"), "Your key lately: *…*" (a key noticed twice in the last 12), "Focusing on micro-adjustments doesn't seem to be working on <name>. *Perhaps try another beta*, if there is one." (2 "Keep micro-adjusting" picks since the last "Try another beta", the same count as the in-block suggestion), "You topped *<name>*. Time for a new project." (within 14 days). Every 6 s, or on tap; not with Reduce Motion.
- Under it, a **toggle**: Project bouldering / Route exploration. It opens on the one the last session had (both in one session: the one done last); a pick holds until the next session is saved (`homeFocus` in `utils/homeStatus.ts`).
- **Your projects · N** (`components/home/ProjectsCard.tsx`): one card per project not topped yet, last worked on first, swiped sideways, with dots: colour and name, "Black · Overhang", "Next time, *…*.", "Keys: …". Tapping a card does nothing (not designed).

## Kept from the first build

- Session tasks editable by the coach on the athlete's page (`AthleteTasksCard`, `rebaseTasks`).
- New-feature intros in the workout preview (`components/FeatureIntros.tsx`), with the Edge Lifts scale intro. Project bouldering has no preview intro: its strategy slides open the first Project block.

## Defaults chosen where the design is silent

- Colour: the block's grade when it is a hold colour, else black. Wall: vertical.
- The same project again on the same day (another block or workout) counts as the same session.
- Route exploration: each timed part runs on the pill; part 2 says "Time's up" on its meta line and waits for Done.
