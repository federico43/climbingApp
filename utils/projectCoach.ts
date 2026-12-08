// The Project bouldering coach (Federico's design, 2026-12-08: the
// testApp/project-bouldering-design folder, README + canvas "New Project
// screen", Player.dc.html). The athlete films a first go, works the boulder,
// and each time they step back the app asks one thing at a time (a single
// move or a link? which move? were you aware of your body? what's the key?
// what next?), then sends them back to the wall with a plan, and checks in
// on it the next time they step back. At 5 minutes left it asks for a good
// go on film; at 0:00 the summary says what to start with next time.
//
// Every tap is one event (stored on a workout attempt as `pe`), and the
// state is the events replayed, so Back = undo the last event, and a
// resumed workout lands exactly where it was. The design's session-log
// strings ("Go 1 · filmed", "Missing: move 4") are typed entries here.
//
// Pure: no React Native imports — the block, the coach's views, the Home
// cards and the Node tests (scripts/progression-tests/projectCoach.test.ts)
// share it.

export const COACH_V = 1
// The move chips: "1 · Start", 2 … 8 (as designed).
export const MOVE_CHIPS = 8
// "Film a good go" shows when the block has this much time left…
export const LAST_FILM_SECS = 5 * 60
// …if the block is at least this long.
export const LAST_FILM_MIN_BLOCK_SECS = 10 * 60

export type Step =
  // Session 2 and later on the same project
  | "recap" | "film2" | "howFar"
  // Every session
  | "film" | "working" | "workingAgain" | "checkIn" | "sent"
  | "stepBack" | "whichMove" | "single" | "notice" | "next" | "link" | "missing"
  | "lastFilm" | "lastGoes" | "summary"

export type PlanId =
  | "focus" | "fewTries" | "linkAll" | "beta" | "adjust" | "nextMove" | "fromStart" | "linkIn" | "fromBefore"

export type KeyId = "foot" | "hip" | "body" | "contact" | "timing" | "focus" | "breathing"

// "What do you think is the key to the move?" (plus "Nothing yet").
export const KEYS: { id: KeyId; label: string }[] = [
  { id: "foot", label: "Foot tension" },
  { id: "hip", label: "Hip position" },
  { id: "body", label: "Body tension" },
  { id: "contact", label: "Contact strength" },
  { id: "timing", label: "Timing" },
  { id: "focus", label: "Focus" },
  { id: "breathing", label: "Breathing" },
]
export const NOTHING_YET = "nothing"

export function keyLabel(k: string): string {
  return KEYS.find((x) => x.id === k)?.label ?? k
}

// "a", "a and b", "a, b and c" — lower case, as in "Keep in mind …".
export function niceList(xs: string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`
}

export function keysText(keys: string[]): string {
  return niceList(keys.map((k) => keyLabel(k).toLowerCase()))
}

// One line of the session log.
export type Entry =
  | { k: "film"; filmed: boolean; last?: true }      // Go 1 · filmed / Last go · not filmed
  | { k: "stepBack" }                                 // Stepped back
  | { k: "single" }                                   // Worked a single move
  | { k: "move"; n: number }                          // Move 5
  | { k: "aware"; yes: boolean }                      // Watched the details (yes); "Not really" adds the fewTries plan
  | { k: "keys"; keys: KeyId[] }                      // Noticed: foot tension (none = nothing)
  | { k: "plan"; plan: PlanId }                       // Plan: another beta
  | { k: "link" }                                     // Worked a link
  | { k: "allMoves" }                                 // All moves done · keep linking
  | { k: "oneMissing" }                               // A move is missing
  | { k: "missing"; n: number }                       // Missing: move 4 (also "where did you fall")
  | { k: "fell" }                                     // Fell on a move
  | { k: "went" }                                     // The move went
  | { k: "notYet" }                                   // The move didn't go yet
  | { k: "topped" }                                   // Topped it
  | { k: "again" }                                    // Climbing it again
  | { k: "other" }                                    // Worked on something else
  | { k: "pastMove"; n: number }                      // Got past move 4 (session 2)
  | { k: "fellBefore"; n: number }                    // Fell before move 4 (session 2)

// How the last session on a project ended: the recap and the Home card.
export interface LastTime {
  kind: "move" | "went" | "linking" | "plan" | "topped" | "none"
  n?: number
  plan?: PlanId
  keys: KeyId[]
}

// The project a session works on, kept on its first event.
export interface ProjectStart {
  pid: string
  name: string
  colour: string
  wall: string
  session: number          // 1 = a new project
  last: LastTime | null    // null = first session (no recap)
}

export interface CoachEvent {
  v: typeof COACH_V
  to: Step                 // where this tap lands
  e?: Entry[]              // what it adds to the log
  plan?: PlanId            // the plan from here on
  start?: ProjectStart     // the session's first event
  auto?: true              // moved by the clock, not a tap
  skip?: number            // ⋯ Skip time: seconds the block's clock jumped
}

export interface CoachState {
  started: boolean
  start: ProjectStart | null
  step: Step
  plan: PlanId | null
  log: Entry[]
  sawLastFilm: boolean
  events: number
}

export const NOT_STARTED: CoachState = {
  started: false, start: null, step: "film", plan: null, log: [], sawLastFilm: false, events: 0,
}

// A Project bouldering block runs the coach — not a next-session task block
// (docs/session-tasks.md), which keeps its own screens.
export function isCoachBlock(b: any): boolean {
  return b?.type === "project_bouldering" && !b?.focusTask && !b?.taskIntro
}

export function isCoachEvent(x: unknown): x is CoachEvent {
  const e = x as CoachEvent
  return !!e && typeof e === "object" && e.v === COACH_V && typeof e.to === "string"
}

export function replay(events: (CoachEvent | null | undefined)[]): CoachState {
  let s = NOT_STARTED
  for (const ev of events) {
    if (!isCoachEvent(ev)) continue
    s = {
      started: true,
      start: ev.start ?? s.start,
      step: ev.to,
      plan: ev.plan ?? s.plan,
      log: ev.e?.length ? [...s.log, ...ev.e] : s.log,
      sawLastFilm: s.sawLastFilm || ev.to === "lastFilm",
      events: s.events + 1,
    }
  }
  return s
}

const event = (to: Step, e?: Entry[], plan?: PlanId): CoachEvent => ({
  v: COACH_V, to, ...(e?.length ? { e } : {}), ...(plan ? { plan } : {}),
})

// The session's first event: Start / Continue project.
export function startEvent(start: ProjectStart): CoachEvent {
  return { v: COACH_V, to: start.last ? "recap" : "film", start }
}

// The move the athlete is on: the last "Move N" or "Missing: move N".
export function currentMove(log: Entry[]): number | null {
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i]
    if (e.k === "move" || e.k === "missing") return e.n
  }
  return null
}

// ─── Plans ────────────────────────────────────────────────────────────────────

const LINKING: PlanId[] = ["linkAll", "fromStart", "linkIn"]
export const isLinking = (p: PlanId | null) => !!p && LINKING.includes(p)

// "Back on the wall": the plan is the screen's title.
export function planTitle(plan: PlanId | null, n: number | null): string {
  const m = n ?? null
  switch (plan) {
    case "focus": return m ? `Focus on move ${m}` : "Focus on the move"
    case "fewTries": return "Climb again, aware of your body"
    case "linkAll": return "Keep linking"
    case "beta": return "Try another beta"
    case "adjust": return "Keep micro-adjusting"
    case "nextMove": return m ? `Work move ${m}` : "Work the next move"
    case "fromStart": return "Climb from the start"
    case "linkIn": return "Link it in"
    case "fromBefore": return !m ? "Focus on the move" : m <= 1 ? `Focus on move ${m}` : `Work move ${m} from move ${m - 1}`
    default: return "Keep working"
  }
}

const PLAN_BODY: Partial<Record<PlanId, string>> = {
  focus: "Link again once it goes.",
  fewTries: "Notice what it does, then come back.",
  linkIn: "From the start, or a few moves before.",
  fromBefore: "Get into it the way you will on the send.",
}
// Plans where last session's keys replace the line (session 2).
const REMEMBER_PLANS: PlanId[] = ["focus", "fromBefore", "adjust", "beta", "fewTries"]

export function planBody(plan: PlanId | null, remember: string | null): string | null {
  if (plan && remember && REMEMBER_PLANS.includes(plan)) return `Remember ${remember}.`
  return (plan && PLAN_BODY[plan]) || null
}

// "Keep micro-adjusting" picks on a move before "Try another beta" is the
// suggestion (Federico 2026-12-08).
export const ADJUSTS_BEFORE_BETA = 2

// "What will you try next?" (Federico 2026-12-08): micro-adjust first; once
// "Keep micro-adjusting" was picked twice for the hand move being worked
// (this block), "Try another beta". Picking another beta for it starts the
// count again.
export function suggestedPlan(log: Entry[]): PlanId {
  const n = currentMove(log)
  let at: number | null = null
  let adjusts = 0
  for (const e of log) {
    if (e.k === "move" || e.k === "missing") at = e.n
    else if (e.k === "plan" && at === n) {
      if (e.plan === "adjust") adjusts++
      else if (e.plan === "beta") adjusts = 0
    }
  }
  return adjusts >= ADJUSTS_BEFORE_BETA ? "beta" : "adjust"
}

// ─── Screens ──────────────────────────────────────────────────────────────────

// The drawings on the two-answer cards (the design's card-drawings.png).
export type Art = "single" | "link" | "watchYes" | "watchNo" | "allMoves" | "oneMissing" | "went" | "notYet" | "topped" | "fell" | "again" | "finish"
export type ChoiceIcon = "beta" | "adjust" | "nextMove" | "fromStart"

export interface Choice {
  id: string
  label: string
  art?: Art
  icon?: ChoiceIcon
  suggested?: boolean
  event: CoachEvent
}

export interface Sentence { pre: string; hi: string; post: string }

export interface Chip { id: string; label: string }

export type Screen =
  | { kind: "recap"; eyebrow: string; title: string; line: Sentence; remember: string | null; go: CoachEvent }
  | {
      kind: "circle"; eyebrow: string; mint: boolean; title: string; body: string | null
      circle: string; caption: string | null
      // A film circle opens the camera; `go` is logged once the clip is saved.
      film: "first" | "last" | null
      go: CoachEvent
      skip: { label: string; event: CoachEvent } | null
    }
  | { kind: "cards"; eyebrow: string; title: string; cards: Choice[]; minor: Choice | null }
  // The options fill the room under the title (Federico 2026-12-08).
  | { kind: "choices"; eyebrow: string; title: string; choices: Choice[] }
  | {
      kind: "chips"; eyebrow: string; title: string; chips: Chip[]; single: boolean
      cta: string
      // Multi-select with nothing picked: the button says this instead (Skip).
      emptyCta: string | null
      event: (picked: string[]) => CoachEvent
    }
  | { kind: "summary"; title: string }

export function moveChips(max = MOVE_CHIPS): Chip[] {
  return Array.from({ length: Math.max(1, max) }, (_, i) => ({ id: String(i + 1), label: i === 0 ? "1 · Start" : String(i + 1) }))
}

const filmEntry = (filmed: boolean, last: boolean): Entry => (last ? { k: "film", filmed, last: true } : { k: "film", filmed })

function filmScreen(eyebrow: string, title: string, body: string, next: Step, last: boolean): Screen {
  return {
    kind: "circle", eyebrow, mint: false, title, body, circle: "Film", caption: null,
    film: last ? "last" : "first",
    go: event(next, [filmEntry(true, last)]),
    skip: { label: "Skip filming", event: event(next, [filmEntry(false, last)]) },
  }
}

const SOMETHING_ELSE = (): Choice => ({ id: "other", label: "I worked on something else", event: event("stepBack", [{ k: "other" }]) })

export function screen(s: CoachState): Screen {
  const n = currentMove(s.log)
  const last = s.start?.last ?? null
  const remember = last?.keys.length ? keysText(last.keys) : null
  const lastEntry = s.log[s.log.length - 1]
  const moveEyebrow = (fallback: string) => (n ? `Single move · move ${n}` : fallback)

  switch (s.step) {
    case "recap":
      return {
        kind: "recap",
        eyebrow: `${s.start?.name || "Project"} · session ${s.start?.session ?? 2}`,
        title: "Welcome back",
        line: recapSentence(last),
        remember,
        go: event("film2"),
      }
    case "film":
      return filmScreen("Go 1", "Film your first go", "Fall on the first move? Skip it and try the rest.", "working", false)
    case "film2":
      return filmScreen("Go 1", "One go from the start", "Film it. See how far you get today.", "howFar", false)
    case "lastFilm":
      return filmScreen("5 minutes left", "Film a good go", "Show what you worked on today.", "lastGoes", true)
    case "working":
      return {
        kind: "circle", eyebrow: "Working the boulder", mint: true, title: "Try it as many times as you want", body: null,
        circle: "Step back", caption: "to rest or think", film: null, go: event("stepBack", [{ k: "stepBack" }]), skip: null,
      }
    case "workingAgain":
      return {
        kind: "circle", eyebrow: "Back on the wall · your plan", mint: true,
        title: planTitle(s.plan, n), body: planBody(s.plan, remember),
        circle: "Step back", caption: "to rest or think", film: null, go: event("checkIn", [{ k: "stepBack" }]), skip: null,
      }
    case "lastGoes":
      return {
        kind: "circle", eyebrow: "Last goes", mint: false, title: "Watch the clock", body: "The block ends with the timer.",
        circle: "End now", caption: null, film: null, go: event("summary"), skip: null,
      }
    case "stepBack":
      return {
        kind: "cards", eyebrow: "Step back", title: "What did you work on?", minor: null,
        cards: [
          { id: "single", label: "A single move", art: "single", event: event("whichMove", [{ k: "single" }]) },
          { id: "link", label: "A link of moves", art: "link", event: event("link", [{ k: "link" }]) },
        ],
      }
    case "whichMove":
      return {
        // Hand moves (Federico 2026-12-08), counted from the start.
        kind: "chips", eyebrow: "Single move", title: "Which hand move?", chips: moveChips(), single: true, cta: "Continue", emptyCta: null,
        event: (picked) => event("single", [{ k: "move", n: chipMove(picked) }]),
      }
    case "single":
      return {
        kind: "cards", eyebrow: moveEyebrow("Single move"), title: "Were you aware of what your body was doing?", minor: null,
        cards: [
          { id: "yes", label: "Yes", art: "watchYes", event: event("notice", [{ k: "aware", yes: true }]) },
          {
            id: "no", label: "Not really", art: "watchNo",
            event: event("workingAgain", [{ k: "aware", yes: false }, { k: "plan", plan: "fewTries" }], "fewTries"),
          },
        ],
      }
    case "notice":
      return {
        kind: "chips", eyebrow: moveEyebrow("Single move"), title: "What do you think is the key to the move?",
        chips: [...KEYS.map((k) => ({ id: k.id, label: k.label })), { id: NOTHING_YET, label: "Nothing yet" }],
        single: false, cta: "Continue", emptyCta: "Skip",
        event: (picked) => event("next", [{ k: "keys", keys: picked.filter((p): p is KeyId => KEYS.some((k) => k.id === p)) }]),
      }
    case "next": {
      const sug = suggestedPlan(s.log)
      const pick = (id: PlanId, label: string): Choice => {
        const e: Entry[] = [{ k: "plan", plan: id }]
        if (id === "nextMove" && n) e.push({ k: "move", n: n + 1 })
        return { id, label, icon: id as ChoiceIcon, suggested: id === sug, event: event("workingAgain", e, id) }
      }
      return {
        kind: "choices", eyebrow: moveEyebrow("Still not going"), title: "What will you try next?",
        choices: [
          pick("beta", "Try another beta"),
          pick("adjust", "Keep micro-adjusting"),
          pick("nextMove", "Work the next move"),
          pick("fromStart", "Climb from the start"),
        ],
      }
    }
    case "link":
      return {
        kind: "cards", eyebrow: "Link", title: "Do you have all the moves?", minor: null,
        cards: [
          { id: "all", label: "Yes, all of them", art: "allMoves", event: event("workingAgain", [{ k: "allMoves" }], "linkAll") },
          { id: "missing", label: "One is missing", art: "oneMissing", event: event("missing", [{ k: "oneMissing" }]) },
        ],
      }
    case "missing": {
      const before = lastEntry?.k === "fellBefore" ? lastEntry.n : null
      const fell = lastEntry?.k === "fell" || before != null
      return {
        kind: "chips",
        eyebrow: before != null ? "Go 1" : "Link",
        title: fell ? "On which hand move did you fall?" : "Which hand move is missing?",
        chips: moveChips(before != null ? Math.max(1, before - 1) : MOVE_CHIPS),
        single: true, cta: "Focus on it", emptyCta: null,
        event: (picked) => event("workingAgain", [{ k: "missing", n: chipMove(picked) }], "focus"),
      }
    }
    case "checkIn": {
      if (isLinking(s.plan)) {
        return {
          kind: "cards", eyebrow: "Step back · your plan", title: "Did the link go?", minor: SOMETHING_ELSE(),
          cards: [
            { id: "topped", label: "I topped it", art: "topped", event: event("sent", [{ k: "topped" }]) },
            { id: "fell", label: "I fell on a move", art: "fell", event: event("missing", [{ k: "fell" }]) },
          ],
        }
      }
      return {
        kind: "cards", eyebrow: "Step back · your plan", title: checkInTitle(s.plan, n), minor: SOMETHING_ELSE(),
        cards: [
          { id: "went", label: "Yes, it went", art: "went", event: event("workingAgain", [{ k: "went" }], "linkIn") },
          { id: "notYet", label: "Not yet", art: "notYet", event: event("notice", [{ k: "notYet" }]) },
        ],
      }
    }
    case "sent":
      // Big drawn cards like the other answers (Federico 2026-12-08).
      return {
        kind: "cards", eyebrow: "Project", title: "You topped it", minor: null,
        cards: [
          { id: "again", label: "Climb it again", art: "again", event: event("workingAgain", [{ k: "again" }], "fromStart") },
          { id: "finish", label: "Finish the block", art: "finish", event: event("summary") },
        ],
      }
    case "howFar": {
      if (last?.kind === "move" && last.n) {
        const m = last.n
        return {
          kind: "cards", eyebrow: "Go 1", title: "How far did you get?",
          cards: [
            { id: "past", label: `Past move ${m}`, art: "allMoves", event: event("workingAgain", [{ k: "pastMove", n: m }], "linkAll") },
            { id: "again", label: `Fell on move ${m} again`, art: "fell", event: event("workingAgain", [{ k: "missing", n: m }], "fromBefore") },
          ],
          minor: m > 1 ? { id: "before", label: `I fell before move ${m}`, event: event("missing", [{ k: "fellBefore", n: m }]) } : null,
        }
      }
      // Last time didn't end on a move: did the go top out, or where did it end?
      return {
        kind: "cards", eyebrow: "Go 1", title: "How far did you get?", minor: null,
        cards: [
          { id: "topped", label: "I topped it", art: "topped", event: event("sent", [{ k: "topped" }]) },
          { id: "fell", label: "I fell on a move", art: "fell", event: event("missing", [{ k: "fell" }]) },
        ],
      }
    }
    case "summary":
      return { kind: "summary", title: "Summary" }
  }
}

function chipMove(picked: string[]): number {
  const n = parseInt(picked[0] ?? "", 10)
  return Number.isFinite(n) && n > 0 ? n : 1
}

function checkInTitle(plan: PlanId | null, n: number | null): string {
  switch (plan) {
    case "focus":
    case "fromBefore": return n ? `Did move ${n} go?` : "Did the move go?"
    case "nextMove": return n ? `Did move ${n} go?` : "Did the next move go?"
    case "adjust": return "Did micro-adjusting work?"
    case "beta": return "Did the new beta work?"
    case "fewTries": return n ? `Did move ${n} go?` : "Did the move go?"
    default: return "Did the move go?"
  }
}

// ─── The clock ────────────────────────────────────────────────────────────────

const WALL: Step[] = ["working", "workingAgain"]
export const onTheWall = (step: Step) => WALL.includes(step)

// Each Project block is a session on its own project (two blocks in a row
// = two projects, Federico 2026-12-08): its clock ends it.
export interface Timing {
  left: number | null        // seconds left in the block (null = not started)
  total: number              // the block's length, seconds
  lastFilmDone: boolean      // "Film a good go" already came up this block
}

const lastFilmDue = (t: Timing) =>
  t.left != null && t.left <= LAST_FILM_SECS && t.total >= LAST_FILM_MIN_BLOCK_SECS && !t.lastFilmDone

const timeUp = (t: Timing) => t.left != null && t.left <= 0

// A tap that would send the athlete back to the wall goes to "Film a good
// go" once 5 minutes are left, and to the summary once time is up — the
// question they were on is answered first.
export function timed(ev: CoachEvent, t: Timing): CoachEvent {
  if (timeUp(t) && (onTheWall(ev.to) || ev.to === "lastGoes")) return { ...ev, to: "summary" }
  if (onTheWall(ev.to) && lastFilmDue(t)) return { ...ev, to: "lastFilm" }
  return ev
}

// Where the clock moves the athlete without a tap: from the wall to "Film
// a good go" at 5 minutes left, and to the summary at 0:00.
export function autoStep(s: CoachState, t: Timing): Step | null {
  if (!s.started) return null
  if (timeUp(t) && (onTheWall(s.step) || s.step === "lastFilm" || s.step === "lastGoes")) return "summary"
  if (onTheWall(s.step) && lastFilmDue({ ...t, lastFilmDone: t.lastFilmDone || s.sawLastFilm })) return "lastFilm"
  return null
}

export function autoEvent(to: Step): CoachEvent {
  return { v: COACH_V, to, auto: true }
}

// ⋯ Skip time (Federico 2026-12-08): forward to the last 5 minutes ("Film
// a good go"), or, once that's done or the block is too short for it, to
// the end (the summary). The event keeps the seconds skipped: Back gives
// them back to the clock, and a resumed block counts them.
export type SkipTo = "lastFilm" | "summary"

export function skipTarget(s: CoachState, t: Timing): SkipTo | null {
  if (!s.started || t.left == null || s.step === "summary") return null
  if (t.left > LAST_FILM_SECS && t.total >= LAST_FILM_MIN_BLOCK_SECS && !t.lastFilmDone && !s.sawLastFilm) return "lastFilm"
  return "summary"
}

export function skipEvent(to: SkipTo, left: number): CoachEvent {
  const skip = Math.max(0, Math.round(left) - (to === "lastFilm" ? LAST_FILM_SECS : 0))
  return { v: COACH_V, to, auto: true, ...(skip > 0 ? { skip } : {}) }
}

/** The seconds skipped in a block's events (its clock, picked back up). */
export function skippedSeconds(events: unknown[]): number {
  return events.reduce<number>((sum, e) => sum + (isCoachEvent(e) && typeof e.skip === "number" && e.skip > 0 ? e.skip : 0), 0)
}

// ─── Summary ──────────────────────────────────────────────────────────────────

export interface NextTime { kind: LastTime["kind"]; n?: number; plan?: PlanId }

// What the session ended on — the last entry that says where the project
// stands: a missing move, a plan, a move that went, having all the moves,
// a top.
export function nextTimeOf(log: Entry[]): NextTime {
  let idx = -1
  for (let i = log.length - 1; i >= 0; i--) {
    const k = log[i].k
    if (k === "missing" || k === "plan" || k === "topped" || k === "went" || k === "pastMove" || k === "allMoves") { idx = i; break }
  }
  if (idx < 0) return { kind: "none" }
  const e = log[idx]
  const moveAt = (i: number): number | undefined => {
    for (let j = Math.min(i, log.length - 1); j >= 0; j--) {
      const x = log[j]
      if (x.k === "move" || x.k === "missing") return x.n
    }
    return undefined
  }
  switch (e.k) {
    case "topped": return { kind: "topped" }
    case "missing": return { kind: "move", n: e.n }
    case "went": {
      const n = moveAt(idx)
      return n ? { kind: "went", n } : { kind: "went" }
    }
    case "pastMove":
    case "allMoves": return { kind: "linking" }
    case "plan": {
      // "Work the next move" is followed by the move it moved on to.
      const after = log[idx + 1]
      const n = e.plan === "nextMove" && after?.k === "move" ? after.n : moveAt(idx)
      return e.plan === "nextMove" && n ? { kind: "plan", plan: e.plan, n } : { kind: "plan", plan: e.plan }
    }
    default: return { kind: "none" }
  }
}

function planPhrase(plan: PlanId | undefined, n?: number): string {
  switch (plan) {
    case "beta": return "try another beta"
    case "adjust": return "keep micro-adjusting"
    case "nextMove": return n ? `work move ${n}` : "work the next move"
    case "fromStart": return "climb from the start"
    case "fewTries": return "climb aware of your body"
    case "linkIn": return "link it in"
    default: return "keep going"
  }
}

// "Next time, start with move 4." / "You topped it."
export function nextTimeSentence(nt: NextTime): Sentence {
  switch (nt.kind) {
    case "topped": return { pre: "", hi: "You topped it", post: "." }
    case "move": return { pre: "Next time, ", hi: `start with move ${nt.n}`, post: "." }
    case "went": return { pre: "Next time, ", hi: nt.n ? `link move ${nt.n} in` : "link it in", post: "." }
    case "linking": return { pre: "Next time, ", hi: "keep linking from the start", post: "." }
    case "plan": return { pre: "Next time, ", hi: planPhrase(nt.plan, nt.n), post: "." }
    default: return { pre: "Next time, ", hi: "keep going", post: "." }
  }
}

// Session 2's "Last time" card.
export function recapSentence(last: LastTime | null): Sentence {
  switch (last?.kind) {
    case "move": return { pre: "You ", hi: `fell on move ${last.n}`, post: "." }
    case "went": return { pre: "You ", hi: last.n ? `got move ${last.n}` : "got the move", post: "." }
    case "linking": return { pre: "You ", hi: "had all the moves", post: "." }
    case "topped": return { pre: "You ", hi: "topped it", post: "." }
    case "plan": return { pre: "Your plan: ", hi: planPhrase(last.plan, last.n), post: "." }
    default: return { pre: "Your plan: ", hi: "keep going", post: "." }
  }
}

// The keys noticed this session, each once, in order.
export function sessionKeys(log: Entry[]): KeyId[] {
  const out: KeyId[] = []
  for (const e of log) if (e.k === "keys") for (const k of e.keys) if (!out.includes(k)) out.push(k)
  return out
}

export type MomentIcon = "film" | "move" | "eye" | "key" | "check" | "link" | "fall" | "flag" | "plan" | "wait"
export interface Moment { icon: MomentIcon; text: string; tone: "mint" | "ink" | "soft" }

const PLAN_DONE: Partial<Record<PlanId, string>> = {
  beta: "Tried another beta",
  adjust: "Kept micro-adjusting",
  nextMove: "Moved on to the next move",
  fromStart: "Climbed from the start",
  fewTries: "Climbed aware of your body",
}

// "Your session · N moments": one icon per thing that happened.
export function moments(log: Entry[]): Moment[] {
  const out: Moment[] = []
  let mv: number | null = null
  log.forEach((e, i) => {
    const prev = log[i - 1]
    const add = (icon: MomentIcon, text: string, tone: Moment["tone"] = "soft") => { out.push({ icon, text, tone }) }
    switch (e.k) {
      case "move": {
        mv = e.n
        const lastM = out[out.length - 1]
        if (lastM && lastM.text === "Worked a single move") lastM.text = `Worked move ${e.n}`
        return
      }
      case "film": if (e.filmed) add("film", e.last ? "Filmed your last go" : "Filmed your first go", "ink"); return
      case "single": add("move", "Worked a single move"); return
      case "aware": if (e.yes) add("eye", "Aware of your body"); return
      case "keys": if (e.keys.length) add("key", `Key: ${keysText(e.keys)}`, "mint"); return
      case "plan": add("plan", PLAN_DONE[e.plan] ?? "Made a plan"); return
      case "went": add("check", mv ? `Move ${mv} went` : "The move went", "mint"); return
      case "notYet": add("wait", "Not there yet"); return
      case "link": add("link", "Linked moves"); return
      case "allMoves": add("link", "Had all the moves"); return
      case "pastMove": add("check", `Got past move ${e.n}`, "mint"); return
      case "missing": mv = e.n; add("fall", prev?.k === "oneMissing" ? `Move ${e.n} missing` : `Fell on move ${e.n}`); return
      case "topped": add("flag", "Topped it", "mint"); return
      default: return
    }
  })
  return out
}

export interface CoachSummary { sentence: Sentence; keys: string | null; moments: Moment[]; next: NextTime; keyIds: KeyId[] }

export function summarize(log: Entry[]): CoachSummary {
  const next = nextTimeOf(log)
  const keyIds = sessionKeys(log)
  return { sentence: nextTimeSentence(next), keys: keyIds.length ? keysText(keyIds) : null, moments: moments(log), next, keyIds }
}

// One line for the coach's lists (recent sessions): "Techo negro · next
// time, start with move 4 · 🎥 2".
export function coachLine(events: unknown[], clips: number): string {
  const s = replay(events as CoachEvent[])
  const n = nextTimeSentence(nextTimeOf(s.log))
  const next = `${n.pre}${n.hi}`
  return [s.start?.name, next.charAt(0).toLowerCase() + next.slice(1), clips ? `🎥 ${clips}` : ""].filter(Boolean).join(" · ")
}

// ─── Session log strip ────────────────────────────────────────────────────────

const PLAN_NOTE: Record<PlanId, string> = {
  beta: "another beta", adjust: "keep adjusting", nextMove: "the next move", fromStart: "from the start",
  fewTries: "climb with awareness", focus: "focus", linkAll: "keep linking", linkIn: "link it in", fromBefore: "from before",
}

export function entryText(e: Entry): string | null {
  switch (e.k) {
    case "film": return `${e.last ? "Last go" : "Go 1"} · ${e.filmed ? "filmed" : "not filmed"}`
    case "stepBack": return "Stepped back"
    case "single": return "Worked a single move"
    case "move": return `Move ${e.n}`
    // "Not really" shows as its plan ("Plan: climb with awareness").
    case "aware": return e.yes ? "Watched the details" : null
    case "keys": return `Noticed: ${e.keys.length ? e.keys.map((k) => keyLabel(k).toLowerCase()).join(", ") : "nothing"}`
    case "plan": return `Plan: ${PLAN_NOTE[e.plan]}`
    case "link": return "Worked a link"
    case "allMoves": return "All moves done · keep linking"
    case "oneMissing": return "A move is missing"
    case "missing": return `Missing: move ${e.n}`
    case "fell": return "Fell on a move"
    case "went": return "The move went"
    case "notYet": return "The move didn't go yet"
    case "topped": return "Topped it"
    case "again": return "Climbing it again"
    case "other": return "Worked on something else"
    case "pastMove": return `Got past move ${e.n}`
    case "fellBefore": return `Fell before move ${e.n}`
  }
}

export function logNotes(log: Entry[]): string[] {
  return log.map(entryText).filter((x): x is string => !!x)
}

// "Session log · 3 notes" + the last one.
export function logStrip(log: Entry[]): { title: string; last: string } {
  const notes = logNotes(log)
  return {
    title: `Session log · ${notes.length} ${notes.length === 1 ? "note" : "notes"}`,
    last: notes[notes.length - 1] ?? "Your answers will be saved here",
  }
}
