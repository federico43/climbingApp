// Tests for the home status messages and the exploration tops stats. Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/homeStatus.test.ts

import assert from "node:assert/strict"
import { buildStatusMessages, durationLabel, highlightParts, lastClimb, NUDGE_AFTER_DAYS } from "@/utils/homeStatus"
import { avgTries, explorationDays, pointsDelta, segmentsOf, topsDelta } from "@/utils/explorationStats"

const at = (iso: string) => new Date(iso).getTime()
const session = (iso: string, blocks: any[], durations: Record<number, number>, attempts: any[] = []) => ({
  $createdAt: iso,
  protocol: JSON.stringify(blocks),
  attempts: JSON.stringify(attempts.length ? attempts : [{ timestamp: at(iso) }]),
  blockDurations: JSON.stringify(durations),
})

assert.equal(durationLabel(80 * 60), "1h 20m")
assert.equal(durationLabel(45 * 60), "45m")
assert.equal(durationLabel(3600), "1h")

// Last climb: total time and the block that took the most.
{
  const s = session("2026-12-02T15:00:00", [{ blockName: "Warm up" }, { blockName: "Project Bouldering" }], { 0: 900, 1: 3900 })
  const l = lastClimb([s])!
  assert.equal(l.seconds, 4800)
  assert.equal(l.mostly, "project bouldering")
}

const s1 = session("2026-12-02T15:00:00", [{ blockName: "Warm up" }, { blockName: "Project Bouldering" }], { 0: 900, 1: 3900 })

// Two days ago: the message of the mock-up.
{
  const m = buildStatusMessages({ today: "2026-12-04", sessions: [s1], workoutInProgress: false })
  assert.equal(m.length, 1)
  assert.equal(m[0].text, "You last climbed *2 days ago*, on Wednesday. *1h 20m*, mostly *project bouldering*.")
}
// Today and yesterday.
assert.match(buildStatusMessages({ today: "2026-12-02", sessions: [s1], workoutInProgress: false })[0].text, /^You climbed \*today\*\./)
assert.match(buildStatusMessages({ today: "2026-12-03", sessions: [s1], workoutInProgress: false })[0].text, /^You last climbed \*yesterday\*\./)
// A nudge leads once it has been NUDGE_AFTER_DAYS days.
{
  const m = buildStatusMessages({ today: "2026-12-09", sessions: [s1], workoutInProgress: false })
  assert.equal(NUDGE_AFTER_DAYS, 5)
  assert.deepEqual(m.map((x) => x.key), ["nudge", "last"])
  assert.match(m[0].text, /^\*7 days\* without climbing/)
}
// Workout left open: only that message.
{
  const m = buildStatusMessages({ today: "2026-12-09", sessions: [s1], workoutInProgress: true })
  assert.deepEqual(m.map((x) => x.key), ["training"])
}
// Week progress with a plan; first workout with no sessions.
{
  const m = buildStatusMessages({ today: "2026-12-04", sessions: [s1], workoutInProgress: false, workoutsDoneThisWeek: 1, workoutsPerWeek: 3 })
  assert.equal(m[m.length - 1].text, "*1 of 3* workouts done this week.")
  assert.equal(buildStatusMessages({ today: "2026-12-05", sessions: [], workoutInProgress: false })[0].key, "first")
}
assert.deepEqual(highlightParts("a *b* c"), [{ text: "a ", hl: false }, { text: "b", hl: true }, { text: " c", hl: false }])

// ── Exploration stats ──
const ex = (iso: string, routes: [string, string, boolean, number][]) => ({
  $createdAt: iso,
  attempts: JSON.stringify([
    ...routes.map(([level, wall, success, tries], i) => ({ type: "route_exploration", part: 1, level, wall, success, tries, timestamp: at(iso) + i })),
    { type: "route_exploration", part: 2, notes: "x" },
    { type: "project_bouldering", success: true, level: "red", timestamp: at(iso) },
  ]),
})
{
  const days = explorationDays([
    ex("2026-12-02T12:00:00", [["blue", "placa1", true, 1], ["blue", "slab", true, 2], ["green", "slab", true, 3], ["yellow", "slab", false, 3]]),
    ex("2026-11-29T12:00:00", [["blue", "placa1", true, 1]]),
    { $createdAt: "2026-11-20T12:00:00", attempts: JSON.stringify([{ type: "project_bouldering", success: true }]) },
  ])
  assert.deepEqual(days.map((d) => d.tops), [1, 3])
  assert.equal(topsDelta(days), 2)
  const last = days[1]
  assert.deepEqual(segmentsOf(last, "colour"), [{ key: "blue", count: 2 }, { key: "green", count: 1 }])
  assert.deepEqual(segmentsOf(last, "wall"), [{ key: "placa1", count: 1 }, { key: "slab", count: 2 }])
  assert.equal(avgTries(last.triesByColour.blue), "1.5")
  assert.deepEqual(last.triedColours, ["blue", "green", "yellow"])
  // Blue 1st go 1, blue 2nd go 0.9, green 3rd go 2×0.8 = 1.6 → 3.5.
  assert.equal(last.points, 3.5)
  assert.deepEqual(last.sent.map((r) => `${r.colour}/${r.wall}`), ["blue/placa1", "blue/slab", "green/slab"])
  assert.equal(pointsDelta(days), 2.5)
}
assert.equal(topsDelta([]), null)

console.log("homeStatus tests passed")
