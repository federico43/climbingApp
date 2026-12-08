// The project guide (docs/project-guide.md, Federico 2026-12-07): the Project
// bouldering block stops being a passive "Rest" button and walks the athlete
// through working a boulder move by move, across sessions.
//
//   • A project = one boulder, its moves counted from the start ("the 0",
//     shown as "Start") to the last hand move, then the top.
//   • Every go is logged with what it was (a link from somewhere, a try on a
//     stuck move, or the filmed one for the coach) and one answer during the
//     rest: where they came off, or how the move went.
//   • A move that stops them: "Any idea why?" → 3 tries that each change one
//     thing (their idea / the beta / the focus / the one that felt closest).
//     Got it → link it from the start. Not yet → film it for the coach, skip
//     it and go on from the next move. A high move is reached the easy way.
//   • The end of the session: was it a success, what to remember, the lesson.
//   • Next session opens with that recap, the clip and the coach's feedback.
//
// The state is never stored on its own: it's replayed from the session's
// goes (the attempts) on top of where the project stood when the session
// started (`base`, kept on the block). So resuming, leaving and coming back
// to a block, and undoing a go all just work. No React Native imports — the
// block, the summaries and the Node tests share this.

import { colourLabel } from "@/utils/boulderColours"
import { wallLabel } from "@/utils/routeExploration"

// ─── Projects ─────────────────────────────────────────────────────────────────

export const GUIDE_V = 1
export const DEFAULT_MOVES = 6
export const MIN_MOVES = 2
export const MAX_MOVES = 15
// From this move up, a try (or a go that starts there) first gets the athlete
// up to the move the easy way, so the 20 minutes go on the move, not on the
// climb to it (Federico 2026-12-07).
export const HIGH_MOVE = 3
// Two falls at a move they can already do → start 2 moves lower and link
// from there (canvas default, 2026-12-07).
export const LINK_FAILS_TO_STEP_DOWN = 2
export const STEP_DOWN = 2
export const MAX_PARKED = 3
export const MAX_NAME = 30
export const MAX_NOTE = 140

export type MoveState = "new" | "done" | "stuck"
export type TryKind = "idea" | "beta" | "focus" | "closest"
export type Feel = "got" | "closer" | "not"
export type GoKind = "link" | "try" | "film"

export interface ProjectDef {
  id: string
  name: string      // the athlete's own label ("Blue cave"), "" = none
  colour: string    // BoulderLevelOptions value
  wall: string      // routeExploration WALLS key, "" = not set
  moves: number     // Start + hand moves: positions 0 … moves-1, then the top
  createdAt: number
}

// What one session left behind: the next session opens with it.
export interface SessionRecap {
  at: number
  moves: MoveState[]                            // each move at the end of it
  worked: { move: number; tries: number }[]     // moves that went that session (tries 0 = while linking)
  notYet: number[]                              // tried 3 ways, didn't go
  high: number                                  // furthest move done from the start (-1 = none)
  sent: boolean
  clips: { move: number; videoId: string }[]    // the stuck moves filmed for the coach
  success: boolean | null                       // "Was today a success?" (null = not answered)
  remember: string
  lesson: string
}

export interface ParkedProject {
  project: ProjectDef
  moves: MoveState[]
  last: SessionRecap | null
}

// users.project (TEXT) and the phone copy.
export interface ProjectRecord {
  v: number
  current: ParkedProject | null
  parked: ParkedProject[]
  updatedAt: number
}

export const EMPTY_RECORD: ProjectRecord = { v: GUIDE_V, current: null, parked: [], updatedAt: 0 }

export function clampMoves(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : DEFAULT_MOVES
  return Math.min(MAX_MOVES, Math.max(MIN_MOVES, v))
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d)

function parseDef(raw: any): ProjectDef | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) return null
  return {
    id: raw.id,
    name: str(raw.name, MAX_NAME),
    colour: typeof raw.colour === "string" ? raw.colour : "",
    wall: typeof raw.wall === "string" ? raw.wall : "",
    moves: clampMoves(raw.moves),
    createdAt: num(raw.createdAt),
  }
}

function parseMoves(raw: unknown, n: number): MoveState[] {
  const arr = Array.isArray(raw) ? raw : []
  return Array.from({ length: n }, (_, i) => (arr[i] === "done" || arr[i] === "stuck" ? arr[i] : "new"))
}

const moveIndex = (v: unknown, n: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < n

function parseRecap(raw: any, n: number): SessionRecap | null {
  if (!raw || typeof raw !== "object") return null
  return {
    at: num(raw.at),
    moves: parseMoves(raw.moves, n),
    worked: (Array.isArray(raw.worked) ? raw.worked : [])
      .filter((w: any) => moveIndex(w?.move, n))
      .map((w: any) => ({ move: w.move, tries: Math.max(0, Math.round(num(w.tries))) })),
    notYet: (Array.isArray(raw.notYet) ? raw.notYet : []).filter((m: unknown) => moveIndex(m, n)),
    high: Math.min(n - 1, Math.max(-1, Math.round(num(raw.high, -1)))),
    sent: raw.sent === true,
    clips: (Array.isArray(raw.clips) ? raw.clips : [])
      .filter((c: any) => moveIndex(c?.move, n) && typeof c?.videoId === "string" && c.videoId)
      .map((c: any) => ({ move: c.move, videoId: c.videoId })),
    success: typeof raw.success === "boolean" ? raw.success : null,
    remember: str(raw.remember, MAX_NOTE),
    lesson: str(raw.lesson, MAX_NOTE),
  }
}

function parseParked(raw: any): ParkedProject | null {
  const project = parseDef(raw?.project)
  if (!project) return null
  return { project, moves: parseMoves(raw.moves, project.moves), last: parseRecap(raw.last, project.moves) }
}

// Anything (the column's text, the phone copy, junk) → a record.
export function parseProjectRecord(raw: unknown): ProjectRecord {
  let o: any = raw
  if (typeof raw === "string") {
    try { o = JSON.parse(raw) } catch { return EMPTY_RECORD }
  }
  if (!o || typeof o !== "object") return EMPTY_RECORD
  const parked = (Array.isArray(o.parked) ? o.parked : []).map(parseParked).filter(Boolean) as ParkedProject[]
  return { v: GUIDE_V, current: parseParked(o.current), parked: parked.slice(0, MAX_PARKED), updatedAt: num(o.updatedAt) }
}

export function serializeProjectRecord(r: ProjectRecord): string {
  return JSON.stringify(r)
}

// The phone copy and the server's: the newer one wins (ties: the first).
export function newerRecord(a: ProjectRecord, b: ProjectRecord): ProjectRecord {
  return b.updatedAt > a.updatedAt ? b : a
}

export function newProject(input: { id: string; name?: string; colour: string; wall?: string; moves?: number; now: number }): ProjectDef {
  return {
    id: input.id,
    name: str(input.name, MAX_NAME),
    colour: input.colour,
    wall: input.wall ?? "",
    moves: clampMoves(input.moves),
    createdAt: input.now,
  }
}

// Make `p` the current project. The one it replaces is parked (newest first,
// MAX_PARKED kept); picking a parked one takes it out of the parked list.
export function withCurrent(r: ProjectRecord, p: ParkedProject, now: number): ProjectRecord {
  const others = r.parked.filter((x) => x.project.id !== p.project.id)
  const prev = r.current && r.current.project.id !== p.project.id ? [r.current] : []
  return { v: GUIDE_V, current: p, parked: [...prev, ...others].slice(0, MAX_PARKED), updatedAt: now }
}

// ─── Labels ───────────────────────────────────────────────────────────────────

// "Blue cave", or "Blue · Placa 1" when it has no name.
export function projectTitle(p: Pick<ProjectDef, "name" | "colour" | "wall">): string {
  if (p.name) return p.name
  return p.wall ? `${colourLabel(p.colour)} · ${wallLabel(p.wall)}` : colourLabel(p.colour)
}

export function moveLabel(m: number, moves?: number): string {
  if (moves != null && m >= moves) return "Top"
  return m <= 0 ? "Start" : `Move ${m}`
}

// "move 3" / "the start" inside a sentence.
export function moveWords(m: number, moves?: number): string {
  if (moves != null && m >= moves) return "the top"
  return m <= 0 ? "the start" : `move ${m}`
}

// The one-letter tag on the moves strip.
export function moveTag(m: number): string {
  return m <= 0 ? "S" : String(m)
}

export const TRY_LABEL: Record<TryKind, string> = {
  idea: "Try your idea",
  beta: "Change the beta",
  focus: "Change the focus",
  closest: "Repeat the closest",
}

export const TRY_HOW: Record<TryKind, string> = {
  idea: "Do what you think will make it go.",
  beta: "Put your hands and feet somewhere else, or use them in another order.",
  focus: "Same beta, but think about one other thing: tension on the feet, hips to the wall, or going for it.",
  closest: "Do again the way that felt closest.",
}

export const TRIES_NO_IDEA: TryKind[] = ["beta", "focus", "closest"]
export const TRIES_IDEA: TryKind[] = ["idea", "beta", "focus"]

// ─── A session's goes ─────────────────────────────────────────────────────────

// What a go was, on its attempt (`pg`). The answers given while resting
// (`fell`, `feel`, `idea`, `film`) are added to it afterwards.
export interface ProjectGo {
  v: number
  pid: string        // the project's id
  go: GoKind
  from: number       // link: where it started (0 = the start). try/film: where the move is
  move: number       // link: the move they were expected to come off at; try/film: the move worked
  kind?: TryKind     // try: what changed
  fell?: number      // link: the move they came off at; `moves` (or more) = the top
  feel?: Feel        // try/film: how the move went
  idea?: boolean     // the link that found a stuck move: "Any idea why?"
  film?: boolean     // the last try that didn't go: film the next one?
}

export type Pending =
  | { ask: "where"; from: number; expected: number }
  | { ask: "idea"; move: number }
  | { ask: "feel"; move: number; film: boolean }
  | { ask: "film"; move: number }

export interface Work {
  move: number
  tries: TryKind[]   // empty until "Any idea why?" is answered
  n: number          // tries done
  feels: Feel[]
  film: boolean      // they agreed to film it
}

export interface GuideState {
  moves: MoveState[]
  base: MoveState[]
  work: Work | null
  from: number                        // where the next link starts
  linkFails: Record<number, number>
  high: number                        // furthest move done from the start this session (-1)
  sent: boolean
  worked: { move: number; tries: number }[]
  notYet: number[]
  clips: { move: number; videoId: string }[]
  goes: number
  pending: Pending | null             // the last go's open question
}

export interface GoLike {
  pg?: ProjectGo | null
  videoId?: string
}

export function initialState(base: MoveState[]): GuideState {
  return {
    moves: [...base], base: [...base], work: null, from: 0, linkFails: {}, high: -1, sent: false,
    worked: [], notYet: [], clips: [], goes: 0, pending: null,
  }
}

// The first move from `from` up that isn't done yet (`moves.length` = none left).
export function firstNotDone(moves: MoveState[], from: number): number {
  for (let i = Math.max(0, from); i < moves.length; i++) if (moves[i] !== "done") return i
  return moves.length
}

const isHigh = (m: number) => m >= HIGH_MOVE

function markDone(s: GuideState, m: number, tries: number) {
  if (m < 0 || m >= s.moves.length || s.moves[m] === "done") return
  // Only moves that were a problem count as worked: stuck ones, and ones
  // taken through tries. A fresh move simply climbed past is just progress.
  if (tries > 0 || s.moves[m] === "stuck") {
    s.worked = [...s.worked.filter((w) => w.move !== m), { move: m, tries }]
    s.notYet = s.notYet.filter((x) => x !== m)
  }
  s.moves[m] = "done"
}

function leaveStuck(s: GuideState, m: number) {
  s.moves[m] = "stuck"
  if (!s.notYet.includes(m)) s.notYet = [...s.notYet, m]
  s.work = null
  // Skip it and go on from the next move; past the last one, link again.
  s.from = m + 1 < s.moves.length ? m + 1 : 0
}

function gotIt(s: GuideState, m: number, tries: number) {
  markDone(s, m, tries)
  s.work = null
  s.from = 0          // link it: from the start, through it, and keep going
  delete s.linkFails[m]
}

// Apply one go. `open`: its question can still be answered (it's the last
// go, in the block on screen). A closed go with no answer takes the
// cautious default: nothing learnt from a link, a try that didn't go, no
// idea, no clip.
function applyGo(s0: GuideState, g: ProjectGo, videoId: string | undefined, open: boolean): GuideState {
  const s: GuideState = { ...s0, moves: [...s0.moves], linkFails: { ...s0.linkFails }, pending: null, goes: s0.goes + 1 }
  const n = s.moves.length

  if (g.go === "link") {
    if (g.fell == null) {
      if (open) s.pending = { ask: "where", from: g.from, expected: g.move }
      return s
    }
    const top = g.fell >= n
    const fell = Math.min(n, Math.max(g.from, g.fell))
    for (let i = g.from; i < fell; i++) markDone(s, i, 0)
    if (g.from === 0) s.high = Math.max(s.high, fell - 1)
    if (top) {
      if (g.from === 0) s.sent = true
      s.from = 0
      s.work = null
      s.linkFails = {}
      return s
    }
    if (s0.moves[fell] === "done") {
      // A move they can do: linking is the problem, not the move.
      const fails = (s.linkFails[fell] ?? 0) + 1
      if (fails >= LINK_FAILS_TO_STEP_DOWN) {
        s.from = Math.max(0, fell - STEP_DOWN)
        delete s.linkFails[fell]
      } else {
        s.linkFails[fell] = fails
      }
      return s
    }
    // A move that stops them: work it.
    const tries = g.idea == null ? (open ? [] : TRIES_NO_IDEA) : g.idea ? TRIES_IDEA : TRIES_NO_IDEA
    s.work = { move: fell, tries, n: 0, feels: [], film: false }
    if (g.idea == null && open) s.pending = { ask: "idea", move: fell }
    return s
  }

  // try / film
  const w: Work = s.work && s.work.move === g.move
    ? { ...s.work, feels: [...s.work.feels] }
    : { move: g.move, tries: s.work?.tries.length ? s.work.tries : TRIES_NO_IDEA, n: 0, feels: [], film: false }
  if (!w.tries.length) w.tries = TRIES_NO_IDEA
  s.work = w
  if (g.go === "film" && videoId) s.clips = [...s.clips.filter((c) => c.move !== g.move), { move: g.move, videoId }]
  const feel: Feel | undefined = g.feel ?? (open ? undefined : "not")
  if (!feel) {
    s.pending = { ask: "feel", move: g.move, film: g.go === "film" }
    return s
  }
  w.n += 1
  w.feels.push(feel)
  if (feel === "got") {
    gotIt(s, g.move, w.n)
    return s
  }
  if (g.go === "film") {
    leaveStuck(s, g.move)
    return s
  }
  if (w.n < w.tries.length) return s
  // The last try didn't go: film it for the coach, or skip it.
  if (g.film == null) {
    if (open) { s.pending = { ask: "film", move: g.move }; return s }
    leaveStuck(s, g.move)
    return s
  }
  if (g.film) { w.film = true; return s }
  leaveStuck(s, g.move)
  return s
}

// The state after the session's goes for project `pid` (in order). `openLast`:
// the last go's question can still be answered on this screen.
export function replay(base: MoveState[], goes: GoLike[], pid: string, openLast = true): GuideState {
  const mine = goes.filter((a) => a.pg?.pid === pid && a.pg.v === GUIDE_V)
  let s = initialState(base)
  mine.forEach((a, i) => { s = applyGo(s, a.pg!, a.videoId, openLast && i === mine.length - 1) })
  return s
}

// ─── The next go ──────────────────────────────────────────────────────────────

export interface NextGo {
  go: GoKind
  from: number
  move: number
  kind?: TryKind
  tryN?: number      // 1-based
  tries?: number
  easy: boolean      // get up to the move the easy way first
  again?: boolean    // already sent: "send it again"
}

export function nextGo(s: GuideState): NextGo {
  const n = s.moves.length
  if (s.work) {
    const m = s.work.move
    if (s.work.film) return { go: "film", from: m, move: m, easy: isHigh(m) }
    const tries = s.work.tries.length ? s.work.tries : TRIES_NO_IDEA
    const i = Math.min(s.work.n, tries.length - 1)
    return { go: "try", from: m, move: m, kind: tries[i], tryN: i + 1, tries: tries.length, easy: isHigh(m) }
  }
  const from = Math.min(s.from, n - 1)
  return { go: "link", from, move: firstNotDone(s.moves, from), easy: from > 0 && isHigh(from), ...(s.sent && from === 0 ? { again: true } : {}) }
}

// The go as a log entry, ready for its attempt.
export function goEntry(next: NextGo, pid: string): ProjectGo {
  return {
    v: GUIDE_V, pid, go: next.go, from: next.from, move: next.move,
    ...(next.kind ? { kind: next.kind } : {}),
  }
}

// What the go screen says: a short title and one line of how.
export function goText(next: NextGo, moves: number): { title: string; how: string } {
  if (next.go === "film") {
    return {
      title: `Film ${moveWords(next.move)}`,
      how: next.easy
        ? `Get there the easy way, then try ${moveWords(next.move)} on video for your coach.`
        : `Try ${moveWords(next.move)} once more, on video for your coach.`,
    }
  }
  if (next.go === "try") {
    const kind = next.kind ?? "beta"
    return {
      title: `${moveLabel(next.move)} · ${TRY_LABEL[kind]}`,
      how: TRY_HOW[kind],
    }
  }
  if (next.again) return { title: "Send it again", how: "From the start to the top. Or start a new project." }
  if (next.from === 0) {
    return {
      title: "From the start",
      how: next.move >= moves ? "Every move goes. Link them all to the top." : "Climb as far as you can. Tap Rest when you come off.",
    }
  }
  return {
    title: `From ${moveWords(next.from)}`,
    how: next.easy
      ? `Get to ${moveWords(next.from)} the easy way, then climb on from there.`
      : `Start at ${moveWords(next.from)} and climb on from there.`,
  }
}

// The easy way up, for moves high on the wall.
export const EASY_WAY =
  "First get there the easy way: easier holds, or the downclimb holds. Climb it clean, not anyhow, so your 20 minutes go on the move."

// ─── Start of the session: today's success ────────────────────────────────────

export type Goal =
  | { kind: "find" }                 // a new project: find the first move that stops you
  | { kind: "move"; move: number }   // get the move that was left
  | { kind: "further"; from: number }// link further than last time
  | { kind: "send" }                 // every move goes: send it

export function todaysGoal(p: ParkedProject | null): Goal {
  if (!p || !p.last) return { kind: "find" }
  const stuck = p.moves.findIndex((m) => m === "stuck")
  if (stuck >= 0) return { kind: "move", move: stuck }
  if (p.last.sent || p.moves.every((m) => m === "done")) return { kind: "send" }
  return { kind: "further", from: Math.max(0, p.last.high + 1) }
}

export function goalText(g: Goal | null, moves: number): string {
  if (!g) return ""
  switch (g.kind) {
    case "find": return "Find the move that stops you"
    case "move": return `Get ${moveWords(g.move)}`
    case "further": return g.from >= moves ? "Send it" : `Get past ${moveWords(g.from)}`
    case "send": return "Send it"
  }
}

export function goalMet(g: Goal | null, s: GuideState): boolean {
  if (!g) return false
  switch (g.kind) {
    case "find": return s.sent || s.worked.length > 0 || s.notYet.length > 0 || s.work != null
    case "move": return s.moves[g.move] === "done"
    case "further": return s.sent || s.high >= g.from
    case "send": return s.sent
  }
}

// ─── End of the session ───────────────────────────────────────────────────────

export interface Reflection {
  success: boolean | null
  remember: string
  lesson: string
  skipped?: boolean
  at: number
}

// What went this session, in plain lines, for "Was today a success?".
export function sessionEvidence(s: GuideState, moves: number): string[] {
  const out: string[] = []
  if (s.sent) out.push("You sent it, from the start to the top.")
  for (const w of s.worked) {
    const before = s.base[w.move] === "stuck" ? " (stuck last time)" : ""
    out.push(`${moveLabel(w.move)}: got it${w.tries > 0 ? ` on try ${w.tries}` : " while linking"}${before}.`)
  }
  if (!s.sent && s.high >= 0) out.push(`From the start you got to ${moveWords(Math.min(s.high + 1, moves))}.`)
  for (const m of s.notYet) {
    const filmed = s.clips.some((c) => c.move === m)
    out.push(`${moveLabel(m)}: not yet${filmed ? ", filmed for your coach" : ""}.`)
  }
  return out
}

export function sessionRecap(s: GuideState, r: Reflection | null, at: number): SessionRecap {
  return {
    at,
    moves: [...s.moves],
    worked: s.worked,
    notYet: s.notYet.filter((m) => s.moves[m] !== "done"),
    high: s.high,
    sent: s.sent,
    clips: s.clips,
    success: r?.success ?? null,
    remember: (r?.remember ?? "").trim().slice(0, MAX_NOTE),
    lesson: (r?.lesson ?? "").trim().slice(0, MAX_NOTE),
  }
}

// The recap's lines ("Start: got it on try 3." …), for the next session.
export function recapLines(last: SessionRecap): string[] {
  const out: string[] = []
  if (last.sent) out.push("You sent it!")
  for (const w of last.worked) out.push(`${moveLabel(w.move)}: got it${w.tries > 0 ? ` on try ${w.tries}` : " while linking"}.`)
  for (const m of last.notYet) {
    const filmed = last.clips.some((c) => c.move === m)
    out.push(`${moveLabel(m)}: not yet${filmed ? ", you filmed it" : ""}.`)
  }
  if (!last.sent && last.high >= 0) out.push(`From the start: up to ${moveWords(last.high + 1, last.moves.length)}.`)
  return out
}

// Quick picks for the general lesson (Federico's examples, 2026-12-07).
export const LESSON_CHIPS = [
  "Tension on the feet",
  "Don't let the height scare me",
  "Commit to the move",
  "Hips close to the wall",
  "Change one thing per go",
]

// Quick starts for "what to remember": the moves that matter next time.
export function rememberChips(s: GuideState): string[] {
  const moves = [...s.notYet, ...s.worked.map((w) => w.move)]
  if (s.work) moves.unshift(s.work.move)
  return [...new Set(moves)].slice(0, 3).map((m) => `${moveLabel(m)}: `)
}

// ─── The block on the protocol ────────────────────────────────────────────────

// Kept on each project block of the session (block.guide), so the second
// block, a resumed workout and the saved session (coach view) all know the
// project, where it stood and the end-of-session answers.
export interface BlockGuide {
  v: number
  project: ProjectDef
  base: MoveState[]
  goal: Goal | null
  reflection?: Reflection
  // Projects already worked earlier in this session (a new one after a send).
  earlier?: { project: ProjectDef; base: MoveState[]; goal: Goal | null }[]
}

export function guideFor(p: ParkedProject): BlockGuide {
  return { v: GUIDE_V, project: p.project, base: [...p.moves], goal: todaysGoal(p) }
}

export function isGuideBlock(b: any): boolean {
  return b?.type === "project_bouldering" && !b?.focusTask && !b?.taskIntro
}

// The project after the session: the guide's project with the replayed
// moves and the session's recap, made current; anything worked earlier in
// the session is parked with its own recap.
export function recordAfterSession(
  r: ProjectRecord, guide: BlockGuide, goes: GoLike[], now: number,
): ProjectRecord {
  let out = r
  for (const e of guide.earlier ?? []) {
    const st = replay(e.base, goes, e.project.id, false)
    out = withCurrent(out, { project: e.project, moves: st.moves, last: sessionRecap(st, null, now) }, now)
  }
  const st = replay(guide.base, goes, guide.project.id, false)
  return withCurrent(out, { project: guide.project, moves: st.moves, last: sessionRecap(st, guide.reflection ?? null, now) }, now)
}

// One line for the coach's lists: "Blue · Placa 1 · 9 goes · 4 of 6 moves".
// `blockGoes`: the goes in that block; the moves are the whole session's.
export function guideLine(guide: BlockGuide, blockGoes: number, sessionAttempts: (GoLike & { type?: string })[]): string {
  const st = replay(guide.base, guideGoes(sessionAttempts), guide.project.id, false)
  const done = st.moves.filter((m) => m === "done").length
  return [
    projectTitle(guide.project),
    `${blockGoes} go${blockGoes !== 1 ? "es" : ""}`,
    st.sent ? "sent ✓" : `${done} of ${guide.project.moves} moves`,
    st.clips.length ? `🎥 ${st.clips.length} to review` : "",
  ].filter(Boolean).join(" · ")
}

// The session's guided goes, oldest first (attempts are in log order).
export function guideGoes<T extends GoLike & { type?: string }>(attempts: T[]): T[] {
  return attempts.filter((a) => a.type === "project_bouldering" && a.pg?.v === GUIDE_V)
}
