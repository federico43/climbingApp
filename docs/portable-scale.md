# Edge Lifts on a portable scale (WH-C06)

Status: phase 1 built (draft PR). Needs a new iOS + Android build to work on phones.

## Goal
An athlete with a WH-C06 Bluetooth crane scale does Edge Lifts (warm-up ramp,
main sets, 10 s max test) by pulling on the scale instead of lifting weights,
with nobody's help. The manual way stays.

## How the scale talks
No pairing and no GATT service: the scale puts its reading in every Bluetooth
advertisement while it's on (a few per second). Layout (from
`@hangtime/grip-connect`, BSD-2), as `react-native-ble-plx` hands it over on
iOS and Android:

| Bytes | Meaning |
|---|---|
| 0–1 | company id `0x0100`, little-endian (`00 01`) |
| 12–13 | weight, signed int16 big-endian, hundredths (kg when the scale is set to kg) |
| 16 | status (stable / unit nibbles: not confirmed, not used) |

The scale advertises as `IF_B7`. Parser: `utils/scale/whc06.ts`.

## Code
- `utils/scale/whc06.ts`: packet parser (pure).
- `utils/scale/hold.ts`: a hold, reading by reading (pure). Target hold: the
  clock starts at 95 % of the target, keeps counting down to 85 %, under 50 %
  for 1.5 s = let go. Max pull: starts past 5 kg, runs 10 s, max = average
  force after the first second (the ramp up); the peak is kept too. Either
  way a hold starts only after the scale has read low once, so the right
  side doesn't start on the left hand's pull.
- `services/scale.ts`: Bluetooth store (`useScale()`, `useScaleSession()`),
  Android permissions, the demo scale, and the athlete's on/off choice
  (AsyncStorage `scale.edgeLifts`). The first scale heard is used and
  remembered (`scale.deviceId`).
- `components/scale/ScaleViews.tsx`: `ScaleCard` (brief: turn on, status,
  Zero, problems), `ScaleHold` (live force, gauge, self-running clock, pause,
  stop), `ScaleHoldDone`.
- First-time intro slides: `SCALE_INTRO` in `components/FeatureIntros.tsx`,
  shown in the workout preview before the workout opens (Federico
  2026-12-08), for workouts with Edge Lifts on a build that can reach the
  scale. Same seen-flag (`feature-intro-seen:scale-edge-lifts`).
- `components/StrengthConditioningBlock.tsx`: Edge Lifts warm-up holds, main
  set holds and `MaxTestUI` switch to the scale when it's on.
- Tests: `scripts/progression-tests/scale.test.ts`.

## Staying connected
Holds on the scale run with no taps, so a whole warm-up can pass without
touching the phone. On the first real Android test the scale dropped on the
4th warm-up set twice, about 5 minutes in: the phone's screen timeout. Android
pauses a scan with no filter while the screen is off (react-native-ble-plx
can only filter by service UUID and the scale advertises none), iOS stops it
in the background. So:
- the screen stays on while the scale is in use (`expo-keep-awake`, tag
  `scale`, from the session start until it stops);
- no reading for 2.5 s → the scan starts afresh (before the screen says
  "Lost", at 3 s), then after 8, 15, 30 and every 60 s while it stays quiet,
  never more than 4 starts in 30 s (Android blocks the 5th without an error);
- a scan running 2 min is started afresh while nobody pulls (under 2 kg for
  3 s), in case the phone stalls long scans (the drop came ~4 min in, right
  after the 3rd warm-up set, with the scale's screen still on); on Android it
  is also restarted every 20 min;
- the hold screen shows "Lost the scale" with what to do and "Search again";
  warm-up holds have "Skip to right side / Skip to rest" and "Skip the
  warm-up".
- Diagnostics: `[scale] …` lines in the Metro terminal (development builds):
  search start/stop and why, Bluetooth state, app state, and every 10 s the
  advertisements per second from all devices and from the scale. A long press
  on the scale's status title shows the same numbers on the phone.

## Safe with EAS updates
`react-native-ble-plx` is native code. `services/scale.ts` only `require`s it
when the native module is in the build, so an EAS update reaching an older
build just doesn't show the scale. In development without it (the simulator
has no Bluetooth) a **demo scale** stands in: press and hold the dashed box on
the hold screen to pull.

## What gets saved
- Holds: seconds held as usual (filled by the scale), the load as prescribed,
  and a note with the average and peak force (`Scale: avg … · peak …`).
- Max test: the best try's average (rounded to the load step, editable) is
  saved as `edgeLiftMax` with source `test`; the tries go in the log's note.

## Phases
1. **Done (this PR):** scale option on Edge Lifts, hands-free holds, max test,
   intro, demo scale.
2. **Real phone:** new builds, check the packet format (long press "Scale
   ready" shows the raw packet), units, reading rate, permissions.
3. **Later, if wanted:** Max Hangs on the scale, force curve after each hold,
   coach view of the forces, other gauges (Tindeq, see `force-gauge-ble.md`).
