# AI Protocol Function

Appwrite Function that turns a coach's plain-language session description into a
structured training protocol (array of typed blocks), via the Anthropic Messages
API with forced tool use. Phase 1 of the AI integration.

It also carries an unrelated second job — **notifying the coach when an
athlete finishes a workout** — bolted on as another `action` rather than its
own function, because the Appwrite free tier caps you at 2 functions and this
one already has the user-lookup plumbing that needs (see `functions/videoPresign`
for the other slot).

## What it does

`POST` with body `{ "prompt": "45 min, silent-feet warmup then a hard project, 5 attempts..." }`
→ returns `{ "name": "...", "blocks": [ ... ] }` where each block is one of:
`project_bouldering`, `constraint_warmup`, `exploration_session`, `free_session`.

The model is **forced** to answer through the `propose_protocol` tool, so the
output is always valid structured JSON. The client validates/normalizes it before
dropping it into the protocol editor.

`POST` with body `{ "action": "notifyCoach", "protocolName": "Power endurance day", "sessionId": "<row id>" }`,
authenticated as the athlete who just finished a workout, sends every coach
account an Expo push notification. `sessionId` (the saved `workoutsession` row)
goes in the push data, so tapping it opens that workout's review
(`components/WorkoutNotificationRouter.tsx`). See "Coach push notifications" below.

## Deploy

1. **Create the function** in the Appwrite console (or CLI):
   - Runtime: **Node 18+**
   - Entrypoint: `src/main.js`
   - Build command: `npm install`
   - Root: this folder (`functions/aiProtocol`)
   - Execute access: **Users** (so authenticated coaches can call it)

2. **Set environment variables** on the function:

   | Variable | Value |
   |---|---|
   | `ANTHROPIC_API_KEY` | Your Anthropic API key (secret) |
   | `APPWRITE_API_KEY` | An Appwrite API key with **`databases.read`** scope (used only to verify the caller's coach role) |

   `APPWRITE_FUNCTION_API_ENDPOINT` and `APPWRITE_FUNCTION_PROJECT_ID` are injected
   automatically by Appwrite. `DATABASE_ID` / `USERS_TABLE` default to this app's
   values but can be overridden via env vars.

3. Deploy, then copy the **Function ID** into the app at
   `services/aiProtocol.ts` (`AI_PROTOCOL_FUNCTION_ID`).

## Coach push notifications

The `notifyCoach` action needs one more thing: a `pushToken` column (String,
optional) on the `users` table. The app writes to it after the athlete/coach
grants notification permission — see `registerForPushNotificationsAsync` /
`savePushToken` in `services/notifications.ts`. Called from
`contexts/WorkoutContext.tsx` the moment a workout finishes.

Behavior:
- Only a caller whose own `role` is `athlete` triggers anything — a coach
  logging their own session is a silent no-op.
- Every `users` row with `role == "coach"` and a non-empty `pushToken` gets
  pushed (this app assumes a small, flat coach roster, not per-athlete coach
  assignment).
- A coach with no saved `pushToken` is silently skipped, not an error.
- Delivery is best-effort via `https://exp.host/--/api/v2/push/send`, with
  guardrails (see "Push failures" below).
- Called with `async: true` (queued on Appwrite) — the client never waits on
  or depends on the result.

## Push failures

Expo answers HTTP 200 even when a push failed — the real result is a per-message
ticket in the response, and later a receipt from Apple/Google. All pushes go
through `src/expoPush.js`, which:

- Skips malformed tokens (one would make Expo reject the whole batch) and sends
  each token once.
- Retries once on a network error, 429 or 5xx. If Expo rejects a batch with a
  4xx, sends its messages one by one so one bad message doesn't sink the rest.
- Reads every ticket and logs each error with its code (`DeviceNotRegistered`,
  `MessageRateExceeded`, `InvalidCredentials`, …) to the execution log.
- For actions called with `async: true` (`notifyCoach`, `homeworkAssigned`),
  waits 5 s and looks up the receipts too. Receipts not ready by then are
  skipped. Sync actions don't wait, so the athlete's screen isn't held up.
- Clears `pushToken` on the user's row when the token is malformed or
  `DeviceNotRegistered` (app uninstalled, token expired). The app saves a
  fresh token the next time it opens.

One phone, one account: on sign-out the app clears its token from the user's
row (`clearPushToken` in `services/notifications.ts`). If that couldn't run
(offline), the next account to sign in on the phone saves the token and calls
`{ "action": "claimPushToken" }`, which removes the same token from every
other user's row.

Every execution that pushes logs a line like
`Expo push: 1 sent, 1 failed, 1 token(s) to clear` — look in the function's
Executions tab in Appwrite. `InvalidCredentials` / `MismatchSenderId` mean
the FCM/APNs keys in the Expo project need fixing, not the token.

Tests: `node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/expoPush.test.ts`

## Homework actions

- `{ "action": "homeworkAssigned", "homeworkId", "dueLabel" }` — coach only.
  Pushes the homework's athlete "You've got homework".
- `{ "action": "homeworkUpdate", "homeworkId", "scheduledFor", "day", "whenLabel" }`
  or `{ "action": "homeworkUpdate", "homeworkId", "cantAttend": true, "note" }` —
  only the homework's own athlete. Writes `scheduledFor` / `homeworkStatus` /
  `homeworkNote` on the `protocol` row with the server key, then pushes every
  coach.

These **write**, so `APPWRITE_API_KEY` needs write access to the database
(not just `databases.read`). `PROTOCOLS_TABLE` defaults to `protocol`.

## Notes

- **Model**: defaults to `claude-opus-4-8` (`MODEL` in `src/main.js`). Switch to
  `claude-sonnet-4-6` to roughly halve cost.
- **Prompt caching**: the static knowledge pack is marked cacheable. It only
  actually caches once it exceeds the model's minimum cacheable prefix
  (~4096 tokens for Opus); below that it's a harmless no-op.
- **Auth**: the function reads the caller's `role` from the `users` table via the
  Databases REST endpoint. If your project exposes rows only through the newer
  `/tablesdb/...` path, change the URL in `isCoach()` accordingly.
- **Out of scope (later phases)**: `sequence` (needs a spray-wall route) and
  `strength_conditioning` (needs the exercise library) blocks; athlete pairing
  and assignment; history-based personalization.

## Plan exercise swap (`planSwapExercise`)

`POST { action: "planSwapExercise", planId, fromExerciseId, fromExerciseName,
toExerciseId, afterPlanIndex? }`, authenticated as the athlete. Checks the
plan is the caller's and active and that `fromExerciseId` is one of its S&C
picks; replaces it in `training_plans.scPatterns` (same slot), updates the
S&C blocks of workouts built from the plan with `planIndex > afterPlanIndex`
(homework excluded), and pushes the coach(es). Needs the function's
`APPWRITE_API_KEY` to have **read + write** on `training_plans` and
`protocol`, and read on `exercises` and `users`. Optional env overrides:
`TRAINING_PLANS_TABLE`, `EXERCISES_TABLE`.
