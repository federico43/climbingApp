// Tests for the athlete's days on Home (utils/dayPlan.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/dayPlan.test.ts

import assert from "node:assert/strict"
import {
  addDays, classesOfWeek, clockLabel, dayItems, followsDays, isMissed, relativeDay, todayView,
  weekView, weekdayOfDate, type AthleteClass, type PlanWorkout,
} from "@/utils/dayPlan"

type W = PlanWorkout
const row = ($id: string, extra: Partial<W> = {}): W => ({
  $id, $createdAt: "2026-12-01T12:00:00.000Z", name: $id, ...extra,
})
// Local day of an ISO time, here simply its UTC date.
const localDay = (iso: string) => iso.slice(0, 10)
const items = (workouts: W[], classes: AthleteClass[] = [], done: string[] = []) =>
  dayItems({ workouts, classes, doneIds: new Set(done), localDay })

// Thursday 10 Dec 2026.
const THU = "2026-12-10"
assert.equal(weekdayOfDate(THU), 3)
assert.equal(weekdayOfDate("2026-12-07"), 0)
assert.equal(addDays(THU, 4), "2026-12-14")

// Labels.
assert.equal(clockLabel(8), "8:00 AM")
assert.equal(clockLabel(18.5), "6:30 PM")
assert.equal(clockLabel(12), "12:00 PM")
assert.equal(relativeDay(THU, THU), "Today")
assert.equal(relativeDay("2026-12-11", THU), "Tomorrow")
assert.equal(relativeDay("2026-12-13", THU), "In 3 days")
assert.equal(relativeDay("2026-12-21", THU), "Mon 21 Dec")

// The athlete's week: a move keeps where it came from, a skip is left out.
{
  const week = {
    weekStart: "2026-12-07",
    classes: [
      { id: "mon", day: 0, start: 7.5, roster: [] },
      { id: "wed", day: 2, start: 8, roster: [] },
      { id: "fri", day: 4, start: 18.5, roster: [] },
      { id: "sat", day: 5, start: 9, roster: [] },
    ],
    mine: ["mon", "wed", "fri"],
    changes: { wed: { status: "skip" as const }, fri: { status: "move" as const, to: "sat" } },
    extra: null,
  }
  const cls = classesOfWeek(week)
  assert.deepEqual(cls.map((c) => [c.id, c.date, c.start, c.pending]), [
    ["mon", "2026-12-07", 7.5, false],
    ["sat", "2026-12-12", 9, true],
  ])
  assert.deepEqual(cls[1].from, { id: "fri", date: "2026-12-11", start: 18.5 })
}

// No dated workout yet: Home keeps the old rule.
assert.equal(followsDays([row("a"), row("b", { source: "library", plannedDate: THU })]), false)
assert.equal(followsDays([row("a", { plannedDate: THU })]), true)
assert.equal(followsDays([row("hw", { planPart: "homework", plannedDate: THU })]), false)

const classes: AthleteClass[] = [
  { id: "c1", date: THU, start: 8, pending: false },
  { id: "c2", date: "2026-12-12", start: 9, pending: false },
]

// A workout planned for today's class: a class day.
{
  const w = row("w12", { plannedDate: THU, plannedClassStart: 8 })
  const all = items([w], classes)
  const t = todayView(all, THU)
  assert.equal(t.state, "planned")
  assert.equal(t.main?.workout?.$id, "w12")
  assert.equal(t.main?.atClass, true)
  assert.equal(t.main?.start, 8)
  assert.equal(t.main?.place, "gym")
  // Saturday's class has no workout yet: it's next, without one.
  assert.equal(t.next?.date, "2026-12-12")
  assert.equal(t.next?.workout, null)
}

// Not the class's day: a rest day, the class workout is next.
{
  const w = row("w12", { plannedDate: "2026-12-12", plannedClassStart: 9 })
  const t = todayView(items([w], classes.slice(1)), THU)
  assert.equal(t.state, "rest")
  assert.equal(t.main, null)
  assert.equal(t.next?.workout?.$id, "w12")
}

// A workout on their own at home today; the class workout comes first on a shared day.
{
  const own = row("rope", { plannedDate: THU, place: "home" })
  const cls = row("w12", { plannedDate: THU, plannedClassStart: 8 })
  const t = todayView(items([own, cls], classes), THU)
  assert.equal(t.main?.workout?.$id, "w12")
  assert.deepEqual(t.also.map((i) => i.workout?.$id), ["rope"])
  assert.equal(t.also[0].place, "home")
  assert.equal(t.also[0].atClass, false)
}

// Done today: the day reads as done, the next thing waits.
{
  const w = row("w12", { plannedDate: THU, plannedClassStart: 8 })
  const later = row("w13", { plannedDate: "2026-12-12", plannedClassStart: 9 })
  const t = todayView(items([w, later], classes, ["w12"]), THU)
  assert.equal(t.state, "done")
  assert.equal(t.main?.workout?.$id, "w12")
  assert.equal(t.next?.workout?.$id, "w13")
}

// A workout planned for a class follows the class when the athlete moves it.
{
  const moved: AthleteClass[] = [{ id: "sat", date: "2026-12-12", start: 9, pending: false, from: { date: THU, start: 8 } }]
  const w = row("w12", { plannedDate: THU, plannedClassStart: 8 })
  const all = items([w], moved)
  assert.equal(all.length, 1)
  assert.equal(all[0].date, "2026-12-12")
  assert.equal(all[0].workout?.$id, "w12")
  assert.equal(todayView(all, THU).state, "rest")
}

// Linked to the class row (classId): it follows the class wherever it is,
// even when the coach moved it to another day and time.
{
  const w = row("w14", { plannedDate: THU, plannedClassStart: 8, classId: "c1" })
  const coachMoved: AthleteClass[] = [{ id: "c1", date: "2026-12-11", start: 18, pending: false }]
  const all = items([w], coachMoved)
  assert.equal(all.length, 1)
  assert.deepEqual([all[0].date, all[0].start, all[0].workout?.$id], ["2026-12-11", 18, "w14"])
  // Another class at the old date and time doesn't take it.
  const other: AthleteClass[] = [{ id: "c2", date: THU, start: 8, pending: false }, ...coachMoved]
  const both = items([w], other)
  assert.equal(both.find((i) => i.date === THU)?.workout, null)
  assert.equal(both.find((i) => i.date === "2026-12-11")?.workout?.$id, "w14")
  // The athlete moved that class: it follows by the old class's id.
  const athleteMoved: AthleteClass[] = [{ id: "c3", date: "2026-12-12", start: 9, pending: false, from: { id: "c1", date: THU, start: 8 } }]
  assert.equal(items([w], athleteMoved)[0].date, "2026-12-12")
}

// Planned for a class that isn't on their week: still on its day and time.
{
  const w = row("w12", { plannedDate: "2026-12-11", plannedClassStart: 18.5 })
  const all = items([w], [])
  assert.equal(all[0].date, "2026-12-11")
  assert.equal(all[0].start, 18.5)
  assert.equal(all[0].atClass, true)
  assert.equal(all[0].place, "gym")
}

// Two workouts on one class: the newest is the class's, the other stays beside it.
{
  const a = row("a", { plannedDate: THU, plannedClassStart: 8, $createdAt: "2026-12-01T00:00:00.000Z" })
  const b = row("b", { plannedDate: THU, plannedClassStart: 8, $createdAt: "2026-12-02T00:00:00.000Z" })
  const t = todayView(items([a, b], classes.slice(0, 1)), THU)
  assert.equal(t.main?.workout?.$id, "b")
  assert.deepEqual(t.also.map((i) => i.workout?.$id), ["a"])
}

// Homework with a picked day is a workout of their own; can't attend leaves it out.
{
  const hw = row("hw", { planPart: "homework", scheduledFor: "2026-12-13T23:00:00.000Z" })
  const cant = row("cant", { planPart: "homework", scheduledFor: "2026-12-13T23:00:00.000Z", homeworkStatus: "cant_attend" })
  const unpicked = row("unpicked", { planPart: "homework" })
  const all = items([hw, cant, unpicked])
  assert.deepEqual(all.map((i) => [i.workout?.$id, i.date, i.homework]), [["hw", "2026-12-13", true]])
}

// The S&C split off the same plan slot rides along.
{
  const w = row("w", { plannedDate: THU, planId: "p", planIndex: 3 })
  const sc = row("sc", { planId: "p", planIndex: 3, planPart: "sc" })
  const t = todayView(items([w, sc]), THU)
  assert.equal(t.main?.scPart?.$id, "sc")
  assert.equal(t.also.length, 0)
}

// The athlete's own saves never count.
{
  const saved = row("saved", { source: "library", plannedDate: THU })
  assert.equal(items([saved]).length, 0)
}

// Old rule (no dated workout): the picked workout sits on today's class, or alone.
{
  const latest = row("latest")
  const onClass = todayView(items([latest], classes), THU, latest)
  assert.equal(onClass.legacy, true)
  assert.equal(onClass.main?.workout?.$id, "latest")
  assert.equal(onClass.main?.atClass, true)
  assert.equal(onClass.main?.start, 8)
  const alone = todayView(items([latest], []), THU, latest)
  assert.equal(alone.state, "planned")
  assert.equal(alone.main?.atClass, false)
  assert.equal(alone.main?.start, null)
}

// Missed: its day went by without a session.
{
  const w = row("w", { plannedDate: "2026-12-09", plannedClassStart: 8 })
  const all = items([w])
  assert.equal(isMissed(all[0], THU), true)
  assert.equal(isMissed(items([w], [], ["w"])[0], THU), false)
  // It leaves Home: not today, not next.
  const t = todayView(all, THU)
  assert.equal(t.state, "rest")
  assert.equal(t.next, null)
}

// Coming up: today to Sunday, one entry per day; this week's count from Monday.
{
  const mon = row("mon", { plannedDate: "2026-12-07", plannedClassStart: 7.5 })
  const today = row("today", { plannedDate: THU, plannedClassStart: 8 })
  const sat = row("sat", { plannedDate: "2026-12-12", plannedClassStart: 9 })
  const sun = row("sun", { plannedDate: "2026-12-13", place: "home" })
  const nextWeek = row("nextWeek", { plannedDate: "2026-12-15" })
  const w = weekView(items([mon, today, sat, sun, nextWeek], [], ["mon"]), THU)
  assert.deepEqual(w.days.map((d) => d.date), [THU, "2026-12-11", "2026-12-12", "2026-12-13"])
  assert.deepEqual(w.days.map((d) => d.items.map((i) => i.workout?.$id)), [["today"], [], ["sat"], ["sun"]])
  assert.equal(w.next?.workout?.$id, "sat")
  assert.equal(w.done, 1)
  assert.equal(w.total, 4)
  // Sunday: only Sunday, and the next thing is next week's.
  const s = weekView(items([sun, nextWeek]), "2026-12-13")
  assert.equal(s.days.length, 1)
  assert.equal(s.next?.workout?.$id, "nextWeek")
}

console.log("dayPlan: all tests passed")
