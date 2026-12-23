# Your own gym

An athlete who climbs somewhere else gets a gym of their own: a name, its colour grades, a spray wall they photograph, and the sequences they build on it (Federico, 2026-12-21; design canvas https://claude.ai/artifact/1RHqC47CGptntBtQSDnEjK).

## Flow

1. **Coach**: athlete page › Their home › **Own gym** switch (`components/coach/OwnGymCard.tsx`). On saves `users.gymAccess = "on"` and calls the aiProtocol action `gymEnabled`, which pushes the athlete ("You can set up your new gym: colours first, then your spray wall."). The card shows the status and "Send the push again".
2. **Athlete, Today**: until they pick a gym, Today is a workout-shaped task "Set up your gym" (`DayHome.tsx`, `GYM_SETUP_MODEL`). Today's planned workout moves under "Also today". The intro (`FeatureIntros.tsx` `GYM_INTRO`) shows in the preview, and before setup the first time. Setup saves no session.
3. **Setup** (`components/gym/GymSetup.tsx`, a full-screen page with its own safe area):
   1. Colours: pick a shared gym (or Soul Climbing), or "My gym isn't here" → name, 2–8 colours easiest first (12 swatches), and the flash level on it.
   2. Spray wall (optional): camera or photo library, the wall's name. Upload + preview like the coach's wall screen (`services/wallPhotos.ts`).
   3. First sequence (optional): the athlete sequence builder on that wall.
4. **Settings › My gym** (`app/(tabs)/(buttonTabs)/my-gym.tsx`): colours, flash level, "Edit your gym" (only the athlete who built it), add a wall, change gym.
5. **Coach, Settings › Gyms** (`app/(tabs)/(buttonTabs)/gyms.tsx`, Federico 2026-12-21): every gym athletes built, who climbs there, who built it, its walls. **Edit** opens the colours page (`GymSetup` with `admin`: saves only the gym, no flash level). **Delete** clears `users.gymId` for its climbers (they get "Set up your gym" again; the switch stays on) and deletes the row; its walls and sequences stay in the tables, hidden.

## Data (`scripts/gym/create-tables.mjs`)

| Where | What |
|---|---|
| `gyms` (new) | `name`, `ownerId`, `colours` (JSON `[{name, swatch}]`, easiest first, 2–8), `shared` |
| `users.gymAccess` TEXT | `"on"` or empty: the coach's switch |
| `users.gymId` TEXT | the picked gym; `"soul"` = Soul's colours and walls |
| `spray_walls.gymId`, `.ownerId` | the gym a wall belongs to (empty = Soul) and who photographed it |
| `spray_routes.gymId` | set on sequences built on a gym's wall |

The script also adds `create`/`update` for signed-in users on `spray_walls` (athletes add their gym's wall) and `delete` on `gyms` (the coach's Delete; the app shows it to coaches only). It is safe to run again: it only adds what's missing.

## Colours by position

A gym's colours are saved by position (`SCALE_KEYS` in `utils/boulderColours.ts`): its 1st colour is stored as `orange`, its 2nd as `blue`… So every rule (±steps, flash level, 4×4, warm-ups, sequence levels: level N = Nth colour) works unchanged, and changing gym keeps the flash level's place. On the athlete's phone `utils/gymStore.ts` swaps the gym's names and swatches into `BoulderLevelOptions` (`setActiveScale`), and `utils/gymScope.ts` makes spray wall and sequence lists show only that gym's (Soul's for everyone else; a coach account too, unless its own row has the switch on, which is how Federico tests it).

On the coach's phone an athlete's page (flash level, density test, stats, plan, workout builder) shows **that athlete's** colours: their gym's, or Trepa's defaults when they have none or haven't set it up (Federico, 2026-12-23). The coach's own gym never counts there. `hooks/useAthleteScale.ts` swaps the scale while the page is open and on screen (`viewAthleteScale` in `utils/gymStore.ts`), and puts the coach's own back when they leave. If the gym can't be read (offline), the defaults show; grades are saved by position, so nothing is saved wrong.

## Reads

Nothing on Home: the gym fields come with the users row Home already reads; the gym row is read once per Home load at most (and kept on the phone). `gyms` and `spray_walls` are library tables in `utils/readCache.ts`. Soul's sequence lists filter `gymId is null` on the server, so they never read other gyms' rows.

## Not in this version

- Route exploration still asks for Soul's walls (Placa 1, Placa 2, Desplome, Slab).
- The coach's workout builder picks sequences from Soul's walls only (also when the coach has a gym of their own).
- The Density test's logger lists Soul's colours (`niveles_boulder`) for everyone.
- Classes stay Soul's: My week is hidden for an athlete at another gym.
