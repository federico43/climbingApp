// Tests for the home status messages and the exploration tops stats. Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/homeStatus.test.ts

import assert from "node:assert/strict"
import { buildStatusMessages, durationLabel, highlightParts, homeFocus, lastClimb, lastClimbLine, NUDGE_AFTER_DAYS } from "@/utils/homeStatus"
import { colourPyramid, explorationAnswers, explorationDays, hardestEver, hardestTop, nextColour, pointsDelta, wallGrid, wallInsight, wallsTopped } from "@/utils/explorationStats"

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
// The same sentence alone; the coach reads it about the athlete (their Stats tab).
assert.equal(lastClimbLine([s1], "2026-12-04"), "You last climbed *2 days ago*, on Wednesday. *1h 20m*, mostly *project bouldering*.")
assert.equal(lastClimbLine([s1], "2026-12-04", "coach"), "Last climbed *2 days ago*, on Wednesday. *1h 20m*, mostly *project bouldering*.")
assert.equal(lastClimbLine([s1], "2026-12-02", "coach"), "Climbed *today*. *1h 20m*, mostly *project bouldering*.")
assert.equal(lastClimbLine([s1], "2026-12-03", "coach"), "Last climbed *yesterday*. *1h 20m*, mostly *project bouldering*.")
assert.equal(lastClimbLine([], "2026-12-03", "coach"), null)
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
  const last = days[1]
  // Yellow was tried but not sent: the hardest top is green.
  assert.equal(hardestTop(last), "green")
  assert.equal(wallsTopped(last), 2)
  // Blue 1st go 1, blue 2nd go 0.9, green 3rd go 2×0.8 = 1.6 → 3.5.
  assert.equal(last.points, 3.5)
  assert.deepEqual(last.sent.map((r) => `${r.colour}/${r.wall}`), ["blue/placa1", "blue/slab", "green/slab"])
  assert.equal(pointsDelta(days), 2.5)
}
assert.equal(pointsDelta([]), null)
assert.equal(hardestTop({ day: "2026-12-01", tops: 0, sent: [], missed: [], points: 0 }), null)

// The detail behind the card (same sample athlete as the options board).
{
  const days = explorationDays([
    ex("2026-11-20T12:00:00", [["blue", "placa1", true, 1], ["green", "slab", true, 2], ["yellow", "desplome", false, 3]]),
    ex("2026-11-24T12:00:00", [["blue", "placa1", true, 1], ["blue", "slab", true, 1], ["green", "placa2", true, 1], ["yellow", "desplome", true, 2]]),
    ex("2026-11-27T12:00:00", [["blue", "placa2", true, 1], ["green", "slab", true, 1], ["green", "placa1", true, 2], ["yellow", "slab", true, 1], ["red", "desplome", false, 3]]),
    ex("2026-12-01T12:00:00", [["green", "placa1", true, 1], ["yellow", "placa2", true, 2], ["yellow", "slab", true, 1], ["red", "desplome", true, 3], ["black", "slab", false, 3]]),
  ])
  assert.deepEqual(days.map((d) => d.points), [2.8, 6.7, 7.8, 10.9])
  assert.deepEqual(colourPyramid(days), [
    { colour: "black", tops: 0, missedGoes: 3 },
    { colour: "red", tops: 1, missedGoes: 3 },
    { colour: "yellow", tops: 4, missedGoes: 3 },
    { colour: "green", tops: 5, missedGoes: 0 },
    { colour: "blue", tops: 4, missedGoes: 0 },
  ])
  assert.deepEqual(hardestEver(days), { colour: "red", wall: "desplome", day: "2026-12-01" })
  assert.deepEqual(nextColour(days), { colour: "black", goes: 3 })
  const grid = wallGrid(days)
  assert.deepEqual(grid.map((r) => [r.wall, r.tops, r.hardest]), [["placa1", 4, "green"], ["placa2", 3, "yellow"], ["desplome", 2, "red"], ["slab", 5, "yellow"]])
  assert.deepEqual(grid[3].byColour, { blue: 1, green: 2, yellow: 2 })
  assert.equal(wallInsight(grid), "Placa 1 is where you stay lowest: up to Green. Your hardest top is on Desplome.")
  assert.equal(wallInsight(grid, "coach"), "Placa 1 is where they stay lowest: up to Green. Their hardest top is on Desplome.")
  // Two walls tie for the lowest (blue): no "stay lowest" sentence.
  assert.equal(wallInsight(wallGrid(days.slice(1, 2))), "Your hardest top is on Desplome.")
  // A wall with no tops is named first.
  assert.equal(wallInsight(wallGrid(explorationDays([ex("2026-12-01T12:00:00", [["blue", "placa1", true, 1], ["green", "slab", true, 1]])]))), "No tops on Placa 2 or Desplome yet. Your hardest top is on Slab.")
  assert.equal(wallInsight(wallGrid([])), "")
  assert.equal(nextColour([]), null)
}

// What they noticed after part 1 (coach Stats): chips per session, newest 5.
{
  const answered = (iso: string, wrong: string[], well: string[] | undefined, notes = "", wellNotes = "") => ({
    $createdAt: iso,
    attempts: JSON.stringify([
      { type: "route_exploration", part: 1, level: "blue", wall: "slab", success: true, tries: 1, timestamp: at(iso) },
      { type: "route_exploration", part: 2, success: false, fallReasons: wrong, notes, ...(well ? { wentWell: well } : {}), ...(wellNotes ? { wellNotes } : {}), timestamp: at(iso) + 60_000 },
    ]),
  })
  const a = explorationAnswers([
    answered("2026-12-07T12:00:00", ["beta"], ["commitment", "feet"], "Read the green on Placa 2 wrong.", "Breathing first, I went for every top."),
    answered("2026-12-03T12:00:00", ["fatigue"], ["beta", "commitment"]),
    // From before "what went well" was asked.
    answered("2026-11-30T12:00:00", ["commitment"], undefined),
    answered("2026-11-23T12:00:00", ["commitment", "beta"], undefined, "old note"),
    answered("2026-11-16T12:00:00", ["commitment", "fatigue"], undefined),
    // The sixth newest: left out.
    answered("2026-11-09T12:00:00", ["slip"], undefined),
    { $createdAt: "2026-11-20T12:00:00", attempts: JSON.stringify([{ type: "project_bouldering", success: false, fallReasons: ["slip"] }]) },
  ])
  assert.equal(a.sessions, 5)
  // Most picked first; on a tie, the question's order (Wrong beta before Pumped / tired).
  assert.deepEqual(a.wrong, [{ key: "commitment", count: 3 }, { key: "beta", count: 2 }, { key: "fatigue", count: 2 }])
  assert.deepEqual(a.well, [{ key: "commitment", count: 2 }, { key: "beta", count: 1 }, { key: "feet", count: 1 }])
  assert.deepEqual([a.wellSessions, a.wellSince], [2, "2026-12-03"])
  assert.deepEqual(a.wrongNote, { text: "Read the green on Placa 2 wrong.", day: "2026-12-07" })
  assert.deepEqual(a.wellNote, { text: "Breathing first, I went for every top.", day: "2026-12-07" })

  // Two explorations the same day count as one session: chips joined, the later note kept.
  const same = explorationAnswers([
    answered("2026-12-07T18:00:00", ["beta"], [], "evening note"),
    answered("2026-12-07T10:00:00", ["beta", "slip"], ["fresh"], "morning note", "felt light"),
  ])
  assert.equal(same.sessions, 1)
  assert.deepEqual(same.wrong, [{ key: "beta", count: 1 }, { key: "slip", count: 1 }])
  assert.deepEqual(same.well, [{ key: "fresh", count: 1 }])
  assert.deepEqual([same.wellSessions, same.wellSince], [1, null])
  assert.deepEqual(same.wrongNote, { text: "evening note", day: "2026-12-07" })
  assert.deepEqual(same.wellNote, { text: "felt light", day: "2026-12-07" })

  // Routes logged but the questions never answered (part 2 not done): nothing to show.
  const none = explorationAnswers([{ $createdAt: "2026-12-01T12:00:00", attempts: JSON.stringify([{ type: "route_exploration", part: 1, level: "blue", success: true, timestamp: at("2026-12-01T12:00:00") }]) }])
  assert.deepEqual([none.sessions, none.wrong, none.well, none.wellSessions, none.wellSince, none.wrongNote, none.wellNote], [0, [], [], 0, null, null, null])
  assert.equal(explorationAnswers([]).sessions, 0)
}

// The coach's notes from Project bouldering: after the nudge, before "You last climbed…".
{
  const notes = [
    { key: "pg-aware", text: "You often climb without noticing your body. *Step back more often.*" },
    { key: "pg-key", text: "Your key lately: *hip position*." },
  ]
  const m = buildStatusMessages({ today: "2026-12-04", sessions: [s1], workoutInProgress: false, coachNotes: notes, workoutsDoneThisWeek: 1, workoutsPerWeek: 3 })
  assert.deepEqual(m.map((x) => x.key), ["pg-aware", "pg-key", "last", "week"])
  const late = buildStatusMessages({ today: "2026-12-11", sessions: [s1], workoutInProgress: false, coachNotes: notes })
  assert.deepEqual(late.map((x) => x.key), ["nudge", "pg-aware", "pg-key", "last"])
  // Training right now: only that one.
  assert.deepEqual(buildStatusMessages({ today: "2026-12-04", sessions: [s1], workoutInProgress: true, coachNotes: notes }).map((x) => x.key), ["training"])
}

// Which card Home opens on: what the last session had (Project bouldering or Route exploration).
{
  const a = (type: string, iso: string) => ({ type, timestamp: at(iso), blockIndex: 0 })
  const run = (iso: string, attempts: any[]) => session(iso, [], {}, attempts)
  const ex = run("2026-12-01T10:00:00", [a("route_exploration", "2026-12-01T10:05:00")])
  const pb = run("2026-12-03T10:00:00", [a("constraint_warmup", "2026-12-03T10:01:00"), a("project_bouldering", "2026-12-03T10:30:00")])
  const sc = run("2026-12-05T10:00:00", [a("strength_conditioning", "2026-12-05T10:10:00")])
  assert.equal(homeFocus([]), null)
  assert.equal(homeFocus([sc]), null)
  assert.equal(homeFocus([ex]), "exploration")
  assert.equal(homeFocus([ex, pb]), "project")
  // The newest session without either: the one before it decides.
  assert.equal(homeFocus([pb, sc, ex]), "project")
  // Both in one session: the one done last.
  assert.equal(homeFocus([run("2026-12-06T10:00:00", [a("project_bouldering", "2026-12-06T10:10:00"), a("route_exploration", "2026-12-06T11:00:00")])]), "exploration")
  assert.equal(homeFocus([run("2026-12-06T10:00:00", [a("route_exploration", "2026-12-06T10:10:00"), a("project_bouldering", "2026-12-06T11:00:00")])]), "project")
  // Same day: the session saved later wins; broken attempts are skipped.
  const morning = run("2026-12-07T09:00:00", [a("project_bouldering", "2026-12-07T08:30:00")])
  const evening = run("2026-12-07T19:00:00", [a("route_exploration", "2026-12-07T18:30:00")])
  assert.equal(homeFocus([evening, morning]), "exploration")
  assert.equal(homeFocus([morning, { ...evening, attempts: "not json" }]), "project")
}

console.log("homeStatus tests passed")
