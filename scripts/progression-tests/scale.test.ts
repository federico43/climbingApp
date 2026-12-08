// Tests for utils/scale/whc06.ts and utils/scale/hold.ts. Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/scale.test.ts

import assert from "node:assert/strict"
import { base64ToBytes, bytesToHex, namedLikeWhC06, parseWhC06 } from "@/utils/scale/whc06"
import {
  bestTry, holdAverage, holdPaused, holdSecs, holdShownMs, holdStep, holdStopped, newHold, pullZone, roundForce,
  type HoldMode, type HoldState,
} from "@/utils/scale/hold"

// ─── WH-C06 packets ───
// company id 00 01, weight 0x1388 = 5000 → 50.00 kg at bytes 12-13
const packet = (hi: number, lo: number, len = 18) => {
  const b = new Uint8Array(len)
  b[0] = 0x00; b[1] = 0x01; b[12] = hi; b[13] = lo
  if (len > 16) b[16] = 0x21
  return b
}
assert.deepEqual(parseWhC06(packet(0x13, 0x88)), { kg: 50, status: 0x21 })
assert.equal(parseWhC06(packet(0x00, 0x2d))?.kg, 0.45)
// signed: a tared scale reads a little under zero
assert.equal(parseWhC06(packet(0xff, 0xf6))?.kg, -0.1)
// short packet: no status
assert.deepEqual(parseWhC06(packet(0x03, 0xe8, 14)), { kg: 10, status: -1 })
// not the scale: another company id, too short, or out of range
const other = packet(0x13, 0x88); other[0] = 0x4c; other[1] = 0x00
assert.equal(parseWhC06(other), null)
assert.equal(parseWhC06(new Uint8Array(13)), null)
assert.equal(parseWhC06(packet(0x7f, 0xff)), null)   // 327.67 kg: past a 300 kg scale
assert.equal(parseWhC06(packet(0x80, 0x00)), null)   // -327.68 kg

// base64 as react-native-ble-plx gives it
const b64 = "AAEAAAAAAAAAAAAAE4gAACEA"   // 00 01 … 13 88 00 00 21 00
assert.equal(bytesToHex(base64ToBytes(b64)), "00 01 00 00 00 00 00 00 00 00 00 00 13 88 00 00 21 00")
assert.equal(parseWhC06(base64ToBytes(b64))?.kg, 50)
assert.equal(base64ToBytes("not base64!").length, 0)
assert.equal(base64ToBytes(null).length, 0)
assert.equal(bytesToHex(base64ToBytes("AAE=")), "00 01")

assert.equal(namedLikeWhC06("IF_B7"), true)
assert.equal(namedLikeWhC06("WH-C06"), true)
assert.equal(namedLikeWhC06(null), false)
assert.equal(namedLikeWhC06("Polar H10"), false)

// ─── Target hold ───
const run = (mode: HoldMode, readings: [number, number][], from: HoldState = newHold()) =>
  readings.reduce((s, [t, kg]) => holdStep(s, mode, t, kg), from)
// A hold that has seen the scale low (armed), as when the athlete isn't pulling yet.
const ready = (mode: HoldMode) => run(mode, [[-100, 0]])
const t30: HoldMode = { kind: "target", targetKg: 30, secs: 4 }

// under the target: the clock waits
let s = run(t30, [[0, 0], [200, 10], [400, 27]])
assert.equal(s.phase, "waiting")
assert.equal(s.heldMs, 0)
// 95 % starts it (28.5 kg), then it counts every reading on target
s = run(t30, [[600, 28.6], [800, 30], [1000, 31]], s)
assert.equal(s.phase, "holding")
assert.equal(s.startedAt, 600)
assert.equal(s.heldMs, 400)
// dipping to 85 % keeps counting; under it, the clock stops (no let-go yet)
s = run(t30, [[1200, 25.6], [1400, 20], [1600, 20]], s)
assert.equal(s.heldMs, 800)   // 1000→1200 counted (31 on target), 1200→1400 counted (25.6 ≥ 25.5), then not
assert.equal(s.phase, "holding")
// back on target, to 4 s → done, exactly the target
s = run(t30, [[1800, 30], [2000, 30], [3000, 30], [4000, 30], [5000, 30]], s)
assert.equal(s.phase, "done")
assert.equal(s.heldMs, 4000)
assert.equal(holdSecs(s), 4)
assert.equal(s.endedEarly, false)
assert.equal(s.peak, 31)
// the average counts readings at 85 %+ only
assert.ok(Math.abs(holdAverage(s)! - (28.6 + 30 + 31 + 25.6 + 30 * 5) / 9) < 1e-9)
// done is final
assert.equal(holdStep(s, t30, 6000, 0), s)

// a long gap between readings counts at most 1 s
s = run(t30, [[0, 30], [5000, 30]], ready(t30))
assert.equal(s.heldMs, 1000)

// letting go: under 50 % for 1.5 s ends the hold early, keeping the time held
s = run(t30, [[0, 30], [1000, 30], [2000, 30], [2200, 5], [3000, 4], [3800, 3]], ready(t30))
assert.equal(s.phase, "done")
assert.equal(s.endedEarly, true)
assert.equal(holdSecs(s), 2)
// a short slip isn't a let-go
s = run(t30, [[0, 30], [1000, 30], [1200, 5], [1800, 30], [2600, 30]], ready(t30))
assert.equal(s.phase, "holding")
assert.equal(s.lowSince, null)

// pause: the gap isn't counted
s = run(t30, [[0, 30], [1000, 30]], ready(t30))
s = holdPaused(s, t30)
s = run(t30, [[9000, 30], [9500, 30]], s)
assert.equal(s.heldMs, 1500)
// stop by hand
assert.equal(holdStopped(s).phase, "done")
assert.equal(holdSecs(holdStopped(s)), 1)

// the clock between readings
s = run(t30, [[0, 30], [1000, 30]], ready(t30))
assert.equal(holdShownMs(s, t30, 1400), 1400)
assert.equal(holdShownMs(s, t30, 9000), 2000)   // at most a gap's worth
s = run(t30, [[1200, 10]], s)
assert.equal(holdShownMs(s, t30, 1600), 1200)   // off target: stands still
assert.equal(holdShownMs(newHold(), t30, 500), 0)

// ─── Max pull ───
const max10: HoldMode = { kind: "max", secs: 10 }
s = run(max10, [[0, 2], [100, 4]])
assert.equal(s.phase, "waiting")
const pull: [number, number][] = [[200, 20], [500, 45], [800, 55]]   // the ramp (first second) isn't averaged
for (let t = 1200; t <= 10200; t += 500) pull.push([t, t < 6000 ? 52 : 48])
s = run(max10, pull, s)
assert.equal(s.phase, "done")
assert.equal(s.endedEarly, false)
assert.equal(s.heldMs, 10000)
assert.equal(s.peak, 55)
const avg = holdAverage(s)!
assert.ok(avg > 48 && avg < 52, `avg ${avg}`)
// the clock is wall time once started
s = run(max10, [[0, 30]], ready(max10))
assert.equal(holdShownMs(s, max10, 2500), 2500)
assert.equal(holdShownMs(s, max10, 20000), 10000)
// letting go ends the try early; pausing starts it over
s = run(max10, [[0, 30], [1000, 30], [1500, 2], [3100, 1]], ready(max10))
assert.equal(s.endedEarly, true)
assert.deepEqual(holdPaused(run(max10, [[0, 30]], ready(max10)), max10), { ...newHold(), armed: true })

// ─── Switching sides: still pulling when the next hold starts ───
// The right side's hold opens while the left hand still pulls at 30 kg: it
// doesn't start on that pull, nor end when the athlete lets go to switch.
s = run(t30, [[0, 31], [300, 30], [600, 29]])
assert.equal(s.phase, "waiting")
assert.equal(s.armed, false)
s = run(t30, [[900, 12], [1200, 3], [3500, 0]], s)   // lets go, switches hands
assert.equal(s.phase, "waiting")
assert.equal(s.armed, true)
s = run(t30, [[4000, 20], [4300, 29], [5300, 30], [6300, 30]], s)   // pulls with the right hand
assert.equal(s.phase, "holding")
assert.equal(s.startedAt, 4300)
assert.equal(s.heldMs, 2000)
// a max pull the same way: no start until the scale read under 5 kg
s = run(max10, [[0, 40], [500, 40]])
assert.equal(s.phase, "waiting")
s = run(max10, [[800, 1], [1500, 30]], s)
assert.equal(s.phase, "holding")

// ─── Helpers ───
assert.equal(pullZone(29, 30, false), "on")
assert.equal(pullZone(26, 30, false), "close")
assert.equal(pullZone(26, 30, true), "on")
assert.equal(pullZone(10, 30, true), "low")
assert.equal(roundForce(51.26), 51.5)
assert.equal(roundForce(51.24), 51)
assert.equal(roundForce(51.24, 1), 51)
assert.deepEqual(bestTry([{ avg: 50, peak: 60 }, { avg: 52, peak: 55 }, { avg: 49, peak: 62 }]), { avg: 52, peak: 55 })
assert.equal(bestTry([]), null)

console.log("scale tests passed")
