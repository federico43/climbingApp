# Technique modules

Asked by Federico on 2026-11-25 (thread "Design technique modules whiteboard"). Whiteboards: [design](https://claude.ai/artifact/4uXt2DVcVJNjmdVRHSqUPK), [V1 workflow](https://claude.ai/artifact/Nz4Yr37rsTMTHp3idufk2b).

## What it is

A Technique-focus training plan can run a **technique module**: a ~6-week course whose levels the athlete unlocks one at a time, by what they show, not by date. The first module is **Footwork** (from the "Técnica de pies" working document): every time a hand moves, one foot presses flat on the bare wall.

| Level | Rule |
| --- | --- |
| 1 · Free foot | The athlete picks which foot stays on the wall |
| 2 · Opposite foot | Left hand moves → right foot on the wall, and the reverse |
| 3 · Same foot | Left hand moves → left foot on the wall, and the reverse |

Each module session: spray wall to explore (feet free, find two ways to do the hardest move), then routes to apply (once normally, then with the rule), a two-tap log per route, one chip question, and the technique card their answer points to (Experiment → Understand → Identify). The first session is the **start check**; the first session in the plan's last week is the **retest**.

**Goal of the athlete's screens (Federico 2026-12-05):** walk someone who is starting climbing through the module **with no coach there to explain**. Every screen says what to do next in plain words.

## Build order (one draft PR each)

1. **Rules, no UI** (this file's first version): `utils/techniqueModules.ts` (the module definition) and `utils/techniqueProgress.ts` (the rules). Tests: `scripts/progression-tests/techniqueModules.test.ts`.
2. **Plan picker and rotation** (see below): `training_plans.techniqueModuleId`; on Technique plans, the module replaces the 3 technique constraints on odd workouts.
3. **Progress storage** (see below): `users.techniqueProgress` (TEXT column), phone copy first, like next-session tasks.
4. **The athlete's module block** (see below): `components/TechniqueModuleBlock.tsx`, `utils/techniqueSession.ts`. Tests: `scripts/progression-tests/techniqueSession.test.ts`.
5. Coach confirmation on the plan card.

## In the plan (PR 2)

- **Plan editor:** with focus Technique, a "Technique module" row: None (the 3 technique constraints, as before) or Footwork. Stored in `training_plans.techniqueModuleId` (string 32, optional), only written once a plan has one, so other plans save before the column exists. Run `scripts/technique-modules/create-column.mjs` (dry run, then `--apply`) before picking a module. Changing the focus away from Technique clears it.
- **Rotation:** `warmupFor` returns `"module"` instead of `"constraints"` on odd workouts when `planTechniqueModule(plan)` is set. Even workouts keep 1 on 1 off. The coach's ⇄ on the warm-up row swaps module ↔ 1 on 1 off (`swappedWarmup`).
- **The block:** `technique_module` (`components/workoutBlocks.tsx`) saves only `moduleId`, the name ("Footwork module"), the goal and 20 min. The level and colour are read from the athlete's progress when it starts (PR 3–4), so workouts built ahead never go stale. It isn't in the block picker. Next-session tasks go right after it, like after the constraints.
- **Since PR 4** the block has its own screens (below); the free-session stand-in is gone.
- **Summaries:** the coach's Plan card says "Warm-up · Footwork module"; the athlete's Plan page and the workout summary show a "Footwork module" warm-up, 20 min.
- Tests: `scripts/progression-tests/techniqueRotation.test.ts`.

## Progress storage (PR 3)

- `users.techniqueProgress`, a **text** column (the users table has no room for another string one). Create it with `scripts/technique-modules/create-progress-column.mjs` (dry run, then `--apply`), **before the EAS update**. Until it exists, progress stays on the phone only.
- `services/techniqueProgress.ts`: phone copy (AsyncStorage `techniqueProgress.<userId>`) written first, then the server; the newer copy wins on load; saves run one after another.
- `contexts/TechniqueProgressContext.tsx` (`useTechniqueProgress`): `moduleProgress(id)` and `updateModule(id, fn)`, loaded once per sign-in, under the tabs next to the next-session tasks provider.
- **One user-row read for both:** `services/ownUserRow.ts` shares the sign-in read of the athlete's own row between next-session tasks and technique progress (reused for 60 s), so this adds no read.

## The athlete's block (PR 4)

`components/TechniqueModuleBlock.tsx`, step by step:

1. **Intro slides, first time on this phone** (Federico 2026-11-28: a feature's intro is the **first thing** the athlete sees of it, before the block intro; slides in this order: **there's something new** → **its name** → **why** → **how to use it**). They're the block's first screen, like the next-session tasks intro. The "how" part has two slides: Federico's demo video, then the session in one paragraph. Seen = AsyncStorage `feature-intro-seen:technique-<id>`. "See the intro again" on the block intro reopens them.
2. **Block intro:** level, route colour, 20 min; a "New level" card when the rule changed since the last session (AsyncStorage `technique-level-seen:<userId>:<id>`); the start check or retest card; **today's rule** with "Watch the example"; How it works (numbered) and what unlocks the next level ("Level 2 unlocks after 2 routes in a row with 0–1 breaks that felt OK or easy. You have 1 of 2.").
3. **Spray wall**, 10 min, pausable (`hooks/useCountdown.ts`, shared with route exploration): the rule's cue and three steps (stay low, two ways for the hardest move, no spray wall → any easy wall). At 0 it goes on to Route 1.
4. **Each route** (2): pick one (colour swatch) and climb it **the normal way** → **with the rule** (with a tip: foot first, then hand) → **two taps**: rule breaks (0 / 1 / 2 / 3+, with what counts as one) and how it felt. From Route 2 on, "Out of time? Finish with 1 route".
5. **One question** (up to 2 answers, "Not sure" alone) → **What you found:** the technique cards ("New for you" / "You found it again"), what the session did (level up, too easy → next colour, streak, not yet with a tip, module done, waiting, practice), the start check / retest lines, today's routes and everything found so far.

**The session is fixed at Start:** kind (start check / level / retest), level and colour come from the progress then, and stay for the whole session even after a route changes the progress. Colour: one below flash (`flashLevel` from the shared own-row read, no extra read); the retest uses the start check's colour.

**Saved on the workout's attempts** (`Attempt.technique`, `utils/techniqueSession.ts`):

```json
{ "kind": "route", "route": 1, "session": "level", "level": 1, "colour": "orange", "breaks": 1, "feel": "ok" }
{ "kind": "result", "session": "level", "level": 1, "colour": "orange", "outcome": "level_up", "streak": 0, "nextLevel": 2, "nextColour": null }
{ "kind": "answer", "chips": ["wall"], "cards": ["smear"], "fresh": ["smear"] }
```

- The progress counts the routes **once**, when the last route is saved (or on "Finish with 1 route"), and the result attempt keeps what it led to. If the app closed in between, the answer counts them.
- A reopened block picks up where it was (`resumeStep`): after the last route → the question; after the answer → what they found.
- **Session history** (`SessionDetailModal`) shows it: "Session · Level 1 · Free foot · Orange", each route's line, the answer, the result ("Level 2 ready"). In edit mode it's shown, not edited.

**Demo video:** `components/DemoVideo.tsx` loops it muted, mixes with the athlete's music (never stops it), starts as soon as it's ready, tap to pause. It ships **inside the app** (`assets/videos/footwork-demo.mp4`), so it plays at once with no download: 29 s, 720×1280 H.264, no audio, about 2.3 MB (compressed from his 32 MB clip; source in the project files `technique-modules/footwork-demo.mp4`). Swapping in the edited video later = replace the file + EAS update.

## Text and instruction types

| Field | Instruction type | Shown |
| --- | --- | --- |
| `module.intro` | Slides | First time only, before anything else (new → name → why → how). **Never names a technique** |
| `level.rule` | Coach notes | Block intro and the "with the rule" screen. **Never names a technique** (a test checks this) |
| `module.howItWorks` | How it works | Numbered card under the coach notes, ≤ 4 steps |
| `level.cue` | Cue | One line on the spray wall screen |
| `module.spraySteps` | How it works | Under the cue on the spray wall screen |
| `module.ruleTip` | Coach notes | Under the rule on the "with the rule" screen |
| `module.breakHint` | Coach notes | What counts as a rule break, on the two-tap log |
| `module.startCheck` / `module.retest` | Coach notes | Block intro of those two sessions |
| `technique.note` | Coach notes | The reveal card, only after the athlete's answer points to it |
| `level.expected` | Coach only | What the coach usually sees appear at that level |

The text lives in code (Federico 2026-11-27: "code first"), so changing it is a PR plus an EAS update. It can move to an Appwrite table later if modules need editing in the app.

## The rules (`utils/techniqueProgress.ts`)

- **Route log:** rule breaks (0 / 1 / 2 / 3+) and feel (hard / OK / easy).
- **Pass:** ≤ 1 break and OK or easy. **2 passing routes in a row**, across sessions, at the athlete's level and colour earn the next step. A failed route resets the run.
- **Too easy:** when every route in that run had 0 breaks and felt easy, the next step is **one colour up** instead of a level up (at most 1 colour). The run then starts again at the new colour.
- **Level up:** proposed, not given (`pending`). The coach confirms (`confirmLevelUp`) or holds (`holdLevelUp`: stay and earn it again). If the coach hasn't answered by the athlete's next module session, it unlocks when that session starts (`atSessionStart`, logged as `auto`). The coach can also set any level by hand (`setLevel`).
- **Last level passed:** `mastered`. They stay on Level 3.
- **Colour:** one below flash, orange floor; no flash level → orange. Plus the colour step. The start check is always Level 1 at the base colour and keeps its colour, so the retest uses the same one.
- **Start check / retest:** the start check is the very first session; its routes count toward Level 2 like any other. The retest is the first session in the plan's last week (`isFinalPlanWeek`, paused weeks included), **once per plan** (a retest from before the plan's start belongs to an earlier plan).
- **Reveal:** up to 2 chips; each points to a technique card (or none, for "Not sure"). `found` keeps every card revealed so far.
- **History:** every level change (`coach`, `auto`, `coach_set`), last 20 kept.

## Storage shape

```json
{ "updatedAt": 0, "modules": { "footwork": {
  "level": 1, "colourStep": 0, "streak": 0, "easyRun": true,
  "pending": { "level": 2, "since": "2026-12-03" }, "mastered": false,
  "found": ["smear"], "startCheck": { "on": "…", "level": 1, "colour": "orange", "routes": [{ "breaks": 1, "feel": "ok" }] },
  "retest": null, "history": [{ "level": 2, "on": "…", "by": "coach" }], "sessions": 3 } } }
```

Progress is per athlete, not per plan, so it carries over to the next plan. A full Footwork entry stays well under 4,000 characters (tested).

## Decided in PR 4 (Federico 2026-12-05: "I'll let you decide")

- The intro slides are the block's first screen, not a pop-up, so nothing comes before them.
- 2 routes a session, 10 min of spray wall, 20 min in all. Out of time → finish with the routes done.
- The level up message tells the athlete the coach can hold it; it unlocks at their next module session either way.
- The progress counts each route once, when the session's last route is saved.

## Open (decide before PR 5)

- Push to the coach on "ready for Level 2", or plan card only? Default: plan card only in V1.
- Footwork texts above are Claude's draft for Federico to edit.
- Real phone: the video starts at once without stopping music; the intro slides clear the iPhone top bar.
