import { Body, Mono, Slides, usePaper, type Slide } from "@/components/paper"
import { scaleSupported } from "@/services/scale"
import { isEdgeLift } from "@/utils/edgeWarmup"
import { isGuideBlock } from "@/utils/projectGuide"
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

export const PROJECT_GUIDE_INTRO: FeatureIntro = {
  key: "project-guide",
  name: "Project guide",
  applies: (blocks) => blocks.some(isGuideBlock),
  slides: [
    {
      poster: "New",
      icon: "sparkles",
      title: "Your Project block guides you now",
      text: "It no longer just counts your goes. It helps you work your project one move at a time.",
    },
    {
      poster: "Project guide",
      icon: "compass",
      title: "Project guide",
      text: "It runs inside every Project bouldering block and remembers your project from one session to the next.",
    },
    {
      poster: "Why",
      icon: "bulb",
      title: "Every go should teach you something",
      text: "Try, change one thing, try again. Repeating the same go teaches nothing. The guide makes each go count, and you leave with a lesson.",
    },
    {
      poster: "How",
      icon: "list",
      title: "Tell it where you came off",
      text: "Stuck on a move? 3 tries, each changing one thing. Got it: link it. Not yet: film it for your coach and keep going. At the end, 3 quick questions, and next time starts from there.",
    },
  ],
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

export const FEATURE_INTROS: FeatureIntro[] = [PROJECT_GUIDE_INTRO, SCALE_INTRO]

// ─── Seen flags ───────────────────────────────────────────────────────────────

const flagKey = (key: string) => `feature-intro-seen:${key}`
// Unknown until read: counted as seen, so a slow read never stops a workout.
const seen = new Map<string, boolean>()
let loadStarted = false
const listeners = new Set<() => void>()
let version = 0
const emit = () => { version += 1; listeners.forEach((l) => l()) }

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
const getVersion = () => version

function useIntroFlags(): number {
  useEffect(loadIntroFlags, [])
  return useSyncExternalStore(subscribe, getVersion, getVersion)
}

// The unseen intros a workout's blocks need, in order.
export function dueFeatureIntros(blocks: any[]): FeatureIntro[] {
  return FEATURE_INTROS.filter((f) => !isIntroSeen(f.key) && f.applies(blocks))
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
  useIntroFlags()
  const intro = show ? dueFeatureIntro(blocks) : null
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
