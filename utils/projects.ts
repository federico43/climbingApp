// The athlete's projects (Federico's design, 2026-12-08): each one with its
// name, hold colour, wall angle, sessions, how the last session ended
// ("Next time, start with move 4."), the keys noticed and how often, the
// body-awareness answers, how often micro-adjusting was the plan, and clips.
// Kept as JSON on the athlete's `users` row (TEXT column `project`,
// scripts/project-guide/create-column.mjs) and on the phone
// (services/projects.ts). Pure: the Node tests read it too.

import { BoulderLevelOptions } from "@/utils/boulderColours"
import {
  ADJUSTS_BEFORE_BETA, isCoachEvent, keysText, nextTimeSentence, replay, summarize,
  type CoachEvent, type Entry, type KeyId, type LastTime, type PlanId, type ProjectStart, type Sentence,
} from "@/utils/projectCoach"
import type { Voice } from "@/utils/homeStatus"

export const PROJECTS_V = 2
export const MAX_PROJECTS = 10
export const MAX_SESSIONS = 15
export const MAX_NAME = 30
// Body-awareness answers and keys kept for the Home messages ("lately").
export const RECENT = 12

export type Wall = "slab" | "vertical" | "overhang"
export const WALLS: { id: Wall; label: string }[] = [
  { id: "slab", label: "Slab" },
  { id: "vertical", label: "Vertical" },
  { id: "overhang", label: "Overhang" },
]

// The gym's hold colours: the one toned set (utils/boulderColours.ts), or
// the athlete's own gym's (read each time: the scale can change after login).
export const colours = (): { id: string; label: string; hex: string }[] =>
  BoulderLevelOptions.map((o) => ({ id: o.value, label: o.label, hex: o.color }))

export const colourHex = (id: string) => colours().find((c) => c.id === id)?.hex ?? "#625B6C"
export const colourName = (id: string) => colours().find((c) => c.id === id)?.label ?? (id || "—")
export const wallName = (id: string) => WALLS.find((w) => w.id === id)?.label ?? (id || "—")
export const isWall = (x: unknown): x is Wall => WALLS.some((w) => w.id === x)

// [local day number (days since 1970-01-01), colour that day, wall that day]
// — a tuple, so 15 sessions on 10 projects fit the row.
export type ProjectSession = [number, string, Wall]

export interface Project {
  id: string
  name: string
  colour: string
  wall: Wall
  created: number
  sessions: ProjectSession[]          // oldest first, the last MAX_SESSIONS
  count: number                       // all sessions, also the ones dropped from `sessions`
  last: LastTime | null               // how the last session ended
  keys: Partial<Record<KeyId, number>>
  aware: { yes: number; no: number }
  adjust: number                      // "Keep micro-adjusting" picks since the last "Try another beta"
  topped: number | null               // when it was first topped
  clips: number
}

export interface ProjectList {
  v: typeof PROJECTS_V
  projects: Project[]                 // most recent first
  recentAware: boolean[]              // last RECENT awareness answers, oldest first
  recentKeys: KeyId[]                 // last RECENT keys noticed, oldest first
  updatedAt: number
}

export const EMPTY_LIST: ProjectList = { v: PROJECTS_V, projects: [], recentAware: [], recentKeys: [], updatedAt: 0 }

const KEY_IDS: KeyId[] = ["foot", "hip", "body", "contact", "timing", "focus", "breathing"]
const PLAN_IDS: PlanId[] = ["focus", "fewTries", "linkAll", "beta", "adjust", "nextMove", "fromStart", "linkIn", "fromBefore"]
const isKey = (x: unknown): x is KeyId => KEY_IDS.includes(x as KeyId)
const num = (x: unknown, d = 0) => (typeof x === "number" && Number.isFinite(x) ? x : d)
const str = (x: unknown, max = 60) => (typeof x === "string" ? x.slice(0, max) : "")

export function dayNumber(ms: number): number {
  const d = new Date(ms)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000)
}

function parseLast(x: any): LastTime | null {
  if (!x || typeof x !== "object") return null
  const kinds: LastTime["kind"][] = ["move", "went", "linking", "plan", "topped", "none"]
  if (!kinds.includes(x.kind)) return null
  const out: LastTime = { kind: x.kind, keys: Array.isArray(x.keys) ? x.keys.filter(isKey) : [] }
  if (typeof x.n === "number" && x.n > 0) out.n = Math.round(x.n)
  if (PLAN_IDS.includes(x.plan)) out.plan = x.plan
  return out
}

function parseProject(x: any): Project | null {
  if (!x || typeof x !== "object" || typeof x.id !== "string" || !x.id) return null
  const keys: Partial<Record<KeyId, number>> = {}
  if (x.keys && typeof x.keys === "object") for (const k of KEY_IDS) if (num(x.keys[k]) > 0) keys[k] = num(x.keys[k])
  const sessions: ProjectSession[] = Array.isArray(x.sessions)
    ? x.sessions.filter((s: any) => Array.isArray(s) && typeof s[0] === "number").map((s: any) => [s[0], str(s[1], 12), isWall(s[2]) ? s[2] : "vertical"])
    : []
  return {
    id: x.id.slice(0, 40),
    name: str(x.name, MAX_NAME),
    colour: str(x.colour, 12),
    wall: isWall(x.wall) ? x.wall : "vertical",
    created: num(x.created),
    sessions: sessions.slice(-MAX_SESSIONS),
    count: Math.max(num(x.count), sessions.length),
    last: parseLast(x.last),
    keys,
    aware: { yes: num(x.aware?.yes), no: num(x.aware?.no) },
    adjust: num(x.adjust),
    topped: typeof x.topped === "number" ? x.topped : null,
    clips: num(x.clips),
  }
}

export function parseProjectList(raw: unknown): ProjectList {
  try {
    const x: any = typeof raw === "string" ? JSON.parse(raw) : raw
    if (!x || typeof x !== "object" || x.v !== PROJECTS_V) return EMPTY_LIST
    return {
      v: PROJECTS_V,
      projects: (Array.isArray(x.projects) ? x.projects : []).map(parseProject).filter(Boolean).slice(0, MAX_PROJECTS) as Project[],
      recentAware: (Array.isArray(x.recentAware) ? x.recentAware : []).filter((b: unknown) => typeof b === "boolean").slice(-RECENT),
      recentKeys: (Array.isArray(x.recentKeys) ? x.recentKeys : []).filter(isKey).slice(-RECENT),
      updatedAt: num(x.updatedAt),
    }
  } catch {
    return EMPTY_LIST
  }
}

export function serializeProjectList(l: ProjectList): string {
  return JSON.stringify(l)
}

export function newerList(a: ProjectList, b: ProjectList): ProjectList {
  return b.updatedAt > a.updatedAt ? b : a
}

export const findProject = (l: ProjectList, id: string) => l.projects.find((p) => p.id === id) ?? null

// The day it was last worked on (or created).
const lastDay = (p: Project) => p.sessions[p.sessions.length - 1]?.[0] ?? dayNumber(p.created)

// What the session ended on, the keys it noticed, its awareness answers…
// added to the project (created when it's new), which moves to the front.
export function listAfterSession(l: ProjectList, start: ProjectStart, log: Entry[], clips: number, now: number): ProjectList {
  if (!log.length && !clips) return l
  const sum = summarize(log)
  const found = findProject(l, start.pid)
  const base: Project = found ?? {
    id: start.pid, name: start.name.slice(0, MAX_NAME), colour: start.colour, wall: isWall(start.wall) ? start.wall : "vertical",
    created: now, sessions: [], count: 0, last: null, keys: {}, aware: { yes: 0, no: 0 }, adjust: 0, topped: null, clips: 0,
  }
  const keys = { ...base.keys }
  const sessionKeyPicks: KeyId[] = []
  const aware: boolean[] = []
  let adjust = base.adjust
  for (const e of log) {
    if (e.k === "keys") for (const k of e.keys) { keys[k] = (keys[k] ?? 0) + 1; sessionKeyPicks.push(k) }
    if (e.k === "aware") aware.push(e.yes)
    if (e.k === "plan" && e.plan === "adjust") adjust++
    if (e.k === "plan" && e.plan === "beta") adjust = 0
  }
  const wall: Wall = isWall(start.wall) ? start.wall : base.wall
  const today = dayNumber(now)
  // A second Project block the same day is the same session.
  const sameDay = base.sessions[base.sessions.length - 1]?.[0] === today
  const sessions: ProjectSession[] = sameDay ? base.sessions : [...base.sessions, [today, start.colour, wall] as ProjectSession].slice(-MAX_SESSIONS)
  const p: Project = {
    ...base,
    name: start.name.slice(0, MAX_NAME) || base.name,
    colour: start.colour || base.colour,
    wall,
    sessions,
    count: sameDay ? base.count : base.count + 1,
    last: { ...sum.next, keys: sum.keyIds },
    keys,
    aware: { yes: base.aware.yes + aware.filter(Boolean).length, no: base.aware.no + aware.filter((x) => !x).length },
    adjust,
    topped: base.topped ?? (sum.next.kind === "topped" || log.some((e) => e.k === "topped") ? now : null),
    clips: base.clips + clips,
  }
  const rest = l.projects.filter((x) => x.id !== p.id)
  return {
    v: PROJECTS_V,
    projects: [p, ...rest].slice(0, MAX_PROJECTS),
    recentAware: [...l.recentAware, ...aware].slice(-RECENT),
    recentKeys: [...l.recentKeys, ...sessionKeyPicks].slice(-RECENT),
    updatedAt: Math.max(now, l.updatedAt + 1),
  }
}

// ─── A workout's Project blocks ───────────────────────────────────────────────

// One Project block of a workout: the project it worked on and how it went.
export interface CoachRun { index: number; start: ProjectStart; log: Entry[]; clips: number; at: number }

type AttemptLike = { blockIndex: number; pe?: unknown; videoId?: string; timestamp?: number }

export function coachRun(attempts: AttemptLike[], index: number): CoachRun | null {
  const own = attempts.filter((a) => a.blockIndex === index && isCoachEvent(a.pe))
  const s = replay(own.map((a) => a.pe as CoachEvent))
  if (!s.started || !s.start) return null
  return { index, start: s.start, log: s.log, clips: own.filter((a) => a.videoId).length, at: own[own.length - 1]?.timestamp ?? 0 }
}

// The list once these blocks are saved: what the end of the workout writes,
// and what a later Project block of the same workout already sees.
export function listAfterRuns(l: ProjectList, runs: CoachRun[], fallbackNow: number): ProjectList {
  return runs.reduce((acc, r) => listAfterSession(acc, r.start, r.log, r.clips, r.at || fallbackNow), l)
}

export interface ProjectPick { pid: string | null; name: string; colour: string; wall: Wall }

// Start / Continue project: a project from the list carries on (session N,
// last time's recap), a new name starts session 1 (`newId` names it).
export function projectStart(l: ProjectList, pick: ProjectPick, now: number, newId: string): ProjectStart {
  const found = (pick.pid ? findProject(l, pick.pid) : null) ?? exactName(l, pick.name)
  const name = pick.name.trim().slice(0, MAX_NAME)
  if (!found) return { pid: newId, name, colour: pick.colour, wall: pick.wall, session: 1, last: null }
  // Again today (another block or workout): the same session.
  const sameDay = found.sessions[found.sessions.length - 1]?.[0] === dayNumber(now)
  return {
    pid: found.id, name: name || found.name, colour: pick.colour, wall: pick.wall,
    session: Math.max(1, sameDay ? found.count : found.count + 1),
    last: found.last,
  }
}

// The keys to show for a project: the last session's, else the ones noticed
// most (two at most).
export function projectKeys(p: Project): KeyId[] {
  if (p.last?.keys.length) return p.last.keys
  return (Object.entries(p.keys) as [KeyId, number][])
    .sort((a, b) => b[1] - a[1] || KEY_IDS.indexOf(a[0]) - KEY_IDS.indexOf(b[0]))
    .slice(0, 2)
    .map(([k]) => k)
}

// ─── Home ─────────────────────────────────────────────────────────────────────

export interface ProjectCard {
  id: string
  name: string
  colour: string
  hex: string
  wall: Wall
  chip: string            // "Black · Overhang"
  next: Sentence          // "Next time, start with move 4."
  keys: string | null     // "hip position and body tension"
}

// "Your projects": the ones not topped yet, last worked on first.
export function homeProjects(l: ProjectList): ProjectCard[] {
  return l.projects
    .filter((p) => p.topped == null)
    .sort((a, b) => lastDay(b) - lastDay(a))
    .map((p) => {
      const keys = projectKeys(p)
      return {
        id: p.id, name: p.name, colour: p.colour, hex: colourHex(p.colour), wall: p.wall,
        chip: `${colourName(p.colour)} · ${wallName(p.wall)}`,
        next: p.last ? nextTimeSentence(p.last) : { pre: "Next time, ", hi: "film your first go", post: "." },
        keys: keys.length ? keysText(keys) : null,
      }
    })
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
export function dayLabel(d: number): string {
  const x = new Date(d * 86400000)
  return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]}`
}

export interface ProjectRow {
  id: string
  name: string
  hex: string
  wall: Wall
  meta: string            // "Overhang · 5 sessions · 29 Nov"
  topped: boolean
}

// The "Your projects" sheet: every project, last worked on first, filtered
// by what's typed.
export function projectRows(l: ProjectList, query: string): ProjectRow[] {
  const q = query.trim().toLowerCase()
  return [...l.projects]
    .sort((a, b) => lastDay(b) - lastDay(a))
    .filter((p) => !q || p.name.toLowerCase().includes(q))
    .map((p) => ({
      id: p.id, name: p.name, hex: colourHex(p.colour), wall: p.wall, topped: p.topped != null,
      meta: [
        wallName(p.wall),
        `${p.count} ${p.count === 1 ? "session" : "sessions"}`,
        p.sessions.length ? dayLabel(lastDay(p)) : null,
        p.topped != null ? "Topped" : null,
      ].filter(Boolean).join(" · "),
    }))
}

// ─── Settings › Projects (restyle canvas, boards "Projects" and "Project") ────

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
// "Mon 7 Dec"
export function weekdayLabel(d: number): string {
  const x = new Date(d * 86400000)
  return `${WEEKDAYS[x.getUTCDay()]} ${dayLabel(d)}`
}

// The list: not topped yet (last worked on first), then topped.
export function projectGroups(l: ProjectList): { open: ProjectRow[]; topped: ProjectRow[] } {
  const rows = projectRows(l, "").map((r) => ({ ...r, meta: r.meta.replace(/ · Topped$/, "") }))
  return { open: rows.filter((r) => !r.topped), topped: rows.filter((r) => r.topped) }
}

export interface ProjectDetail {
  id: string
  name: string
  hex: string
  chip: string            // "Black · Overhang · 5 sessions"
  holds: string           // "Black holds · Overhang"
  since: string           // "5 sessions · since 24 Nov"
  next: Sentence
  keys: string | null
  clips: number
  topped: boolean
  days: { key: string; day: string; label: string }[]   // newest first: "Mon 7 Dec" · "Session 5"
}

// One project: how the last session ended, its keys and its days.
export function projectDetail(p: Project): ProjectDetail {
  const keys = projectKeys(p)
  const n = `${p.count} ${p.count === 1 ? "session" : "sessions"}`
  const days = [...p.sessions].reverse().map(([d], i) => {
    const number = p.count - i
    return { key: `${d}-${i}`, day: weekdayLabel(d), label: number === 1 ? "Session 1 · new" : `Session ${number}` }
  })
  return {
    id: p.id,
    name: p.name,
    hex: colourHex(p.colour),
    chip: `${colourName(p.colour)} · ${wallName(p.wall)} · ${n}`,
    holds: `${colourName(p.colour)} holds · ${wallName(p.wall)}`,
    since: `${n} · since ${dayLabel(dayNumber(p.created))}`,
    next: p.topped != null
      ? { pre: "", hi: `Topped on ${dayLabel(dayNumber(p.topped))}`, post: "." }
      : p.last ? nextTimeSentence(p.last) : { pre: "Next time, ", hi: "film your first go", post: "." },
    keys: keys.length ? keysText(keys) : null,
    clips: p.clips,
    topped: p.topped != null,
    days,
  }
}

export const exactName = (l: ProjectList, name: string) =>
  l.projects.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase()) ?? null

// ─── Home messages ────────────────────────────────────────────────────────────

export interface ProjectMessage { key: string; text: string }  // *highlighted*

export const AWARE_WINDOW = 6
export const AWARE_MIN = 4
// Same count as the in-block suggestion (ADJUSTS_BEFORE_BETA, Federico 2026-12-08).
export const ADJUST_NUDGE = ADJUSTS_BEFORE_BETA
export const KEY_MIN = 2
export const TOPPED_DAYS = 14

// For the rotating card on Home (utils/homeStatus.ts), and about the athlete
// on the coach's Stats tab (voice "coach": "They…", "Their…").
export function projectMessages(l: ProjectList, now: number, voice: Voice = "athlete"): ProjectMessage[] {
  const coach = voice === "coach"
  const out: ProjectMessage[] = []
  const aware = l.recentAware.slice(-AWARE_WINDOW)
  if (aware.length >= AWARE_MIN && aware.filter((x) => !x).length * 2 >= aware.length) {
    out.push({
      key: "pg-aware",
      text: coach
        ? "They often climb without noticing their body. *Remind them to step back more often.*"
        : "You often climb without noticing your body. *Step back more often.*",
    })
  }
  const adjusting = l.projects.find((p) => p.topped == null && p.adjust >= ADJUST_NUDGE)
  if (adjusting) {
    // Federico's words (2026-12-08).
    out.push({ key: "pg-adjust", text: `Focusing on micro-adjustments doesn't seem to be working on ${adjusting.name}. *Perhaps try another beta*, if there is one.` })
  }
  const counts = new Map<KeyId, number>()
  for (const k of l.recentKeys) counts.set(k, (counts.get(k) ?? 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || l.recentKeys.lastIndexOf(b[0]) - l.recentKeys.lastIndexOf(a[0]))[0]
  if (top && top[1] >= KEY_MIN) {
    out.push({ key: "pg-key", text: `${coach ? "Their" : "Your"} key lately: *${keysText([top[0]])}*.` })
  }
  const topped = l.projects
    .filter((p) => p.topped != null && now - p.topped <= TOPPED_DAYS * 86400000)
    .sort((a, b) => (b.topped ?? 0) - (a.topped ?? 0))[0]
  if (topped) {
    out.push({ key: "pg-topped", text: `${coach ? "They" : "You"} topped *${topped.name}*. Time for a new project.` })
  }
  return out
}
