// Tests for the Project bouldering coach (utils/projectCoach.ts) and the
// athlete's project list (utils/projects.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/projectCoach.test.ts

import assert from "node:assert/strict"
import {
  autoEvent, autoStep, COACH_V, coachLine, currentMove, entryText, logStrip, moments, nextTimeOf, nextTimeSentence, NOT_STARTED, planTitle,
  recapSentence, replay, screen, skipEvent, skippedSeconds, skipTarget, startEvent, suggestedPlan, summarize, timed,
  type CoachEvent, type CoachState, type Entry, type LastTime, type ProjectStart, type Screen, type Sentence, type Timing,
} from "@/utils/projectCoach"
import {
  coachRun, dayNumber, EMPTY_LIST, homeProjects, listAfterRuns, listAfterSession, MAX_PROJECTS, MAX_SESSIONS, parseProjectList,
  projectDetail, projectGroups, projectMessages, projectRows, projectStart, serializeProjectList, type ProjectList,
} from "@/utils/projects"

const say = (s: Sentence) => `${s.pre}${s.hi}${s.post}`.replace(/ /g, " ")

// A tiny driver: tap through the screens like the block does.
function run(start: ProjectStart) {
  const events: CoachEvent[] = [startEvent(start)]
  const state = (): CoachState => replay(events)
  const scr = (): Screen => screen(state())
  return {
    events, state, scr,
    // The circle (film = the clip was saved), or its "Skip filming" link.
    circle() { const s = scr(); assert.equal(s.kind, "circle"); if (s.kind === "circle") events.push(s.go) },
    skip() { const s = scr(); assert.equal(s.kind, "circle"); if (s.kind === "circle") events.push(s.skip!.event) },
    // A card, a choice, or the minor link, by id.
    pick(id: string) {
      const s = scr()
      const all = s.kind === "cards" ? [...s.cards, ...(s.minor ? [s.minor] : [])] : s.kind === "choices" ? s.choices : []
      const c = all.find((x) => x.id === id)
      assert.ok(c, `no ${id} on ${s.kind}`)
      events.push(c!.event)
    },
    chips(...ids: string[]) { const s = scr(); assert.equal(s.kind, "chips"); if (s.kind === "chips") events.push(s.event(ids)) },
    recap() { const s = scr(); assert.equal(s.kind, "recap"); if (s.kind === "recap") events.push(s.go) },
    back() { events.pop() },
  }
}

const NEW: ProjectStart = { pid: "p1", name: "Techo negro", colour: "black", wall: "overhang", session: 1, last: null }

// ── Session 1, the design's walk: film, a single move, keys, a plan ──
{
  const r = run(NEW)
  assert.equal(r.state().step, "film")
  let s = r.scr()
  assert.ok(s.kind === "circle" && s.film === "first" && s.title === "Film your first go" && s.skip?.label === "Skip filming")
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Try it as many times as you want" && s.circle === "Step back" && s.caption === "to rest or think" && s.mint)
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "What did you work on?")
  assert.deepEqual(s.kind === "cards" && s.cards.map((c) => [c.label, c.art]), [["A single move", "single"], ["A link of moves", "link"]])
  r.pick("single")
  s = r.scr()
  assert.ok(s.kind === "chips" && s.single && s.title === "Which hand move?" && s.cta === "Continue")
  assert.deepEqual(s.kind === "chips" && s.chips.map((c) => c.label), ["1 · Start", "2", "3", "4", "5", "6", "7", "8"])
  r.chips("5")
  s = r.scr()
  assert.ok(s.kind === "cards" && s.eyebrow === "Single move · move 5" && s.title === "Were you aware of what your body was doing?")
  r.pick("yes")
  s = r.scr()
  assert.ok(s.kind === "chips" && !s.single && s.emptyCta === "Skip" && s.chips.length === 8)
  r.chips("hip", "body")
  s = r.scr()
  assert.ok(s.kind === "choices" && s.eyebrow === "Single move · move 5")
  // Suggested: micro-adjusting first.
  assert.deepEqual(s.kind === "choices" && s.choices.filter((c) => c.suggested).map((c) => c.id), ["adjust"])
  r.pick("adjust")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Keep micro-adjusting" && s.eyebrow === "Back on the wall · your plan")
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "Did micro-adjusting work?" && s.minor?.label === "I worked on something else")
  // Not yet → the key again; one micro-adjust so far, still the suggestion.
  r.pick("notYet")
  r.chips()
  s = r.scr()
  assert.deepEqual(s.kind === "choices" && s.choices.filter((c) => c.suggested).map((c) => c.id), ["adjust"])
  r.pick("nextMove")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Work move 6")
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "Did move 6 go?")
  r.pick("went")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Link it in" && s.body === "From the start, or a few moves before.")
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "Did the link go?")
  r.pick("fell")
  s = r.scr()
  assert.ok(s.kind === "chips" && s.title === "On which hand move did you fall?" && s.cta === "Focus on it" && s.eyebrow === "Link")
  r.chips("4")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Focus on move 4" && s.body === "Link again once it goes.")

  // Back undoes exactly one tap.
  r.back()
  assert.equal(r.state().step, "missing")
  r.chips("4")

  const sum = summarize(r.state().log)
  assert.equal(say(sum.sentence), "Next time, start with move 4.")
  assert.equal(sum.keys, "hip position and body tension")
  assert.deepEqual(sum.moments.map((m) => m.text), [
    "Filmed your first go", "Worked move 5", "Aware of your body", "Key: hip position and body tension",
    "Kept micro-adjusting", "Not there yet", "Moved on to the next move", "Move 6 went", "Fell on move 4",
  ])
  assert.deepEqual(logStrip(r.state().log), { title: "Session log · 17 notes", last: "Missing: move 4" })
}

// ── "What will you try next?": micro-adjust, then another beta after two
// micro-adjusts on the same hand move (Federico 2026-12-08) ──
{
  const r = run(NEW)
  r.skip(); r.circle(); r.pick("single"); r.chips("3"); r.pick("yes"); r.chips()
  const sug = () => { const s = r.scr(); assert.equal(s.kind, "choices"); return s.kind === "choices" ? s.choices.filter((c) => c.suggested).map((c) => c.id) : [] }
  const notYet = () => { r.circle(); r.pick("notYet"); r.chips() }
  assert.deepEqual(sug(), ["adjust"])
  r.pick("adjust"); notYet()
  assert.deepEqual(sug(), ["adjust"])
  r.pick("adjust"); notYet()
  assert.deepEqual(sug(), ["beta"])
  assert.equal(suggestedPlan(r.state().log), "beta")
  // Back on "What did you work on?", the same move again: the count stays.
  r.pick("fromStart"); r.circle(); r.pick("other"); r.pick("single"); r.chips("3"); r.pick("yes"); r.chips()
  assert.deepEqual(sug(), ["beta"])
  // Another beta starts the count again.
  r.pick("beta"); notYet()
  assert.deepEqual(sug(), ["adjust"])
  r.pick("adjust"); notYet()
  assert.deepEqual(sug(), ["adjust"])
  // The next move has its own count.
  r.pick("nextMove"); notYet()
  assert.equal(currentMove(r.state().log), 4)
  assert.deepEqual(sug(), ["adjust"])
  r.pick("adjust"); notYet()
  r.pick("adjust"); notYet()
  assert.deepEqual(sug(), ["beta"])
}

// ── "Not really" → climb aware of your body; a link with a missing move ──
{
  const r = run(NEW)
  r.skip()
  r.circle()
  r.pick("single")
  r.chips("1")
  let s = r.scr()
  assert.ok(s.kind === "cards" && s.eyebrow === "Single move · move 1")
  r.pick("no")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Climb again, aware of your body" && s.body === "Notice what it does, then come back.")
  assert.equal(entryText(r.state().log[r.state().log.length - 1]), "Plan: climb with awareness")
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "Did move 1 go?")
  r.pick("other")
  assert.equal(r.state().step, "stepBack")
  r.pick("link")
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "Do you have all the moves?")
  r.pick("missing")
  s = r.scr()
  assert.ok(s.kind === "chips" && s.title === "Which hand move is missing?" && s.chips.length === 8)
  r.chips("3")
  r.circle()
  r.pick("went")
  r.circle()
  r.pick("topped")
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "You topped it" && s.minor === null)
  assert.deepEqual(s.kind === "cards" && s.cards.map((c) => [c.label, c.art]), [["Climb it again", "again"], ["Finish the block", "finish"]])
  r.pick("again")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Climb from the start")
  assert.equal(say(summarize(r.state().log).sentence), "You topped it.")
  const ms = moments(r.state().log).map((m) => m.text)
  assert.ok(ms.includes("Move 3 missing") && ms.includes("Move 3 went") && ms.includes("Topped it") && ms.includes("Climbed aware of your body"))
  assert.equal(summarize(r.state().log).keys, null)
}

// ── The clock: "Film a good go" at 5 minutes left, the summary at 0:00 ──
{
  const T = (left: number | null, over: Partial<Timing> = {}): Timing => ({ left, total: 1200, lastFilmDone: false, ...over })
  const toWall: CoachEvent = { v: COACH_V, to: "workingAgain", plan: "beta", e: [{ k: "plan", plan: "beta" }] }
  assert.equal(timed(toWall, T(600)).to, "workingAgain")
  assert.equal(timed(toWall, T(300)).to, "lastFilm")
  assert.deepEqual(timed(toWall, T(300)).e, toWall.e)               // the answer is kept
  assert.equal(timed(toWall, T(300, { lastFilmDone: true })).to, "workingAgain")
  assert.equal(timed(toWall, T(300, { total: 480 })).to, "workingAgain")  // short block: no last film
  assert.equal(timed(toWall, T(0)).to, "summary")
  assert.equal(timed({ v: COACH_V, to: "lastGoes" }, T(-3)).to, "summary")
  // A question isn't cut short.
  assert.equal(timed({ v: COACH_V, to: "notice" }, T(0)).to, "notice")

  const on = (step: CoachState["step"], extra: Partial<CoachState> = {}): CoachState => ({ ...NOT_STARTED, started: true, step, ...extra })
  assert.equal(autoStep(on("working"), T(299)), "lastFilm")
  assert.equal(autoStep(on("working", { sawLastFilm: true }), T(299)), null)
  assert.equal(autoStep(on("stepBack"), T(299)), null)
  assert.equal(autoStep(on("lastGoes"), T(0)), "summary")
  assert.equal(autoStep(on("lastFilm"), T(0)), "summary")
  assert.equal(autoStep(on("checkIn"), T(0)), null)
  assert.equal(autoStep(NOT_STARTED, T(0)), null)

  // Last film → last goes → End now.
  const r = run(NEW)
  r.circle()
  r.events.push(autoEvent("lastFilm"))
  let s = r.scr()
  assert.ok(s.kind === "circle" && s.film === "last" && s.eyebrow === "5 minutes left" && s.title === "Film a good go")
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "circle" && s.circle === "End now" && s.title === "Watch the clock")
  assert.equal(r.state().sawLastFilm, true)
  r.circle()
  assert.equal(r.state().step, "summary")
  assert.deepEqual(moments(r.state().log).map((m) => m.text), ["Filmed your first go", "Filmed your last go"])
}

// ── ⋯ Skip time (Federico 2026-12-08): to the last 5 minutes, then the end ──
{
  const T = (left: number | null, over: Partial<Timing> = {}): Timing => ({ left, total: 1200, lastFilmDone: false, ...over })
  const on = (step: CoachState["step"], extra: Partial<CoachState> = {}): CoachState => ({ ...NOT_STARTED, started: true, step, ...extra })
  assert.equal(skipTarget(NOT_STARTED, T(900)), null)
  assert.equal(skipTarget(on("working"), T(null)), null)
  assert.equal(skipTarget(on("stepBack"), T(900)), "lastFilm")             // mid-question too
  assert.equal(skipTarget(on("working"), T(300)), "summary")
  assert.equal(skipTarget(on("working", { sawLastFilm: true }), T(900)), "summary")
  assert.equal(skipTarget(on("working"), T(400, { total: 480 })), "summary")  // too short for a last film
  assert.equal(skipTarget(on("summary"), T(900)), null)
  assert.deepEqual(skipEvent("lastFilm", 912), { v: COACH_V, to: "lastFilm", auto: true, skip: 612 })
  assert.deepEqual(skipEvent("summary", 240), { v: COACH_V, to: "summary", auto: true, skip: 240 })
  assert.deepEqual(skipEvent("summary", -2), { v: COACH_V, to: "summary", auto: true })

  // In the flow: skip to "Film a good go", film, then skip to the end.
  const r = run(NEW)
  r.circle()
  r.events.push(skipEvent("lastFilm", 1100))
  let s = r.scr()
  assert.ok(s.kind === "circle" && s.film === "last" && s.title === "Film a good go")
  assert.equal(skipTarget(r.state(), T(300)), "summary")
  r.circle()
  r.events.push(skipEvent("summary", 280))
  assert.equal(r.state().step, "summary")
  assert.equal(skippedSeconds([null, ...r.events, { not: "an event" }]), 800 + 280)
  // Back undoes the skip like a tap (the block gives the seconds back).
  r.back()
  assert.equal(r.state().step, "lastGoes")
}

// ── Session 2: welcome back, one go from the start, how far ──
{
  const last: LastTime = { kind: "move", n: 4, keys: ["hip", "body"] }
  const r = run({ ...NEW, session: 6, last })
  let s = r.scr()
  assert.ok(s.kind === "recap" && s.eyebrow === "Techo negro · session 6" && s.title === "Welcome back")
  assert.equal(s.kind === "recap" && say(s.line), "You fell on move 4.")
  assert.equal(s.kind === "recap" && s.remember, "hip position and body tension")
  r.recap()
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "One go from the start" && s.film === "first")
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "How far did you get?")
  assert.deepEqual(s.kind === "cards" && s.cards.map((c) => c.label), ["Past move 4", "Fell on move 4 again"])
  assert.equal(s.kind === "cards" && s.minor?.label, "I fell before move 4")
  r.pick("again")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Work move 4 from move 3" && s.body === "Remember hip position and body tension.")
  r.circle()
  s = r.scr()
  assert.ok(s.kind === "cards" && s.title === "Did move 4 go?")
  // Fell before move 4: moves 1 to 3 only.
  r.back(); r.back()
  r.pick("before")
  s = r.scr()
  assert.ok(s.kind === "chips" && s.title === "On which hand move did you fall?" && s.eyebrow === "Go 1")
  assert.deepEqual(s.kind === "chips" && s.chips.map((c) => c.id), ["1", "2", "3"])
  r.chips("2")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Focus on move 2" && s.body === "Remember hip position and body tension.")
  // Past move 4 → keep linking.
  r.back(); r.back()
  r.pick("past")
  s = r.scr()
  assert.ok(s.kind === "circle" && s.title === "Keep linking" && s.body === null)
  assert.equal(say(summarize(r.state().log).sentence), "Next time, keep linking from the start.")
}

// Session 2 after a plan or a top: the recap says so, and "how far" asks top or fall.
{
  assert.equal(say(recapSentence({ kind: "plan", plan: "beta", keys: [] })), "Your plan: try another beta.")
  assert.equal(say(recapSentence({ kind: "went", n: 6, keys: [] })), "You got move 6.")
  assert.equal(say(recapSentence({ kind: "topped", keys: [] })), "You topped it.")
  assert.equal(say(recapSentence({ kind: "linking", keys: [] })), "You had all the moves.")
  const r = run({ ...NEW, session: 3, last: { kind: "plan", plan: "beta", keys: [] } })
  r.recap()
  r.skip()
  const s = r.scr()
  assert.deepEqual(s.kind === "cards" && s.cards.map((c) => c.id), ["topped", "fell"])
  assert.equal(s.kind === "cards" && s.minor, null)
  // No "fell before" at move 1.
  const r1 = run({ ...NEW, session: 2, last: { kind: "move", n: 1, keys: [] } })
  r1.recap(); r1.skip()
  const s1 = r1.scr()
  assert.equal(s1.kind === "cards" && s1.minor, null)
}

// ── The next-time sentence ──
{
  const nt = (log: Entry[]) => say(nextTimeSentence(nextTimeOf(log)))
  assert.equal(nt([]), "Next time, keep going.")
  assert.equal(nt([{ k: "move", n: 3 }, { k: "went" }]), "Next time, link move 3 in.")
  assert.equal(nt([{ k: "went" }]), "Next time, link it in.")
  assert.equal(nt([{ k: "allMoves" }]), "Next time, keep linking from the start.")
  assert.equal(nt([{ k: "move", n: 5 }, { k: "plan", plan: "nextMove" }, { k: "move", n: 6 }]), "Next time, work move 6.")
  assert.equal(nt([{ k: "plan", plan: "nextMove" }]), "Next time, work the next move.")
  assert.equal(nt([{ k: "plan", plan: "fewTries" }]), "Next time, climb aware of your body.")
  assert.equal(nt([{ k: "missing", n: 2 }, { k: "topped" }, { k: "again" }]), "You topped it.")
  assert.equal(planTitle("fromBefore", 1), "Focus on move 1")
  assert.equal(planTitle("nextMove", null), "Work the next move")
}

// ── The project list ──
const DAY = 86400000
const NOW = Date.UTC(2026, 11, 8, 17)
const sessionLog: Entry[] = [
  { k: "film", filmed: true }, { k: "stepBack" }, { k: "single" }, { k: "move", n: 4 }, { k: "aware", yes: false },
  { k: "plan", plan: "fewTries" }, { k: "stepBack" }, { k: "went" }, { k: "keys", keys: ["hip"] },
  { k: "plan", plan: "adjust" }, { k: "missing", n: 4 },
]
{
  let l: ProjectList = listAfterSession(EMPTY_LIST, NEW, sessionLog, 1, NOW)
  assert.equal(l.projects.length, 1)
  let p = l.projects[0]
  assert.deepEqual([p.name, p.colour, p.wall, p.count, p.clips, p.adjust], ["Techo negro", "black", "overhang", 1, 1, 1])
  assert.deepEqual(p.last, { kind: "move", n: 4, keys: ["hip"] })
  assert.deepEqual(p.aware, { yes: 0, no: 1 })
  assert.deepEqual(p.keys, { hip: 1 })
  // A second block the same day is the same session.
  l = listAfterSession(l, NEW, [{ k: "keys", keys: ["hip", "body"] }, { k: "plan", plan: "adjust" }], 0, NOW + 3600000)
  p = l.projects[0]
  assert.equal(p.count, 1)
  assert.deepEqual(p.keys, { hip: 2, body: 1 })
  assert.equal(p.adjust, 2)
  // Another day, another project: it goes first; "another beta" resets the streak.
  const other: ProjectStart = { pid: "p2", name: "La rampa", colour: "red", wall: "slab", session: 1, last: null }
  l = listAfterSession(l, other, [{ k: "plan", plan: "adjust" }], 0, NOW + DAY)
  l = listAfterSession(l, { ...NEW, session: 2, colour: "black" }, [{ k: "plan", plan: "beta" }], 0, NOW + 2 * DAY)
  assert.deepEqual(l.projects.map((x) => x.id), ["p1", "p2"])
  assert.equal(l.projects[0].adjust, 0)
  assert.equal(l.projects[0].count, 2)

  // Home cards and the sheet.
  const cards = homeProjects(l)
  assert.deepEqual(cards.map((c) => [c.name, c.chip, say(c.next), c.keys]), [
    ["Techo negro", "Black · Overhang", "Next time, try another beta.", "hip position and body tension"],
    ["La rampa", "Red · Slab", "Next time, keep micro-adjusting.", null],
  ])
  const rows = projectRows(l, "")
  assert.deepEqual(rows.map((r) => r.meta), ["Overhang · 2 sessions · 10 Dec", "Slab · 1 session · 9 Dec"])
  assert.deepEqual(projectRows(l, "ram").map((r) => r.name), ["La rampa"])

  // Topped: off the Home cards, still in the sheet.
  l = listAfterSession(l, other, [{ k: "topped" }], 0, NOW + 3 * DAY)
  assert.deepEqual(homeProjects(l).map((c) => c.name), ["Techo negro"])
  assert.ok(projectRows(l, "").find((r) => r.name === "La rampa")?.meta.endsWith("Topped"))

  // Settings › Projects: not topped, then topped (no "Topped" tag there).
  const groups = projectGroups(l)
  assert.deepEqual(groups.open.map((r) => r.name), ["Techo negro"])
  assert.deepEqual(groups.topped.map((r) => [r.name, r.meta.endsWith("Topped")]), [["La rampa", false]])
  const techo = l.projects.find((x) => x.name === "Techo negro")!
  const rampa = l.projects.find((x) => x.name === "La rampa")!
  const detail = projectDetail(techo)
  assert.equal(detail.chip, "Black · Overhang · 2 sessions")
  assert.equal(detail.holds, "Black holds · Overhang")
  assert.match(detail.since, /^2 sessions · since \d{1,2} [A-Z][a-z]{2}$/)
  assert.deepEqual(detail.days.map((d) => d.label), ["Session 2", "Session 1 · new"])
  assert.match(detail.days[0].day, /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/)
  assert.equal(say(projectDetail(rampa).next).startsWith("Topped on "), true)

  // Round trip; an unknown or old shape is empty.
  assert.deepEqual(parseProjectList(serializeProjectList(l)), l)
  assert.deepEqual(parseProjectList('{"v":1,"current":null}'), EMPTY_LIST)
  assert.deepEqual(parseProjectList("not json"), EMPTY_LIST)

  // Home messages.
  const msgs = projectMessages(l, NOW + 4 * DAY).map((m) => m.key)
  assert.ok(msgs.includes("pg-topped") && msgs.includes("pg-key"))
  assert.ok(!msgs.includes("pg-aware"))
  const unaware = { ...l, recentAware: [false, true, false, false] }
  assert.ok(projectMessages(unaware, NOW).some((m) => m.key === "pg-aware" && m.text.includes("Step back more often")))
  // Micro-adjusting picked twice since the last beta (Federico 2026-12-08).
  const adjusting = (n: number): ProjectList => ({ ...l, projects: l.projects.map((x) => (x.id === "p1" ? { ...x, adjust: n } : x)) })
  assert.ok(projectMessages(adjusting(2), NOW).some((m) => m.text === "Focusing on micro-adjustments doesn't seem to be working on Techo negro. *Perhaps try another beta*, if there is one."))
  assert.ok(!projectMessages(adjusting(1), NOW).some((m) => m.key === "pg-adjust"))
  assert.ok(!projectMessages(l, NOW + 30 * DAY).some((m) => m.key === "pg-topped"))
  // The coach reads the same notes about the athlete (their Stats tab).
  const coach = projectMessages(l, NOW + 4 * DAY, "coach")
  assert.match(coach.find((m) => m.key === "pg-topped")!.text, /^They topped \*La rampa\*\. Time for a new project\.$/)
  assert.match(coach.find((m) => m.key === "pg-key")!.text, /^Their key lately: \*/)
  assert.equal(projectMessages(unaware, NOW, "coach").find((m) => m.key === "pg-aware")!.text, "They often climb without noticing their body. *Remind them to step back more often.*")
  assert.equal(
    projectMessages(adjusting(2), NOW, "coach").find((m) => m.key === "pg-adjust")!.text,
    projectMessages(adjusting(2), NOW).find((m) => m.key === "pg-adjust")!.text,
  )
}

// ── Two Project blocks in one workout: two projects; starting a project ──
{
  const T0 = new Date(2026, 11, 8, 18, 0).getTime()
  const A = run({ pid: "a", name: "Techo negro", colour: "black", wall: "overhang", session: 1, last: null })
  A.circle(); A.circle(); A.pick("single"); A.chips("4"); A.pick("yes"); A.chips("hip"); A.pick("beta")
  const B = run({ pid: "b", name: "La rampa", colour: "red", wall: "slab", session: 1, last: null })
  B.skip(); B.circle(); B.pick("link"); B.pick("all")
  // As the workout logs them: one attempt per tap, block 1 and block 3.
  const attempts = [
    ...A.events.map((pe, i) => ({ blockIndex: 1, pe, timestamp: T0 + i * 1000, ...(i === 1 ? { videoId: "v1" } : {}) })),
    { blockIndex: 2, timestamp: T0 + 50_000 },
    ...B.events.map((pe, i) => ({ blockIndex: 3, pe, timestamp: T0 + 100_000 + i * 1000 })),
  ]
  const ra = coachRun(attempts, 1)!
  const rb = coachRun(attempts, 3)!
  assert.equal(coachRun(attempts, 2), null)
  assert.equal(ra.clips, 1)
  assert.equal(ra.start.name, "Techo negro")
  const l = listAfterRuns(EMPTY_LIST, [ra, rb], T0)
  assert.deepEqual(l.projects.map((p) => p.name), ["La rampa", "Techo negro"])
  assert.equal(say(homeProjects(l)[1].next), "Next time, try another beta.")
  assert.equal(coachLine(A.events, 1), "Techo negro · next time, try another beta · 🎥 1")
  assert.equal(coachLine(B.events, 0), "La rampa · next time, keep linking from the start")

  // Picking from the list: session N and last time's recap; again today =
  // the same session; a new name = session 1 with the new id; a typed name
  // that exists = that project.
  const tomorrow = T0 + 86400000
  const cont = projectStart(l, { pid: "a", name: "Techo negro", colour: "black", wall: "overhang" }, tomorrow, "new")
  assert.equal(cont.pid, "a")
  assert.equal(cont.session, 2)
  assert.equal(cont.last?.kind, "plan")
  assert.equal(startEvent(cont).to, "recap")
  assert.equal(projectStart(l, { pid: "a", name: "Techo negro", colour: "black", wall: "overhang" }, T0 + 3600_000, "new").session, 1)
  const typed = projectStart(l, { pid: null, name: "  la RAMPA ", colour: "blue", wall: "vertical" }, tomorrow, "new")
  assert.equal(typed.pid, "b")
  assert.equal(typed.colour, "blue")
  const fresh = projectStart(l, { pid: null, name: "El dedo", colour: "yellow", wall: "vertical" }, tomorrow, "new-id")
  assert.deepEqual([fresh.pid, fresh.session, fresh.last], ["new-id", 1, null])
  assert.equal(startEvent(fresh).to, "film")
  // The colour / wall picked today go on the project.
  const moved = listAfterSession(l, typed, [{ k: "film", filmed: true }], 0, tomorrow)
  assert.equal(moved.projects[0].colour, "blue")
  assert.equal(moved.projects[0].sessions.length, 2)
  assert.equal(moved.projects[0].sessions[1][0], dayNumber(tomorrow))
}

// ── Worst case size on the users row ──
{
  let l = EMPTY_LIST
  const longLog: Entry[] = []
  for (let i = 0; i < 40; i++) longLog.push({ k: "keys", keys: ["foot", "hip", "body", "contact", "timing", "focus", "breathing"] }, { k: "aware", yes: i % 2 === 0 })
  for (let p = 0; p < MAX_PROJECTS + 3; p++) {
    for (let d = 0; d < MAX_SESSIONS + 5; d++) {
      l = listAfterSession(l, { pid: `id-${"x".repeat(30)}-${p}`, name: "N".repeat(40), colour: "yellow", wall: "overhang", session: d + 1, last: null },
        [...longLog, { k: "plan", plan: "nextMove" }, { k: "move", n: 12 }], 3, NOW + (p * 100 + d) * DAY)
    }
  }
  const size = serializeProjectList(l).length
  assert.equal(l.projects.length, MAX_PROJECTS)
  assert.ok(size < 10000, `worst case ${size} characters`)
  console.log(`  worst case: ${size} characters`)
}

console.log("projectCoach: all tests passed")
