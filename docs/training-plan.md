# Training plan

Last updated 2026-12-10 (plans without a focus, branch
`claude/project-thread-nx1aks`). Describes what's built. How it was built, phase by phase, is in
[`training-plan-implementation.md`](training-plan-implementation.md). The
per-block progression engine (4×4, intervals, sequence, S&C, constraint
warm-up rules) is in [`progression-spec.md`](progression-spec.md).

## 1. What this feature is

A coach gives each athlete a **6-week training plan**: 2 workouts a week, 12
in all. Since 2026-12-10 a plan has **no single focus**: it is a **session
cycle** plus a few **switches** (§1.1) and, optionally, **S&C** (1–4
movement patterns, with or without mobility). The workouts follow the
rotation — the app works out what workout *n* is; the coach taps **Create**
(saved as is) or **Edit details** (reviewed in the workout builder first).

One active plan per athlete. Plans are periods, not documents: starting a new
one archives the old one. A plan ends at its end date, even if fewer than 12
workouts were built.

There are no adaptation targets anymore — the rotation replaced them
(2026-10-03).

### 1.1 Plans without a focus (2026-12-10)

Federico's redesign (plan doc "Training plan redesign: plans without a
focus", 2026-12-10). His rule for it: **don't replace, add the options** —
each option's default is the new way and its other choice is how plans
worked before, wherever that can be done. `utils/planTraits.ts`.

| Setting (plan form) | Choices (default first) | What it does |
| --- | --- | --- |
| **Sessions** | 1–4 session types, repeating. Presets: **Balanced** S → PE → P (default), **Endurance** PE → PE → P, **Strength** S → S → P, **Power** P → P → S; anything else shows as **Custom** | Workout *n*'s session type (§5). The preset isn't stored: the form lights the one whose cycle matches |
| **Main blocks** | **Fixed order** / Alternate (as before) | Fixed: the session's 3 blocks, each once. Alternate: one main block a day, run twice, alternating (§5) |
| **S&C goes** | **After the first block** / At the start (as before) | Only with S&C, not on conditioning plans |
| **Technique** | **Off** / Foot swaps / Feet use / Dynos | One drill for the whole plan: a 15-minute free session as the warm-up (§6.4) |
| **Warm-up constraints** (Technique off) | **Follow the session** / one list for the plan: Strength & PE, Power, Technique, Mental (as before) | Which constraint list a constraints warm-up uses (§6.1) |
| **Route exploration** | **On** / Off | Once a week, never on a Monday: that day it is the warm-up and takes one Project bouldering's place (§5) |
| **Mental** | **Off** / On | Fall practice, 15 min right after the warm-up, not on the route exploration day; the athlete can skip it (§6.5) |

Kept from the 2026-12-09 proposal with **no** "as before" option (unless
he asks for one): no session tasks on route exploration days, 3 S&C
patterns in one block, joints and balance by reps only (§7.2).

**Old plans** (a `focus`, no `traits`) are read at runtime, nothing is
rewritten (`traitsFromLegacy`): the cycle Strength → Power endurance →
Power from their first-workout type (`startType`), the new defaults for
everything else, a **Technique** focus keeps the Technique constraint list,
a **Mental** focus turns Mental on, and every plan gets route exploration.
So running plans switch at their next workout (his OK, 2026-12-10). Plans
made before v2 (no focus at all) get the defaults and now rotate too.
`scripts/diagnose/plan-traits.mjs` (read-only) prints how each active plan
reads and what changes for it.

### 1.2 Session structure (2026-12-21)

Federico: "customize how a training plan structures a specific type of
training (what blocks it chooses, how many, etc)". The plan form's
**Session structure** (Fixed order climbing plans) lists the cycle's session
types, each **Default** (the app's own, `FIXED_SESSIONS`) or **Custom**. The
editor (`components/coach/SessionStructureEditor.tsx`) changes a type's
blocks: any library block but route exploration (its own switch), in any
order (hold to drag), 1 to 3 times each, up to 5 rows, with the block's own
minutes or a time for this session, and where S&C goes among them. Rules in
`utils/sessionStructure.ts`.

- **Per plan** (`training_plans.structures`): a new plan starts from Default.
  A structure equal to the app's own is not stored.
- A picked block is found by its library row, so it can be renamed. One no
  longer in the library is left out with the usual warning.
- Its blocks carry `planSession` (the session type) in the built workout,
  because their names no longer say it: that's how the rotation, the builder's
  swaps and the athlete's card read them (`planSessionOf`).
- The exploration day takes the first Project bouldering (one of its times,
  if it runs more than once); with none, the session stays whole.
- **S&C at the start** still goes first. **Alternate** and conditioning plans
  don't use structures; they're kept in case the plan goes back to Fixed.
- The minutes come from the blocks' settings, climbing only.

## 2. Files

| File | Role |
| --- | --- |
| `utils/planTraits.ts` | Pure. The plan's cycle and switches (`PlanTraits`), presets, labels, `planTraits` / `traitsFromLegacy` (old plans), `parseTraits` / `serializeTraits`, `traitsSummary` |
| `utils/sessionStructure.ts` | Pure. The coach's own structure per session type (§1.2): parse, edit, minutes |
| `utils/planRotation.ts` | Pure. Plan constants, session blocks (`FIXED_SESSIONS`, `MAIN_BLOCKS`), dates, `workoutSpec` (what workout *n* is), `sessionSteps` / `workoutParts` (the workout's order), warm-up rule, `specWithType` / `specWithWarmup` (the coach's per-workout changes), `nextPlanIndex`, `planIsOver` |
| `utils/planDrills.ts` | Pure. The Technique drills and Fall practice: texts, `planBlock` keys, Dynos day A / B (`drillKeyFor`) |
| `utils/scRepsOnly.ts` | Pure. Joints and balance by reps: next target, top (15), "Well done" |
| `utils/scPlanBuilder.ts` | Pure. S&C blocks for a workout: pattern order, exercise choice, special cases, mobility, layout |
| `utils/benchmark.ts` | Pure. The plan's Benchmark sequence: block draft, first try vs retry (`benchmarkComparison`), homework name |
| `utils/planWorkout.ts` | Pure. Whole workout as blocks (`buildPlanWorkout`), warnings, `withUpcomingWorkouts` |
| `utils/progression/constraintWarmup.ts`, `profiles.ts` | Constraint warm-up rotation + the list → constraint table |
| `services/BoulderGraphService.tsx` | `training_plans` (create/update/delete/get/list), `listPlanWorkouts`, plan fields on protocols, `ExerciseRow.focuses` |
| `components/TrainingPlanModal.tsx` | Coach: new / edit plan (sessions, switches, S&C) |
| `components/coach/SessionStructureEditor.tsx` | Coach: one session type's blocks, over the plan form (§1.2) |
| `components/coach/PlanCard.tsx` | Coach: Training plan card — header, progress, next workout, Edit details / Create (was `AthleteAnalytics.tsx`; see docs/coach-dashboard.md) |
| `components/AthleteWorkoutBuilder.tsx` | Saves plan workouts (+ homework) |
| `utils/planProgress.ts` | Pure. Athlete progress: workouts done (linked sessions, else block-id match), days, pace |
| `utils/workoutSummary.ts` | Pure. A workout as phases (S&C / warm-up / test / main) with estimated minutes — built or upcoming |
| `app/(tabs)/(buttonTabs)/plan.tsx` | Athlete: Plan page (read-only; the app's home when there's an active plan) |
| `components/SuggestedWarmupCard.tsx` | Builder: constraint warm-up for hand-built workouts (hidden for plan workouts) |
| `components/ExerciseForm.tsx` | Exercise editor: "Used for" focuses; no progression for mobility; joints and balance: "First-time reps" instead of focuses |
| `components/StrengthConditioningBlock.tsx` | Athlete S&C logging; simple Done card for mobility |
| `scripts/progression-tests/planWorkout.test.ts`, `constraintWarmup.test.ts`, `scHistory.test.ts`, `planProgress.test.ts`, `workoutSummary.test.ts` | Automated checks (run with `node --import ./scripts/progression-tests/alias-hook.mjs <file>`) |
| `components/FreeSessionBlock.tsx`, `BlockIntro.tsx` | Athlete: drills and Fall practice run as free sessions; **Not today** on Fall practice |
| `components/FeatureIntros.tsx` | Route exploration intro in the workout preview (was a pop-up inside the block) |
| `scripts/plan-traits/create-column.mjs` | One-off: `training_plans.traits`, and `focus` made optional (dry run, `--apply`) |
| `scripts/diagnose/plan-traits.mjs` | Read-only: how each active plan reads now and what changes at its next workout |
| `scripts/tag-exercises/tag-exercises.mjs` | One-off: tagged the exercise library with movement patterns (2026-10-04) |

## 3. Data model (Appwrite)

**`training_plans`**

| Column | Type | Notes |
| --- | --- | --- |
| `athleteId` | string | |
| `name` | string | Defaults to "`<start> – <end>`" |
| `windowStart`, `windowEnd` | string `YYYY-MM-DD` | End = start + 6 weeks − 1 day, not editable |
| `status` | `"active"` \| `"archived"` | |
| `focus` | string, optional | Old plans only: `strength` \| `power_endurance` \| `power` \| `technique` \| `fear_management`, read through `traitsFromLegacy` (§1.1). Plans saved since 2026-12-10 write null. Null on pre-v2 plans |
| `traits` | string (JSON, 500), optional | `{ cycle, mainBlocks, scPosition, constraints, technique, exploration, mental }` (`utils/planTraits.ts`, §1.1). Missing = an old plan. Created by `scripts/plan-traits/create-column.mjs` |
| `structures` | text (JSON), optional | `{ strength?: { steps: [{ name, type, blockId?, copies, timeLimit? }], scAfter }, … }` (§1.2). Missing = the app's own sessions. Written only once a plan has one. Created by `scripts/session-structures/create-column.mjs` |
| `hasSc`, `hasMobility` | boolean | |
| `scPatterns` | string (JSON) | `[{ movementType, exerciseIds: [id1, id2?] }]` × 1–4 (none = mobility only), in pick order. Fingers has `[]`. One pattern → both picks every workout, by sets (coach 2026-11-04) |
| `mobilityIds` | string (JSON, optional) | Mobility exercises the coach chose for the athlete. Only these fill the mobility slots (least recently used first; fewer than 4 → fewer slots). Empty / missing = the app picks from the whole library (coach 2026-11-09) |
| `movementTypeFocus` | string (JSON) | Pre-v2 only — read, never written |
| `startType` | string, optional | Old plans only: main type of workout 1 (`strength` \| `power_endurance` \| `power`; missing = strength); their cycle carries on from it. `traits.cycle` replaces it |
| `pauses` | string (JSON), optional | `[{ start, end, reason? }]`, `YYYY-MM-DD`, inclusive. Written only by the climbingApp function (`classPause`), which also moves `windowEnd`. See §4.1 |

**`protocol`** (workouts) — plan fields, set only on workouts built from a plan:

| Column | Notes |
| --- | --- |
| `planId` | The plan it was built from |
| `planIndex` | 1–12, its place in the rotation |
| `planPart` | `"sc"` = S&C split off into its own workout. Same `planIndex` as its climbing workout; doesn't move the rotation |

**`workoutsession`** (sessions) — which workout a session was started from (added
2026-10-04, see [`redesign.md`](redesign.md) §7 phase 4): `protocolId`
(string), `planId` (string), `planIndex` (integer), all optional. Set when
the athlete starts a workout from Home, the Plan page or Settings › My
workouts; older
sessions have none. A split-off S&C session has its climbing workout's
`planIndex` — tell them apart through `protocolId` → `planPart`.

**`exercises`** — `movementType` (every S&C exercise must have one), and
`focuses` (JSON `Focus[]`, empty = all three; see §7.4), and `defaultHold`
(mobility that can be held as well as done by reps; see §7.3). Also
`loadStep` (optional Float, the smallest weight jump in kg — **not yet
added in Appwrite**, see [`sc-progression-plan.md`](sc-progression-plan.md) §7),
and `settingHarder` / `settingEasier` (optional String, the coach's hints for
an adjustable setting — **not yet added**, see
[`sc-modifications-plan.md`](sc-modifications-plan.md) §2.1). A missing
optional column only drops that value on save.

The old adaptation-targets table and `exercises.adaptation` values are still
in Appwrite but no longer read.

## 4. Lifecycle

- **Start** (`TrainingPlanModal`, `mode: "new"`): name, start date,
  sessions and switches (§1.1), S&C (§7.1). `createTrainingPlan` saves the new plan, then archives every
  other active plan — so a failure never leaves the athlete without one, and
  stray duplicates get cleaned up.
- **Edit** (`mode: "edit"`): same fields, in place. Only workouts not built
  yet follow the change. Saving an old plan writes its traits (as read,
  plus the edit) and a null focus.
- **Delete**: removes the plan row. Workouts built from it are kept.
- **End**: once today is past `windowEnd`, or 12 workouts are built, the card
  shows "Start a new plan".
- **Pre-v2 plans** (no `focus`, no `traits`) rotate with the defaults
  (§1.1); there's no "made before v2" notice any more.

### 4.1 Pauses (2026-10-25)

The coach can pause a plan (holidays, an injury) from the Training plan card:
**+ Add pause** → start date, 1–4 weeks, optional reason. A pause can also
be removed (not started yet) or ended early (**End now**: its last day
becomes yesterday). Rules in `utils/planPauses.ts`, mirrored on the server
in `functions/aiProtocol/src/planPauses.js`.

- The plan keeps 6 weeks of training: `windowEnd` = start + 42 days − 1 +
  paused days. `planWeek(start, date, pauses)` skips paused days, so
  "week X of 6" stands still during a pause; days left skip them too.
- The rotation doesn't change (it counts built workouts). The coach can
  still build ahead while paused. The week-6 Density test uses the paused
  week count.
- Athlete: Plan shows **Plan paused** (back on …) instead of Up next, or
  **Pause coming up** a week before; the timeline greys the paused days.
- The `classPause` action (coach only, the plan's whole list each time)
  moves the athlete's current package's `useBy` by the change in paused
  days, takes them out of classes on paused days still ahead, drops pending
  requests into paused days and puts them back into their usual classes for
  days no longer paused. Pending homework due on or after a new pause's
  start gets its `dueBy` moved by the pause's length (a day picked inside
  the pause is cleared); removing a pause doesn't pull deadlines back. Publishing a week skips paused athletes when
  filling usual classes, and doesn't send them "Next week's classes are up"
  if the whole week is paused. Requests into a paused day are refused.
- Pushes: "Training paused" when one is added, "Pause changed" when one is
  removed or ended early, and "Your plan restarts tomorrow" at 20:00 on the
  pause's last day (class cron).

## 5. The rotation

`workoutSpec(plan, n, builtWorkouts, today)` in `utils/planRotation.ts`,
reading the plan through `planTraits(plan)` (§1.1). Next *n* = highest
`planIndex` built + 1 (split-off S&C workouts don't count). Counting *built*
workouts (not completed sessions) means building two in a row gives two
different workouts.

| What | Rule |
| --- | --- |
| Session type | The plan's **cycle**, repeating: workout *n* = cycle[(*n* − 1) mod its length] (`mainTypeFor`). Old plans: Strength → Power endurance → Power from their first-workout type (`startType`) |
| Blocks — **Fixed order** (default) | Each block once, in this order (`FIXED_SESSIONS`): **Strength** Project Bouldering → Max bouldering (15 min) → Project Bouldering. **Power endurance** Project Bouldering → Power endurance - 4x4 → Base 1. **Power** Power boulders (15 min) → Coordination boulders (15 min) → Project Bouldering |
| Blocks — **the coach's own** (Fixed order) | A session type with a structure (§1.2) runs its blocks instead |
| Blocks — **Alternate** (as before) | One main block a day, **twice**, back to back: Strength Project Bouldering ↔ Max bouldering (Max bouldering is 3 × 15 min), Power endurance Power endurance - 4x4 ↔ Base 1 (the `sequence` one), Power = 2 Power boulders + 2 Coordination boulders (coach 2026-11-09). Picked from what earlier workouts of the type **actually used** (below) |
| Warm-up | The week's **route exploration** day (when on) → the exploration; else the plan's **Technique drill** (when on); else **3 constraints** and **1 on 1 off** take turns (§6) |
| Route exploration (on by default, every plan) | Once a week, never on a Monday — the day new routes are set (coach 2026-11-05): the next workout gets it when allowed today (`explorationAllowed`); slots further ahead take it every other workout (preview only). That day it is the whole warm-up and goes first; with Fixed order it also takes the session's first **Project Bouldering**'s place (Federico 2026-12-10, option A), so a Strength day is exploration → Max bouldering → Project Bouldering. No drill, no Fall practice and no session tasks that day (they run on the week's other workout, so the drill runs about 6 times in a plan) |
| Fall practice (Mental on) | 15 min right after the warm-up, not on the exploration day. The athlete can tap **Not today** (§6.5) |
| S&C place | **After the session's first block** (default) — on an exploration day whose first block was the Project Bouldering it replaced, right after the exploration; or **at the start**, before the warm-up (as before; on an exploration day still after the exploration) |
| S&C focus | Tied to the session type: Strength → **max force**, Power endurance → **hypertrophy**, Power → **explosiveness**. **Core** has its own cycle; **joints and balance** have no focus (§7.2) |
| S&C exercise | Workout 1 of the week → each pattern's exercise 1, workout 2 → exercise 2 (by index parity) |
| Test | **Tests as homework** on workout 1 and on the first workout built in the plan's last week (week 6): the workout keeps its warm-up, the tests are split off into one homework workout named "Benchmark" (§7.6): the **Density test** (since 2026-10-07; sets the flash colour) then the **Benchmark** (since 2026-11-11): a spray-wall sequence at the limit (a spray block, 5 attempts, max bouldering sequences around flash + 1). On workout 1 the athlete picks it; on the last-week test day the block is pinned and locked to the sequence of the plan's first Benchmark (`lockRoute`, straight to the wall, no choosing). The coach's Plan card shows first try vs retry (tops / tries, first top). `utils/benchmark.ts`. Conditioning plans have no tests |

**Main block choice — Alternate only** (since 2026-10-06): read from the
blocks of the earlier built workouts of the same main type — their first
block matching one of the type's library blocks by name + type (newest build
per slot). Rule: the block used **fewer times** so far; on a tie, **not the
one used last**; at the start, the first listed. Earlier slots not built yet
count with the block this rule gives them; a built workout with neither block
counts as its own slot's pick. So a swap (⇄ on the coach card) or a block
changed by hand in the builder fixes the rest of the rotation by itself —
e.g. workout 1 built with Max bouldering → workout 4 is Project Bouldering.
A Fixed order workout already holds every block of its session, so it has
no main-block swap (neither on the card nor the athlete's mid-workout
switch, `mainSwapFor`).

**Order of a workout** (`workoutParts`): warm-up → Fall practice → block 1
→ S&C → the other blocks. S&C at the start: S&C → warm-up → Fall practice →
blocks. Route exploration day: exploration → blocks, S&C as above.
Conditioning plans: S&C only.

Example — Balanced, Fixed order, S&C after the first block, Technique Feet
use, Mental on, route exploration on (odd workouts shown as the exploration
days; the real day depends on when each workout is built):

| # | Week | Session | Workout |
| --- | --- | --- | --- |
| 1 | 1 | Strength | Route exploration → S&C (max force, ex 1) → Max bouldering → Project Bouldering, + **Benchmark** homework |
| 2 | 1 | Power endurance | Feet use → Fall practice → Project Bouldering → S&C (hypertrophy, ex 2) → 4x4 → Base 1 |
| 3 | 2 | Power | Route exploration → Power boulders → S&C (explosiveness, ex 1) → Coordination boulders |
| 4 | 2 | Strength | Feet use → Fall practice → Project Bouldering → S&C (max force, ex 2) → Max bouldering → Project Bouldering |
| … | | | |

Library blocks are found by **name + block type** (constants in
`planRotation.ts`). A missing one is left out and reported as a warning.

## 6. Warm-ups

Which warm-up a workout gets: §5 (route exploration day → Technique drill
→ constraints and 1 on 1 off). Constraints and 1 on 1 off take turns from
the newest earlier workout that had either (`constraintsTurn`), so the
exploration days in between don't break the turns; with none built yet,
odd workouts get constraints and even ones 1 on 1 off. The coach's ⇄ on the
warm-up line cycles what the plan allows (`warmupKindsFor`): the drill while
Technique is on, else constraints and 1 on 1 off; plus route exploration
when it's on.

### 6.1 Constraint warm-ups

3 different `constraint_warmup` blocks per warm-up, picked by the rotation in
`constraintWarmup.ts` (least recently used first, never the same as last
time if avoidable; colours ramp `[flash − 2, flash − 1, flash]` within each
constraint's range; attempts 3 → 2 → 1). **No flash level → all on orange.**

**Colour exclusions** (`CONSTRAINT_COLOUR_EXCLUSIONS` in `profiles.ts`,
since 2026-10-14): a constraint can be barred from some colours whatever its
range says — today only **Feet on air: never on orange**. If the ramp puts
it on an excluded colour (e.g. flash blue or green, or no flash level), the
next constraint in line from the same group takes its place, else the least
recently used one from another group; with none left the warm-up has one
constraint fewer. Applies to plan workouts and the builder's suggestion
card.

**Which list** (`constraintPillarFor` in `utils/planTraits.ts`): **Follow
the session** (default) — Strength and Power endurance days use the shared
Strength & PE list, Power days the Power list. As before, the coach can pick
one list for the whole plan (Strength & PE, Power, Technique, Mental). Old
plans: a Technique focus keeps the Technique list; the others follow the
session. The coach card's **Session** change rebuilds the constraints with
the new session's list.

List → constraints (`DEFAULT_CONSTRAINT_ROTATION` in `profiles.ts`; a
constraint's own settings saved in the block editor override it — none do
today):

| List | Constraints |
| --- | --- |
| Technique | No re-adjustment, Silent feet, Relax the hand, Silent feet & no re-adjustment, Foot moves, One foot only |
| Strength / Power endurance (one shared list) | Feet on air, Hover hands, Sloth |
| Power | Ghost holds, Double hands, One hand only |
| Mental (`fear_management`) | Falling Practice, Double hands, One hand only |

Old saved settings are read as: `strength` / `power_endurance` → the shared
group, `general` → technique.

### 6.2 1 on 1 off

The library `intervals` block named exactly "1 on 1 off", inserted with the
warm-up option on (`kind: "warmup"`, 4 rounds) and without its Power
endurance tag.

### 6.3 History

Both the constraint rotation and mobility (§7.3) read the athlete's sessions.
`withUpcomingWorkouts` puts plan workouts **built after the athlete's latest
session** in front of them, as if done, so the next workout doesn't repeat
them. Older sessions don't record which workout they came from (newer ones do —
§3 `workoutsession`), so "done" is judged by date.

### 6.4 Technique drills (2026-12-10)

Technique on = one drill for the whole plan, **15 minutes as the warm-up**,
just instructions (a `free_session` with a 15-minute limit), never on the
route exploration day. Texts in `utils/planDrills.ts` (draft from the plan
doc); a library `free_session` block with the same name overrides the text,
so the coach can reword it in Templates without a release. Each block
carries its key (`planBlock`) so the rotation can tell them apart whatever
their text.

| Drill | What the athlete does |
| --- | --- |
| Foot swaps | 2–3 traverses on the slab; on each, swap feet on one foothold without using the hands (too hard: holding on with the hands) |
| Feet use | An orange route, or another below flash. Go 1 normal; go 2 **opposite foot** (every time a hand moves, the other side's foot presses flat on the bare wall) until it comes easily, then **same foot**; too easy → one colour up |
| Dynos | Day A **Max reach** and day B **One hand, straight arm** take turns from one technique workout to the next (`drillKeyFor`); both start with 10 easy moves on the spray wall |

Later, not now: Foot swaps' fast/slow feedback turning into a restriction;
the technique modules (draft PR #124) as a fourth Technique option.

### 6.5 Fall practice (Mental, 2026-12-10)

Mental on = **Fall practice**, a 15-minute `free_session` right after the
warm-up, not on the route exploration day. The athlete picks a move they
haven't done because the fall scares them and sets a goal that doesn't
overwhelm them; the note asks "What was your goal, and how did it go?". Its
intro has **Not today** under Start: it skips the block, like any skip.
Text in `utils/planDrills.ts`, overridable from the library like the drills.

## 7. S&C

### 7.1 Setup (plan screen)

1. S&C yes/no. 2. With mobility yes/no. 3. **1–4** movement patterns, up to
6 on conditioning plans (mobility isn't one; patterns with no library
exercises are greyed out).
4. **1 or 2 exercises per pattern** (auto-picked when the library has only
one). **Fingers / grip** (`carry_grip`) has no picks — it always uses fixed
exercises (§7.4). 5. **S&C goes** after the first block (default) or at the
start (§1.1). Exercises are fixed for the whole plan; history only drives
load/reps/level inside each exercise.

### 7.2 Layout

Every block **3 rounds**. Patterns per block (`groupSizes` /
`patternGroups` in `utils/scPlanBuilder.ts`, Federico 2026-12-09/10):

| Patterns | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- |
| Blocks | 1 | 2 | **3 in one block** | 2 + 2 | 3 + 2 | 3 + 3 |

**Squat and hinge never make a pair**: the hinge swaps with the first
pattern of another block; with only 2 patterns they split into two blocks.
They **may share a block of 3**.

| | Blocks | Rest between rounds |
| --- | --- | --- |
| With mobility | The first two S&C blocks each end with a held mobility exercise | 1 min |
| | Mobility: what's left of the 4 mobility slots (2 by reps, + a held one when there's only one S&C block) | 30 s |
| Without mobility | S&C 1, S&C 2 (, S&C 3) as above | 2 min hypertrophy, else 3 min |

**Joints and balance by reps** (`utils/scRepsOnly.ts`, coach 2026-12-09;
wrist, elbow, shoulder, ankle and balance): **no focus** and no weight or
level changes. The target is **one more rep than every set reached last
time** (lowest set + 1), up to **15**; same weight, same level. First time:
the exercise's first-time reps from the library (`defaultReps`, "First-time
reps" in the exercise editor), else 8. Timed ones keep their seconds. At 15
on every set the target stays at 15 and the coach sees a flag next to
Deload / Stalled ("15 reps on every set — the target stays at 15 …"); no
deload, no "stalled", no drops mid-session. The athlete's end-of-block note
says "Well done. Next time: try N reps" when every set hit today's target.
They rest like hypertrophy (2 min) and never take a sibling's focus. Core is
unchanged (below).

Every exercise is programmed for the day's S&C focus (reps from its range:
3–6 max force / explosiveness, 8–12 hypertrophy).

**Core never trains explosiveness** (coach 2026-10-21). The core pattern
ignores the day's focus and alternates **max force ↔ hypertrophy**, flipping
every two workouts (`coreFocusFor` in `utils/planRotation.ts`: workouts 1–2, 5–6, 9–10 max
force; 3–4, 7–8, 11–12 hypertrophy), so each of its two exercises goes max force →
hypertrophy → max force … The exercise editor's "Used for" and the block
editor's Focus only offer those two for core (`focusesFor`).

**Progression is per focus.** An exercise comes back with a different focus
each time (exercise 1: max force → explosiveness → hypertrophy → …), so the
athlete's weight / level prefill only looks at sessions **at the same
focus** (`findScSessions(…, { focus })` in `utils/scHistory.ts`); none → no
prefill. Each logged round now records its focus; older rounds get it from
the session's protocol. The coach's editor flag uses the exercise's focus for
"Next session: …"; its "already progressed to level X" line still looks at
any focus.

**How the weight / level moves** (added / dropped mid-session, deload, the
ladder, the coach's history) is specified in
[`sc-progression-plan.md`](sc-progression-plan.md) §3 and its Phase notes.

**Explosiveness follows max force** (2026-10-05): it never steps up from
reps (speed is up to the athlete). When the exercise's latest max force
session is newer than its last explosiveness one, explosiveness starts at
**half that weight** or **one level easier**. See
[`sc-modifications-plan.md`](sc-modifications-plan.md) §2.4.

**First time at a focus** (2026-10-05): the plan alternates a pattern's
two exercises while cycling the focus, so each exercise meets each focus
about every 3 weeks. When an exercise has no history at today's focus, its
start is borrowed from another focus: the weight is estimated from its
max force / hypertrophy session (e1RM), and a ladder starts one level
easier for hypertrophy or one harder for max force. Deload and "stuck"
count sessions across focuses. See
[`sc-modifications-plan.md`](sc-modifications-plan.md) §2.4b.

### 7.3 Mobility

The app picks the 4 mobility exercises (`movementType: "mobility"`), least
recently used first, no repeats in a workout. **Held = passive, reps =
active:** blocks 1–2 (between strength exercises) get one that can be
**held**, done as a hold; the mobility block 3 gets two that can be done by
**reps**. Short of a kind, any other mobility exercise is used in its own
way. In the exercise editor a mobility exercise is measured by **Reps**,
**Hold (seconds)** or **Both** (a default for each; stored as `unit: "reps"`
+ `defaultReps` + `defaultHold`). Mobility has **no focus or
progression**: its target is the exercise's default reps/seconds; the
exercise editor hides "Used for" and progression; the block editor shows just
a target; the athlete sees the target and **Done** (timer for timed ones), no
weight or RPE.

### 7.4 Which exercise

For each pattern, in order:

1. **Special case** for the day's focus, found by exact name:
   Fingers → Edge Lifts (max force) / repeaters (hypertrophy, 7/3s) / Jumps
   to Catch (explosiveness); Squat on explosiveness → Jumps into box.
   Missing → warning, then the plan's pick.
2. This workout's pick, if its **"Used for"** includes the day's focus.
3. The pattern's other pick, if it does.
4. Any library exercise of that pattern that does (warning).
5. Nothing → left out (warning).

"Used for" is set per exercise in the exercise editor (none = all three).

### 7.4b Edge Lifts warm-up and max (2026-10-23)

Max force Edge Lifts start from the athlete's **edge lift max** (kg, on the
`users` row: `edgeLiftMax` + `edgeLiftMaxLog`). Round 1 begins with a
warm-up of 4 holds — 10 s at 40 %, 8 s at 55 %, 6 s at 70 %, 4 s at 85 %
of the max, rounded to the load step — 1 min rest between them and 2 min
before the main set; the rounds are at 100 %. The plan puts Edge Lifts
first in its block so the warm-up comes before the other exercise. Warm-up
holds aren't logged, and Edge Lifts' weight doesn't follow the
progression rule while there is a max.

The max only changes through the **max test** (homework the coach sends
from the athlete card; done together, the athlete logs the heaviest weight
held 5 s) or when the coach types it. No max yet: the athlete warms up by
feel and the coach's card says "Needs a test". See `utils/edgeWarmup.ts`.

### 7.5 Split S&C (removed 2026-10-14)

The builder's **"Save the S&C as its own workout"** option is gone: a plan
workout is always saved as one workout. S&C parts saved before
(`planPart: "sc"`, "… · S&C") are still read — they don't move the
rotation and show as "Also today" next to their climbing workout.

### 7.6 Homework

Any block of an athlete's workout can be made **homework** in the builder
("Homework" row → pick blocks + deadline, 5 days by default). On save it goes
into its own workout (`planPart: "homework"`, `dueBy`, the slot's
`planId` / `planIndex` if any) that the athlete schedules themselves. It
never moves the rotation or counts as one of the 12. Status
(`utils/homework.ts`): not scheduled / scheduled / missed / can't attend /
overdue / done (a session started from it).

The coach's save pushes the athlete "You've got homework". The athlete
(Plan page / Home) picks a day and time up to the deadline, gets reminders
the day before and 1 hour before (with **I can't attend** / **Reschedule**),
and can say they can't attend with a message — the coach is pushed either
way. With days left after "can't attend" the athlete picks another; with
none the coach decides. Athlete writes go through the `aiProtocol`
function's `homeworkUpdate` action. Details:
`training-plan-implementation.md` §9–10.

### 7.7 Coached blocks — removed 2026-11-26

The "Coached" mode (the builder's **Coached** row and the athlete's
"Coach is here?" switch) is gone: every block runs as a normal guided
block. Old workouts and sessions may still carry `coached: true`; live
workouts ignore it, and history code keeps reading it so progression still
skips those runs and the session detail still shows them. History:
`training-plan-implementation.md` §12.

## 8. Coach screens

- **Training plan card** (2026-12-10): name, dates, a summary line
  (`traitsSummary`: the preset or the cycle, then what's on, then any
  as-before option, e.g. "Endurance · Feet use · Mental · Exploration"),
  S&C patterns (+ mobility), "n of 12 workouts built".
- **Next workout card** (Paper, reworked for the phone 2026-12-10, rules in
  docs/design-system.md §5 "Forms and coach cards"): "Workout 2 · Power
  endurance", "WEEK 1 OF 6", then the **Session** options (Strength / Power
  endurance / Power, equal widths, from draft PR #139: changes that workout
  only; its blocks, S&C focus and constraint list follow, `specWithType`),
  then the workout as **numbered steps in the order the athlete does them**
  (`workoutParts`): 01 the warm-up ("Feet use · Warm-up · technique drill ·
  15 min", "3 constraints · Warm-up · <their names>", "1 on 1 off", or
  "Route exploration · The warm-up today"), "Fall practice · Mental · 15 min",
  each climbing block ("Max bouldering · 15 min"), "S&C · Hypertrophy" with
  its exercises, and "+ Tests as homework" last. **⇄ Swap** sits on the step
  it changes, for that workout only: the S&C focus cycles Max force →
  Hypertrophy → Explosiveness; the warm-up cycles what the plan allows (§6);
  the main block (the first block step) switches to the type's other block
  only on Alternate plans (Project ↔ Max, 4×4 ↔ Base 1), and the rotation
  then balances (§5). On a phone the actions stack: "Create workout n" at
  full width, Edit details and Add to a class in halves under it. The same
  Session options and steps show in **Edit details** ("From the plan"
  panel), where a change rebuilds only that part (`replacePlanParts`). The
  old (non-Paper) card keeps its one-line-per-part list.
- **Plan form** (`TrainingPlanModal`, 2026-12-10): a full-screen page (its
  own safe area), Cancel · "New/Edit training plan" · Save/Start plan at the
  top, "To save: …" under it while something is missing, then four
  sections: THE PLAN (name, dates, Conditioning only), SESSIONS (cycle
  presets in a 2 × 2 grid, the cycle as a numbered list, ADD options, Main
  blocks), WARM-UP (Technique drill, Constraints when no drill, Route
  exploration, Mental), S&C (switch, where, focuses, mobility, movement
  patterns and their picks in 2 columns). Delete plan sits at the bottom.
- **Homework section**: each homework's deadline, workout and status, with
  the athlete's message if they can't attend. Tap one to **set a new
  deadline** (the athlete is pushed and picks a day again) or **cancel**
  it.
- **Edit details** (was Build): re-reads sessions, the plan's workouts and
  the exercise and block libraries (so library edits are always picked up),
  generates the workout, shows any warnings ("Check this workout"), then
  opens the builder with the blocks. Saving stores `planId` / `planIndex`
  and the card moves on.
- **Create**: the same generation, saved as is — no builder — so the
  athlete sees it right away (Density test as homework with the default
  deadline, as the builder's Save does). With warnings the coach picks
  Cancel / Edit details / Create anyway.
- The builder's "Suggested warm-up" card is only for hand-built workouts.

## 9. Adaptation tags

Blocks still carry an `adaptation` tag (analytics colours and labels).
Current list: technique, strength, power, power endurance, conditioning,
balance, fear management, general, test.

- **Removed 2026-10-04:** coordination / RFD, tension (and endurance
  earlier). Blocks still tagged with them fall back to their block type's
  default.
- **`general`**: only the fallback for untagged free / exploration sessions;
  can't be picked.
- Technique and fear management are trained through warm-ups; conditioning is
  covered by S&C; balance isn't in the plan yet; test = the Density test.

## 10. Later / open items

- **Plans without a focus** (2026-12-10): the preset names (Balanced,
  Endurance, Strength, Power) and the drill / Fall practice texts are
  drafts for Federico to change. Later, not now: Foot swaps' fast/slow
  feedback → a restriction; the technique modules (#124) as a 4th
  Technique option.

- ~~**Plan progress for athletes**~~ — done 2026-10-04: the athlete's Plan
  page (focus + S&C patterns, timeline, workouts done / left by main type,
  latest workout) — the app's home when there's an active plan. See
  [`redesign.md`](redesign.md) §4.
- **More constraints** for Strength/PE, Power and Fear management (3 each →
  every warm-up for those focuses is the same 3; Power and Fear management
  share 2). Free-session candidates in the library: Traverse / Precision Swap
  Traverse, El juego de pies (technique), Lances, potencia: Saltos,
  Coordination boulders (power), Blindfolded Climbing Partner Drill
  (technique or fear management).
- **Balance**: warm-up drill(s) and a slab free-session block (200 mov, Slab
  are candidates).
- **S&C tests** at the start / end of a plan.
- **A second hinge exercise** in the library (only KettleBell Deadlift today,
  so both weekly workouts get it).
- **Tag exercise limits** ("Used for") — until tagged, an exercise counts as
  usable for every focus (e.g. a max-force squat can fall back to Jumps into
  box).
- **Appwrite:** an index on `protocol.planId` if queries complain; delete
  the old targets table whenever convenient.
- **Not tested on a device yet** — coach screens need a login; checked by
  type-check, automated tests and a web build only.
- **Security (separate task):** `blocks` and `exercises` are readable with
  no login; check sessions / users permissions.
