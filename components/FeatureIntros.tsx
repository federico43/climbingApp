import { Body, Mono, Slides, usePaper, type Slide } from "@/components/paper"
import { scaleSupported } from "@/services/scale"
import { isEdgeLift } from "@/utils/edgeWarmup"
import { EXPLORATION_BREATHING_MIN, EXPLORATION_PART_MIN, EXPLORATION_WARMUP_MIN, explorationFocusSlides } from "@/utils/routeExploration"
import { Ionicons } from "@expo/vector-icons"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useEffect, useState, useSyncExternalStore } from "react"
import { Pressable, View } from "react-native"

// New-feature intros live in the workout preview, before the workout starts
// (Federico 2026-12-08: not a screen that pops up a second after the first
// block shows). The preview card (Home, Plan) shows a "New" row that opens
// the slides; and starting a workout that has an unseen feature shows them
// first, then the workout (WorkoutContext.openWorkout). Slides follow
// docs/feature-intros rules: there's a new feature → its name → why → how.
// Seen once per phone, `feature-intro-seen:<key>`, athletes only.

export interface FeatureIntro {
  key: string
  name: string
  slides: Slide[]
  // Whether a workout's blocks use the feature.
  applies: (blocks: any[]) => boolean
}

// Edge Lifts on the WH-C06 scale (PR #140, docs/portable-scale.md): only
// where the app can reach the scale. Same seen-flag as before.
export const SCALE_INTRO: FeatureIntro = {
  key: "scale-edge-lifts",
  name: "Scale mode",
  applies: (blocks) => scaleSupported() && blocks.some((b) => b?.type === "strength_conditioning" && (b.exercises ?? []).some(isEdgeLift)),
  slides: [
  {
    poster: "New",
    icon: "sparkles",
    title: "Something new for Edge Lifts",
    text: "You can now do your Edge Lifts pulling on a portable scale, instead of lifting weights.",
  },
  {
    poster: "Scale mode",
    icon: "speedometer",
    title: "Scale mode",
    text: "A Bluetooth crane scale (WH-C06) between an anchor and your edge. You pull, the app reads the force.",
  },
  {
    poster: "Why",
    icon: "trending-up",
    title: "Why use it",
    text: "No loading weights. The app shows the force to pull, starts the clock when you reach it and saves the real force you held.",
  },
  {
    poster: "How",
    icon: "bluetooth",
    title: "How to use it",
    text: "Turn the scale on and set it to kg. Tap \"Use my scale\". Then just pull: the clock starts by itself. No scale? Keep using weights.",
  },
],
}

// Route exploration, now in every plan once a week (Federico 2026-12-10):
// what it is, its two "why" slides (utils/routeExploration.ts, also behind
// the block's "Why start with breathing?") and how it runs. Same seen-flag
// the block's own first-time slides had, so nobody sees them twice.
export const EXPLORATION_INTRO: FeatureIntro = {
  key: "exploration-focus",
  name: "Route exploration",
  applies: (blocks) => blocks.some((b) => b?.type === "route_exploration"),
  slides: [
    {
      poster: "New",
      icon: "sparkles",
      title: "Something new in your plan",
      text: "Once a week your workout starts with route exploration: the gym's new routes, before anything else.",
    },
    {
      poster: "Route exploration",
      icon: "compass",
      title: "Route exploration",
      text: "Find the new routes and try each one, three goes at most, without reading it first. The ones that don't go become your projects for part 2.",
    },
    // Ionicons names ("eye", "leaf"), typed as plain strings there.
    ...(explorationFocusSlides({
      warmup: EXPLORATION_WARMUP_MIN, breathing: EXPLORATION_BREATHING_MIN, flash: EXPLORATION_PART_MIN, project: EXPLORATION_PART_MIN,
    }) as Slide[]),
    {
      poster: "How",
      icon: "list",
      title: "How it runs",
      text: `A ${EXPLORATION_WARMUP_MIN}-minute warm-up, ${EXPLORATION_BREATHING_MIN} minutes of breathing, then part 1 on the new routes and part 2 on the ones that didn't go. The app times each part and tells you what's next.`,
    },
  ],
}

// "Your own gym" (docs/own-gym.md, Federico 2026-12-21): the setup the
// coach turned on shows on Today like a workout, with this intro first.
export const GYM_SETUP_BLOCK = "gym_setup"
export const GYM_INTRO: FeatureIntro = {
  key: "own-gym",
  name: "Your gym",
  applies: (blocks) => blocks.some((b) => b?.type === GYM_SETUP_BLOCK),
  slides: [
    {
      poster: "New",
      icon: "sparkles",
      title: "Something new for you",
      text: "Your coach set the app up for the gym you climb at.",
    },
    {
      poster: "Your gym",
      icon: "business",
      title: "Your gym",
      text: "Its name, its colour grades and its spray wall, all in the app.",
    },
    {
      poster: "Why",
      icon: "color-palette",
      title: "Why set it up",
      text: "Your workouts will talk in your gym's colours, not Trepa's, and you can build sequences on your own wall.",
    },
    {
      poster: "How",
      icon: "list",
      title: "Three steps, once",
      text: "1. Your gym's colours: pick it if someone set it up, or build it, and your flash level. 2. A photo of the spray wall (optional). 3. A first sequence on it (optional).",
    },
  ],
}

// The Project bouldering redo has no entry: its strategy slides open the
// workout's first Project block (Federico's design, 2026-12-08).
export const FEATURE_INTROS: FeatureIntro[] = [SCALE_INTRO, EXPLORATION_INTRO, GYM_INTRO]

// ─── Seen flags ───────────────────────────────────────────────────────────────

const flagKey = (key: string) => `feature-intro-seen:${key}`
// Unknown until read: counted as seen, so a slow read never stops a workout.
const seen = new Map<string, boolean>()
let loadStarted = false
const listeners = new Set<() => void>()
// What renders read: a new object on every change, so a render that depends
// on the flags is never served from a cached result (the React Compiler
// memoizes on what a component reads, and the Map above never changes).
let snapshot: Readonly<Record<string, boolean>> = {}
const emit = () => { snapshot = Object.fromEntries(seen); listeners.forEach((l) => l()) }

export function loadIntroFlags(): void {
  if (loadStarted) return
  loadStarted = true
  AsyncStorage.multiGet(FEATURE_INTROS.map((f) => flagKey(f.key)))
    .then((rows) => {
      rows.forEach(([, v], i) => { if (!seen.get(FEATURE_INTROS[i].key)) seen.set(FEATURE_INTROS[i].key, v === "1") })
      emit()
    })
    .catch(() => {})
}

export function isIntroSeen(key: string): boolean {
  return seen.get(key) ?? true
}

export function markIntroSeen(key: string): void {
  seen.set(key, true)
  emit()
  AsyncStorage.setItem(flagKey(key), "1").catch(() => {})
}

// Dev builds: show it again.
export function resetIntro(key: string): void {
  seen.set(key, false)
  emit()
  AsyncStorage.removeItem(flagKey(key)).catch(() => {})
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const getSnapshot = () => snapshot

function useIntroFlags(): Readonly<Record<string, boolean>> {
  useEffect(loadIntroFlags, [])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

// The unseen intros a workout's blocks need, in order.
export function dueFeatureIntros(blocks: any[]): FeatureIntro[] {
  return FEATURE_INTROS.filter((f) => !isIntroSeen(f.key) && f.applies(blocks))
}

// The same from a render: `flags` is useIntroFlags()'s snapshot (a key not
// read yet counts as seen, like isIntroSeen).
function dueIntrosIn(blocks: any[], flags: Readonly<Record<string, boolean>>): FeatureIntro[] {
  return FEATURE_INTROS.filter((f) => !(flags[f.key] ?? true) && f.applies(blocks))
}

export function dueFeatureIntro(blocks: any[]): FeatureIntro | null {
  return dueFeatureIntros(blocks)[0] ?? null
}

// ─── Showing them ─────────────────────────────────────────────────────────────

interface Request { intro: FeatureIntro; finishLabel: string; onDone?: () => void }
const hosts = new Set<(r: Request) => void>()

// Opens the slides. `onDone` runs once they're closed (finished or ✕). With
// no host on screen, it runs straight away.
export function showFeatureIntro(intro: FeatureIntro, opts: { finishLabel?: string; onDone?: () => void } = {}): void {
  markIntroSeen(intro.key)
  const req = { intro, finishLabel: opts.finishLabel ?? "Got it", onDone: opts.onDone }
  if (hosts.size === 0) { opts.onDone?.(); return }
  hosts.forEach((h) => h(req))
}

// Several, one after the other (the last one says `finishLabel`), then `onDone`.
export function showFeatureIntros(intros: FeatureIntro[], opts: { finishLabel?: string; onDone?: () => void } = {}): void {
  const [first, ...rest] = intros
  if (!first) { opts.onDone?.(); return }
  if (!rest.length) { showFeatureIntro(first, opts); return }
  showFeatureIntro(first, { finishLabel: "Next", onDone: () => showFeatureIntros(rest, opts) })
}

// One instance, in the tabs layout.
export function FeatureIntroHost() {
  const [req, setReq] = useState<Request | null>(null)
  useIntroFlags()
  useEffect(() => {
    hosts.add(setReq)
    return () => { hosts.delete(setReq) }
  }, [])
  const close = () => {
    const done = req?.onDone
    setReq(null)
    // After the pop-up has gone (iOS: one Modal at a time, utils/popupTurn.ts).
    if (done) setTimeout(done, 450)
  }
  return (
    <Slides
      visible={!!req}
      label={req?.intro.name ?? ""}
      slides={req?.intro.slides ?? []}
      finishLabel={req?.finishLabel ?? "Got it"}
      onClose={close}
    />
  )
}

// The "New" row on a workout preview: there's a new feature in this
// workout, see how it works before starting. Athletes only (`show`).
export function NewFeatureRow({ blocks, show = true }: { blocks: any[]; show?: boolean }) {
  const t = usePaper()
  const flags = useIntroFlags()
  const intro = show ? dueIntrosIn(blocks, flags)[0] ?? null : null
  if (!intro) return null
  return (
    <Pressable
      onPress={() => showFeatureIntro(intro)}
      accessibilityRole="button"
      accessibilityLabel={`New: ${intro.name}. See how it works`}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, padding: 12, borderRadius: 18, borderWidth: 1.5, borderColor: t.mint, backgroundColor: t.mode === "dark" ? "rgba(138,214,162,0.12)" : "rgba(47,158,99,0.08)" }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.mint, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="sparkles" size={18} color={t.onMint} />
        </View>
        <View style={{ flex: 1 }}>
          <Mono color={t.mintText}>New in this workout</Mono>
          <Body weight={800} size={16} style={{ marginTop: 2 }}>{intro.name} · see how it works</Body>
        </View>
        <Ionicons name="chevron-forward" size={20} color={t.ink} />
      </View>
    </Pressable>
  )
}
