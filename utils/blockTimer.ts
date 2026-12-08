import { createContext, useContext, useEffect, useRef, useState } from "react"

// The block's clock, owned by the workout host and shown as the timer pill
// in the workout's header (Federico's design 2026-12-08: every block's clock
// is the pill; phase timers like rest or intervals stay in the block).
// A block calls `start()` when the athlete starts it — not on block entry,
// which would tick during the intro. By default the clock runs the block's
// time limit; `total` sets another length (e.g. a part of the block), `at`
// picks a running block back up (when it really started). `start()` is
// idempotent per block until `stop()`, which takes it back to not started
// (e.g. Back to the block's first screen, or before a part with its own
// length). Tapping the pill pauses it (`toggle`); `now()` is the pausable
// clock's time, so `startedAt + total * 1000 - now()` is what's left.
// `skip(seconds)` moves a running clock forward (negative = back): the ⋯
// menu's "Skip time" in Project bouldering, and its undo.
export type BlockStart = { at?: number; total?: number }

export type BlockTimerApi = {
  start: (opts?: BlockStart) => void
  stop: () => void
  toggle: () => void
  skip: (seconds: number) => void
  /** The block's length in seconds; 0 = no time limit (no pill). */
  total: number
  startedAt: number | null
  paused: boolean
  now: () => number
}

export const BlockTimerContext = createContext<BlockTimerApi>({
  start: () => {}, stop: () => {}, toggle: () => {}, skip: () => {}, total: 0, startedAt: null, paused: false, now: () => Date.now(),
})

export const useBlockTimer = () => useContext(BlockTimerContext)

/** Seconds left on the block's clock (negative past 0:00); null = not started or no time limit. */
export function blockSecondsLeft(api: Pick<BlockTimerApi, "total" | "startedAt" | "now">): number | null {
  if (!api.total || api.startedAt == null) return null
  return Math.ceil((api.startedAt + api.total * 1000 - api.now()) / 1000)
}

/** The block clock's seconds left, ticking (for a block that acts on the time). */
export function useBlockSecondsLeft(tickMs = 500): number | null {
  const api = useBlockTimer()
  const [left, setLeft] = useState(() => blockSecondsLeft(api))
  const { total, startedAt, now, paused } = api
  useEffect(() => {
    const read = () => setLeft(blockSecondsLeft({ total, startedAt, now }))
    read()
    if (!total || startedAt == null) return
    const id = setInterval(read, tickMs)
    return () => clearInterval(id)
  }, [total, startedAt, now, paused, tickMs])
  return left
}

// The workout's shared rest timer (hooks/WorkoutHook.tsx startRestTimer):
// lets the blocks that show it pause / resume it without threading props.
export type RestPauseApi = { paused: boolean; toggle: () => void }

export const RestPauseContext = createContext<RestPauseApi>({ paused: false, toggle: () => {} })

export const useRestPause = () => useContext(RestPauseContext)

// How far through the block the athlete is (0–1; null = the block doesn't
// say), so the workout's progress bar moves inside a long block — the S&C
// block reports it set by set (utils/scFlow.ts workoutProgress).
export const BlockProgressContext = createContext<(fraction: number | null) => void>(() => {})

/** Reports `fraction` to the workout's progress bar while the block is on screen. */
export function useReportBlockProgress(fraction: number | null) {
  const report = useContext(BlockProgressContext)
  useEffect(() => { report(fraction) }, [report, fraction])
  useEffect(() => () => report(null), [report])
}

// The back button in the workout's header (one for every block). By default
// it goes to the previous block (hidden on the first); a block with steps
// of its own sets what it does — one step back — or hides it (null) while
// going back makes no sense (e.g. a finished review).
export type HeaderBack = (() => void) | null | undefined

export const HeaderBackContext = createContext<(back: HeaderBack) => void>(() => {})

/** Sets the header's back button while the calling block (or step) is on screen. */
export function useHeaderBack(back: HeaderBack) {
  const set = useContext(HeaderBackContext)
  useEffect(() => { set(back) }, [set, back])
  useEffect(() => () => set(undefined), [set])
}

// Items a block adds to the workout's ⋯ menu while it's on screen, above
// "Leave as homework" (Project bouldering: "Skip time", Federico 2026-12-08).
export type BlockMenuItem = {
  key: string
  label: string
  sub: string
  icon: "play-forward-outline" | "swap-horizontal"
  onPress: () => void
}

export const BlockMenuContext = createContext<(items: BlockMenuItem[]) => void>(() => {})

/** Puts `items` in the ⋯ menu while the calling block is on screen. A press
 *  runs the item's latest `onPress`; the menu itself only changes when a
 *  key, label or line under it does (not on every clock tick). */
export function useBlockMenuItems(items: BlockMenuItem[]) {
  const set = useContext(BlockMenuContext)
  const latest = useRef(items)
  useEffect(() => { latest.current = items })
  const sig = items.map((i) => `${i.key}|${i.label}|${i.sub}|${i.icon}`).join("\n")
  useEffect(() => {
    set(latest.current.map((i) => ({ ...i, onPress: () => latest.current.find((x) => x.key === i.key)?.onPress() })))
  }, [set, sig])
  useEffect(() => () => set([]), [set])
}

// The left of the workout's header when the block has no clock running
// (Federico's S&C design 2026-12-08): the rounds ring ("Round 1/3 ·
// Exercise 2/3"), a mono label (the intro), or a phase clock as the timer
// pill (the S&C rest: tap to pause). Data, not an element: the host only
// re-renders the header when what it shows changes (a signature), and a
// clock's functions are read through the latest registration.
export type HeaderLeft =
  | { kind: "rounds"; round: number; rounds: number; exercise: number; exercises: number; done?: boolean }
  | { kind: "label"; text: string }
  | { kind: "clock"; total: number; startedAt: number; paused: boolean; now: () => number; toggle: () => void; tag?: string }

export type HeaderLeftApi = (id: string, left: HeaderLeft | null, priority: number) => void

export const HeaderLeftContext = createContext<HeaderLeftApi>(() => {})

export function headerLeftSignature(left: HeaderLeft | null): string {
  if (!left) return ""
  if (left.kind === "rounds") return `r|${left.round}|${left.rounds}|${left.exercise}|${left.exercises}|${left.done ? 1 : 0}`
  if (left.kind === "label") return `l|${left.text}`
  return `c|${left.total}|${left.startedAt}|${left.paused ? 1 : 0}|${left.tag ?? ""}`
}

let headerLeftIds = 0

/**
 * Shows `left` in the header while the calling component is on screen. A
 * higher `priority` wins (a warm-up rest's clock over the block's rounds
 * ring); null takes this one away.
 */
export function useHeaderLeft(left: HeaderLeft | null, priority = 0) {
  const register = useContext(HeaderLeftContext)
  const id = useRef<string | null>(null)
  if (id.current == null) id.current = `hl${++headerLeftIds}`
  const latest = useRef(left)
  useEffect(() => { latest.current = left })
  const sig = headerLeftSignature(left)
  useEffect(() => {
    const l = latest.current
    register(id.current!, !l ? null : l.kind === "clock"
      ? { ...l, now: () => (latest.current?.kind === "clock" ? latest.current.now() : Date.now()), toggle: () => { if (latest.current?.kind === "clock") latest.current.toggle() } }
      : l, priority)
  }, [register, sig, priority])
  useEffect(() => () => register(id.current!, null, priority), [register, priority])
}

// Where the header's ⋯ button is on screen, for the first-time tour's
// spotlight (components/sc/ScTour.tsx). Null when it can't be measured.
export type Rect = { x: number; y: number; width: number; height: number }
export const HeaderMenuAnchorContext = createContext<() => Promise<Rect | null>>(async () => null)
export const useHeaderMenuAnchor = () => useContext(HeaderMenuAnchorContext)
