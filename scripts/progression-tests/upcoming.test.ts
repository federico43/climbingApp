// Tests for Upcoming Workouts, the Home's second page (utils/upcoming.ts),
// checked against the canvas boards (https://claude.ai/artifact/JhbdXNLdUFyjF2xpwZAtKG).
// Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/upcoming.test.ts

import assert from "node:assert/strict"
import { initialState, recordSession, todaySession, type CardioAnswers, type CardioPlan } from "@/utils/cardio"
import { dayItems, type AthleteClass, type PlanWorkout } from "@/utils/dayPlan"
import type { HomeworkRow } from "@/utils/homework"
import {
  cardioDates, cardioMinutes, cardioParts, cardioShort, homeworkToPick, planLine, sheetParts, sheetTotal, upcomingGroups,
} from "@/utils/upcoming"
import { summarizeColumn } from "@/utils/workoutSummary"

type W = PlanWorkout & HomeworkRow
const row = ($id: string, extra: Partial<W> = {}): W => ({
  $id, $createdAt: "2026-12-01T12:00:00.000Z", name: $id, source: "coach", ...extra,
})
const localDay = (iso: string) => iso.slice(0, 10)
const items = (workouts: W[], classes: AthleteClass[] = [], done: string[] = []) =>
  dayItems({ workouts, classes, doneIds: new Set(done), localDay })
const cls = (id: string, date: string, start: number): AthleteClass => ({ id, date, start, pending: false })

// The canvas day: Wednesday 16 Dec 2026, a jump rope day.
const WED = "2026-12-16"

// ── the list (board 1) ──
{
  const ws = [
    row("Workout 7", { plannedDate: "2026-12-15", plannedClassStart: 8 }),     // yesterday
    row("Today's", { plannedDate: WED, place: "home" }),                        // today stays on Today
    row("Workout 8", { plannedDate: "2026-12-17", plannedClassStart: 8 }),
    row("Extra session", { planPart: "homework", scheduledFor: "2026-12-19T23:00:00.000Z", place: "gym" }),
    row("Workout 9", { plannedDate: "2026-12-22", plannedClassStart: 8 }),
    row("Done early", { plannedDate: "2026-12-20", place: "gym" }),
    row("Too far", { plannedDate: "2026-12-24", plannedClassStart: 8 }),     // a week and a day away
  ]
  const classes = [cls("t15", "2026-12-15", 8), cls("th17", "2026-12-17", 8), cls("t22", "2026-12-22", 8), cls("th24", "2026-12-24", 8)]
  const rope = cardioDates([2, 4], WED) // Wed, Fri
  assert.deepEqual(rope, ["2026-12-18", "2026-12-23"])
  const groups = upcomingGroups(items(ws, classes, ["Done early"]), rope, WED)
  assert.deepEqual(groups.map((g) => g.label), ["This week", "Next week"])
  assert.deepEqual(groups.map((g) => g.cards.map((c) => [c.day, c.weekday, c.name, c.line])), [
    [["17", "Thu", "Workout 8", "8:00 AM · Trepa"], ["18", "Fri", "Jump rope", "Home"], ["19", "Sat", "Extra session", "Trepa"]],
    [["22", "Tue", "Workout 9", "8:00 AM · Trepa"], ["23", "Wed", "Jump rope", "Home"]],
  ])
  const all = groups.flatMap((g) => g.cards)
  assert.deepEqual(all.map((c) => c.next), [true, false, false, false, false])
  assert.equal(all[0].when, "Tomorrow")
  assert.equal(all[1].when, "In 2 days")
  assert.equal(all[1].item, null) // jump rope
  assert.equal(all[0].item?.workout?.name, "Workout 8")
}

// A class with no workout yet is a card; on a Sunday the list is all next week;
// on a day, the class comes before jump rope.
{
  const SUN = "2026-12-20"
  const groups = upcomingGroups(items([], [cls("m21", "2026-12-21", 18.5)]), cardioDates([0], SUN), SUN)
  assert.deepEqual(groups.map((g) => g.label), ["Next week"])
  assert.deepEqual(groups[0].cards.map((c) => [c.name, c.line]), [["Class", "6:30 PM · Trepa"], ["Jump rope", "Home"]])
  assert.deepEqual(upcomingGroups([], [], SUN), [])
}

// ── homework with no day (the last card, Pick a day) ──
{
  const hw = (id: string, extra: Partial<W>) => row(id, { planPart: "homework", $createdAt: "2026-12-14T12:00:00.000Z", dueBy: "2026-12-19", ...extra })
  const list = [
    hw("Benchmark", {}),
    hw("Missed", { scheduledFor: "2026-12-15T23:00:00.000Z" }),
    hw("Picked", { scheduledFor: "2026-12-18T23:00:00.000Z" }),
    hw("Cant", { homeworkStatus: "cant_attend" }),
    hw("Late", { dueBy: "2026-12-12" }),
    hw("Long gone", { dueBy: "2026-12-01" }),
    hw("Done", {}),
  ]
  const sessions = [{ $createdAt: "2026-12-15T15:00:00.000Z", protocolId: "Done" }] as any[]
  const cards = homeworkToPick(list, sessions, WED)
  assert.deepEqual(cards.map((c) => [c.name, c.line, c.action]), [
    ["Late", "Overdue · Sat 12 Dec", "start"],
    ["Benchmark", "No day yet", "pick"],
    ["Missed", "Missed Tue 15 Dec", "pick"],
    ["Cant", "Can't make it", "pick"],
  ])
}

// ── the plan line under the title ──
{
  const plan = { windowStart: "2026-11-23", windowEnd: "2027-01-03" }
  assert.equal(planLine(plan, WED), "Week 4 of 6 · 19 days left")
  assert.equal(planLine(plan, "2027-01-03"), "Week 6 of 6 · 1 day left")
  assert.equal(planLine(plan, "2026-11-20"), "Starts Mon 23 Nov")
  assert.equal(planLine(plan, "2027-01-04"), "Plan finished")
  assert.equal(planLine({ ...plan, pauses: [{ start: "2026-12-14", end: "2026-12-20" }] }, WED), "Paused · back Mon 21 Dec")
}

// ── the day card (board 2): every part says what's in it and its minutes ──
{
  const blocks = [
    { type: "constraint_warmup", blockName: "Silent feet", timeLimit: 5 },
    { type: "constraint_warmup", blockName: "Ghost holds", timeLimit: 5 },
    { type: "project_bouldering", blockName: "Project bouldering", timeLimit: 20, grade: "" },
    { type: "four_by_four", blockName: "Base 1", sets: 4, bouldersPerSet: 4 },
  ]
  const parts = sheetParts(summarizeColumn(blocks, new Map()))
  assert.deepEqual(parts.map((p) => p.title), ["Warm-up", "Project bouldering", "Base 1"])
  assert.match(parts[0].detail, /^Silent feet · Ghost holds · \d+ min$/)
  assert.match(parts[1].detail, /^\d+ min$/)
  assert.match(parts[2].detail, /^4 sets.* · \d+ min$/)
  assert.equal(sheetTotal(5, 78), "5 blocks · about 78 min")
  assert.equal(sheetTotal(1, 0), "1 block")
  assert.equal(sheetTotal(0, 0), null)
}

// ── jump rope (boards 4 and 7) ──
{
  const plan: CardioPlan = {
    coachStartStep: null, days: [2, 4], reminderTime: "18:00", committedAt: "2026-11-30T12:00:00.000Z",
    startedAt: "2026-11-30", state: initialState(3), lastDeloadWeek: "2026-11-30", forcedDeloadWeek: null, lastSessionDate: "2026-12-14",
  }
  const session = todaySession(plan, WED, false)
  assert.equal(session.protocol.series, 10)
  assert.deepEqual(cardioParts(session).map((p) => [p.title, p.detail, p.minutes]), [
    ["Jump rope", "10 × 30s on / 30s off · 10 min", 10],
    ["4 questions", "Rest · pain · pace · effort", 1],
  ])
  assert.deepEqual(cardioParts(session, "now").map((p) => p.detail), ["10 × 30s on / 30s off", "1 min"])
  assert.equal(cardioMinutes(session), 11)
  // Short on time: 6 of the 10 rounds (6 min) and the questions.
  const short = cardioShort(session)!
  assert.deepEqual([short.rounds, short.of, short.minutes], [6, 10, 7])
  assert.equal(cardioMinutes(todaySession(plan, WED, false, { short: true })), short.minutes)
  assert.equal(todaySession(plan, WED, false, { short: true }).protocol.series, 6)
  // The starting test doesn't shrink.
  const test = todaySession({ ...plan, state: null }, WED, false)
  assert.equal(cardioShort(test), null)
  assert.equal(cardioParts(test)[0].title, "Starting test")
  // A short session never adds to the green streak.
  const green: CardioAnswers = { rest: "plenty", pain: "none", pace: "all", effort: "steady" }
  const full = recordSession(plan, WED, green, false)
  const cut = recordSession(plan, WED, green, false, { short: true })
  assert.equal(full.plan.state!.greenStreak, 1)
  assert.equal(cut.plan.state!.greenStreak, 0)
  assert.equal(cut.session.protocol.series, 6)
}

console.log("upcoming: all tests passed")
