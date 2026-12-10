// Weekly classes: the coach sets them up each week, athletes keep fixed ones
// and ask for changes. Pure rules here; the state lives in
// utils/classScheduleStore.ts and the server checks the same rules
// (functions/aiProtocol/src/classRules.js).

export interface GymClass {
  id: string
  day: number       // 0 = Monday … 6 = Sunday
  start: number     // hours from midnight, half-hour steps (9.5 = 9:30)
  roster: string[]  // usernames signed up, not counting the athlete using the app
  ids?: string[]    // the same people as user ids (coach screens only)
  athleteIds?: string[]  // the same, on a week shown read-only (athleteView), for the class's workouts
}

// A time the coach can't teach. `all` blocks the whole day.
export interface BlockedTime {
  day: number
  start: number
  end: number
  all?: boolean
}

// What the athlete did with one of their classes this week.
export type ClassChange =
  | { status: "skip" }
  | { status: "cancelAsk" }                         // a late cancel, waiting for the coach
  | { status: "move"; to: string }                  // to another class, waiting for the coach
  | { status: "propose"; day: number; start: number } // a new time, waiting for the coach

export interface ExtraClass { to: string; approved: boolean }

export type EntryState = "on" | "skip" | "pending"

export interface WeekEntry {
  cls: GymClass
  state: EntryState
  from?: string       // the class it replaces (a move or a proposal)
  proposal?: boolean  // a time with no class yet
  extra?: boolean
}

export const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
// The calendar's visible hours: 6:00 to 21:00 (the last class starts at 18:30).
export const GRID_START = 6
export const GRID_END = 21
export const CLASS_HOURS = 2.5
export const CAPACITY = 4
// Classes a day: 2, or 3 on at most MAX_BIG_DAYS days of the week.
export const CLASSES_PER_DAY = 2
export const MAX_CLASSES_PER_DAY = 3
export const MAX_BIG_DAYS = 2
// Sessions left at which the athlete and the coach get a heads-up.
export const LOW_SESSIONS = 2
// Free changes (move, cancel) until this many hours before a class; after
// that they're requests the coach answers (same as the server's classRules.js).
export const CHANGE_DEADLINE_H = 12

export function formatTime(h: number): string {
  const H = Math.floor(h)
  const M = Math.round((h - H) * 60)
  return `${H}:${String(M).padStart(2, "0")}`
}

export const classLabel = (c: { day: number; start: number }) => `${WEEK_DAYS[c.day]} ${formatTime(c.start)}`

// A tap `y` px down a day column → a class start, snapped to the half hour so
// the whole class fits before the end of the grid.
export function startFromOffset(y: number, hourHeight: number): number {
  const half = Math.floor(y / (hourHeight / 2)) / 2
  return Math.max(GRID_START, Math.min(GRID_END - CLASS_HOURS, GRID_START + half))
}

// Days next to each other, Sunday → Monday included.
export const adjacentDays = (a: number, b: number) => Math.abs(a - b) === 1 || Math.abs(a - b) === 6

// No two classes on the same day or on days in a row.
export const restDayOk = (taken: number[], day: number) =>
  !taken.includes(day) && !taken.some((d) => adjacentDays(d, day))

// Days from `from` on that still leave a rest day around the athlete's other classes.
export const openDays = (taken: number[], from: number) =>
  Array.from({ length: 7 - Math.max(0, from) }, (_, i) => from + i).filter((d) => restDayOk(taken, d))

// The athlete's week: their classes with this week's changes, plus the extra.
export function athleteWeek(
  classes: GymClass[],
  mine: string[],
  changes: Record<string, ClassChange>,
  extra: ExtraClass | null,
): WeekEntry[] {
  const byId = (id: string) => classes.find((c) => c.id === id)
  const out: WeekEntry[] = []
  for (const id of mine) {
    const cls = byId(id)
    if (!cls) continue
    const ch = changes[id]
    if (ch?.status === "move") {
      // A move into a class that's gone leaves the athlete where they were.
      const to = byId(ch.to)
      out.push(to ? { cls: to, state: "pending", from: id } : { cls, state: "on" })
    } else if (ch?.status === "cancelAsk") {
      out.push({ cls, state: "pending", from: id })
    } else if (ch?.status === "propose") {
      out.push({ cls: { id: `prop-${id}`, day: ch.day, start: ch.start, roster: [] }, state: "pending", from: id, proposal: true })
    } else {
      out.push({ cls, state: ch?.status === "skip" ? "skip" : "on" })
    }
  }
  const ex = extra && byId(extra.to)
  if (ex) out.push({ cls: ex, state: extra!.approved ? "on" : "pending", extra: true })
  return out.sort((a, b) => a.cls.day - b.cls.day || a.cls.start - b.cls.start)
}

// Days the athlete is already busy, leaving out `except` (the class being changed).
export function busyDays(week: WeekEntry[], except?: string): number[] {
  return week
    .filter((e) => e.state !== "skip" && (!except || (e.cls.id !== except && e.from !== except)))
    .map((e) => e.cls.day)
}

// People in a class, counting the athlete when it's theirs (or on its way to be).
export function headcount(cls: GymClass, week: WeekEntry[]): number {
  const mineHere = week.some((e) => e.cls.id === cls.id && e.state !== "skip")
  return cls.roster.length + (mineHere ? 1 : 0)
}

const overlaps = (a: number, b: number) => a < b + CLASS_HOURS && b < a + CLASS_HOURS

export function isBlocked(blocks: BlockedTime[], day: number, start: number, end = start + CLASS_HOURS): boolean {
  return blocks.some((b) => b.day === day && (b.all || (start < b.end && end > b.start)))
}

export type AddClassProblem = "max" | "bigDays" | "overlap" | "blocked" | "late"

// Why `day` can't take one more class: it has 3 already, or it has 2 and
// two other days already have 3. Null when there's room.
export function dayFullProblem(classes: { day: number }[], day: number): "max" | "bigDays" | null {
  const count = (d: number) => classes.filter((c) => c.day === d).length
  const n = count(day)
  if (n >= MAX_CLASSES_PER_DAY) return "max"
  if (n < CLASSES_PER_DAY) return null
  const bigDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== day && count(d) >= MAX_CLASSES_PER_DAY).length
  return bigDays >= MAX_BIG_DAYS ? "bigDays" : null
}

// Why an athlete can't propose this time: only on days with fewer than 2
// classes (the third class of a day is the coach's call), and the class has
// to fit. Null when they can.
export function proposeProblem(classes: GymClass[], blocks: BlockedTime[], day: number, start: number): AddClassProblem | null {
  if (classes.filter((c) => c.day === day).length >= CLASSES_PER_DAY) return "max"
  return addClassProblem(classes, blocks, day, start)
}

// Why the coach can't put a class at this time, or null when they can.
export function addClassProblem(
  classes: GymClass[],
  blocks: BlockedTime[],
  day: number,
  start: number,
): AddClassProblem | null {
  const sameDay = classes.filter((c) => c.day === day)
  const full = dayFullProblem(classes, day)
  if (full) return full
  if (start + CLASS_HOURS > GRID_END) return "late"
  if (sameDay.some((c) => overlaps(c.start, start))) return "overlap"
  if (isBlocked(blocks, day, start)) return "blocked"
  return null
}

// The Monday of the week holding `date`, at midnight.
export function mondayOf(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d
}

// Day index (0 = Monday) of `date` in its week.
export const weekdayOf = (date: Date) => (date.getDay() + 6) % 7

// The seven dates of the week starting on `monday`.
export function weekDates(monday: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    return d
  })
}

// "YYYY-MM-DD" of a local date (the week's key on the server is its Monday).
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export function dateOf(ymdStr: string): Date {
  const [y, m, d] = ymdStr.split("-").map(Number)
  return new Date(y, m - 1, d)
}

// When a class starts, as a local Date.
export function classDate(weekStart: string, c: { day: number; start: number }): Date {
  const d = dateOf(weekStart)
  d.setDate(d.getDate() + c.day)
  d.setMinutes(Math.round(c.start * 60))
  return d
}

// An athlete's usual class, as saved on their user row: "0@9.5" = Monday 9:30.
export const slotKey = (c: { day: number; start: number }) => `${c.day}@${c.start}`
export function parseSlot(s: string): { day: number; start: number } | null {
  const [d, h] = s.split("@").map(Number)
  return Number.isInteger(d) && d >= 0 && d <= 6 && Number.isFinite(h) ? { day: d, start: h } : null
}

// Whether `c` can be one more usual class: up to 3, a rest day between them.
export function usualFits(defaults: string[], c: { day: number; start: number }): boolean {
  const days = defaults.map(parseSlot).filter(Boolean).map((x) => x!.day)
  return defaults.length < 3 && restDayOk(days, c.day)
}

// Missed sessions that can move to a later week, per package.
export const MAX_CARRY = 2

// Sessions left: `done` = classes the athlete was in that have ended since
// the package started; skips past the first MAX_CARRY are lost.
export const sessionsLeft = (total: number, done: number, skips: number) =>
  Math.max(0, total - done - Math.max(0, skips - MAX_CARRY))

// The package in use on `today`: the latest one already started (the newest
// row when two start the same day).
export function currentPackage<P extends { startsOn: string; $createdAt?: string }>(pkgs: P[], today: string): P | null {
  return pkgs
    .filter((p) => p.startsOn <= today)
    .sort((a, b) => (a.startsOn !== b.startsOn ? (a.startsOn < b.startsOn ? 1 : -1) : (a.$createdAt ?? "") < (b.$createdAt ?? "") ? 1 : -1))[0] ?? null
}

// An athlete is locked out when their package is used up or past its use-by
// date, until the coach adds a new one. No package at all doesn't lock.
export const packageLocked = (pkg: { useBy: string } | null, left: number, today: string) =>
  !!pkg && (left <= 0 || pkg.useBy < today)

// Sessions left in `pkg` on `now`, from the athlete's classes and requests
// since the package's week (same count as athletePackage on the server):
// classes ended since the package was added, skips made after it, and
// virtual classes logged on the package's days up to today.
export function packageUsage(
  pkg: { total: number; startsOn: string; useBy: string; $createdAt?: string; virtual?: number | null },
  classes: { weekStart: string; day: number; start: number }[],
  requests: { kind: string; status: string; $createdAt?: string }[],
  now: Date,
  virtual: { date: string }[] = [],
): PackageUsage {
  const since = pkg.$createdAt ? new Date(pkg.$createdAt).getTime() : 0
  const done = classes.filter((c) => {
    const at = classDate(c.weekStart, c)
    const end = at.getTime() + CLASS_HOURS * 3600000
    return ymd(at) >= pkg.startsOn && end > since && end <= now.getTime()
  }).length
  const skips = requests.filter((r) =>
    r.kind === "skip" && r.status === "accepted" && (!pkg.$createdAt || (r.$createdAt ?? "") >= pkg.$createdAt)).length
  const online = virtual.filter((v) => v.date >= pkg.startsOn && v.date <= ymd(now)).length
  // A split package counts virtual classes on their own (same as athletePackage).
  const split = Number.isInteger(pkg.virtual)
  const left = sessionsLeft(pkg.total, done + (split ? 0 : online), skips)
  const virtualLeft = split ? Math.max(0, pkg.virtual! - online) : null
  const gymOut = packageLocked(pkg, left, ymd(now))
  return {
    total: pkg.total, left, useBy: pkg.useBy,
    virtualTotal: split ? pkg.virtual! : null, virtualLeft,
    gymOut, locked: gymOut && !((virtualLeft ?? 0) > 0 && pkg.useBy >= ymd(now)),
  }
}

// `left` is gym classes on a split package (virtualTotal set), all sessions otherwise.
// gymOut: no gym class left or expired; locked: nothing left at all, or expired.
export interface PackageUsage {
  total: number; left: number; useBy: string; locked: boolean
  virtualTotal: number | null; virtualLeft: number | null; gymOut: boolean
}

// A request row from the server (table class_requests).
export interface ClassRequestRow {
  $id: string
  athleteId: string
  weekStart: string
  kind: "move" | "propose" | "extra" | "skip"
  status: "pending" | "accepted" | "rejected" | "expired"
  fromClassId?: string | null
  toClassId?: string | null
  day?: number | null
  start?: number | null
}

// The server's week (rosters hold everyone, by id) as the athlete screens
// see it: rosters as names without the athlete, their classes, and this
// week's changes from their requests.
export function athleteView(
  classes: GymClass[],
  requests: ClassRequestRow[],
  me: string,
  names: Record<string, string>,
): { classes: GymClass[]; mine: string[]; changes: Record<string, ClassChange>; extra: ExtraClass | null } {
  const mine = classes.filter((c) => c.roster.includes(me)).map((c) => c.id)
  const changes: Record<string, ClassChange> = {}
  let extra: ExtraClass | null = null
  for (const r of requests) {
    if (r.athleteId !== me) continue
    const from = r.fromClassId ?? ""
    if (r.kind === "skip" && r.status === "accepted" && classes.some((c) => c.id === from)) {
      if (!mine.includes(from)) mine.push(from)
      changes[from] = { status: "skip" }
    }
    if (r.status !== "pending") continue
    if (r.kind === "move" && r.toClassId) changes[from] = { status: "move", to: r.toClassId }
    if (r.kind === "skip") changes[from] = { status: "cancelAsk" }
    if (r.kind === "propose" && r.day != null && r.start != null) changes[from] = { status: "propose", day: r.day, start: r.start }
    if (r.kind === "extra" && r.toClassId) extra = { to: r.toClassId, approved: false }
  }
  return {
    classes: classes.map((c) => {
      const others = c.roster.filter((u) => u !== me)
      return { ...c, roster: others.map((u) => names[u] ?? "athlete"), athleteIds: others }
    }),
    mine,
    changes,
    extra,
  }
}

// ── Usual (fixed) schedule ──────────────────────────────────────────────────

// Every time a class can start: on the half hour, ending by GRID_END.
export const CLASS_STARTS = Array.from({ length: (GRID_END - CLASS_HOURS - GRID_START) * 2 + 1 }, (_, i) => GRID_START + i / 2)

// Usual days the athlete can still add: up to 3, a rest day between them.
export const usualDayOk = (picked: number[], day: number) => picked.length < 3 && restDayOk(picked, day)

// Usual slots still ahead this week (from `today`) that the coach has no class
// for, on days the athlete isn't already in a class.
export function missingUsual(
  defaults: string[],
  classes: GymClass[],
  week: WeekEntry[],
  today: number,
): { day: number; start: number }[] {
  const busy = busyDays(week)
  return defaults
    .map(parseSlot)
    .filter((s): s is { day: number; start: number } => !!s && s.day >= today)
    .filter((s) => !busy.includes(s.day) && !classes.some((c) => c.day === s.day && c.start === s.start))
}

// This week's classes the athlete could ask to join instead: still ahead, not
// theirs, with room and a rest day around their other classes. Closest to
// `near` (the missing usual slot) first.
export function classesToJoin(
  classes: GymClass[],
  week: WeekEntry[],
  today: number,
  near?: { day: number; start: number },
): GymClass[] {
  const busy = busyDays(week)
  const dist = (c: GymClass) => (near ? Math.abs(c.day - near.day) * 24 + Math.abs(c.start - near.start) : 0)
  return classes
    .filter((c) => c.day >= today && !week.some((e) => e.cls.id === c.id))
    .filter((c) => headcount(c, week) < CAPACITY && restDayOk(busy, c.day))
    .sort((a, b) => dist(a) - dist(b) || a.day - b.day || a.start - b.start)
}
