# The athlete's days (day-based Home)

Federico, 2026-12-10: Home shows what is planned for **today**, not just the newest workout. A workout is planned for one of the athlete's classes, or for a day on their own, at the gym or at home. Any other day is a rest day. Built from the canvas "Athlete Plan Screen" (Home1–Home8, https://claude.ai/artifact/RwyQ5w9cPUZRnrCeeiEfrs); the look is in `docs/design-system.md`.

## Data

Three optional columns on `protocol` (a workout), made by `scripts/day-plan/create-columns.mjs`:

| Column | Type | Meaning |
|---|---|---|
| `plannedDate` | string(10) | the day it's for, `YYYY-MM-DD`, gym time (Bogotá) |
| `plannedClassStart` | float | the start of the athlete's class that day in hours (`8`, `9.5`, `18.5`); empty = on their own |
| `place` | string(16) | `gym` or `home`, for a workout on their own |

Plus a key index on `plannedDate` (the server's missed check reads by date). Nothing needs a backfill: a workout without `plannedDate` isn't on a day.

A homework with a picked day (`scheduledFor`) also counts as a workout of their own on that day. A homework without a day stays in the homework section.

## Rules (`utils/dayPlan.ts`, tests in `scripts/progression-tests/dayPlan.test.ts`)

- **One class, one date.** A class workout sits on that class. If the athlete moves the class to another time that week, the workout moves with it. If the class isn't on their week (not published yet, or they left it), the workout still shows on its day at its time.
- **Two things the same day:** the class (or the earliest one) is Today's main name; the rest are small "Also today" rows with their own Start. The S&C split off the same plan workout is an "Also today" row too.
- **Nothing planned:** REST, with the next thing planned under it.
- **Done:** a workout with a saved session for it is done. When everything today is done, Today says DONE.
- **Missed:** a planned workout whose day has gone by without a session leaves Home. The next morning (from 8:00 gym time, once a day, from the hourly class cron) the server pushes the coach: "Missed workout · {athlete} didn't do {workout} yesterday (8:00 AM class). No session was saved for it." (`functions/aiProtocol/src/missedWorkouts.js`). Not for homework, split-off S&C, the athlete's own library saves, or a workout they already said they can't do (`users.dayStatus`, the "I can't today" button: the coach was told then).
- **Old rule until the coach dates a workout:** while none of the athlete's coach workouts has a `plannedDate`, Today keeps the old pick (the coach's Home pick, else the newest workout), every day, on today's class if there is one. The first dated workout switches that athlete to the days (`followsDays`), so nobody lands on REST the day this ships.
- **Plan paused today:** PAUSED, "Back on {date}" and the reason. A pause starting within a week shows in the training plan section.

## Putting a workout on a day

Until the coach screen for it exists (thread "Build coach screen to assign workouts"), use the script. Dry run by default, `--apply` writes:

```
node --env-file=.env.local scripts/day-plan/assign.mjs --username=AleFuego                                   # their workouts and what's planned
node --env-file=.env.local scripts/day-plan/assign.mjs --username=AleFuego --workout="Workout 12" --date=2026-12-11 --class=8:00
node --env-file=.env.local scripts/day-plan/assign.mjs --username=AleFuego --workout="Jump rope" --date=2026-12-13 --place=home
node --env-file=.env.local scripts/day-plan/assign.mjs --username=AleFuego --workout="Workout 12" --clear
```

## Home (`components/home/day/`)

`DayHome.tsx` loads the plan, sessions, workouts and the class week, builds the day items and renders two pages in `DayPager.tsx` (dots at the bottom, the initial top right opens Settings, no tab bar for athletes):

- **Today** (`TodayPage.tsx`, models in `utils/dayHome.ts` `todayModel`): the name with the curtain melt, when/where, the time column (`TimeColumn.tsx`), "Also today" rows, the new-feature row, the Start bar. REST / DONE / PAUSED / a class without a workout yet get the Next row instead.
- **Coming up** (`ComingUpPage.tsx`, `comingUpModel`): the next thing with the side melt, "In 2 days", the week rail from today to Sunday; tap a day for its card (`DaySheet.tsx`, the lip melt, its column). Under the rail: next-session tasks, homework, the training plan, cardio, Conditioning basics.

The third page, Stats (route exploration points or the project, then the package), left the athlete Home on 2026-12-12 (Federico: "ya no quiero que esté esa parte en la homepage"). It is now the first card of the coach's athlete page, Stats tab: `components/coach/ClimbingStatsCard.tsx`. Athletes still see their classes left in My week.

Slots for "I can't today" / "Short on time" (thread "Build I can't today and Short on time"): `useTodayPage({ actions })` (above Start on Today) and `DaySheet({ actions })` (under the column on a day's card). Home passes nothing yet.

The pure parts (`utils/dayHome.ts`, `utils/heroFit.ts`, `utils/timeColumn.ts`, `utils/meltShape.ts`) are tested in `scripts/progression-tests/dayHome.test.ts` and `homeVisuals.test.ts`.

## Setup order

1. `node --env-file=.env.local scripts/day-plan/create-columns.mjs`, then again with `--apply`. **Before** the EAS update (the app reads the columns).
2. The function change (missed push) deploys from main when merged (`functions/aiProtocol`, auto). Manual deploy only with Federico's written OK.
3. EAS update, both channels. No native build: the melt is react-native-svg.
