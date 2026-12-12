// Upcoming Workouts, the Home's second page (Federico 2026-12-12, canvas
// https://claude.ai/artifact/JhbdXNLdUFyjF2xpwZAtKG): everything planned for
// the next 7 days from tomorrow (today stays on Today), one card each,
// grouped by week. Jump rope days of the cardio plan are cards like any
// workout. Homework with no day yet comes last, with Pick a day. Under the
// title, one line says where the training plan is.
// Pure: no React Native imports. Tested in scripts/progression-tests/upcoming.test.ts.

import { ADAPTATION_COLOR } from "@/utils/adaptations"
import { deloadSeries, protocolLabel, protocolMinutes, type CardioProtocol, type TodaySession } from "@/utils/cardio"
import { dateBlock, itemName, itemWhere } from "@/utils/dayHome"
import { addDays, relativeDay, sundayOfDate, weekdayOfDate, type DayItem, type PlanWorkout } from "@/utils/dayPlan"
import { daysToPick, dueByOf, homeworkStatus, shortDay, type HomeworkRow } from "@/utils/homework"
import { pauseOn, type PlanPause } from "@/utils/planPauses"
import { daysLeft, type ProgressSession } from "@/utils/planProgress"
import { PLAN_WEEKS, planWeek } from "@/utils/planRotation"
import type { ColumnPart } from "@/utils/timeColumn"
import type { WorkoutSummary } from "@/utils/workoutSummary"

export const UPCOMING_DAYS = 7

// Jump rope, as the list and its card say it. It has no place in the app:
// it's done at home.
export const CARDIO_NAME = "Jump rope"
export const CARDIO_PLACE = "Home"
// Its ref in users.dayStatus ("I can't that day" / "Short on time").
export const CARDIO_REF = "jump-rope"

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

// ─── The list ────────────────────────────────────────────────────────────────

export interface UpcomingCard<W extends PlanWorkout = PlanWorkout> {
  key: string
  date: string        // "YYYY-MM-DD"
  day: string         // "17"
  weekday: string     // "Thu"
  name: string        // "Workout 8", "Class", "Jump rope"
  line: string        // "8:00 AM · Trepa", "Home"
  when: string        // "Tomorrow", "In 2 days": over the name of the next one
  next: boolean       // the first card: outlined in ink
  item: DayItem<W> | null // null = a jump rope day
}

export interface UpcomingGroup<W extends PlanWorkout = PlanWorkout> {
  label: string       // "This week", "Next week"
  cards: UpcomingCard<W>[]
}

// The days of the cardio plan (weekdays, 0 = Monday) in the list's window.
export function cardioDates(days: number[], today: string, count = UPCOMING_DAYS): string[] {
  const out: string[] = []
  for (let i = 1; i <= count; i++) {
    const date = addDays(today, i)
    if (days.includes(weekdayOfDate(date))) out.push(date)
  }
  return out
}

// One card per thing planned from tomorrow to a week from today, in order;
// on a day, the classes first, then their own workouts, then jump rope.
export function upcomingGroups<W extends PlanWorkout>(
  items: DayItem<W>[],
  cardio: string[],
  today: string,
  count = UPCOMING_DAYS,
): UpcomingGroup<W>[] {
  const from = addDays(today, 1)
  const to = addDays(today, count)
  const inWindow = (d: string) => d >= from && d <= to
  const cards: Omit<UpcomingCard<W>, "next">[] = []
  for (const i of items) {
    if (!inWindow(i.date) || i.done) continue
    cards.push({
      key: i.key,
      date: i.date,
      ...dateBlock(i.date),
      name: itemName(i),
      line: itemWhere(i) ?? "On your own",
      when: relativeDay(i.date, today),
      item: i,
    })
  }
  for (const d of cardio) {
    if (!inWindow(d)) continue
    cards.push({ key: `cardio@${d}`, date: d, ...dateBlock(d), name: CARDIO_NAME, line: CARDIO_PLACE, when: relativeDay(d, today), item: null })
  }
  // Stable: what dayItems put in order on a day stays so, jump rope last.
  cards.sort((a, b) => a.date.localeCompare(b.date))

  const sunday = sundayOfDate(today)
  const groups: UpcomingGroup<W>[] = []
  cards.forEach((c, i) => {
    const label = c.date <= sunday ? "This week" : "Next week"
    const last = groups[groups.length - 1]
    const card = { ...c, next: i === 0 }
    if (last?.label === label) last.cards.push(card)
    else groups.push({ label, cards: [card] })
  })
  return groups
}

// ─── Homework with no day ────────────────────────────────────────────────────

export interface PickCard<W extends HomeworkRow = HomeworkRow> {
  key: string
  workout: W
  name: string
  line: string            // "No day yet", "Missed Tue 15 Dec", "Overdue · Thu 10 Dec"
  action: "pick" | "start" // Pick a day while there are days left, else Start
}

// Overdue homework stays this many days past its deadline (as it did on Coming up).
const OVERDUE_SHOWN_DAYS = 7

// Homework that needs a day: never picked, its day went by, or the athlete
// said they can't make it and there are days left. Overdue ones stay a week,
// with Start. A homework with a day picked is a card on that day instead.
export function homeworkToPick<W extends HomeworkRow>(homework: W[], sessions: ProgressSession[], today: string): PickCard<W>[] {
  const out: PickCard<W>[] = []
  const sorted = [...homework].sort((a, b) => dueByOf(a).localeCompare(dueByOf(b)))
  for (const hw of sorted) {
    const status = homeworkStatus(hw, sessions, today)
    const due = dueByOf(hw)
    const canPick = daysToPick(today, due).length > 0
    const card = (line: string, action: PickCard["action"]) => out.push({ key: `pick:${hw.$id}`, workout: hw, name: hw.name, line, action })
    switch (status.state) {
      case "not_scheduled":
        card("No day yet", "pick")
        break
      case "missed":
        card(`Missed ${shortDay(status.date!)}`, "pick")
        break
      case "cant_attend":
        if (canPick) card("Can't make it", "pick")
        break
      case "overdue":
        if (today <= addDays(due, OVERDUE_SHOWN_DAYS)) card(`Overdue · ${shortDay(due)}`, "start")
        break
    }
  }
  return out
}

// ─── The plan, under the title ───────────────────────────────────────────────

export interface PlanWindow {
  windowStart: string
  windowEnd: string
  pauses?: PlanPause[]
}

// "Week 4 of 6 · 19 days left", "Paused · back Mon 4 Jan", "Starts Mon 4 Jan", "Plan finished".
export function planLine(plan: PlanWindow, today: string): string {
  const { windowStart, windowEnd, pauses } = plan
  if (today < windowStart) return `Starts ${shortDay(windowStart)}`
  if (today > windowEnd) return "Plan finished"
  const pause = pauseOn(pauses, today)
  if (pause) return `Paused · back ${shortDay(addDays(pause.end, 1))}`
  const week = Math.min(Math.max(planWeek(windowStart, today, pauses), 1), PLAN_WEEKS)
  const left = daysLeft(windowStart, windowEnd, today, pauses)
  return `Week ${week} of ${PLAN_WEEKS} · ${plural(left, "day")} left`
}

// ─── The day card ────────────────────────────────────────────────────────────

// Its column: one part per phase, each with what's in it and its minutes
// ("Silent feet · Ghost holds · 10 min"). The Today column says what's in
// the first part only (utils/dayHome.ts columnParts).
export function sheetParts(summary: WorkoutSummary): ColumnPart[] {
  return summary.phases.map((p) => {
    const constraints = p.key === "warmup" && / constraints?$/.test(p.title)
    const what = constraints ? p.detail || p.title : p.detail
    // A part that's only a time ("20 min", project bouldering) says it once.
    const detail = /^\d+ min$/.test(what) ? what : [what, `${p.minutes} min`].filter(Boolean).join(" · ")
    return {
      title: constraints ? "Warm-up" : p.title,
      detail,
      minutes: p.minutes,
      color: ADAPTATION_COLOR[p.adaptation] ?? ADAPTATION_COLOR.general,
    }
  })
}

// Under its thin line: "5 blocks · about 78 min".
export function sheetTotal(blocks: number, minutes: number): string | null {
  if (!blocks) return null
  return minutes ? `${plural(blocks, "block")} · about ${minutes} min` : plural(blocks, "block")
}

// ─── Jump rope ───────────────────────────────────────────────────────────────

// The 4 questions after every session take about a minute.
const QUESTIONS_MIN = 1

// A jump rope session as a column: the rope, then the 4 questions. The
// starting test is one part ("Finds your starting point").
export function cardioParts(session: TodaySession, first: "all" | "now" = "all"): ColumnPart[] {
  const color = ADAPTATION_COLOR.conditioning
  if (session.kind === "test") {
    return [{ title: "Starting test", detail: first === "all" ? "Finds your starting point · 10 min" : "Finds your starting point", minutes: 10, color }]
  }
  const p = session.protocol
  const minutes = protocolMinutes(p)
  return [
    { title: CARDIO_NAME, detail: first === "all" ? `${protocolLabel(p)} · ${minutes} min` : protocolLabel(p), minutes, color },
    { title: "4 questions", detail: first === "all" ? "Rest · pain · pace · effort" : `${QUESTIONS_MIN} min`, minutes: QUESTIONS_MIN, color: ADAPTATION_COLOR.general },
  ]
}

// Minutes of the whole session, questions included.
export function cardioMinutes(session: TodaySession): number {
  return session.kind === "test" ? 10 : protocolMinutes(session.protocol) + QUESTIONS_MIN
}

// "Short on time" on jump rope: the light week's share of the rounds (6 of
// 10). None for the starting test, or when it wouldn't cut a round. Its
// minutes count the questions too, like the full one's (cardioMinutes).
export function cardioShort(session: TodaySession): { protocol: CardioProtocol; minutes: number; rounds: number; of: number } | null {
  if (session.kind === "test") return null
  const p = session.protocol
  const rounds = deloadSeries(p.series)
  if (rounds >= p.series) return null
  const protocol = { ...p, series: rounds }
  return { protocol, minutes: protocolMinutes(protocol) + QUESTIONS_MIN, rounds, of: p.series }
}
