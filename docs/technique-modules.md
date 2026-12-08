# Technique modules

Asked by Federico on 2026-11-25 (thread "Design technique modules whiteboard"). Whiteboards: [design](https://claude.ai/artifact/4uXt2DVcVJNjmdVRHSqUPK), [V1 workflow](https://claude.ai/artifact/Nz4Yr37rsTMTHp3idufk2b).

## What it is

A Technique-focus training plan can run a **technique module**: a ~6-week course whose levels the athlete unlocks one at a time, by what they show, not by date. The first module is **Footwork** (from the "Técnica de pies" working document): every time a hand moves, one foot presses flat on the bare wall.

| Level | Rule |
| --- | --- |
| 1 · Free foot | The athlete picks which foot stays on the wall |
| 2 · Opposite foot | Left hand moves → right foot on the wall, and the reverse |
| 3 · Same foot | Left hand moves → left foot on the wall, and the reverse |

Each module session: spray wall to explore (5 to 6 easy moves at a time, with the rule), then 1 easy route to apply (once normally, then with the rule, **filmed for the coach**), a two-tap log, one chip question, and the technique card their answer points to (Experiment → Understand → Identify). The first session is the **start check**; the first session in the plan's last week is the **retest**. The coach watches the video and decides when the athlete moves up a level.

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

1. **Intro slides, before the first workout with the module** (Federico 2026-11-28: a feature's intro is the **first thing** the athlete sees of it; slides in this order: **there's something new** → **its name** → **why** → **how to use it**. 2026-12-08: a new feature's intro shows in the **workout preview**, before the workout starts, never as a screen once a block is up). They're an entry in `components/FeatureIntros.tsx` (`TECHNIQUE_INTROS`, slides from `components/techniqueIntro.tsx`): the Home / Plan workout card shows "New in this workout · Footwork module · see how it works" above Start, and Start shows the slides first, the last one ending on "Start workout". The "how" part has two slides: Federico's demo video, then the session in one paragraph. Seen = AsyncStorage `feature-intro-seen:technique-<id>` (the same flag as when they were the block's first screen, until 2026-12-08). "See the intro again" on the block intro reopens them.
2. **Block intro:** level, route colour, 20 min; a "New level" card when the rule changed since the last session (AsyncStorage `technique-level-seen:<userId>:<id>`); the start check or retest card; **today's rule** with "Watch the example"; How it works (numbered) and what unlocks the next level ("To move up to Level 2: 2 sessions in a row with 0–1 breaks that felt OK or easy. Then your coach checks your video. You have 1 of 2.").
3. **Spray wall**, 10 min on the **workout header's timer pill** (Federico's design 2026-12-08: the pill replaces every block's own clock; `useBlockTimer().start({ total })`, read with `useBlockSecondsLeft()`, `utils/blockTimer.ts`): tap the pill to pause, it beeps at 0:00. The screen has the rule's cue and three steps (5 to 6 easy moves then step off and rest, stay low, no spray wall → any easy wall), with the room the ring used to take. At 0:00 it goes on to the route. The other steps are untimed, so the pill is gone after the spray wall; the line under the header moves on with each step (`stepProgress`).
4. **The route** (`routesPerSession`, Footwork: 1): pick one (colour swatch) and climb it **the normal way** → **with the rule** (with a tip: foot first, then hand) and **film it for the coach** → **two taps**: rule breaks (0 / 1 / 2 / 3+, with what counts as one) and how it felt. A module with more routes a session says "Route 2 of 2" and offers "Out of time? Finish with 1 route".
5. **One question** (up to 2 answers, "Not sure" alone) → **What you found:** the technique cards ("New for you" / "You found it again"), what the session did (ready for the next level, streak, not yet with a tip, module done, waiting for the coach, practice), the start check / retest lines, whether the video went to the coach, today's route and everything found so far.

**Back is the workout header's** (2026-12-08, like every block): one step back inside the block (spray wall → block intro, route → spray wall, which starts its 10 min again, with the rule → the route, two taps → with the rule; with the camera open it closes it). On the block intro it goes to the previous block (hidden when the module is the first block). Hidden on the question and on what they found: the route is already counted.

**The session is fixed at Start:** kind (start check / level / retest), level and colour come from the progress then, and stay for the whole session even after a route changes the progress. Colour: two below flash (`flashLevel` from the shared own-row read, no extra read); the retest uses the start check's colour.

**Filming** (Federico 2026-12-07: the coach reviews the video and decides the level up): the "with the rule" screen has a "Film it for your coach" card (lean the phone so it sees the whole body, or ask a friend) with a Film it button. Same recorder and upload as Spray wall and Project bouldering (`VideoRecorder`, `saveVideoLocally`): the clip goes to the coach's Library with a "New video" push ("Footwork module · Level 1 · Free foot · with the rule"), and Save on the two taps puts its `videoId` on the route's attempt. Filming is optional; the last screen reminds them to film next time. Session history has a play button on the filmed route (coach: with feedback).

**Saved on the workout's attempts** (`Attempt.technique`, `utils/techniqueSession.ts`):

```json
{ "kind": "route", "route": 1, "session": "level", "level": 1, "colour": "orange", "breaks": 1, "feel": "ok" }
{ "kind": "result", "session": "level", "level": 1, "colour": "orange", "outcome": "level_up", "streak": 0, "nextLevel": 2, "nextColour": null }
{ "kind": "answer", "chips": ["wall"], "cards": ["smear"], "fresh": ["smear"] }
```

- The progress counts the routes **once**, when the last route is saved (or on "Finish with 1 route"), and the result attempt keeps what it led to. If the app closed in between, the answer counts them.
- A reopened block picks up where it was (`resumeStep`): after the last route → the question; after the answer → what they found.
- **Session history** (`SessionDetailModal`) shows it: "Session · Level 1 · Free foot · Orange", each route's line (" · filmed" and a play button when it has a clip), the answer, the result ("Level 2 ready for the coach"). In edit mode it's shown, not edited.

**Demo video:** `components/DemoVideo.tsx` loops it muted, mixes with the athlete's music (never stops it), starts as soon as it's ready, tap to pause, corner button for full screen. It ships **inside the app** (`assets/videos/footwork-demo.mp4`), so it plays at once with no download. The cut since 2026-12-07 is made for someone who knows nothing about the rule: part 1 is one move in slow motion (0.4×) with a ring on the left foot ("Flat on the wall · no hold", "While a hand moves"); part 2 is the whole climb at normal speed. 26 s, 720×960 (3:4), H.264, no audio, 2.2 MB. Rebuild it with `bash scripts/technique-modules/demo/footwork-demo.sh <IMG_0947.MOV>` (source in the project files).
- **iPhone clips are HDR** (HLG, BT.2020). Copied as they are, phones play them washed out: the script tone-maps to SDR BT.709 and tags the file so. Do the same for any new demo clip.
- **Room for the video:** a slide with a video has a smaller card. (While the slides were the block's first screen, 2026-12-05 to 12-08, they used `SlidesBody inset={false}`: the workout screen already keeps clear of the top bar and home bar, and a second inset pushed everything down and shrank the video.)

## Text and instruction types

| Field | Instruction type | Shown |
| --- | --- | --- |
| `module.intro` | Slides | In the workout preview, before the first workout with the module (new → name → why → how). **Never names a technique** |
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
- **Pass:** ≤ 1 break and OK or easy. **2 passing routes in a row**, across sessions, at the athlete's level and colour earn the next step. With 1 route a session (Footwork) that's **2 sessions in a row**. A failed route resets the run.
- **Too easy:** when every route in that run had 0 breaks and felt easy, the next step is **one colour up** instead of a level up, up to `maxColourStep` colours. **Footwork has 0** (Federico 2026-12-07: never a harder colour), so it always goes to a level up.
- **Level up:** proposed, not given (`pending`). The coach watches the video and confirms (`confirmLevelUp`) or holds (`holdLevelUp`: stay and earn it again). **It never unlocks on its own** (Federico 2026-12-07; before, it did at the next module session, logged as `auto`, which older progress may still show). While it waits, sessions are practice at the same level. The coach can also set any level by hand (`setLevel`).
- **Last level passed:** `mastered`. They stay on Level 3.
- **Colour:** two below flash (Federico 2026-12-07: one below was way too hard), orange floor; no flash level → orange. Plus the colour step. The start check is always Level 1 at the base colour and keeps its colour, so the retest uses the same one.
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
- 2 routes a session, 10 min of spray wall, 20 min in all. Out of time → finish with the routes done. (Changed after his test, below.)
- The progress counts each route once, when the session's last route is saved.

## After Federico's test (2026-12-07)

- **1 route a session** ("2 is way too much"); the spray wall says **5 to 6 easy moves** at a time (How it works, step 1).
- **Routes 2 colours below flash**, and **never a harder colour** (no colour up).
- **Filming:** the route with the rule is filmed for the coach, who decides the level up from the video. No level unlocks on its own any more; PR 5 adds the coach's Confirm / Hold.
- **Demo video** re-cut for a beginner (slow motion with a ring on the foot, then the whole climb), tone-mapped from HDR, with more room on the slide and a full-screen button.
- **Benchmark:** the plan's Benchmark sequence goes in the workout on test days, not as homework (`docs/training-plan.md`).

## Open (decide before PR 5)

- Push to the coach on "ready for Level 2", or plan card only? Default: plan card only in V1 (the clip itself already sends a "New video" push).
- Footwork texts above are Claude's draft for Federico to edit.
- Filming optional (default) or required to save the route?
- Real phone: the video starts at once without stopping music, its colours look normal and full screen works; the intro slides clear the iPhone top bar; filming from the "with the rule" screen reaches the coach.
