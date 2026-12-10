// A workout planned on a day (protocol.plannedDate, the app's utils/dayPlan.ts)
// whose day went by without a session for it: the coach hears about it the
// next morning (Federico, 2026-12-10: "the coach gets notified that they
// didn't go"). The athlete's Home already let it go. Same rule as isMissed
// in utils/dayPlan.ts.
//
// Run from the hourly class cron, once a day from MISSED_FROM_HOUR (gym time),
// for yesterday's workouts. Left out:
//   - homework and split-off S&C parts (homework has its own flow), the
//     athlete's own library saves
//   - a workout with any session for it (done early counts)
//   - athletes the coach turned off, coach accounts
//   - a "can't go" the athlete already sent for that workout (users.dayStatus,
//     from the "I can't today" button): the coach was told then
// Two reads when nothing is planned (the day's claim and the protocol list).
import { addDays } from "./classRules.js"

export const MISSED_FROM_HOUR = 8
export const PROTOCOLS = "protocol"
export const SESSIONS = "workoutsession"

const name = (u) => u?.username || "An athlete"

// "8:00 AM".
export function clockLabel(h) {
  const H = Math.floor(h)
  const M = Math.round((h - H) * 60)
  const h12 = H % 12 === 0 ? 12 : H % 12
  return `${h12}:${String(M).padStart(2, "0")} ${H < 12 ? "AM" : "PM"}`
}

// The athlete already said they can't do this workout that day.
export function saidCantGo(user, day, workoutId) {
  let list = user?.dayStatus
  if (typeof list === "string") {
    try { list = JSON.parse(list) } catch { list = null }
  }
  return Array.isArray(list) && list.some((e) => e?.day === day && e?.ref === workoutId && e?.status === "cant")
}

export function missedMessage(user, workout) {
  const where = workout.plannedClassStart != null
    ? ` (${clockLabel(workout.plannedClassStart)} class)`
    : workout.place === "home" ? " (at home)" : workout.place === "gym" ? " (at the gym)" : ""
  return {
    title: "Missed workout",
    body: `${name(user)} didn't do ${workout.name || "their workout"} yesterday${where}. No session was saved for it.`,
  }
}

// ctx: {
//   list(table, queries) → rows, or null when Appwrite didn't answer
//   getUserRow(id), pushCoaches(title, body, data), claim(key), unclaim(key)
//   q.equal(attribute, valueOrValues)
// }
// now: gymNow(…) ({ ymd, hour }).
export async function runMissedWorkouts(ctx, now) {
  const report = { day: null, planned: 0, missed: 0, retry: false }
  if (now.hour < MISSED_FROM_HOUR) return report
  const day = addDays(now.ymd, -1)
  report.day = day
  const key = `missed:${day}`
  if (!(await ctx.claim(key))) return report

  const rows = await ctx.list(PROTOCOLS, [ctx.q.equal("plannedDate", day)])
  if (!rows) {
    // Not answered (or the column isn't there yet): try again next hour.
    await ctx.unclaim(key)
    report.retry = true
    return report
  }
  const planned = rows.filter((w) => w.athleteId && w.source !== "library" && !w.planPart && w.plannedDate === day)
  report.planned = planned.length
  if (!planned.length) return report

  // Sessions for those workouts, 100 ids a query.
  const done = new Set()
  for (let i = 0; i < planned.length; i += 100) {
    const ids = planned.slice(i, i + 100).map((w) => w.$id)
    const sessions = await ctx.list(SESSIONS, [ctx.q.equal("protocolId", ids)])
    if (!sessions) {
      await ctx.unclaim(key)
      report.retry = true
      return report
    }
    for (const s of sessions) if (s.protocolId) done.add(s.protocolId)
  }

  for (const w of planned) {
    if (done.has(w.$id)) continue
    const user = await ctx.getUserRow(w.athleteId)
    if (!user || user.role === "coach" || user.active === false) continue
    if (saidCantGo(user, day, w.$id)) continue
    if (!(await ctx.claim(`missed:${w.$id}:${day}`))) continue
    const { title, body } = missedMessage(user, w)
    await ctx.pushCoaches(title, body, { type: "missed_workout", athleteId: w.athleteId, protocolId: w.$id })
    report.missed++
  }
  return report
}
