import {
  CAPACITY, CHANGE_DEADLINE_H, CLASS_HOURS, LOW_SESSIONS, MAX_CARRY, PROBLEM_TEXT, addDays, classLabel, classMs, classProblem,
  currentPackage, gymNow, mondayOfYmd, packageLocked, parseSlot, proposeProblem, restDayOk, sessionsLeft, slotKey,
} from "./classRules.js"
import { parsePauses, pauseLength, pauseOn, pausedDayCount, pausesProblem, planEndWith } from "./planPauses.js"

// Weekly classes (Plan › This week for athletes, the Classes tab for
// coaches). Everyone reads the tables; every write goes through here so the
// rules hold: 4 per class, 2 classes a day (3 on up to 2 days, set by the
// coach; athletes only propose on days with fewer than 2), a rest day
// between an athlete's classes, nothing over the coach's blocked times,
// nothing for an athlete whose package is used up or expired. `ctx` carries the
// Appwrite helpers from main.js: { db, q, getUserRow, listCoachRows,
// listUsers, push, claim, log, error, tz }.

const CLASSES = "classes"
const WEEKS = "class_weeks"
const REQUESTS = "class_requests"
const PACKAGES = "packages"
const USERS = "users"
const PLANS = "training_plans"
const PROTOCOLS = "protocol"
// Virtual (online) classes the coach logs per athlete: { athleteId, date }.
// Each one uses a session of the athlete's package, like a class at the gym.
const VIRTUAL = "virtual_classes"

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const KINDS = ["move", "propose", "extra", "skip"]

const ok = (json) => ({ status: 200, json: { ok: true, ...json } })
const fail = (status, error) => ({ status, json: { error } })

const parseBlocks = (raw) => {
  try { const b = JSON.parse(raw || "[]"); return Array.isArray(b) ? b : [] } catch { return [] }
}

async function weekClasses(ctx, weekStart) {
  return ctx.db.list(CLASSES, [ctx.q.equal("weekStart", weekStart)])
}

async function weekRow(ctx, weekStart) {
  return ctx.db.get(WEEKS, weekStart)
}

const name = (u) => u?.username || "An athlete"

// "Nov 2" for a "YYYY-MM-DD".
const dayLabel = (ymd) => {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
}

const classDate = (c) => addDays(c.weekStart, c.day)

// athleteId → the pauses in their active plan (utils/planPauses.ts): no
// classes for them on those days.
async function pausesByAthlete(ctx) {
  const plans = await ctx.db.list(PLANS, [ctx.q.equal("status", "active")])
  const map = new Map()
  for (const p of plans) {
    const pauses = parsePauses(p.pauses)
    if (pauses.length) map.set(p.athleteId, pauses)
  }
  return map
}

// Classes the athlete is in this week, leaving out `except`.
const busyDays = (classes, athleteId, except) =>
  classes.filter((c) => c.$id !== except && (c.roster ?? []).includes(athleteId)).map((c) => c.day)

async function pushCoaches(ctx, callerId, title, body, data) {
  const coaches = (await ctx.listCoachRows()).filter((c) => c.$id !== callerId)
  await ctx.push(coaches, () => ({ sound: "default", title, body, data }))
}

async function pushUser(ctx, userId, title, body, data) {
  const u = await ctx.getUserRow(userId)
  if (u) await ctx.push([u], () => ({ sound: "default", title, body, data }))
}

async function setRoster(ctx, cls, roster) {
  return ctx.db.update(CLASSES, cls.$id, { roster })
}

// ── Athlete: a change to one of this week's classes ─────────────────────────
// A move into a class with a free spot is instant; a new time (propose) and
// an extra class wait for the coach; a skip frees the spot right away.
// body: { kind: "move" | "propose" | "extra" | "skip", classId?, toClassId?, day?, start? }
async function request(ctx, userId, body) {
  const now = gymNow(new Date(), ctx.tz)
  if (!KINDS.includes(body.kind)) return fail(400, "Bad request.")
  if (body.kind !== "skip" && (await athletePackage(ctx, userId, now)).gymOut) {
    return fail(409, "Your package has no gym classes left, or it expired. Ask your coach to renew it.")
  }
  const from = body.kind === "extra" ? null : await ctx.db.get(CLASSES, String(body.classId ?? ""))
  const to = ["move", "extra"].includes(body.kind) ? await ctx.db.get(CLASSES, String(body.toClassId ?? "")) : null
  if (body.kind !== "extra" && !from) return fail(404, "No such class.")
  if (["move", "extra"].includes(body.kind) && !to) return fail(404, "No such class.")
  const weekStart = (from ?? to).weekStart
  if (to && to.weekStart !== weekStart) return fail(400, "Pick a class in the same week.")
  if (!(await weekRow(ctx, weekStart))?.published) return fail(409, "This week isn't published yet.")
  if (from && !(from.roster ?? []).includes(userId)) return fail(403, "That's not one of your classes.")
  if (from && classMs(from) <= now.ms) return fail(409, "That class already started.")
  if (to && classMs(to) <= now.ms) return fail(409, "That class already started.")

  const mine = (await ctx.db.list(REQUESTS, [ctx.q.equal("athleteId", userId), ctx.q.equal("weekStart", weekStart)]))
  const live = mine.filter((r) => r.status === "pending" || (r.status === "accepted" && r.kind === "skip"))
  if (from && live.some((r) => r.fromClassId === from.$id)) return fail(409, "You already changed that class.")
  if (body.kind === "extra" && mine.some((r) => r.kind === "extra" && ["pending", "accepted"].includes(r.status))) {
    return fail(409, "You already asked for an extra class this week.")
  }

  const classes = await weekClasses(ctx, weekStart)
  const busy = busyDays(classes, userId, from?.$id)
  // Days of pending moves and proposals count as taken too.
  for (const r of mine.filter((x) => x.status === "pending" && x.fromClassId !== from?.$id)) {
    const day = r.kind === "propose" ? r.day : classes.find((c) => c.$id === r.toClassId)?.day
    if (Number.isInteger(day)) busy.push(day)
  }
  const caller = await ctx.getUserRow(userId)
  const data = { athleteId: userId, weekStart, kind: body.kind, status: "pending", fromClassId: from?.$id ?? null }
  const toDate = to ? classDate(to) : body.kind === "propose" ? addDays(weekStart, Number(body.day)) : null
  if (toDate && pauseOn((await pausesByAthlete(ctx)).get(userId), toDate)) return fail(409, "Your plan is paused that day.")

  // Within CHANGE_DEADLINE_H of the class, a cancel or a move is a request
  // the coach answers (no answer before the class = no change).
  const late = !!from && classMs(from) - now.ms < CHANGE_DEADLINE_H * 3600000
  if (late && (body.kind === "skip" || body.kind === "move")) {
    if (body.kind === "move") {
      if ((to.roster ?? []).includes(userId)) return fail(409, "You're already in that class.")
      if ((to.roster ?? []).length >= CAPACITY) return fail(409, "That class is full.")
      if (!restDayOk(busy, to.day)) return fail(409, "Leave a rest day between classes.")
    }
    const row = await ctx.db.create(REQUESTS, { ...data, ...(to ? { toClassId: to.$id } : {}) })
    if (!row) return fail(502, "Could not save.")
    const what = body.kind === "skip" ? `can't make ${classLabel(from)} (less than ${CHANGE_DEADLINE_H} h before)` : `${classLabel(from)} → ${classLabel(to)} (less than ${CHANGE_DEADLINE_H} h before)`
    await pushCoaches(ctx, userId, "Class request", `${name(caller)}: ${what}`, { type: "class_request", requestId: row.$id })
    return ok({ request: row, late: true })
  }

  if (body.kind === "skip") {
    await setRoster(ctx, from, from.roster.filter((u) => u !== userId))
    const row = await ctx.db.create(REQUESTS, { ...data, status: "accepted" })
    if (!row) return fail(502, "Could not save.")
    await pushCoaches(ctx, userId, "A spot opened up", `${name(caller)} won't make ${classLabel(from)}.`,
      { type: "class_request", requestId: row.$id })
    await dropIfLocked(ctx, userId, now)
    return ok({ request: row })
  }

  let what
  if (body.kind === "propose") {
    const day = Number(body.day)
    const start = Number(body.start)
    const blocks = parseBlocks((await weekRow(ctx, weekStart))?.blocks)
    const problem = proposeProblem(classes, blocks, day, start)
    if (problem) return fail(409, PROBLEM_TEXT[problem])
    if (classMs({ weekStart, day, start }) <= now.ms) return fail(409, "That time already passed.")
    if (!restDayOk(busy, day)) return fail(409, "Leave a rest day between classes.")
    Object.assign(data, { day, start })
    what = `${classLabel(from)} → new time: ${classLabel({ day, start })}`
  } else {
    if ((to.roster ?? []).includes(userId)) return fail(409, "You're already in that class.")
    if ((to.roster ?? []).length >= CAPACITY) return fail(409, "That class is full.")
    if (!restDayOk(busy, to.day)) return fail(409, "Leave a rest day between classes.")
    data.toClassId = to.$id
    what = body.kind === "extra" ? `Extra class: ${classLabel(to)}` : `${classLabel(from)} → ${classLabel(to)}`
  }
  if (body.kind === "move") {
    // A class with a free spot: the move happens right away (this week only;
    // their usual classes stay). The row records it, so a renewal or new
    // usual classes don't put them back in the class they left.
    await setRoster(ctx, to, [...(to.roster ?? []), userId])
    await setRoster(ctx, from, (from.roster ?? []).filter((u) => u !== userId))
    const row = await ctx.db.create(REQUESTS, { ...data, status: "accepted" })
    if (!row) return fail(502, "Could not save.")
    await pushCoaches(ctx, userId, "Moved a class", `${name(caller)}: ${what}`, { type: "class_request", requestId: row.$id })
    return ok({ request: row })
  }
  const row = await ctx.db.create(REQUESTS, data)
  if (!row) return fail(502, "Could not save.")
  await pushCoaches(ctx, userId, "Class request", `${name(caller)}: ${what}`, { type: "class_request", requestId: row.$id })
  return ok({ request: row })
}

// ── Athlete: take back a pending request, or "I can go after all" ────────────
async function cancel(ctx, userId, body) {
  const r = await ctx.db.get(REQUESTS, String(body.requestId ?? ""))
  if (!r || r.athleteId !== userId) return fail(404, "No such request.")
  if (r.kind === "skip" && r.status === "accepted") {
    const cls = await ctx.db.get(CLASSES, r.fromClassId)
    if (!cls || classMs(cls) <= gymNow(new Date(), ctx.tz).ms) return fail(409, "That class already started.")
    if ((cls.roster ?? []).length >= CAPACITY) return fail(409, "Someone took your spot. The class is full.")
    if (pauseOn((await pausesByAthlete(ctx)).get(userId), classDate(cls))) return fail(409, "Your plan is paused that day.")
    await setRoster(ctx, cls, [...new Set([...(cls.roster ?? []), userId])])
  } else if (r.status !== "pending") {
    return fail(409, "Your coach already answered.")
  }
  await ctx.db.remove(REQUESTS, r.$id)
  return ok({})
}

// ── Athlete: join a class with a free spot, right away ──────────────────────
// body: { classId }. Same checks as a move (room, a rest day around their
// other classes, not paused, package not locked), plus a session left for
// every class they're booked in that hasn't ended. The coach is told.
async function join(ctx, userId, body) {
  const now = gymNow(new Date(), ctx.tz)
  const pkg = await athletePackage(ctx, userId, now)
  if (pkg.gymOut) return fail(409, "Your package has no gym classes left, or it expired. Ask your coach to renew it.")
  const to = await ctx.db.get(CLASSES, String(body.classId ?? ""))
  if (!to) return fail(404, "No such class.")
  if (!(await weekRow(ctx, to.weekStart))?.published) return fail(409, "This week isn't published yet.")
  if (classMs(to) <= now.ms) return fail(409, "That class already started.")
  const roster = to.roster ?? []
  if (roster.includes(userId)) return fail(409, "You're already in that class.")
  if (roster.length >= CAPACITY) return fail(409, "That class is full.")
  const mine = await ctx.db.list(REQUESTS, [ctx.q.equal("athleteId", userId), ctx.q.equal("weekStart", to.weekStart)])
  if (mine.some((r) => r.fromClassId === to.$id && r.status === "accepted" && r.kind === "skip")) {
    return fail(409, "You said you can't go to this one. Tap it and choose \"I can go after all\".")
  }
  const classes = await weekClasses(ctx, to.weekStart)
  const busy = busyDays(classes, userId)
  for (const r of mine.filter((x) => x.status === "pending" && x.kind !== "skip")) {
    const day = r.kind === "propose" ? r.day : classes.find((c) => c.$id === r.toClassId)?.day
    if (Number.isInteger(day)) busy.push(day)
  }
  if (!restDayOk(busy, to.day)) return fail(409, "Leave a rest day between classes.")
  if (pauseOn((await pausesByAthlete(ctx)).get(userId), classDate(to))) return fail(409, "Your plan is paused that day.")
  if (pkg.left != null) {
    const booked = (await ctx.db.list(CLASSES, [ctx.q.contains("roster", userId), ctx.q.gte("weekStart", mondayOfYmd(now.ymd))]))
      .filter((c) => classMs(c, CLASS_HOURS) > now.ms).length
    if (booked >= pkg.left) return fail(409, `You have ${pkg.left} session${pkg.left === 1 ? "" : "s"} left and ${pkg.left === 1 ? "it's" : "they're all"} booked.`)
  }
  const saved = await setRoster(ctx, to, [...roster, userId])
  if (!saved) return fail(502, "Could not save.")
  const caller = await ctx.getUserRow(userId)
  await pushCoaches(ctx, userId, "Joined a class", `${name(caller)} joined ${classLabel(to)}.`, { type: "class_join", classId: to.$id })
  return ok({ class: saved })
}

// ── Coach: put an athlete in a class, or take them out ──────────────────────
// body: { classId, athleteId, add: boolean }. The coach's call, so only the
// spots are checked (not the rest day). The athlete is told.
// A class that already happened can be corrected too (who really came):
// no spot limit and no push, and the package count follows.
async function roster(ctx, userId, body) {
  const now = gymNow(new Date(), ctx.tz)
  const cls = await ctx.db.get(CLASSES, String(body.classId ?? ""))
  if (!cls) return fail(404, "No such class.")
  const past = classMs(cls) <= now.ms
  const athleteId = String(body.athleteId ?? "")
  const athlete = await ctx.getUserRow(athleteId)
  const list = cls.roster ?? []
  const add = body.add === true
  if (add) {
    // Only athletes can be put in a class.
    if (!athlete || athlete.role === "coach") return fail(404, "No such athlete.")
    if (athlete.active === false) return fail(409, `${name(athlete)} is deactivated.`)
    if (list.includes(athlete.$id)) return fail(409, `${name(athlete)} is already in that class.`)
    if (!past && list.length >= CAPACITY) return fail(409, "That class is full.")
  } else if (!list.includes(athleteId)) {
    return ok({ class: cls })
  }
  // Taking someone out works for anyone on the roster: a coach account that
  // booked itself (shows up as a drop-in) or a user row that is gone.
  const saved = await setRoster(ctx, cls, add ? [...list, athleteId] : list.filter((u) => u !== athleteId))
  if (!saved) return fail(502, "Could not save.")
  if (past) {
    // Adding a class they came to can use their package up.
    if (add) await dropIfLocked(ctx, athleteId, now)
    return ok({ class: saved })
  }
  if (!add) {
    // Their pending changes from this class no longer make sense.
    for (const r of await ctx.db.list(REQUESTS, [ctx.q.equal("athleteId", athleteId), ctx.q.equal("weekStart", cls.weekStart)])) {
      if (r.fromClassId === cls.$id && r.status === "pending") await ctx.db.remove(REQUESTS, r.$id)
    }
  }
  if (athlete && cls.weekStart >= mondayOfYmd(now.ymd) && (await weekRow(ctx, cls.weekStart))?.published) {
    await pushUser(ctx, athleteId,
      add ? "You're in a class" : "Class changed",
      add ? `Your coach added you to ${classLabel(cls)} (${dayLabel(classDate(cls))}).` : `Your coach took you out of ${classLabel(cls)} (${dayLabel(classDate(cls))}).`,
      { type: "class_roster", classId: cls.$id })
  }
  return ok({ class: saved })
}

// ── Coach: a class that happened but wasn't in the planner ───────────────────
// body: { weekStart, day, start, athleteId }. Only for a time already gone
// by; the rules for planning (classes a day, blocked times) don't apply to
// what already happened. More athletes go in with classRoster.
async function pastClass(ctx, userId, body) {
  const now = gymNow(new Date(), ctx.tz)
  const weekStart = String(body.weekStart ?? "")
  const day = Number(body.day)
  const start = Number(body.start)
  if (!DAY_RE.test(weekStart) || mondayOfYmd(weekStart) !== weekStart) return fail(400, "Bad week.")
  const problem = classProblem([], [], day, start)
  if (problem) return fail(400, PROBLEM_TEXT[problem])
  if (classMs({ weekStart, day, start }) > now.ms) return fail(409, "That time is still ahead. Plan it in the week instead.")
  const athlete = await ctx.getUserRow(String(body.athleteId ?? ""))
  if (!athlete || athlete.role === "coach") return fail(404, "No such athlete.")
  const existing = (await weekClasses(ctx, weekStart)).find((c) => c.day === day && c.start === start)
  if (existing) return fail(409, `There's already a class at ${classLabel(existing)}. Add ${name(athlete)} to it.`)
  const made = await ctx.db.create(CLASSES, { weekStart, day, start, roster: [athlete.$id] })
  if (!made) return fail(502, "Could not save.")
  await dropIfLocked(ctx, athlete.$id, now)
  return ok({ class: made })
}

// ── Coach: virtual classes ───────────────────────────────────────────────────
// body: { athleteId, date, protocolId? } logs one (today or a day gone by),
// or { removeId } takes one back. protocolId: the workout the coach sent as
// that virtual class (one class per workout). No push: the coach logs it.
async function virtualClass(ctx, userId, body) {
  const now = gymNow(new Date(), ctx.tz)
  if (body.removeId != null) {
    const row = await ctx.db.get(VIRTUAL, String(body.removeId))
    if (!row) return ok({ removed: false })
    await ctx.db.remove(VIRTUAL, row.$id)
    return ok({ removed: true })
  }
  const date = String(body.date ?? "")
  if (!DAY_RE.test(date)) return fail(400, "Bad date.")
  if (date > now.ymd) return fail(409, "Log a virtual class once it's happened.")
  const athlete = await ctx.getUserRow(String(body.athleteId ?? ""))
  if (!athlete || athlete.role === "coach") return fail(404, "No such athlete.")
  const protocolId = typeof body.protocolId === "string" && body.protocolId ? body.protocolId.slice(0, 36) : null
  if (protocolId) {
    const already = (await ctx.db.list(VIRTUAL, [ctx.q.equal("protocolId", protocolId)]))[0]
    if (already) return ok({ virtual: already })
  }
  const pkg = await athletePackage(ctx, athlete.$id, now)
  if (pkg.virtualLeft === 0) return fail(409, `${name(athlete)} has no virtual sessions left. Add a package first.`)
  const row = await ctx.db.create(VIRTUAL, { athleteId: athlete.$id, date, ...(protocolId ? { protocolId } : {}) })
  if (!row) return fail(502, "Could not save.")
  await dropIfLocked(ctx, athlete.$id, now)
  return ok({ virtual: row })
}

// ── Coach: recurring classes (series) ───────────────────────────────────────
// The times that repeat every week (e.g. Mon & Wed 7:00). They pre-fill each
// new week's plan on the coach's phone, who removes what doesn't work that
// week before publishing. Kept in class_weeks under the row id "series"
// (`blocks` holds the JSON list), so no new table is needed.
// body: { series: [{ day, start }] } — the whole list.
export const SERIES_ROW = "series"
async function setSeries(ctx, userId, body) {
  const list = Array.isArray(body.series) ? body.series : null
  if (!list || list.length > 21) return fail(400, "Bad series.")
  const clean = []
  for (const x of list) {
    const day = Number(x?.day)
    const start = Number(x?.start)
    if (!Number.isInteger(day) || day < 0 || day > 6 || !Number.isFinite(start) || start * 2 !== Math.round(start * 2)) return fail(400, "Bad series.")
    if (start < 6 || start + CLASS_HOURS > 20) return fail(400, "Bad series.")
    if (!clean.some((c) => c.day === day && c.start === start)) clean.push({ day, start })
  }
  const data = { published: false, blocks: JSON.stringify(clean) }
  const saved = (await weekRow(ctx, SERIES_ROW))
    ? await ctx.db.update(WEEKS, SERIES_ROW, data)
    : await ctx.db.create(WEEKS, data, SERIES_ROW)
  if (!saved) return fail(502, "Could not save.")
  return ok({ series: clean })
}

// ── Coach: accept or decline a request ───────────────────────────────────────
async function answer(ctx, userId, body) {
  const r = await ctx.db.get(REQUESTS, String(body.requestId ?? ""))
  if (!r) return fail(404, "No such request.")
  if (r.status !== "pending") return fail(409, "Already answered.")
  const from = r.fromClassId ? await ctx.db.get(CLASSES, r.fromClassId) : null
  let to = r.toClassId ? await ctx.db.get(CLASSES, r.toClassId) : null
  const accept = body.accept === true
  const label = to ? classLabel(to) : r.kind === "propose" ? classLabel(r) : "your class"

  // A late cancel: accepting frees the spot (it counts like any skip).
  if (r.kind === "skip") {
    if (accept && from) await setRoster(ctx, from, (from.roster ?? []).filter((u) => u !== r.athleteId))
    const updated = await ctx.db.update(REQUESTS, r.$id, { status: accept ? "accepted" : "rejected" })
    if (!updated) return fail(502, "Could not save.")
    const what = from ? classLabel(from) : "your class"
    await pushUser(ctx, r.athleteId,
      accept ? "Cancel accepted" : "Cancel declined",
      accept ? `You're out of ${what}.` : `Your coach kept you in ${what}.`,
      { type: "class_answer", requestId: r.$id })
    if (accept) await dropIfLocked(ctx, r.athleteId, gymNow(new Date(), ctx.tz))
    return ok({ request: updated })
  }

  if (accept) {
    if (r.kind === "propose") {
      const classes = await weekClasses(ctx, r.weekStart)
      const existing = classes.find((c) => c.day === r.day && c.start === r.start)
      if (existing) to = existing
      else {
        const blocks = parseBlocks((await weekRow(ctx, r.weekStart))?.blocks)
        const problem = classProblem(classes, blocks, r.day, r.start)
        if (problem) return fail(409, PROBLEM_TEXT[problem])
        to = await ctx.db.create(CLASSES, { weekStart: r.weekStart, day: r.day, start: r.start, roster: [] })
        if (!to) return fail(502, "Could not save.")
      }
    }
    if (!to) return fail(404, "That class is gone.")
    const roster = to.roster ?? []
    if (!roster.includes(r.athleteId)) {
      if (roster.length >= CAPACITY) return fail(409, "That class is full.")
      await setRoster(ctx, to, [...roster, r.athleteId])
    }
    if (from && from.$id !== to.$id) await setRoster(ctx, from, (from.roster ?? []).filter((u) => u !== r.athleteId))
  }
  const updated = await ctx.db.update(REQUESTS, r.$id, { status: accept ? "accepted" : "rejected", ...(to ? { toClassId: to.$id } : {}) })
  if (!updated) return fail(502, "Could not save.")
  await pushUser(ctx, r.athleteId,
    accept ? "Change accepted" : "Change declined",
    accept ? `You're in ${label}.` : `Your coach declined ${label}.${from ? ` You keep ${classLabel(from)}.` : ""}`,
    { type: "class_answer", requestId: r.$id })
  return ok({ request: updated })
}

// Put athletes in the classes they usually take, where
// there's room, they aren't in any class that week yet, their plan isn't
// paused that day, their package isn't used up or expired and it isn't one
// of `stepsOut` (class ids they left this week). Returns the athletes added.
async function fillFromDefaults(ctx, classes, users, onlyUser, paused, stepsOut) {
  const added = new Set()
  const now = gymNow(new Date(), ctx.tz)
  for (const u of users) {
    if (onlyUser && u.$id !== onlyUser) continue
    const slots = (u.defaultClasses ?? []).map(parseSlot).filter(Boolean)
    if (!slots.length || classes.some((c) => (c.roster ?? []).includes(u.$id))) continue
    if ((await athletePackage(ctx, u.$id, now)).gymOut) continue
    for (const s of slots) {
      const c = classes.find((x) => x.day === s.day && x.start === s.start)
      if (!c || (c.roster ?? []).length >= CAPACITY || stepsOut?.has(c.$id)) continue
      if (pauseOn(paused?.get(u.$id), classDate(c))) continue
      c.roster = [...(c.roster ?? []), u.$id]
      await setRoster(ctx, c, c.roster)
      added.add(u.$id)
    }
  }
  return added
}

// Workouts the coach put on a class (protocol.classId, the app's
// utils/dayPlan.ts) move with it: their day and start follow the class, so
// Home and the missed-workout check (missedWorkouts.js) see the new time.
// Before scripts/day-plan/create-columns.mjs adds classId there are none.
async function moveClassWorkouts(ctx, classId, date, start) {
  let rows = []
  try { rows = await ctx.db.list(PROTOCOLS, [ctx.q.equal("classId", classId)]) } catch { return }
  for (const w of rows) await ctx.db.update(PROTOCOLS, w.$id, { plannedDate: date, plannedClassStart: start })
}

// ── Coach: publish a week (the classes and blocked times drafted on the phone)
// body: { weekStart, classes: [{ id?, day, start }], blocks: [{ day, start, end, all? }] }
async function publish(ctx, userId, body) {
  const weekStart = String(body.weekStart ?? "")
  if (!DAY_RE.test(weekStart) || mondayOfYmd(weekStart) !== weekStart) return fail(400, "Bad week.")
  const now = gymNow(new Date(), ctx.tz)
  // This week can still be published or changed mid-week (the coach missed
  // Sunday, or adds a time), but not once it's over: no new class (or move)
  // into a time already gone, and classes already started stay as they are.
  if (classMs({ weekStart, day: 6, start: 24 }) <= now.ms) return fail(409, "That week is over.")
  let wanted = Array.isArray(body.classes) ? body.classes : []
  const blocks = (Array.isArray(body.blocks) ? body.blocks : [])
    .filter((b) => Number.isInteger(b?.day) && typeof b.start === "number" && typeof b.end === "number")
    .map((b) => ({ day: b.day, start: b.start, end: b.end, ...(b.all ? { all: true } : {}) }))
  // Check the whole week before writing anything.
  const existing = await weekClasses(ctx, weekStart)
  const begun = existing.filter((e) => classMs(e) <= now.ms)
  wanted = [...wanted, ...begun.filter((e) => !wanted.some((c) => c?.id === e.$id)).map((e) => ({ id: e.$id, day: e.day, start: e.start }))]
  const placed = []
  for (const c of wanted) {
    const old = existing.find((e) => e.$id === c?.id)
    const same = old && old.day === Number(c.day) && old.start === Number(c.start)
    const toMs = classMs({ weekStart, day: Number(c?.day), start: Number(c?.start) })
    // A class that already happened can be moved to another time that has
    // gone by too (it was logged at the wrong time). Not into the future.
    if (old && !same && classMs(old) <= now.ms && toMs > now.ms) return fail(409, `${classLabel(old)} has already started.`)
    if (!same && !(old && classMs(old) <= now.ms) && toMs <= now.ms) {
      return fail(409, `${classLabel({ day: c.day, start: c.start })}: that time has already gone by.`)
    }
    const problem = classProblem(placed, blocks, Number(c?.day), Number(c?.start))
    if (problem) return fail(409, `${classLabel({ day: c.day, start: c.start })}: ${PROBLEM_TEXT[problem]}`)
    placed.push({ day: Number(c.day), start: Number(c.start) })
  }

  const week = await weekRow(ctx, weekStart)
  const firstTime = !week?.published
  const changedFor = new Map() // athleteId → what happened to their class
  const kept = []
  for (const c of wanted) {
    const old = existing.find((e) => e.$id === c.id)
    if (old) {
      if (old.day !== c.day || old.start !== c.start) {
        const moved = await ctx.db.update(CLASSES, old.$id, { day: c.day, start: c.start })
        await moveClassWorkouts(ctx, old.$id, addDays(weekStart, c.day), c.start)
        // Fixing the time of a class that already happened: nobody is told.
        if (classMs(old) > now.ms) for (const a of old.roster ?? []) changedFor.set(a, `${classLabel(old)} moved to ${classLabel(c)}.`)
        kept.push(moved ?? { ...old, day: c.day, start: c.start })
      } else kept.push(old)
    } else {
      const made = await ctx.db.create(CLASSES, { weekStart, day: c.day, start: c.start, roster: [] })
      if (!made) return fail(502, "Could not save.")
      kept.push(made)
    }
  }
  const gone = existing.filter((e) => !kept.some((k) => k.$id === e.$id))
  for (const old of gone) {
    await ctx.db.remove(CLASSES, old.$id)
    for (const a of old.roster ?? []) changedFor.set(a, `${classLabel(old)} was cancelled. Pick another class.`)
  }
  // Requests about a cancelled class go too: pending ones can't be answered
  // any more (and would block the athlete's next try), and a skip of a class
  // that didn't happen doesn't cost a session.
  if (gone.length) {
    const goneIds = new Set(gone.map((c) => c.$id))
    for (const r of await ctx.db.list(REQUESTS, [ctx.q.equal("weekStart", weekStart)])) {
      const about = goneIds.has(r.fromClassId) || goneIds.has(r.toClassId)
      if (about && (r.status === "pending" || (r.kind === "skip" && r.status === "accepted"))) {
        await ctx.db.remove(REQUESTS, r.$id)
        if (r.status === "pending" && !changedFor.has(r.athleteId)) {
          const cls = gone.find((c) => c.$id === r.toClassId) ?? gone.find((c) => c.$id === r.fromClassId)
          changedFor.set(r.athleteId, `${classLabel(cls)} was cancelled, so your request was dropped.`)
        }
      }
    }
  }
  const weekData = { published: true, blocks: JSON.stringify(blocks) }
  const saved = week ? await ctx.db.update(WEEKS, weekStart, weekData) : await ctx.db.create(WEEKS, weekData, weekStart)
  if (!saved) return fail(502, "Could not save.")

  const users = await ctx.listUsers()
  if (firstTime) {
    const paused = await pausesByAthlete(ctx)
    // Only classes still ahead (published mid-week, the ones gone by are skipped).
    await fillFromDefaults(ctx, kept.filter((c) => classMs(c) > now.ms), users, undefined, paused)
    // Deactivated athletes, and those paused the whole week, don't need to check it.
    const offAllWeek = (u) => [0, 1, 2, 3, 4, 5, 6].every((d) => pauseOn(paused.get(u.$id), addDays(weekStart, d)))
    const athletes = users.filter((u) => u.role !== "coach" && u.active !== false && !offAllWeek(u))
    await ctx.push(athletes, () => ({
      sound: "default",
      title: weekStart === mondayOfYmd(now.ymd) ? "This week's classes are up" : "Next week's classes are up",
      body: "Check your classes and change any you can't make.",
      data: { type: "class_week", weekStart },
    }))
  } else {
    for (const [a, text] of changedFor) await pushUser(ctx, a, "Your class changed", text, { type: "class_week", weekStart })
  }
  return ok({ classes: kept })
}

// ── Athlete: their usual classes ("day@start"), used for every new week ──────
async function setDefaults(ctx, userId, body) {
  const slots = (Array.isArray(body.slots) ? body.slots : []).map(parseSlot).filter(Boolean)
  // None clears them (the athlete stopped repeating their last one).
  if (slots.length > 3) return fail(400, "Up to 3 classes a week.")
  const days = []
  for (const s of slots) {
    if (!restDayOk(days, s.day)) return fail(409, "Leave a rest day between classes.")
    days.push(s.day)
  }
  const saved = await ctx.db.update(USERS, userId, { defaultClasses: slots.map((s) => slotKey(s.day, s.start)) })
  if (!saved) return fail(502, "Could not save.")
  // Join this week's (and a published next week's) classes still ahead.
  await joinUsualClasses(ctx, saved, await pausesByAthlete(ctx))
  return ok({})
}

// Into their usual classes still ahead this week and in a published next week.
async function joinUsualClasses(ctx, user, paused) {
  const now = gymNow(new Date(), ctx.tz)
  const thisWeek = mondayOfYmd(now.ymd)
  for (const weekStart of [thisWeek, addDays(thisWeek, 7)]) {
    if (!(await weekRow(ctx, weekStart))?.published) continue
    // Not back into a class they skipped or moved out of (a renewal or new
    // usual classes mid-week mustn't undo that).
    const left = new Set((await ctx.db.list(REQUESTS, [ctx.q.equal("athleteId", user.$id), ctx.q.equal("weekStart", weekStart)]))
      .filter((r) => r.fromClassId && ["pending", "accepted"].includes(r.status))
      .map((r) => r.fromClassId))
    const ahead = (await weekClasses(ctx, weekStart)).filter((c) => classMs(c) > now.ms)
    await fillFromDefaults(ctx, ahead, [user], user.$id, paused, left)
  }
}

// ── Coach: pause an athlete's plan (holidays, an injury) ────────────────────
// body: { planId, pauses: [{ start, end, reason? }] } — the plan's whole list,
// so adding, removing and ending one early are the same call. The plan's end
// date and the package's use-by date move by the paused days; the athlete
// leaves their classes on paused days still ahead (and goes back into their
// usual ones for days no longer paused). Pending homework due during or
// after a new pause gets its deadline moved by the pause's length, and a day
// picked inside the pause is cleared. Taking a pause off doesn't pull
// homework deadlines back (the extra days stay).
async function setPauses(ctx, userId, body) {
  const plan = await ctx.db.get(PLANS, String(body.planId ?? ""))
  if (!plan || plan.status !== "active") return fail(404, "No such plan.")
  const pauses = parsePauses(body.pauses)
  if (!Array.isArray(body.pauses) || pauses.length !== body.pauses.length) return fail(400, "Bad pause.")
  const problem = pausesProblem(pauses, plan.windowStart)
  if (problem) return fail(409, problem)
  const before = parsePauses(plan.pauses)
  const windowEnd = planEndWith(plan.windowStart, pauses)
  const saved = await ctx.db.update(PLANS, plan.$id, { pauses: JSON.stringify(pauses), windowEnd })
  if (!saved) return fail(502, 'Could not save. Add the optional string column "pauses" to training_plans.')
  const athleteId = plan.athleteId
  const now = gymNow(new Date(), ctx.tz)

  const shift = pausedDayCount(pauses) - pausedDayCount(before)
  if (shift) {
    const pkg = (await ctx.db.list(PACKAGES, [ctx.q.equal("athleteId", athleteId)]))
      .filter((p) => p.useBy >= now.ymd)
      .sort((a, b) => (a.startsOn < b.startsOn ? 1 : -1))[0]
    if (pkg) await ctx.db.update(PACKAGES, pkg.$id, { useBy: addDays(pkg.useBy, shift) })
  }

  const thisWeek = mondayOfYmd(now.ymd)
  let removed = 0
  for (const c of await ctx.db.list(CLASSES, [ctx.q.contains("roster", athleteId), ctx.q.gte("weekStart", thisWeek)])) {
    if (classMs(c) <= now.ms || !pauseOn(pauses, classDate(c))) continue
    await setRoster(ctx, c, (c.roster ?? []).filter((u) => u !== athleteId))
    removed++
  }
  // Pending moves and extras into a paused day are dropped.
  const classes = new Map((await ctx.db.list(CLASSES, [ctx.q.gte("weekStart", thisWeek)])).map((c) => [c.$id, c]))
  for (const r of await ctx.db.list(REQUESTS, [ctx.q.equal("athleteId", athleteId), ctx.q.gte("weekStart", thisWeek)])) {
    if (r.status !== "pending") continue
    const to = classes.get(r.toClassId)
    const date = to ? classDate(to) : r.kind === "propose" ? addDays(r.weekStart, r.day) : null
    if (date && pauseOn(pauses, date)) await ctx.db.remove(REQUESTS, r.$id)
  }
  const athlete = await ctx.getUserRow(athleteId)
  if (athlete) await joinUsualClasses(ctx, athlete, new Map([[athleteId, pauses]]))

  const same = (a, b) => a.start === b.start && a.end === b.end
  const added = pauses.filter((p) => !before.some((b) => same(b, p)))

  let homeworkMoved = 0
  if (added.length) {
    const homework = await ctx.db.list(PROTOCOLS, [ctx.q.equal("athleteId", athleteId), ctx.q.equal("planPart", "homework")])
    for (const hw of homework) {
      if (!DAY_RE.test(hw.dueBy ?? "") || hw.dueBy < now.ymd) continue
      let dueBy = hw.dueBy
      let scheduledFor = hw.scheduledFor ?? null
      for (const p of added) {
        if (dueBy < p.start) continue
        dueBy = addDays(dueBy, pauseLength(p))
        if (scheduledFor && pauseOn([p], gymNow(new Date(scheduledFor), ctx.tz).ymd)) scheduledFor = null
      }
      if (dueBy === hw.dueBy) continue
      await ctx.db.update(PROTOCOLS, hw.$id, { dueBy, scheduledFor })
      homeworkMoved++
    }
  }

  const data = { type: "plan_pause", planId: plan.$id }
  for (const p of added) {
    await pushUser(ctx, athleteId, "Training paused",
      `Your coach paused your plan from ${dayLabel(p.start)} to ${dayLabel(p.end)}${p.reason ? ` (${p.reason})` : ""}. No classes on those days${homeworkMoved ? ", and your homework is due later" : ""}.`, data)
  }
  if (!added.length && before.some((b) => !pauses.some((p) => same(b, p)))) {
    await pushUser(ctx, athleteId, "Pause changed", `Your plan now ends ${dayLabel(windowEnd)}.`, data)
  }
  return ok({ plan: saved, removedFromClasses: removed, homeworkMoved })
}

// ── Coach: a new package for an athlete ──────────────────────────────────────
async function addPackage(ctx, userId, body) {
  const total = Number(body.total)
  if (typeof body.athleteId !== "string" || !Number.isInteger(total) || total < 0 || total > 100
    || !DAY_RE.test(body.startsOn ?? "") || !DAY_RE.test(body.useBy ?? "") || body.useBy < body.startsOn) {
    return fail(400, "Bad package.")
  }
  // Virtual sessions on their own (a split package), or none: virtual
  // classes then come out of `total`.
  const virtual = body.virtual == null ? null : Number(body.virtual)
  if (virtual != null && (!Number.isInteger(virtual) || virtual < 0 || virtual > 100)) return fail(400, "Bad package.")
  const row = await ctx.db.create(PACKAGES, { athleteId: body.athleteId, total, startsOn: body.startsOn, useBy: body.useBy, ...(virtual != null ? { virtual } : {}) })
  if (!row) return fail(502, "Could not save.")
  // 0 sessions ends their classes: out of the ones still ahead, pending
  // requests dropped, and the app locks (packageLocked) until a new package.
  // Only virtual ones: out of the gym classes ahead, the app stays open.
  if (total === 0 && virtual) {
    await dropFromClassesAhead(ctx, body.athleteId, gymNow(new Date(), ctx.tz))
    await pushUser(ctx, body.athleteId, "Package ready", `${virtual} virtual sessions, use them by ${body.useBy}.`, { type: "class_package" })
    return ok({ package: row })
  }
  if (total === 0) {
    await dropFromClassesAhead(ctx, body.athleteId, gymNow(new Date(), ctx.tz))
    return ok({ package: row })
  }
  // A renewal unlocks the athlete: back into their usual classes still ahead.
  const athlete = await ctx.getUserRow(body.athleteId)
  if (athlete) await joinUsualClasses(ctx, athlete, await pausesByAthlete(ctx))
  await pushUser(ctx, body.athleteId, "Package ready", `${virtual ? `${total} gym + ${virtual} virtual` : total} sessions, use them by ${body.useBy}.`, { type: "class_package" })
  return ok({ package: row })
}

// After a skip: past the free ones (MAX_CARRY) a skip costs a session, so it
// can use the package up. Out of the classes ahead right away, rather than
// at the cron's once-a-day check.
async function dropIfLocked(ctx, athleteId, now) {
  if ((await athletePackage(ctx, athleteId, now)).gymOut) await dropFromClassesAhead(ctx, athleteId, now)
}

// Out of every class still ahead, pending requests dropped (a locked athlete
// holds no spots). Returns how many classes they left.
async function dropFromClassesAhead(ctx, athleteId, now) {
  const thisWeek = mondayOfYmd(now.ymd)
  let n = 0
  for (const c of await ctx.db.list(CLASSES, [ctx.q.contains("roster", athleteId), ctx.q.gte("weekStart", thisWeek)])) {
    if (classMs(c) <= now.ms) continue
    await setRoster(ctx, c, (c.roster ?? []).filter((u) => u !== athleteId))
    n++
  }
  for (const r of await ctx.db.list(REQUESTS, [ctx.q.equal("athleteId", athleteId), ctx.q.gte("weekStart", thisWeek)])) {
    if (r.status === "pending") await ctx.db.remove(REQUESTS, r.$id)
  }
  return n
}

// The athlete's package right now: sessions left (null without a package)
// and whether they're locked out. Classes count from when the package was
// added (a renewal right after a class doesn't pay for it twice).
// A split package (`virtual` set: Pablo's 4 gym + 4 virtual) counts each
// kind on its own: `left` is gym classes, `virtualLeft` virtual ones. Without
// it, virtual classes come out of the same `total`.
// `gymOut`: no gym class left (or expired), so out of the classes ahead.
// `locked`: nothing left at all (or expired), so the app locks.
async function athletePackage(ctx, athleteId, now) {
  const pkg = currentPackage(await ctx.db.list(PACKAGES, [ctx.q.equal("athleteId", athleteId)]), now.ymd)
  if (!pkg) return { left: null, virtualLeft: null, locked: false, gymOut: false }
  const from = mondayOfYmd(pkg.startsOn)
  const since = pkg.$createdAt ? gymNow(new Date(pkg.$createdAt), ctx.tz).ms : 0
  const classes = await ctx.db.list(CLASSES, [ctx.q.contains("roster", athleteId), ctx.q.gte("weekStart", from)])
  const done = classes.filter((c) => {
    const end = classMs(c, CLASS_HOURS)
    return addDays(c.weekStart, c.day) >= pkg.startsOn && end > since && end <= now.ms
  }).length
  const skips = (await ctx.db.list(REQUESTS, [ctx.q.equal("athleteId", athleteId), ctx.q.gte("weekStart", from)]))
    .filter((r) => r.kind === "skip" && r.status === "accepted" && (!pkg.$createdAt || (r.$createdAt ?? "") >= pkg.$createdAt)).length
  // Virtual classes on the package's days, up to today.
  const virtual = (await ctx.db.list(VIRTUAL, [ctx.q.equal("athleteId", athleteId), ctx.q.gte("date", pkg.startsOn)]))
    .filter((v) => v.date <= now.ymd).length
  const split = Number.isInteger(pkg.virtual)
  const left = sessionsLeft(pkg.total, done + (split ? 0 : virtual), skips)
  const virtualLeft = split ? Math.max(0, pkg.virtual - virtual) : null
  const gymOut = packageLocked(pkg, left, now.ymd)
  return { left, virtualLeft, split, gymOut, locked: gymOut && !(virtualLeft > 0 && pkg.useBy >= now.ymd) }
}

export async function handleClassAction(action, userId, body, ctx) {
  const caller = await ctx.getUserRow(userId)
  if (!caller) return fail(403, "Unknown user.")
  const coach = caller.role === "coach"
  switch (action) {
    case "classRequest": return request(ctx, userId, body)
    case "classCancel": return cancel(ctx, userId, body)
    case "classDefaults": return setDefaults(ctx, userId, body)
    case "classJoin": return coach ? fail(403, "Athletes only.") : join(ctx, userId, body)
    case "classRoster": return coach ? roster(ctx, userId, body) : fail(403, "Coaches only.")
    case "classSeries": return coach ? setSeries(ctx, userId, body) : fail(403, "Coaches only.")
    case "classAnswer": return coach ? answer(ctx, userId, body) : fail(403, "Coaches only.")
    case "classPublish": return coach ? publish(ctx, userId, body) : fail(403, "Coaches only.")
    case "classPackage": return coach ? addPackage(ctx, userId, body) : fail(403, "Coaches only.")
    case "classPause": return coach ? setPauses(ctx, userId, body) : fail(403, "Coaches only.")
    case "classPast": return coach ? pastClass(ctx, userId, body) : fail(403, "Coaches only.")
    case "classVirtual": return coach ? virtualClass(ctx, userId, body) : fail(403, "Coaches only.")
    default: return null
  }
}

// ── Every hour (the function's schedule) ─────────────────────────────────────
// Requests nobody answered before the class are declined; the night before,
// athletes hear about tomorrow's class; on Saturday morning the coach is
// reminded to publish next week (and on Monday morning if this week still
// isn't); the night a pause ends, the athlete hears
// their plan restarts; after a class, athletes with 2 or 0
// sessions left (and the coach) hear about it; athletes whose package is
// used up or expired leave the classes still ahead.
// The hourly run. Nothing guarantees it lands on the hour (GitHub's schedule
// skipped 4–8 h at a time; Appwrite intervals don't start at :00), and two
// runs can overlap. So each reminder has a window it can still go out in,
// not a single hour, and `ctx.claim(key)` makes sure it goes out once:
// it's true only for the first run that asks for that key.
//   expired requests       any time after the class starts
//   "class tomorrow"       20:00–23:59 the night before
//   plan restarts tomorrow 20:00–23:59 the night the pause ends
//   plan next week         Saturday from 10:00
//   this week unpublished  Monday from 8:00
//   package low / used up  up to 24 h after the class ends
export const LATE_PACKAGE_HOURS = 24

// Database reads are what the free plan runs out of (each row returned is
// one read), so a run only reads what its reminders need: the pending
// requests, the classes of the day before and today (to spot the ones that
// just ended), and the rest only when it's due — tomorrow's classes from
// 20:00, next week's row on Saturday, the full two weeks once a day for the
// package lock-out. Each ended class is checked once (its own claim), not on
// every run for a day.
export async function runClassCron(baseCtx, date = new Date()) {
  // Within one run the same list (an athlete's package, classes and skips)
  // is read once, however many steps ask for it.
  const lists = new Map()
  const ctx = { ...baseCtx, db: { ...baseCtx.db, list: (table, queries) => {
    const key = `${table}|${JSON.stringify(queries)}`
    if (!lists.has(key)) lists.set(key, baseCtx.db.list(table, queries))
    return lists.get(key)
  } } }
  const now = gymNow(date, ctx.tz)
  const thisWeek = mondayOfYmd(now.ymd)
  const nextWeek = addDays(thisWeek, 7)
  const report = { expired: 0, tomorrow: 0, low: 0, reminded: false, resumed: 0, dropped: 0, daily: false, retry: false }
  const claim = (key) => ctx.claim(key)
  // This week's and next week's classes, read only when a step needs them.
  let twoWeeks = null
  const allClasses = async () => (twoWeeks ??= [...(await weekClasses(ctx, thisWeek)), ...(await weekClasses(ctx, nextWeek))])

  const pending = [
    ...(await ctx.db.list(REQUESTS, [ctx.q.equal("weekStart", thisWeek), ctx.q.equal("status", "pending")])),
    ...(await ctx.db.list(REQUESTS, [ctx.q.equal("weekStart", nextWeek), ctx.q.equal("status", "pending")])),
  ]
  if (pending.length) {
    const byId = new Map((await allClasses()).map((c) => [c.$id, c]))
    for (const r of pending) {
      const from = byId.get(r.fromClassId)
      const to = byId.get(r.toClassId) ?? (r.kind === "propose" ? { weekStart: r.weekStart, day: r.day, start: r.start } : null)
      const starts = [from, to].filter(Boolean).map((c) => classMs(c))
      if (!starts.length || Math.min(...starts) > now.ms) continue
      if (!(await claim(`expired:${r.$id}`))) continue
      await ctx.db.update(REQUESTS, r.$id, { status: "expired" })
      report.expired++
      await pushUser(ctx, r.athleteId, "No answer from your coach",
        r.kind === "skip" && from ? `You're still in ${classLabel(from)}.` : from ? `${classLabel(from)} stays as it was.` : "Your extra class wasn't confirmed.", { type: "class_answer", requestId: r.$id })
    }
  }

  // From 20:00 the night before (until midnight).
  if (now.hour >= 20) {
    const tomorrow = addDays(now.ymd, 1)
    for (const c of await dayClasses(ctx, tomorrow)) {
      if (!(await claim(`tomorrow:${c.$id}`))) continue
      const users = (await Promise.all((c.roster ?? []).map((id) => ctx.getUserRow(id)))).filter(Boolean)
      report.tomorrow += await ctx.push(users, () => ({
        sound: "default",
        title: `Class tomorrow at ${classLabel(c).split(" ")[1]}`,
        body: "Get there a little early. Can't make it? Tell your coach now so someone else can take your spot.",
        data: { type: "class_tomorrow", classId: c.$id },
      }))
    }
    for (const [athleteId, pauses] of await pausesByAthlete(ctx)) {
      if (!pauses.some((p) => p.end === now.ymd)) continue
      if (!(await claim(`resumed:${athleteId}:${now.ymd}`))) continue
      report.resumed++
      await pushUser(ctx, athleteId, "Your plan restarts tomorrow", "Welcome back! Your next workout is waiting in Plan.", { type: "plan_pause" })
    }
  }

  // Saturday from 10:00, next week still unpublished.
  if (now.weekday === 5 && now.hour >= 10 && !(await weekRow(ctx, nextWeek))?.published && (await claim(`planNext:${nextWeek}`))) {
    await pushCoaches(ctx, null, "Plan next week", "Publish next week's classes so athletes can check theirs.", { type: "class_plan" })
    report.reminded = true
  }
  // Monday from 8:00, this week still unpublished: it can still be published.
  if (now.weekday === 0 && now.hour >= 8 && !(await weekRow(ctx, thisWeek))?.published && (await claim(`unpublished:${thisWeek}`))) {
    await pushCoaches(ctx, null, "This week isn't published", "Your athletes can't see their classes yet. You can still publish this week.", { type: "class_plan" })
    report.reminded = true
  }

  // Classes that ended since the last run (up to a day late), each checked
  // once. Sessions left are counted as of the class's end, so a late run
  // says what an on-time one would have.
  const ended = [...(await dayClasses(ctx, addDays(now.ymd, -1))), ...(await dayClasses(ctx, now.ymd))]
    .filter((c) => {
      const end = classMs(c, CLASS_HOURS)
      return end <= now.ms && end > now.ms - LATE_PACKAGE_HOURS * 3600000
    })
  const justUsed = new Set()
  const claimedEnded = []
  for (const c of ended) {
    if (!(c.roster ?? []).length || !(await claim(`ended:${c.$id}`))) continue
    claimedEnded.push(`ended:${c.$id}`)
    const end = classMs(c, CLASS_HOURS)
    for (const a of c.roster) {
      justUsed.add(a)
      const { left, split } = await athletePackage(ctx, a, { ymd: classDate(c), ms: end })
      if (left !== LOW_SESSIONS && left !== 0) continue
      const kind = split ? "gym session" : "session"
      if (!(await claim(`package:${c.$id}:${a}`))) continue
      report.low++
      const u = await ctx.getUserRow(a)
      await pushUser(ctx, a, left ? `${left} ${kind}s left` : `No ${kind}s left`,
        left ? "Talk to your coach to renew your package." : "Your package is used up, so you're out of your next classes. Your coach can renew it.", { type: "class_package" })
      await pushCoaches(ctx, a, left ? "Package running low" : "Package used up",
        `${name(u)} has ${left} ${kind}${left === 1 ? "" : "s"} left.`, { type: "class_package", athleteId: a })
    }
  }
  // Package used up or past its use-by date: out of the classes still ahead
  // (the coach renews before it runs out; a renewal puts them back). A
  // package only runs out when a class ends or a day passes, so: the
  // athletes of a class that just ended, and everyone booked once a day.
  const daily = await claim(`locks:${now.ymd}`)
  const booked = daily
    ? new Set((await allClasses()).filter((c) => classMs(c) > now.ms).flatMap((c) => c.roster ?? []))
    : justUsed
  for (const a of booked) {
    if (!(await athletePackage(ctx, a, now)).gymOut) continue
    if (await dropFromClassesAhead(ctx, a, now)) report.dropped++
  }
  // A list Appwrite didn't answer reads as no rows (no package, no classes),
  // so what this run checked once may be wrong: the next run checks it again
  // (as every run used to). The package:… marks keep a push from going twice.
  if (ctx.readFailed?.()) {
    for (const key of [...claimedEnded, ...(daily ? [`locks:${now.ymd}`] : [])]) await ctx.unclaim?.(key)
    report.retry = true
  }
  report.daily = daily
  return report
}

// Classes on one day ("YYYY-MM-DD"): a handful of rows, not two weeks.
async function dayClasses(ctx, ymd) {
  const weekStart = mondayOfYmd(ymd)
  const [y, m, d] = ymd.split("-").map(Number)
  const day = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
  return ctx.db.list(CLASSES, [ctx.q.equal("weekStart", weekStart), ctx.q.equal("day", day)])
}

export { MAX_CARRY }
