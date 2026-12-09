# Home routines

Short sessions the coach gives an athlete to do at home, again and again
(mobility every other day, a short conditioning session on their own),
with a deal, reminders and a board of who did it. Asked by Federico on
2026-12-07, design canvas https://claude.ai/artifact/Pneod8yuCEHkBce1PNqEcg
(boards R1–R4), "let's build it" on 2026-12-08.

## The flow

1. **The coach gives one** (R1). From an athlete's page (card "Routines" ›
   New) or from the board (Design tab › Routines › New). The workout is made
   by the app (Mobility: the plan's mobility picks, 4 exercises, 3 rounds,
   about 15 min; Conditioning: the plan's S&C as a session on their own,
   only with an active plan that has S&C) or taken from the workout library.
   How often: every other day (default), 3 a week, every day. The app makes
   the easy version; the coach can change it (rounds, which exercises,
   series, minutes, attempts; never more than the full one). Until: end of
   the plan (default), 4 weeks, or no end. "Send to Sam" saves the row and
   pushes the athlete ("New routine from your coach").
2. **The athlete makes the deal** (R2). The deal opens by itself once per
   routine (and from the push). The first time ever, the feature's intro
   comes first (4 slides: new → Routines → why → how). Three promises to
   tick (do it every other day; if I can't, tell my coach in the app; short
   on time, do the 5 min version) and the reminder time (7 AM, 12 PM, 6 PM
   default, 8 PM). "I'm in" saves it. "Reminder 6 PM · change" on the card
   reopens it to change the time.
3. **Home and Plan** (R3) show a card per running routine: due today →
   Start · 15 min, Easy version · 5 min, Can't today. Can't today asks why
   (No time, Sick, Sore or injured, Travelling, Other); the coach sees it on
   the board (no push), and it's due again tomorrow. "I can after all" takes
   it back. The last 12 days as dots, "5 of 6 done".
4. **The coach's board** "Who did it" (R4), Design tab › Routines: every
   running routine in three groups. Needs a nudge (missed without a word,
   or no deal made after the first day), Told you they can't, On track
   (first 5, then "+ N more"). Tap a row to change, end or delete it.
   Nudge / Message opens a ready message to edit: Send push, or Copy for
   WhatsApp (the share sheet, which also has Copy). The row shows "nudged
   yesterday" for a week.

## Rules (utils/routines.ts, tested in scripts/progression-tests/routines.test.ts)

- **Rolling, no pile-up** (Federico's pick): due from the day of the deal;
  after a day it's done, due again 2 days later (every day: the next day).
  A missed day stays due until it's done; it never piles up into two.
  3 a week: the same, and once 3 are done in a Mon–Sun week, the next one
  is due on Monday.
- **Done** = a session started from the routine (session `protocolId` =
  routine id). **Easy** = from its easy version (`protocolId` = the routine's
  `easyId`). **Gym** = for a conditioning routine only, any other session
  that day with S&C logged (an S&C attempt with a focus), while the routine
  runs. The best of the day wins (done > easy > gym).
- **Can't today** moves it to the next day. Days before the deal and after
  `until` are off. A paused plan pauses it (nothing due, moves on).
- **The deal's day is never missed** (it may be made at night): not done
  that day, it's due the next.
- **Tally** ("5 of 6 done", the board's numbers): done of the times it was
  due, today left out. A run of missed days counts one owed session per
  interval (every other day: 3 days missed in a row = 2).
- **The board's line**: "Missed yesterday, nothing said", "Missed Sun,
  nothing since", "Sick since Sun", "No time today", "Hasn't made the deal
  yet", "Done today", "Easy version today", "Due today", "Next: tomorrow".
  Needs a nudge sorts the longest silence first.
- **Easy version made by the app**: about a third. S&C: 1 round of the first
  3 exercises; intervals: a third of the series; timed blocks: a third of
  the minutes (3 at least); attempts: a third.

## Reminders (this phone, services/routines.ts)

Local notifications, set again every time Home or Plan loads (so a day
already done never rings and a new time counts at once): the next 6 due
days at the deal's time, skipping paused days and stopping at `until`;
today only if it's still due. When the time is 6:30 PM or earlier, a second
one at 8:30 PM ("Still time for mobility / Even the 5 min version counts.").
Identifiers start with `routine-`; Android channel "Routine reminders".
Tapping a reminder or a nudge opens today's choice (Start, Easy version,
Can't today); the new-routine push opens the deal.

## Data

Table `routines` (scripts/routines/create-table.mjs, dry run without
`--apply`): `athleteId`, `coachId`, `name`, `kind` (mobility / conditioning /
workout), `every` (every_other_day / three_a_week / daily), `until`
(YYYY-MM-DD, null = no end), `blocks` and `easyBlocks` (workout JSON),
`easyId` (the easy version's link id), `deal` (`{ at, remind }`), `cantDays`
(`[{ day, reason }]`, 90 days kept), `nudgedAt`. Indexes on `athleteId` and
`until`. Its own table: the users table's string budget is full, and Part 1
(project bouldering) uses `users.project`. Before the table exists the app
shows no routines and saving says to run the script.

Reads stay low: the athlete reads their routines with Home's session list
(read cache); the board reads running routines only (`until` null or ≥
today) and the coach dashboard's 60-day session list (same query, so the
cache shares it).

## Pushes (functions/aiProtocol)

- `routineAssigned` `{ routineId }`: coach only, async; "New routine from
  your coach" / "Mobility, every other day. Open it to make the deal."
- `routineNudge` `{ routineId, message }`: coach only, sync, returns
  `notified` (phones reached). 0 → the sheet says to use WhatsApp.

Both are in the push log (source = the action). The function deploys from
main; a test deploy of a branch only with Federico's written OK. Android
gets no push until FCM is set up (PR #116); local reminders work there.

## Known limits

- A routine session pings the coach "Workout completed" like any workout.
- The coach's dashboard and plan progress don't count routine sessions as
  plan workouts (they have no plan link); they do show in recent activity.
- Jump rope cardio keeps its own deal (cardio plan); not a routine.

## Test on a real phone

In the "Pruebas en teléfono real" doc: the new-routine push opens the deal;
reminders ring at the chosen time and at 8:30 PM, not on a day already done;
a tapped reminder opens today's choice; the nudge push arrives and "Copy for
WhatsApp" opens WhatsApp with the text.
