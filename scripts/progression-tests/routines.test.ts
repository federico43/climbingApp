// Tests for home routines (utils/routines.ts, docs/routines.md). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/routines.test.ts

import assert from "node:assert/strict"
import {
  boardItem, cantDaysOf, dayWord, dealOf, doneDays, easySummary, everyOf, kindOf, lastDays, makeEasyBlocks,
  monthDay, nudgeMessage, routineReminders, routineState, sessionHasStrength, sortBoard, tally, timeLabel12,
  withCantDay, withoutCantDay, isRunning, versionMinutes, type RoutineRow,
} from "@/utils/routines"
import type { ProgressSession } from "@/utils/planProgress"
import { mobilityRoutineBlocks } from "@/utils/routineBuild"

// Local times, so the tests pass in any time zone.
const at = (day: string, h = 10) => {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(y, m - 1, d, h).toISOString()
}
const session = (day: string, protocolId: string | null, attempts: unknown[] = []): ProgressSession =>
  ({ $createdAt: at(day, 18), attempts: JSON.stringify(attempts), protocol: "[]", protocolId })
const SC_ATTEMPT = { type: "strength_conditioning", scData: { exerciseName: "Push-ups", focus: "endurance", round: 1 } }
const MOBILITY_ATTEMPT = { type: "strength_conditioning", scData: { exerciseName: "Pigeon", round: 1 } }

const SC_BLOCK = {
  type: "strength_conditioning", blockName: "Mobility", description: "", rounds: 3, restBetweenRounds: 30,
  exercises: [
    { id: "a", type: "reps", name: "Hip flexor hold", unit: "seconds", reps: "30" },
    { id: "b", type: "reps", name: "Pigeon", unit: "seconds", reps: "30" },
    { id: "c", type: "reps", name: "Cossack squat", reps: "8" },
    { id: "d", type: "reps", name: "Cat-cow", reps: "10" },
  ],
}

const routine = (over: Partial<RoutineRow> = {}): RoutineRow => ({
  $id: "r1", $createdAt: at("2026-12-01", 9), athleteId: "u1", name: "Mobility", kind: "mobility",
  every: "every_other_day", until: null, blocks: JSON.stringify([SC_BLOCK]),
  easyBlocks: JSON.stringify(makeEasyBlocks([SC_BLOCK])), easyId: "r1-easy",
  deal: JSON.stringify({ at: at("2026-12-01", 9), remind: "18:00" }), cantDays: null, nudgedAt: null,
  ...over,
})
const statuses = (r: RoutineRow, sessions: ProgressSession[], today: string, opts?: Parameters<typeof routineState>[3]) =>
  routineState(r, sessions, today, opts).days.map((d) => `${d.day.slice(8)}:${d.status}`).join(" ")

// ── parsing ──
assert.equal(everyOf({ every: "daily" }), "daily")
assert.equal(everyOf({ every: "weekly" }), "every_other_day")
assert.equal(everyOf({ every: null }), "every_other_day")
assert.equal(kindOf({ kind: "conditioning" }), "conditioning")
assert.equal(kindOf({ kind: null }), "workout")
assert.equal(dealOf({ deal: null }), null)
assert.equal(dealOf({ deal: "{broken" }), null)
assert.equal(dealOf({ deal: JSON.stringify({ at: "nope" }) }), null)
assert.deepEqual(dealOf({ deal: JSON.stringify({ at: "2026-12-01T10:00:00.000Z", remind: "25:00" }) }),
  { at: "2026-12-01T10:00:00.000Z", remind: "18:00" })
assert.deepEqual(cantDaysOf({ cantDays: JSON.stringify([{ day: "2026-12-02", reason: "sick" }, { day: "x", reason: "sick" }, { day: "2026-12-03", reason: "bored" }]) }),
  [{ day: "2026-12-02", reason: "sick" }])
assert.deepEqual(cantDaysOf({ cantDays: "{}" }), [])
// One per day; a new one replaces it; older than 90 days dropped.
let cant = withCantDay([{ day: "2026-08-01", reason: "sick" }, { day: "2026-12-02", reason: "sick" }], "2026-12-02", "no_time")
assert.deepEqual(cant, [{ day: "2026-12-02", reason: "no_time" }])
cant = withCantDay(cant, "2026-12-03", "travel")
assert.deepEqual(cant.map((c) => c.day), ["2026-12-02", "2026-12-03"])
assert.deepEqual(withoutCantDay(cant, "2026-12-03"), [{ day: "2026-12-02", reason: "no_time" }])
assert.equal(isRunning({ until: null }, "2026-12-08"), true)
assert.equal(isRunning({ until: "2026-12-08" }, "2026-12-08"), true)
assert.equal(isRunning({ until: "2026-12-07" }, "2026-12-08"), false)

// ── labels ──
assert.deepEqual(["18:00", "07:30", "00:00", "12:00", "20:00"].map(timeLabel12), ["6 PM", "7:30 AM", "12 AM", "12 PM", "8 PM"])
assert.equal(dayWord("2026-12-08", "2026-12-08"), "Today")
assert.equal(dayWord("2026-12-09", "2026-12-08"), "Tomorrow")
assert.equal(dayWord("2026-12-07", "2026-12-08"), "Yesterday")
assert.equal(dayWord("2026-12-05", "2026-12-08"), "Sat")
assert.equal(dayWord("2026-12-11", "2026-12-08"), "Fri")
assert.equal(dayWord("2026-11-28", "2026-12-08"), "Sat 28")
assert.equal(monthDay("2027-01-18"), "Jan 18")

// ── what counts ──
assert.equal(sessionHasStrength(session("2026-12-02", null, [SC_ATTEMPT])), true)
assert.equal(sessionHasStrength(session("2026-12-02", null, [MOBILITY_ATTEMPT])), false) // mobility has no focus
assert.equal(sessionHasStrength({ attempts: "nope" }), false)
const mix = [
  session("2026-12-02", "r1-easy"), session("2026-12-02", "r1"), // the full one wins the day
  session("2026-12-03", "r1-easy"),
  session("2026-12-04", "other", [SC_ATTEMPT]),                  // gym S&C: only conditioning counts it
]
assert.deepEqual([...doneDays(routine(), mix)], [["2026-12-02", "done"], ["2026-12-03", "easy"]])
assert.deepEqual([...doneDays(routine({ kind: "conditioning" }), mix)],
  [["2026-12-02", "done"], ["2026-12-03", "easy"], ["2026-12-04", "gym"]])

// ── when it's due (rolling) ──
// No deal: nothing due.
let st = routineState(routine({ deal: null }), [], "2026-12-03")
assert.equal(st.nextDue, null)
assert.equal(st.days.every((d) => d.status === "off"), true)
// Deal today: due today.
st = routineState(routine({ $createdAt: at("2026-12-08", 8), deal: JSON.stringify({ at: at("2026-12-08", 9), remind: "18:00" }) }), [], "2026-12-08")
assert.equal(st.nextDue, "2026-12-08")
assert.equal(st.today?.status, "due")
// Day one isn't missed; a missed day stays due (no pile-up) until it's done.
assert.equal(statuses(routine(), [], "2026-12-04"), "01:rest 02:missed 03:missed 04:due")
// A gym day before the deal is just a gym day.
st = routineState(routine({
  kind: "conditioning", $createdAt: at("2026-12-01", 8), deal: JSON.stringify({ at: at("2026-12-03", 9), remind: "18:00" }),
}), [session("2026-12-02", "other", [SC_ATTEMPT])], "2026-12-03")
assert.equal(st.days.map((d) => `${d.day.slice(8)}:${d.status}`).join(" "), "01:off 02:off 03:due")
assert.equal(st.lastDone, null)
assert.equal(routineState(routine(), [], "2026-12-04").missedStreak, 2)
// Every other day: done Wed → rest Thu → due Fri (missed) → still due Sat.
assert.equal(statuses(routine(), [session("2026-12-02", "r1")], "2026-12-05"), "01:rest 02:done 03:rest 04:missed 05:due")
st = routineState(routine(), [session("2026-12-02", "r1"), session("2026-12-04", "r1-easy")], "2026-12-05")
assert.equal(st.nextDue, "2026-12-06")
assert.equal(st.today?.status, "rest")
assert.equal(st.lastDone, "2026-12-04")
assert.equal(st.missedStreak, 0)
// "Can't today" moves it to the next day and isn't a miss.
const sick = routine({ cantDays: JSON.stringify([{ day: "2026-12-02", reason: "sick" }, { day: "2026-12-03", reason: "sick" }]) })
assert.equal(statuses(sick, [], "2026-12-04"), "01:rest 02:cant 03:cant 04:due")
assert.equal(routineState(sick, [], "2026-12-04").missedStreak, 0)
// Every day.
assert.equal(statuses(routine({ every: "daily" }), [session("2026-12-02", "r1")], "2026-12-04"), "01:rest 02:done 03:missed 04:due")
// 3 a week: Mon, Wed, Fri done → weekend off → Monday.
const week = routine({ every: "three_a_week", $createdAt: at("2026-11-30", 8), deal: JSON.stringify({ at: at("2026-11-30", 9), remind: "07:00" }) })
st = routineState(week, ["2026-11-30", "2026-12-02", "2026-12-04"].map((d) => session(d, "r1")), "2026-12-06")
assert.equal(st.days.map((d) => d.status).join(" "), "done rest done rest done rest rest")
assert.equal(st.nextDue, "2026-12-07")
// The coach's pause: nothing due, it moves on.
assert.equal(statuses(routine(), [], "2026-12-04", { paused: (d) => d === "2026-12-02" || d === "2026-12-03" }), "01:rest 02:paused 03:paused 04:due")
// Ended: nothing due after its last day.
st = routineState(routine({ until: "2026-12-03" }), [], "2026-12-05")
assert.equal(st.ended, true)
assert.equal(st.nextDue, null)
assert.equal(statuses(routine({ until: "2026-12-03" }), [], "2026-12-05"), "01:rest 02:missed 03:missed 04:off 05:off")
// Only from `since` on (the coach's roster window).
assert.equal(statuses(routine(), [], "2026-12-04", { since: "2026-12-03" }), "03:missed 04:due")

// ── last days + tally ──
const last = lastDays(routineState(routine(), [session("2026-12-02", "r1")], "2026-12-05"), "2026-12-05", 7)
assert.deepEqual(last.map((d) => d.status), ["off", "off", "rest", "done", "rest", "missed", "due"])
assert.deepEqual(tally(last), { done: 1, due: 2, missed: 1, cant: 0 })
// Can't days count as due ("5 of 6 done" with one can't); today doesn't.
assert.deepEqual(tally(lastDays(routineState(sick, [], "2026-12-05"), "2026-12-05", 5)), { done: 0, due: 3, missed: 1, cant: 2 })
// A run of missed days: one session owed per interval, not one per day.
const run = (n: number) => [...Array(n)].map((_, i) => ({ day: `2026-12-0${i + 1}`, status: "missed" as const }))
assert.equal(tally(run(3)).missed, 2)
assert.equal(tally(run(4)).missed, 2)
assert.equal(tally(run(3), "daily").missed, 3)
assert.equal(tally([...run(1), { day: "2026-12-02", status: "done" }, { day: "2026-12-03", status: "missed" }]).missed, 2)

// ── the easy version ──
const easy = makeEasyBlocks([SC_BLOCK, { type: "intervals", series: 9, workTime: 30, restTime: 30 }, { type: "free_session", timeLimit: 15 }, { type: "free_session", timeLimit: 5 }, { type: "sequence", targetAttempts: 6 }])
assert.equal(easy[0].rounds, 1)
assert.deepEqual(easy[0].exercises.map((e: any) => e.id), ["a", "b", "c"])
assert.equal(SC_BLOCK.rounds, 3)                     // the full version is untouched
assert.equal(easy[1].series, 3)
assert.equal(easy[2].timeLimit, 5)
assert.equal(easy[3].timeLimit, 3)                   // 3 min at least
assert.equal(easy[4].targetAttempts, 2)
assert.equal(easySummary(easy.slice(0, 2)), "1 round · 3 exercises + 3 series")

// ── reminders ──
const now = new Date(2026, 11, 4, 9, 0) // Fri 4, 9 AM
const r1 = routine()
const rem = routineReminders(r1, routineState(r1, [session("2026-12-02", "r1")], "2026-12-04"), now)
// Due from today on: one at 6 PM and one at 8:30 PM a day, 6 days.
assert.equal(rem.length, 12)
assert.deepEqual(rem.slice(0, 2).map((x) => [x.day, x.kind, x.at.getHours(), x.at.getMinutes()]), [["2026-12-04", "remind", 18, 0], ["2026-12-04", "evening", 20, 30]])
assert.equal(rem[0].title, "Mobility today")
assert.match(rem[0].body, /^\d+ min, or the \d+ min version\. Tap to start\.$/)
// Done today: nothing rings today.
const doneToday = routineReminders(r1, routineState(r1, [session("2026-12-04", "r1")], "2026-12-04"), now)
assert.equal(doneToday[0].day, "2026-12-06")
// A late reminder: no evening one. Past times today are skipped.
const late = routine({ deal: JSON.stringify({ at: at("2026-12-01", 9), remind: "20:00" }) })
const lateRem = routineReminders(late, routineState(late, [], "2026-12-04"), new Date(2026, 11, 4, 21, 0))
assert.equal(lateRem.length, 5)
assert.equal(lateRem[0].day, "2026-12-05")
// Up to the last day only; none without a deal.
const short = routine({ until: "2026-12-05" })
assert.equal(routineReminders(short, routineState(short, [], "2026-12-04"), now).length, 4)
assert.equal(routineReminders(routine({ deal: null }), routineState(routine({ deal: null }), [], "2026-12-04"), now).length, 0)

// ── the coach's board ──
const today = "2026-12-08"
// Due since Sun and still not done (rolling: one session overdue), nothing said.
let item = boardItem(routine(), "Sam Lee", [session("2026-12-04", "r1")], today)
assert.equal(item.group, "nudge")
assert.equal(item.line, "Missed Sun, nothing since")
assert.equal(item.streak, 2)
item = boardItem(routine(), "Sam Lee", [session("2026-12-05", "r1")], today)
assert.equal(item.line, "Missed yesterday, nothing said")
// Told the coach: sick since Sun.
const sickSince = routine({ cantDays: JSON.stringify(["2026-12-06", "2026-12-07", "2026-12-08"].map((day) => ({ day, reason: "sick" }))) })
item = boardItem(sickSince, "Ana", [session("2026-12-04", "r1")], today)
assert.equal(item.group, "cant")
assert.equal(item.line, "Sick since Sun")
assert.equal(item.cantReason, "sick")
// Yesterday's can't with nothing done today still shows; done today → on track.
const cantYesterday = routine({ cantDays: JSON.stringify([{ day: "2026-12-07", reason: "no_time" }]) })
assert.equal(boardItem(cantYesterday, "Ana", [session("2026-12-05", "r1")], today).line, "No time since yesterday")
item = boardItem(cantYesterday, "Ana", [session("2026-12-05", "r1"), session("2026-12-08", "r1-easy")], today)
assert.equal(item.group, "track")
assert.equal(item.line, "Easy version today")
// On track.
item = boardItem(routine(), "Leo", [session("2026-12-06", "r1"), session("2026-12-08", "r1")], today)
assert.deepEqual([item.group, item.line, item.done], ["track", "Done today", 2])
item = boardItem(routine(), "Leo", [session("2026-12-07", "r1")], today)
assert.deepEqual([item.group, item.line], ["track", "Next: tomorrow"])
// No deal: fine on the day it was sent, a nudge after.
assert.equal(boardItem(routine({ deal: null, $createdAt: at(today, 8) }), "Mia", [], today).line, "Sent today · no deal yet")
item = boardItem(routine({ deal: null }), "Mia", [], today)
assert.deepEqual([item.group, item.line, item.noDeal], ["nudge", "Hasn't made the deal yet", true])

// Sorted: nudges (longest overdue first, no deal after), can't, on track.
const sorted = sortBoard([
  boardItem(routine(), "Leo", [session("2026-12-07", "r1")], today),
  boardItem(sickSince, "Ana", [], today),
  boardItem(routine({ deal: null }), "Mia", [], today),
  boardItem(routine(), "Sam", [session("2026-12-05", "r1")], today),
  boardItem(routine(), "Bo", [session("2026-12-03", "r1")], today),
])
assert.deepEqual(sorted.map((i) => i.athleteName), ["Bo", "Sam", "Mia", "Ana", "Leo"])

// ── ready messages ──
assert.match(nudgeMessage(boardItem(routine(), "Sam Lee", [], today)), /^Hey Sam, your mobility is waiting\. Even the \d+ min version counts\.$/)
assert.match(nudgeMessage(boardItem(routine({ deal: null }), "Mia", [], today)), /^Hey Mia, I sent you a mobility routine\./)
assert.match(nudgeMessage(boardItem(sickSince, "Ana", [], today)), /^Thanks for telling me, Ana\./)

// ── made by the app ──
const ex = (id: string, name: string, movementType: string, extra: any = {}) =>
  ({ $id: id, $createdAt: "", name, type: "reps", movementType, ...extra })
const library: any[] = [
  ex("p1", "Push-ups", "push"),
  ex("m1", "Frogs", "mobility"), ex("m2", "pancake", "mobility"), ex("m3", "Deep Squat", "mobility"),
  ex("m4", "Cosack Squat", "mobility"), ex("m5", "kneeling lunge stretch", "mobility", { type: "both_sides" }),
]
const mob = mobilityRoutineBlocks(library, [], "2026-12-08")
assert.deepEqual(mob.blocks.map((b) => [b.blockName, b.exercises.length, b.rounds, b.restBetweenRounds]), [["Mobility", 4, 3, 30]])
assert.deepEqual(mob.warnings, [])
assert.equal(versionMinutes(JSON.stringify(mob.blocks)), 14)
assert.equal(versionMinutes(JSON.stringify(makeEasyBlocks(mob.blocks))), 4)
// The coach's picks only.
assert.deepEqual(mobilityRoutineBlocks(library, [], "2026-12-08", ["m1", "m2"]).blocks[0].exercises.map((e: any) => e.name).sort(), ["Frogs", "pancake"])

console.log("routines tests passed")
