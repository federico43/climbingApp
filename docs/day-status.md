# "I can't today" and "Short on time"

Federico, 2026-12-10, from the canvas "Athlete Plan Screen" (Home2 and the swipe-up card).

- **I can't today**: sheet with an optional "why", then "Tell my coach". Saves a `cant` entry and pushes every coach ("Can't go"). Home shows a "Can't go" card with **Undo, I can go**.
- **Short on time**: sheet with the minutes that actually cut something (20 / 30 / 45 / 60), with the blocks kept and the ones crossed out. Saves a `short` entry and pushes the coach ("Short on time", "Doing 3 of 5 blocks"). Start then runs only the kept blocks. **Back to the full workout** undoes it.
- The short version (`utils/dayStatus.ts shortVersion`) never drops the warm-up or the first main block. It drops S&C first, then free sessions and intervals, then later main blocks before earlier ones. Times come from `estimateBlockSeconds` (the athlete's own history, else the block settings).
- Data: `users.dayStatus` (TEXT, JSON list, at most 12 entries, entries older than 14 days dropped on each write). One entry per workout id per day: `{ day, ref, status, name, note?, minutes?, kept?, total? }`. Home reads it with the user row it already loads: no extra read.
- Written only by the function (action `workoutDayStatus`, `functions/aiProtocol/src/dayStatus.js`), not by the app. A repeat of the same status saves without pushing again; Undo is quiet.
- Setup: `node --env-file=.env.local scripts/day-status/create-column.mjs --apply`, then the function must be deployed from main (auto).
- Mounted today on the plan tab (`app/(tabs)/(buttonTabs)/plan.tsx`) under the active workout. The day-based Home moves `DayActions` / `DayResult` to its Today page: they only need the workout, its blocks, the day and the entries.
