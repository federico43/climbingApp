import type { SessionRow } from "@/services/BoulderGraphService"
import { adaptationColor } from "@/utils/adaptations"
import { isDensityTest } from "@/utils/athleteStatsData"
import { findBlockRuns } from "@/utils/blockHistory"
import { colourIndex, colourLabel } from "@/utils/boulderColours"
import { DENSITY_BLOCK_TYPE, densityClimbs, type DensityClimb } from "@/utils/densityFlash"
import { attemptGrades } from "@/utils/progression/fourByFour"
import { fallReasonLabel } from "@/utils/progression/projectBouldering"
import { projectChoices, type ChoiceStep } from "@/utils/projectChoices"
import { currentMove, isCoachEvent, nextTimeOf, summarize, type Entry, type Sentence } from "@/utils/projectCoach"
import { coachRun, colourName, dayNumber, wallName } from "@/utils/projects"
import {
  EXPLORATION_MAX_TRIES, formatPoints, lastExploration, summarizeExploration, wallLabel, wentWellLabel,
  type ExplorationRoute, type ExplorationSummary,
} from "@/utils/routeExploration"
import { findScSessions, type ScSessionEntry } from "@/utils/scHistory"
import { withoutRedoneRounds } from "@/utils/scRedo"
import { FORM_LABEL, reviewExercise, type ExerciseReview, type ScReviewLog, type Verdict } from "@/utils/scReview"
import { isSprayBlock } from "@/utils/sprayBlocks"

// The coach's review of one finished workout (canvas "Coach workout review",
// Federico 2026-12-25, https://claude.ai/artifact/VtrXQvN3C5BcaTSPNyQfor):
// what needs a look, the clips, what the athlete wrote, then each block
// against the last time it was done. Pure: the page
// (components/coach/SessionReview.tsx) loads the rows and draws this.

export type ChipTone = "up" | "same" | "down"
export interface ReviewChip { text: string; tone: ChipTone }
export interface ReviewLook { title: string; line: string; block: number }
export interface ReviewClip { videoId: string; label: string; block: number }
export interface ReviewWord { text: string; from: string }

export interface ReviewColour { colour: string; title: string; lines: string[] }
export interface ReviewSet { label: string; grades: string[]; tops: string }
export interface ReviewScExercise {
  name: string
  today: string
  last: string | null
  answers: string | null
  chip: ReviewChip | null
  verdict: Verdict | null
}

export type ReviewBody =
  | { kind: "exploration"; colours: ReviewColour[]; wrong: string[] | null; well: string[] | null }
  | { kind: "project"; about: string; next: Sentence; keys: string | null; steps: ChoiceStep[] }
  | { kind: "fourByFour"; sets: ReviewSet[]; last: ReviewSet | null }
  | { kind: "strength"; exercises: ReviewScExercise[] }
  // Its clips (the constraint warm-ups).
  | { kind: "clips" }
  // Everything else keeps the full log it always had.
  | { kind: "log" }
  | { kind: "none" }

export interface ReviewBlock {
  index: number
  name: string
  seconds: number
  color: string
  line: string
  // The colours climbed, one per boulder (4x4), on the closed row too.
  grades: string[]
  chip: ReviewChip | null
  body: ReviewBody
}

export interface SessionReview {
  looks: ReviewLook[]
  clips: ReviewClip[]
  words: ReviewWord[]
  blocks: ReviewBlock[]
}

// How many sessions in a row on the same move make a project "stuck".
export const STUCK_SESSIONS = 3

const parse = (raw: string | undefined, empty: any) => { try { return JSON.parse(raw || "") ?? empty } catch { return empty } }
const parseList = (raw: string | undefined): any[] => { const x = parse(raw, []); return Array.isArray(x) ? x : [] }
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const round1 = (n: number) => Math.round(n * 10) / 10
const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`)

// The athlete's sessions before this one, newest first. `null` history (not
// loaded, or it couldn't be) = no comparisons.
export function sessionsBefore(session: SessionRow, all: SessionRow[]): SessionRow[] {
  return all
    .filter((s) => s.$id !== session.$id && s.$createdAt < session.$createdAt)
    .sort((a, b) => (a.$createdAt < b.$createdAt ? 1 : -1))
}

interface BlockContext {
  block: any
  index: number
  attempts: any[]
  session: SessionRow
  before: SessionRow[] | null
  flashLevel?: string | null
}

interface BlockResult { line: string; grades?: string[]; chip?: ReviewChip | null; body: ReviewBody; looks?: Omit<ReviewLook, "block">[] }

export function buildSessionReview({ session, before, flashLevel }: {
  session: SessionRow
  before: SessionRow[] | null
  flashLevel?: string | null
}): SessionReview {
  const protocol = parseList(session.protocol)
  const attempts = withoutRedoneRounds(parseList(session.attempts))
  const durations = parse(session.blockDurations ?? undefined, {})
  const out: SessionReview = { looks: [], clips: [], words: [], blocks: [] }

  protocol.forEach((block, index) => {
    const own = attempts.filter((a) => a?.blockIndex === index)
    const name = blockName(block)
    const r = readBlock({ block, index, attempts: own, session, before, flashLevel })
    out.blocks.push({
      index, name, seconds: Number(durations[index] ?? 0) || 0, color: adaptationColor(block ?? {}),
      line: r.line, grades: r.grades ?? [], chip: r.chip ?? null, body: r.body,
    })
    out.looks.push(...(r.looks ?? []).map((l) => ({ ...l, block: index })))
    out.clips.push(...clipsOfBlock(own, name, index))
    out.words.push(...wordsOfBlock(own, block, name))
  })
  return out
}

function blockName(block: any): string {
  return block?.blockName || upperFirst(String(block?.type ?? "Block").split("_").join(" "))
}

function readBlock(c: BlockContext): BlockResult {
  const type = c.block?.type
  if (type === "constraint_warmup") return readWarmup(c)
  const spray = isSprayBlock(c.block)
  if (c.block?.coached && !spray) return { line: "Run by the coach", body: { kind: type === "sequence" && c.attempts.some((a) => a.routeId) ? "log" : "none" } }
  if (type === "free_session") {
    const clips = c.attempts.filter((a) => a.videoId).length
    const notes = c.attempts.filter((a) => a.notes).length
    return {
      line: [clips ? plural(clips, "clip") : "", notes ? plural(notes, "note") : ""].filter(Boolean).join(", ") || "No note added",
      body: { kind: clips || notes ? "log" : "none" },
    }
  }
  if (c.attempts.length === 0) return { line: "Nothing logged", body: { kind: "none" } }
  if (type === "route_exploration") return readExploration(c)
  if (type === "project_bouldering" && c.attempts.some((a) => isCoachEvent(a.pe))) return readProject(c)
  if (type === "four_by_four") return readFourByFour(c)
  if (type === DENSITY_BLOCK_TYPE) {
    const climbs = densityClimbs(c.attempts)
    if (climbs.length > 0) return readDensity(c, climbs)
  }
  if (type === "strength_conditioning") return readStrength(c)
  const tries = c.attempts.filter((a) => !spray || a.routeId)
  const sent = tries.filter((a) => a.success).length
  return { line: tries.length ? `${sent} of ${tries.length} sent.` : "Nothing logged", body: { kind: tries.length ? "log" : "none" } }
}

// ─── Constraint warm-up ───────────────────────────────────────────────────────

const isUnlinked = (a: any) => a?.type === "constraint_warmup" && !!a.video && !a.videoId

function readWarmup(c: BlockContext): BlockResult {
  const n = c.attempts.length
  if (n === 0) return { line: "Warm-up", body: { kind: "none" } }
  const colour = c.block.level ? `${colourLabel(String(c.block.level).toLowerCase())} ` : ""
  const clips = c.attempts.filter((a) => a.videoId).length
  const loose = c.attempts.filter(isUnlinked).length
  return {
    line: [`${n} ${colour}${n === 1 ? "boulder" : "boulders"}.`, clips ? `${plural(clips, "clip")}.` : "", loose ? `${plural(loose, "clip")} filmed, not found here.` : ""].filter(Boolean).join(" "),
    body: { kind: clips ? "clips" : "none" },
  }
}

export interface WarmupVideo { $id: string; $createdAt: string; blockType?: string | null; grade?: string | null; projectName?: string | null; imported?: boolean | null }

const UPLOAD_WINDOW_MS = 24 * 3600000

// Warm-up clips from before they were linked to their boulder (2026-12-29).
export const hasUnlinkedWarmups = (session: SessionRow): boolean => parseList(session.attempts).some(isUnlinked)

// The same session with those clips linked. They upload in the order they were
// filmed, so they are paired in that order, and only when it's clear: as many
// clips as filmed boulders, each up after its boulder and at its colour. A
// clip under the wrong constraint is worse than none.
export function linkWarmupClips(session: SessionRow, videos: WarmupVideo[]): SessionRow {
  const attempts = parseList(session.attempts)
  const filmed = attempts.filter(isUnlinked).sort((a, b) => a.timestamp - b.timestamp)
  if (filmed.length === 0) return session
  const start = filmed[0].timestamp
  const up = videos
    .map((v) => ({ v, at: Date.parse(v.$createdAt) }))
    .filter(({ v, at }) => v.blockType === "constraint_warmup" && !v.projectName && !v.imported && at >= start && at < start + UPLOAD_WINDOW_MS)
    .sort((a, b) => a.at - b.at)
  const protocol = parseList(session.protocol)
  const clear = up.length === filmed.length && filmed.every((a, i) =>
    up[i].at >= a.timestamp && String(up[i].v.grade ?? "") === String(protocol[a.blockIndex]?.level ?? ""))
  if (!clear) return session
  const ids = new Map(filmed.map((a, i) => [a, up[i].v.$id]))
  return { ...session, attempts: JSON.stringify(attempts.map((a) => (ids.has(a) ? { ...a, videoId: ids.get(a) } : a))) }
}

// ─── Clips and words ──────────────────────────────────────────────────────────

function clipsOfBlock(attempts: any[], name: string, block: number): ReviewClip[] {
  const clips = attempts.filter((a) => typeof a.videoId === "string" && a.videoId)
  return clips.map((a, i) => {
    const film = Array.isArray(a.pe?.e) ? a.pe.e.find((x: any) => x?.k === "film") : null
    const label = film ? (film.last ? "A good go, at the end" : "First go") : clips.length > 1 ? `${name} · ${i + 1}` : name
    return { videoId: a.videoId, label, block }
  })
}

function wordsOfBlock(attempts: any[], block: any, name: string): ReviewWord[] {
  const words: ReviewWord[] = []
  const add = (text: unknown, from: string) => {
    if (typeof text === "string" && text.trim()) words.push({ text: text.trim(), from })
  }
  // A boulder log's notes are the app's own ("Blue · Flash"), not their words.
  if (block?.type === DENSITY_BLOCK_TYPE) return words
  for (const a of attempts) {
    if (block?.type === "route_exploration") {
      add(a.notes, `${name} · went wrong`)
      add(a.wellNotes, `${name} · went well`)
    } else {
      add(a.notes, block?.type === "free_session" && block.notePrompt ? `${name} · ${block.notePrompt}` : name)
    }
    add(a.scData?.notes, a.scData?.exerciseName ?? name)
    add(a.scReview?.improve, `${a.scReview?.exerciseName ?? name} · to improve`)
  }
  return words
}

// ─── Route exploration ────────────────────────────────────────────────────────

function readExploration(c: BlockContext): BlockResult {
  const sum = summarizeExploration(c.attempts)
  if (sum.routes.length === 0) return { line: "No routes logged", body: { kind: "none" } }
  const last = c.before ? lastExploration(c.before)?.summary ?? null : null
  const hardestFirst = [...sum.byColour].reverse()
  const line = `${formatPoints(sum.points)} points${last ? `, last time ${formatPoints(last.points)}` : ""}. `
    + `${hardestFirst.map((b) => `${colourLabel(b.colour)} ${b.sent}/${b.tried}`).join(", ")}.`
  return {
    line,
    chip: !c.before ? null : !last ? { text: "First time", tone: "same" } : deltaChip(round1(sum.points - last.points), "pt"),
    body: {
      kind: "exploration",
      colours: hardestFirst.map((b) => ({
        colour: b.colour,
        title: `${colourLabel(b.colour)} · ${b.sent} of ${b.tried}`,
        lines: goLines(sum.routes.filter((r) => r.colour === b.colour)),
      })),
      wrong: sum.answered ? sum.reasons.map(fallReasonLabel) : null,
      well: sum.wellAsked ? sum.wentWell.map(wentWellLabel) : null,
    },
    looks: explorationLooks(sum, c.flashLevel),
  }
}

// "Flash: Placa 1, Slab." "Go 2: Placa 2." "Not sent: Desplome."
function goLines(routes: ExplorationRoute[]): string[] {
  const groups = new Map<string, string[]>()
  const goOf = (r: ExplorationRoute) => (r.sent ? r.tries : 99)
  for (const r of [...routes].sort((a, b) => goOf(a) - goOf(b))) {
    const label = !r.sent ? "Not sent" : r.tries <= 1 ? "Flash" : `Go ${r.tries}`
    groups.set(label, [...(groups.get(label) ?? []), wallLabel(r.wall)])
  }
  return [...groups].map(([label, walls]) => `${label}: ${walls.join(", ")}.`)
}

// A route at their flash colour or easier that didn't go.
function explorationLooks(sum: ExplorationSummary, flashLevel?: string | null): Omit<ReviewLook, "block">[] {
  const flash = colourIndex(flashLevel)
  if (flash < 0) return []
  const missed = sum.routes.filter((r) => !r.sent && colourIndex(r.colour) >= 0 && colourIndex(r.colour) <= flash)
  if (missed.length === 0) return []
  const why = sum.reasons.length ? ` ${upperFirst(sum.reasons.map((r) => lowerFirst(fallReasonLabel(r))).join(", "))}.` : ""
  if (missed.length === 1) {
    const r = missed[0]
    const level = colourIndex(r.colour) === flash ? "Their flash colour" : "Easier than their flash colour"
    return [{ title: `${colourLabel(r.colour)} in ${wallLabel(r.wall)} didn’t go`, line: `${level}, ${Math.max(r.tries, EXPLORATION_MAX_TRIES)} goes.${why}` }]
  }
  return [{
    title: `${missed.length} routes they usually flash didn’t go`,
    line: `${upperFirst(andList(missed.map((r) => `${colourLabel(r.colour)} in ${wallLabel(r.wall)}`)))}.${why}`,
  }]
}

function deltaChip(delta: number, unit: string): ReviewChip {
  if (delta === 0) return { text: "Same", tone: "same" }
  const n = Math.abs(delta)
  return { text: `${delta > 0 ? "▲" : "▼"} ${formatPoints(n)} ${unit}${n === 1 ? "" : "s"}`, tone: delta > 0 ? "up" : "down" }
}

// ─── Density test (and any Boulder Logger) ────────────────────────────────────

// The body is the log's own view: colours, walls, every boulder. A Density
// test is also compared with the one before it.
function readDensity(c: BlockContext, climbs: DensityClimb[]): BlockResult {
  const tops = climbs.filter((b) => b.sent).length
  const flashes = climbs.filter((b) => b.sent && b.tries === 1).length
  const line = `${tops} of ${climbs.length} sent, ${flashes} flashed.`
  if (!isDensityTest(c.block) || !c.before) return { line, body: { kind: "log" } }
  for (const s of c.before) {
    const index = parseList(s.protocol).findIndex(isDensityTest)
    if (index < 0) continue
    const last = densityClimbs(parseList(s.attempts).filter((a) => a?.blockIndex === index))
    if (last.length === 0) continue
    return { line, chip: deltaChip(tops - last.filter((b) => b.sent).length, "top"), body: { kind: "log" } }
  }
  return { line, chip: { text: "First time", tone: "same" }, body: { kind: "log" } }
}

// ─── Project bouldering ───────────────────────────────────────────────────────

// The move a session ended on, null once it went, linked or topped.
function endedOn(log: Entry[]): number | null {
  const kind = nextTimeOf(log).kind
  return kind === "move" || kind === "plan" ? currentMove(log) : null
}

interface PastRun { day: number; log: Entry[] }

// Earlier days on the same project, newest first (one per day).
function pastRuns(before: SessionRow[], pid: string, today: number): PastRun[] {
  const out: PastRun[] = []
  for (const s of before) {
    const attempts = parseList(s.attempts)
    const blocks = [...new Set(attempts.map((a) => a?.blockIndex))].sort((a, b) => b - a)
    for (const i of blocks) {
      const run = coachRun(attempts.filter((a) => a), i)
      if (!run || run.start.pid !== pid || run.log.length === 0) continue
      const day = dayNumber(run.at || Date.parse(s.$createdAt))
      if (day !== today && !out.some((r) => r.day === day)) out.push({ day, log: run.log })
    }
  }
  return out
}

function readProject(c: BlockContext): BlockResult {
  const run = coachRun(c.attempts, c.index)
  if (!run) return { line: "Nothing logged", body: { kind: "none" } }
  const { start, log } = run
  const sum = summarize(log)
  const next = `${sum.sentence.pre}${sum.sentence.hi}${sum.sentence.post}`
  const past = c.before ? pastRuns(c.before, start.pid, dayNumber(run.at || Date.parse(c.session.$createdAt))) : []
  const move = endedOn(log)
  // The phone kept how the last session ended; older ones are in the history.
  const lastMove = past.length ? endedOn(past[0].log) : start.last?.kind === "move" || start.last?.kind === "plan" ? start.last.n ?? null : null

  const looks: Omit<ReviewLook, "block">[] = []
  if (move != null) {
    let sessions = 1
    for (const p of past) { if (endedOn(p.log) !== move) break; sessions++ }
    if (sessions >= STUCK_SESSIONS) {
      looks.push({ title: `${start.name || "Their project"} is stuck on move ${move}`, line: `${sessions} sessions in a row ended on it. ${next}` })
    }
  }

  let chip: ReviewChip | null = null
  if (sum.next.kind === "topped") chip = { text: "Topped", tone: "up" }
  else if (start.session <= 1) chip = { text: "New project", tone: "same" }
  else if (sum.next.kind === "linking") chip = { text: "All the moves", tone: "up" }
  else if (lastMove != null && sum.next.kind === "went") chip = { text: "▲ Move went", tone: "up" }
  else if (lastMove != null && move != null && move > lastMove) chip = { text: `▲ ${plural(move - lastMove, "move")}`, tone: "up" }
  else if (lastMove != null && move === lastMove) chip = { text: "Same move", tone: "same" }

  return {
    line: `${start.name || "Project"}. ${next}`,
    chip,
    body: {
      kind: "project",
      about: [colourName(start.colour), wallName(start.wall), start.session <= 1 ? "New project" : `Session ${start.session}`].join(" · "),
      next: sum.sentence, keys: sum.keys, steps: projectChoices(log),
    },
    looks,
  }
}

// ─── 4x4 ──────────────────────────────────────────────────────────────────────

const setTops = (a: any, n: number): number => (typeof a?.scData?.tops === "number" ? a.scData.tops : n)

// "2 Yellow, 2 Green", hardest first.
export function gradesText(grades: string[]): string {
  const colours = [...new Set(grades)].sort((a, b) => colourIndex(b) - colourIndex(a))
  return colours.map((c) => `${grades.filter((g) => g === c).length} ${colourLabel(c)}`).join(", ")
}

function readFourByFour(c: BlockContext): BlockResult {
  const n = c.block.bouldersPerSet ?? 4
  const sets: ReviewSet[] = c.attempts.map((a, i) => ({
    label: `Set ${a.scData?.set ?? i + 1}`, grades: attemptGrades(a, n) ?? [], tops: `${setTops(a, n)} of ${n}`,
  }))
  const tops = c.attempts.reduce((t, a) => t + setTops(a, n), 0)
  const possible = c.attempts.length * n
  const first = sets[0].grades
  const end = sets[sets.length - 1].grades
  const colours = !first.length ? "" : first.join() === end.join() ? ` ${gradesText(first)}.` : ` ${gradesText(first)}, then ${gradesText(end)}.`

  const past = c.before ? findBlockRuns(c.before, c.block)[0] ?? null : null
  let last: ReviewSet | null = null
  let chip: ReviewChip | null = null
  if (past) {
    const pn = past.block?.bouldersPerSet ?? 4
    const pTops = past.attempts.reduce((t, a) => t + setTops(a, pn), 0)
    const grades = attemptGrades(past.attempts[past.attempts.length - 1], pn) ?? []
    const pPossible = past.attempts.length * pn
    last = { label: "Last time", grades, tops: `${pTops} of ${pPossible}` }
    // Harder colours first, then tops at the same colours.
    const level = (g: string[]) => g.reduce((t, x) => t + Math.max(0, colourIndex(x)), 0)
    const harder = end.length === grades.length ? level(end) - level(grades) : 0
    if (harder !== 0) chip = { text: harder > 0 ? "▲ Harder" : "▼ Easier", tone: harder > 0 ? "up" : "down" }
    else if (possible === pPossible) chip = deltaChip(tops - pTops, "top")
  } else if (c.before) chip = { text: "First time", tone: "same" }

  return { line: `${tops} of ${possible} tops.${colours}`, grades: end, chip, body: { kind: "fourByFour", sets, last } }
}

// ─── Strength & conditioning ──────────────────────────────────────────────────

const sameId = (ex: any, id?: string) => !!id && (ex?.exerciseId === id || (ex?.levels ?? []).some((l: any) => l?.exerciseId === id))
const prescribedFor = (d: any, exercises: any[]) =>
  exercises.find((ex) => sameId(ex, d.exerciseId)) ?? exercises.find((ex) => ex?.name === d.exerciseName)

// One round's amount: both sides as one number, "11/12" when they differ.
function amountText(d: any): string | null {
  if (d.repsCompleted != null && d.repsCompleted !== "") return String(d.repsCompleted)
  if (d.repsLeft == null && d.repsRight == null) return null
  const l = d.repsLeft ?? "–", r = d.repsRight ?? "–"
  return String(l) === String(r) ? String(l) : `${l}/${r}`
}

function weightText(d: any): string {
  const unit = d.weightUnit ?? "kg"
  const l = d.weight || d.weightLeft, r = d.weight || d.weightRight
  if (!Number(l) && !Number(r)) return ""
  return String(l) === String(r) ? `${l} ${unit}` : `${l || 0}/${r || 0} ${unit}`
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

// "12 · 12 · 11 each side · 12 kg · RPE 8"; a weight that changed is said
// with its rounds: "12 at 10 kg, 12 · 11 at 12 kg".
export function roundsText(rounds: any[], seconds: boolean): string {
  const series = rounds.filter((d) => d.seriesDone != null)
  if (series.length) return [`${series.map((d) => d.seriesDone).join(" · ")} series`, series[0].edge].filter(Boolean).join(" · ")
  const logged = rounds.map((d) => ({ amount: amountText(d), weight: weightText(d) })).filter((r) => r.amount != null)
  if (logged.length === 0) return "Done"
  const unit = [seconds ? "s" : "", rounds.some((d) => d.repsLeft != null || d.repsRight != null) ? "each side" : ""].filter(Boolean).join(" ")
  const groups: { weight: string; amounts: string[] }[] = []
  for (const r of logged) {
    const g = groups[groups.length - 1]
    if (g && g.weight === r.weight) g.amounts.push(r.amount!)
    else groups.push({ weight: r.weight, amounts: [r.amount!] })
  }
  const amounts = (g: { amounts: string[] }) => `${g.amounts.join(" · ")}${unit ? ` ${unit}` : seconds ? "" : " reps"}`
  const rpe = mean(rounds.map((d) => Number(d.rpe ?? Math.max(Number(d.rpeLeft) || 0, Number(d.rpeRight) || 0))).filter((n) => n > 0))
  const work = groups.length === 1
    ? [amounts(groups[0]), groups[0].weight].filter(Boolean).join(" · ")
    : groups.map((g) => `${amounts(g)}${g.weight ? ` at ${g.weight}` : ""}`).join(", ")
  return rpe ? `${work} · RPE ${round1(rpe)}` : work
}

const isSeconds = (rounds: any[], ex: any) =>
  (rounds[0]?.unit ?? ex?.unit) === "seconds" || (rounds[0]?.unit == null && ex?.unit == null && /\d\s*(s|sec|secs|seconds)\b/i.test(String(ex?.reps ?? "")))

function lastText(e: ScSessionEntry, unit: string, seconds: boolean, sides: boolean): string {
  const rounds = e.rounds.map((r) => ({
    ...(sides ? { repsLeft: r.amount, repsRight: r.amount } : { repsCompleted: r.amount }), weight: r.weight, weightUnit: unit,
  }))
  const rpe = mean(e.summary.sets.map((s) => s.rpe).filter((n): n is number => n != null))
  return [roundsText(rounds, seconds), rpe ? `RPE ${round1(rpe)}` : ""].filter(Boolean).join(" · ")
}

const answersText = (l: ScReviewLog | undefined): string | null => {
  if (!l) return null
  const parts = [l.tired != null ? (l.tired ? "Tired" : "Not tired") : "", l.form ? (l.form === "unsure" ? "Not sure of their form" : FORM_LABEL[l.form]) : ""].filter(Boolean)
  return parts.length ? `${parts.join(". ")}.` : null
}

// What changed most, in the direction of the verdict.
function exerciseChip(verdict: Verdict, r: ExerciseReview | null, now: ScSessionEntry | null, last: ScSessionEntry | null, unit: string, seconds: boolean): ReviewChip {
  if (verdict === "first") return { text: "First time", tone: "same" }
  if (verdict === "same") return { text: "Same", tone: "same" }
  const up = verdict === "improved"
  const tone: ChipTone = up ? "up" : "down"
  const arrow = up ? "▲" : "▼"
  const moved = r?.metrics.find((m) => m.trend === (up ? "up" : "down"))
  const a = now?.summary, b = last?.summary
  if (moved?.label === "Weight" && a?.weight != null && b?.weight != null) return { text: `${arrow} ${round1(Math.abs(a.weight - b.weight))} ${unit}`, tone }
  if (moved?.label === "Level") return { text: `${arrow} Level`, tone }
  if (moved?.label === "Effort") return { text: up ? "▲ Felt easier" : "▼ Felt harder", tone }
  if (moved && a && b && a.sets.length === b.sets.length && /per set/.test(moved.label)) {
    const diff = Math.abs(a.sets.reduce((t, s) => t + s.amount, 0) - b.sets.reduce((t, s) => t + s.amount, 0))
    if (diff > 0) return { text: `${arrow} ${round1(diff)} ${seconds ? "s" : diff === 1 ? "rep" : "reps"}`, tone }
  }
  return { text: up ? "▲ Better" : "▼ Lower", tone }
}

function readStrength(c: BlockContext): BlockResult {
  const exercises: any[] = Array.isArray(c.block.exercises) ? c.block.exercises : []
  const logs = c.attempts.filter((a) => a.scReview).map((a) => a.scReview as ScReviewLog)
  // Each exercise with its rounds: a ladder's levels are one exercise, a
  // replaced one is its own.
  const groups = new Map<string, { ex: any; swap: any; ids: string[]; rounds: any[] }>()
  for (const a of c.attempts) {
    const d = a.scData
    if (!d) continue
    const ex = d.swappedFrom ? null : prescribedFor(d, exercises)
    const key = d.swappedFrom ? `swap:${d.exerciseId ?? d.exerciseName}` : ex ? `ex:${exercises.indexOf(ex)}` : `log:${d.exerciseId ?? d.exerciseName}`
    const family: string[] = ex ? [ex.exerciseId, ...(ex.levels ?? []).map((l: any) => l?.exerciseId)] : []
    const g = groups.get(key) ?? {
      ex, swap: d.swappedFrom ?? null, rounds: [] as any[], ids: [...new Set([...family, d.exerciseId].filter(Boolean))] as string[],
    }
    g.rounds.push(d)
    groups.set(key, g)
  }
  if (groups.size === 0) return { line: "Nothing logged", body: { kind: "none" } }

  const own: SessionRow = { ...c.session, attempts: JSON.stringify(c.attempts) }
  const looks: Omit<ReviewLook, "block">[] = []
  const list: ReviewScExercise[] = [...groups.values()].map(({ ex, swap, ids, rounds }) => {
    rounds.sort((a, b) => (a.round ?? 0) - (b.round ?? 0))
    const final = rounds[rounds.length - 1]
    const name = final.exerciseName ?? ex?.name ?? "Exercise"
    const seconds = isSeconds(rounds, ex)
    const unit = final.weightUnit === "lb" ? "lb" : "kg"
    const focus = final.focus ?? ex?.focus
    const today = roundsText(rounds, seconds)
    const log = logs.find((l) => (l.exerciseId && ids.includes(l.exerciseId)) || l.exerciseName === name)
    // Mobility and 7/3s don't progress (as in the athlete's own review).
    const judged = final.seriesDone == null && ex?.movementType !== "mobility"
    const now = judged ? findScSessions([own], ids, name, { focus, unit })[0] ?? null : null
    const last = judged && c.before ? findScSessions(c.before, ids, name, { focus, unit, limit: 1 })[0] ?? null : null
    const ladder = ex?.loadMode === "level" && ex.levels?.length
      ? [{ exerciseId: ex.exerciseId, name: ex.name }, ...ex.levels.map((l: any) => ({ exerciseId: l.exerciseId, name: l.name ?? "" }))] : undefined
    const r = now && c.before
      ? reviewExercise({ key: name, name, focus, today: now.summary, past: last ? [last] : [], ladder, amountUnit: seconds ? "seconds" : "reps", weightUnit: unit })
      : null
    // The verdict the athlete saw at the end of the block, when there is one.
    const verdict = log?.verdict ?? r?.verdict ?? null
    const sides = rounds.some((d) => d.repsLeft != null)
    const lastName = last?.exerciseName && last.exerciseName !== name ? `${last.exerciseName}, ` : ""
    const lastLine = last ? `${lastName}${lastText(last, unit, seconds, sides)}` : null
    const answers = answersText(log)
    if (verdict === "declined") {
      looks.push({ title: `${name} dropped`, line: [`${today}${lastLine ? `, last time ${lastLine}` : ""}.`, answers].filter(Boolean).join(" ") })
    }
    return {
      name, today,
      last: [swap ? `${swap.exerciseName ? `Instead of ${swap.exerciseName}` : "Replaced the set exercise"}${final.swapReason === "choice" ? "" : ", an easier one"}` : "", lastLine ? `Last time ${lastLine}` : ""].filter(Boolean).join(". ") || null,
      answers, verdict,
      chip: verdict ? exerciseChip(verdict, r, now, last, unit, seconds) : null,
    }
  })

  const count = (v: Verdict) => list.filter((x) => x.verdict === v).length
  const better = count("improved"), same = count("same"), lower = count("declined"), first = count("first")
  const compared = better + same + lower
  const line = compared + first === 0
    ? `${plural(list.length, "exercise")} done.`
    : `${[better && `${better} better`, same && `${same} same`, lower && `${lower} lower`, first && `${first} for the first time`].filter(Boolean).join(", ")}.`
  const chip: ReviewChip | null = compared === 0 ? (first ? { text: "First time", tone: "same" } : null)
    : better && lower ? { text: "Mixed", tone: "same" }
      : better ? { text: `▲ ${better} of ${compared}`, tone: "up" }
        : lower ? { text: `▼ ${lower} of ${compared}`, tone: "down" }
          : { text: "Same", tone: "same" }
  return { line, chip, body: { kind: "strength", exercises: list }, looks }
}
