// "I can't today" / "Short on time" (action `workoutDayStatus` in main.js).
// What an athlete tells their coach about a workout on one day. Pure, so it's
// testable without Appwrite. The entries live in users.dayStatus (TEXT, JSON
// list) so Home reads them with the user row it already loads.

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const REF_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/
const STATUSES = ["cant", "short", "clear"]
// Entries older than this are dropped on every write, so the column stays tiny.
export const KEEP_DAYS = 14
export const MAX_ENTRIES = 12

const clip = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "")

function dayNumber(day) {
  const [y, m, d] = day.split("-").map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000)
}

export function parseEntries(raw) {
  if (typeof raw !== "string" || !raw) return []
  try {
    const list = JSON.parse(raw)
    if (!Array.isArray(list)) return []
    return list.filter((e) => e && DAY_RE.test(e.day ?? "") && typeof e.ref === "string" && STATUSES.includes(e.status))
  } catch {
    return []
  }
}

// body: { day, ref, status: "cant"|"short"|"clear", name?, note?, minutes?, kept?, total? }
// Returns { error } or { entry, entries, changed }. `today` is the athlete's
// local day (the app sends it); `existing` the parsed current entries.
export function applyDayStatus(existing, body, today) {
  if (!DAY_RE.test(body?.day ?? "") || !DAY_RE.test(today ?? "")) return { error: "Bad day." }
  if (typeof body.ref !== "string" || !REF_RE.test(body.ref)) return { error: "Bad workout." }
  if (!STATUSES.includes(body.status)) return { error: "Bad status." }
  const offset = dayNumber(body.day) - dayNumber(today)
  if (offset < -1 || offset > 60) return { error: "That day is out of range." }

  const rest = existing.filter((e) => !(e.day === body.day && e.ref === body.ref))
  const prev = existing.find((e) => e.day === body.day && e.ref === body.ref) ?? null
  const kept = rest.filter((e) => dayNumber(e.day) >= dayNumber(today) - KEEP_DAYS).slice(-(MAX_ENTRIES - 1))

  if (body.status === "clear") {
    return { entry: null, entries: kept, changed: !!prev, prev }
  }
  const entry = { day: body.day, ref: body.ref, status: body.status, name: clip(body.name, 80) }
  const note = clip(body.note, 300)
  if (note) entry.note = note
  if (body.status === "short") {
    const minutes = Number(body.minutes)
    // Jump rope's short version is a few minutes (6 of 10 rounds): any whole number of minutes.
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) return { error: "Pick how many minutes you have." }
    entry.minutes = minutes
    const total = Number(body.total)
    const keptBlocks = Number(body.kept)
    if (Number.isInteger(total) && Number.isInteger(keptBlocks) && total >= 1 && keptBlocks >= 1 && keptBlocks <= total) {
      entry.kept = keptBlocks
      entry.total = total
    }
  }
  entry.at = new Date().toISOString()
  // Same status again (a retry, a double tap) must not buzz the coach twice.
  const changed = !prev || prev.status !== entry.status || prev.minutes !== entry.minutes
  return { entry, entries: [...kept, entry], changed, prev }
}

const WEEKDAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

// "today", "tomorrow", "on Fri 18 Dec" (the athlete can answer for any day of
// the coming week from Upcoming Workouts).
const dayLabel = (day, today) => {
  const offset = dayNumber(day) - dayNumber(today)
  if (offset === 0) return "today"
  if (offset === 1) return "tomorrow"
  const [, m, d] = day.split("-").map(Number)
  const weekday = WEEKDAY[(((dayNumber(day) + 3) % 7) + 7) % 7]
  return `on ${weekday} ${d} ${MONTH[m - 1]}`
}

// The coach's push for a saved entry.
export function dayStatusPush(entry, athleteName, today) {
  const who = clip(athleteName, 60) || "An athlete"
  const what = entry.name ? `"${entry.name}"` : "their workout"
  const when = dayLabel(entry.day, today)
  const data = { type: "day_status", athleteId: null, status: entry.status, day: entry.day }
  if (entry.status === "cant") {
    return {
      sound: "default",
      title: "Can't go",
      body: `${who} can't do ${what} ${when}${entry.note ? `: "${entry.note}"` : "."}`,
      data,
    }
  }
  const blocks = entry.total ? ` Doing ${entry.kept} of ${entry.total} blocks.` : ""
  return {
    sound: "default",
    title: "Short on time",
    body: `${who} has ${entry.minutes} min ${when} for ${what}.${blocks}`,
    data,
  }
}
