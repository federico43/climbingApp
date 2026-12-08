// The portable scale on the Edge Lifts screens (services/scale.ts):
// - ScaleCard: on the brief — turn the scale on/off for Edge Lifts, and see
//   whether it's found, with what to do when it isn't. Shows the first-time
//   intro slides before anything else.
// - ScaleHold: a hold on the scale — target and live force, and a clock the
//   pull runs by itself (utils/scale/hold.ts), so the hands stay on the edge.
// Laid out like the rest of the S&C screens (same type scale and cards).

import { Slides, type Slide } from "@/components/paper"
import {
  addScaleListener, openBluetoothSettings, retryScale, scaleLive, setDemoPull, setDemoTarget, setScaleEnabled, useScale, zeroScale,
  type ScaleSnapshot,
} from "@/services/scale"
import { paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import {
  holdAverage, holdPaused, holdSecs, holdShownMs, holdStep, holdStopped, newHold, pullZone, type HoldMode, type HoldState,
} from "@/utils/scale/hold"
import { convertWeight, type WeightUnit } from "@/utils/scProgression"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { Ionicons } from "@expo/vector-icons"
import { Audio } from "expo-av"
import * as Haptics from "expo-haptics"
import React, { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from "react-native"

// ─── First-time intro ───────────────────────────────────────────────────────

const INTRO_KEY = "feature-intro-seen:scale-edge-lifts"

// New feature → its name → why → how (feature-intro rule).
export const SCALE_INTRO: Slide[] = [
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
]

function useIntroSeen(): [boolean | null, () => void] {
  const [seen, setSeen] = useState<boolean | null>(null)
  useEffect(() => {
    AsyncStorage.getItem(INTRO_KEY).then((v) => setSeen(v === "1")).catch(() => setSeen(true))
  }, [])
  const markSeen = () => {
    setSeen(true)
    AsyncStorage.setItem(INTRO_KEY, "1").catch(() => {})
  }
  return [seen, markSeen]
}

// ─── A clock for the screen (the scale's last reading goes stale) ──────────

function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

function fmtKg(kg: number, unit: WeightUnit): string {
  const v = convertWeight(kg, "kg", unit)
  return (Math.round(v * 10) / 10).toFixed(1)
}

// A force read on the scale, in the athlete's unit ("40.3 kg").
export function forceLabel(kg: number, unit: WeightUnit): string {
  return `${fmtKg(kg, unit)} ${unit}`
}

// ─── Scale card (the brief) ─────────────────────────────────────────────────

// How long the search runs before the tips get louder.
const SEARCH_HINT_MS = 15000

export function ScaleCard({ unit }: { unit: WeightUnit }) {
  const C = useC()
  const styles = useSheet(sheet)
  const s = useScale()
  const now = useNow(1000)
  const [introSeen, markIntroSeen] = useIntroSeen()

  const intro = (
    <Slides visible={introSeen === false} label="Edge Lifts" slides={SCALE_INTRO} finishLabel="Got it" onClose={markIntroSeen} />
  )

  if (!s.enabled) {
    return (
      <View style={styles.card}>
        {intro}
        <View style={styles.cardHead}>
          <Ionicons name="bluetooth" size={18} color={C.textSecondary} />
          <Text style={styles.cardTitle}>Portable scale</Text>
        </View>
        <Text style={styles.cardText}>Have a WH-C06 scale? Pull on it instead of lifting weights.</Text>
        <Pressable style={({ pressed }) => [styles.smallBtn, pressed && { opacity: 0.8 }]} onPress={() => setScaleEnabled(true)}>
          <Text style={styles.smallBtnText}>Use my scale</Text>
        </Pressable>
      </View>
    )
  }

  return (
    <View style={styles.card}>
      {intro}
      <ScaleStatusLine s={s} now={now} unit={unit} />
      <Pressable onPress={() => setScaleEnabled(false)} hitSlop={6}>
        <Text style={styles.mutedLink}>Use weights instead</Text>
      </Pressable>
    </View>
  )
}

// Where the scale is at, and what to do about it.
function ScaleStatusLine({ s, now, unit }: { s: ScaleSnapshot; now: number; unit: WeightUnit }) {
  const C = useC()
  const styles = useSheet(sheet)
  const live = scaleLive(s, now)
  // Long press on the title: what Bluetooth hears and the raw packet, to
  // check a real scale.
  const [raw, setRaw] = useState(false)
  const toggleRaw = () => setRaw((v) => !v)
  const rawLine = raw && (
    <Text style={styles.raw}>
      {s.deviceName ?? "no name"} · {s.rate.toFixed(1)} readings/s · {s.allRate}/s all devices · {s.restarts} restarts
      {" · "}{s.at ? `last reading ${Math.round((now - s.at) / 1000)} s ago` : "no reading yet"} · {s.rawHex ?? "no packet"}
    </Text>
  )

  if (live) {
    return (
      <>
        <Pressable style={styles.cardHead} onLongPress={toggleRaw} delayLongPress={600}>
          <View style={[styles.dot, { backgroundColor: C.green }]} />
          <Text style={styles.cardTitle}>{s.demo ? "Demo scale ready" : "Scale ready"}</Text>
          <Text style={styles.liveKg}>{fmtKg(s.kg ?? 0, unit)} {unit}</Text>
        </Pressable>
        {rawLine}
        <Text style={styles.cardText}>
          Pull on it to check the number moves. Not 0 with nothing on it? Tap Zero.
        </Text>
        <Pressable onPress={zeroScale} hitSlop={6}>
          <Text style={styles.link}>Zero</Text>
        </Pressable>
      </>
    )
  }

  const problem = s.status === "bluetooth_off" ? { title: "Bluetooth is off", text: "Turn on Bluetooth to use the scale.", settings: true }
    : s.status === "unauthorized" ? { title: "Bluetooth not allowed", text: "Allow Bluetooth (and on Android, nearby devices and location) for this app in Settings.", settings: true }
    : s.status === "location_off" ? { title: "Location is off", text: "This phone needs Location on to find Bluetooth devices. Turn it on and search again.", settings: false }
    : s.status === "unsupported" ? { title: "No Bluetooth here", text: "This phone or app version can't use the scale. Use weights for now.", settings: false }
    : s.status === "error" ? { title: "Couldn't search", text: s.error ?? "Something went wrong with Bluetooth.", settings: false }
    : null
  if (problem) {
    return (
      <>
        <View style={styles.cardHead}>
          <Ionicons name="alert-circle-outline" size={18} color={C.textPrimary} />
          <Text style={styles.cardTitle}>{problem.title}</Text>
        </View>
        <Text style={styles.cardText}>{problem.text}</Text>
        <View style={styles.row}>
          {problem.settings && (
            <Pressable onPress={openBluetoothSettings} hitSlop={6}>
              <Text style={styles.link}>Open Settings</Text>
            </Pressable>
          )}
          <Pressable onPress={retryScale} hitSlop={6}>
            <Text style={styles.link}>Search again</Text>
          </Pressable>
        </View>
      </>
    )
  }

  // Searching, or found and gone quiet (the app keeps searching by itself).
  const lost = s.at > 0
  const long = s.status === "searching" && now - s.searchingSince > SEARCH_HINT_MS
  return (
    <>
      <Pressable style={styles.cardHead} onLongPress={toggleRaw} delayLongPress={600}>
        <ActivityIndicator size="small" color={C.textSecondary} />
        <Text style={styles.cardTitle}>{lost ? "Lost the scale" : "Looking for your scale…"}</Text>
      </Pressable>
      {rawLine}
      {lost ? (
        <>
          <View style={{ gap: 4 }}>
            <Text style={styles.tip}>1. Is its screen still on? If not, press its power button</Text>
            <Text style={styles.tip}>2. Keep it close to your phone</Text>
          </View>
          <Text style={styles.cardText}>It comes back by itself once the scale is on.</Text>
        </>
      ) : (
        <View style={{ gap: 4 }}>
          <Text style={styles.tip}>1. Turn the scale on (its screen lights up)</Text>
          <Text style={styles.tip}>2. Set it to kg</Text>
          <Text style={styles.tip}>3. Keep it close to your phone</Text>
        </View>
      )}
      {long && !lost && <Text style={styles.cardText}>Still nothing? Check Bluetooth is on, then search again.</Text>}
      {(long || lost) && (
        <Pressable onPress={retryScale} hitSlop={6}>
          <Text style={styles.link}>Search again</Text>
        </Pressable>
      )}
    </>
  )
}

// ─── A hold on the scale ────────────────────────────────────────────────────

export interface ScaleHoldResult {
  secs: number            // whole seconds on the clock
  avgKg: number | null
  peakKg: number
  endedEarly: boolean
}

let sounds: { go: Audio.Sound | null; tick: Audio.Sound | null } | null = null
async function loadSounds() {
  if (sounds) return sounds
  sounds = { go: null, tick: null }
  try {
    await Audio.setAudioModeAsync({ playsInSilentModeIOS: true })
    sounds.go = (await Audio.Sound.createAsync(require("@/assets/images/sounds/beepExercise.mp3"))).sound
    sounds.tick = (await Audio.Sound.createAsync(require("@/assets/images/sounds/beepRest.mp3"))).sound
  } catch { /* sounds optional */ }
  return sounds
}
function play(which: "go" | "tick") {
  sounds?.[which]?.replayAsync().catch(() => {})
}

// The hold. Target mode: pull to the target and keep it there; max mode:
// pull as hard as you can. `onDone` once, when the clock is done or the
// athlete lets go / stops.
export function ScaleHold({ mode, unit, label, onDone, wayOut = true }: {
  mode: HoldMode
  unit: WeightUnit
  label: string
  onDone: (r: ScaleHoldResult) => void
  // "Use weights instead", and what to do when the scale is lost (off where
  // a ScaleCard on the same screen already has both).
  wayOut?: boolean
}) {
  const C = useC()
  const styles = useSheet(sheet)
  const s = useScale()
  const now = useNow(100)
  // The hold as rendered; the refs are the same for the Bluetooth listener
  // (readings arrive between renders).
  const [h, setH] = useState<HoldState>(newHold)
  const [paused, setPaused] = useState(false)
  const holdRef = useRef<HoldState>(h)
  const pausedRef = useRef(false)
  const doneRef = useRef(false)
  const lastSecRef = useRef(-1)
  const modeRef = useRef(mode)
  const onDoneRef = useRef(onDone)
  useEffect(() => {
    modeRef.current = mode
    onDoneRef.current = onDone
  })

  useEffect(() => { void loadSounds() }, [])
  // The demo scale pulls a bit over the target.
  const demoKg = mode.kind === "target" ? mode.targetKg : 45
  useEffect(() => { setDemoTarget(demoKg) }, [demoKg])

  function set(next: HoldState) {
    holdRef.current = next
    setH(next)
  }

  function finish(done: HoldState) {
    if (doneRef.current) return
    doneRef.current = true
    if (!done.endedEarly) play("go")
    setDemoPull(false)
    onDoneRef.current({ secs: holdSecs(done), avgKg: holdAverage(done), peakKg: done.peak, endedEarly: done.endedEarly })
  }

  useEffect(() => addScaleListener((t, kg) => {
    if (pausedRef.current || doneRef.current) return
    const before = holdRef.current
    const after = holdStep(before, modeRef.current, t, kg)
    set(after)
    if (before.phase === "waiting" && after.phase === "holding") {
      play("go")
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
    }
    if (after.phase === "done") finish(after)
  }), [])

  function togglePause() {
    const next = !pausedRef.current
    pausedRef.current = next
    setPaused(next)
    if (next) set(holdPaused(holdRef.current, modeRef.current))
  }

  function stop() {
    const stopped = holdStopped(holdRef.current)
    set(stopped)
    finish(stopped)
  }

  const live = scaleLive(s, now)
  const kg = live ? s.kg ?? 0 : 0
  const goalMs = mode.secs * 1000
  const shownMs = paused ? h.heldMs : holdShownMs(h, mode, now)
  const left = Math.max(0, Math.ceil((goalMs - shownMs) / 1000 - 1e-6))
  const holding = h.phase === "holding"
  // Last 3 seconds: ticks, as the other hold timers.
  useEffect(() => {
    if (!holding || paused) return
    if (left !== lastSecRef.current) {
      lastSecRef.current = left
      if (left >= 1 && left <= 3) play("tick")
    }
  }, [left, holding, paused])

  const target = mode.kind === "target" ? mode.targetKg : null
  const zone = target ? pullZone(kg, target, holding) : kg > 0 ? "on" : "low"
  const kgColor = zone === "on" ? C.green : C.textPrimary
  // Gauge: 0 → a bit over the target (max pull: over the best so far).
  const top = target ? target * 1.25 : Math.max(20, h.peak * 1.15, kg * 1.15)
  const fill = Math.max(0, Math.min(1, kg / top))
  const targetAt = target ? target / top : null

  const words = !live ? (s.at > 0 ? "Lost the scale: keep it on and close" : "Looking for your scale…")
    : paused ? "Paused"
    // Still pulling from the last hold (the other side): it starts on a new pull.
    : h.phase === "waiting" && !h.armed ? "Let go of the scale first, then pull"
    : mode.kind === "max"
      ? holding ? "Keep pulling, as hard as you can" : "Pull as hard as you can: the clock starts by itself"
      : holding
        ? zone === "on" ? "Hold it there" : "Pull harder: the clock waits"
        : `Pull to ${fmtKg(target!, unit)} ${unit} to start the clock`

  return (
    <View style={{ gap: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.forceRow}>
        <Text style={[styles.forceBig, { color: kgColor }]}>
          {live ? fmtKg(kg, unit) : "–"}<Text style={styles.forceUnit}> {unit}</Text>
        </Text>
        {target != null && <Text style={styles.forceTarget}>target {fmtKg(target, unit)}</Text>}
        {mode.kind === "max" && h.peak > 0 && <Text style={styles.forceTarget}>peak {fmtKg(h.peak, unit)}</Text>}
      </View>
      <Gauge fill={fill} color={zone === "on" ? C.green : C.textSecondary} targetAt={targetAt} />
      {/* No scale: what to do and "Search again", right where the athlete looks. */}
      {!live && wayOut
        ? <View style={styles.card}><ScaleStatusLine s={s} now={now} unit={unit} /></View>
        : <Text style={styles.words}>{words}</Text>}

      <View style={styles.clockRow}>
        <Text style={styles.clockBig}>{left}<Text style={styles.forceUnit}> s</Text></Text>
        <View style={styles.clockTrack}>
          <View style={[styles.clockFill, { width: `${Math.min(1, shownMs / goalMs) * 100}%` }]} />
        </View>
      </View>

      <View style={styles.row}>
        <Pressable style={({ pressed }) => [styles.smallBtn, styles.smallBtnSecondary, pressed && { opacity: 0.8 }]} onPress={togglePause}>
          <Ionicons name={paused ? "play" : "pause"} size={16} color={C.textPrimary} />
          <Text style={[styles.smallBtnText, { color: C.textPrimary }]}>{paused ? "Resume" : "Pause"}</Text>
        </Pressable>
        {holding && (
          <Pressable style={({ pressed }) => [styles.smallBtn, styles.smallBtnSecondary, pressed && { opacity: 0.8 }]} onPress={stop}>
            <Ionicons name="stop" size={16} color={C.textPrimary} />
            <Text style={[styles.smallBtnText, { color: C.textPrimary }]}>Stop</Text>
          </Pressable>
        )}
      </View>

      {s.demo && (
        <Pressable
          style={({ pressed }) => [styles.demoBtn, pressed && { backgroundColor: C.surfaceHigh }]}
          onPressIn={() => setDemoPull(true)}
          onPressOut={() => setDemoPull(false)}
        >
          <Text style={styles.cardText}>Demo scale: press and hold here to pull</Text>
        </Pressable>
      )}

      {/* The way out when the scale isn't there: back to the plain timer. */}
      {wayOut && (
        <Pressable onPress={() => setScaleEnabled(false)} hitSlop={6}>
          <Text style={styles.mutedLink}>Use weights instead</Text>
        </Pressable>
      )}
    </View>
  )
}

// The force bar. The scale sends a few readings a second; the bar glides
// from one to the next (native driver) instead of jumping.
const GLIDE_MS = 200

function Gauge({ fill, color, targetAt }: { fill: number; color: string; targetAt: number | null }) {
  const styles = useSheet(sheet)
  const [width, setWidth] = useState(0)
  const [anim] = useState(() => new Animated.Value(0))
  useEffect(() => {
    Animated.timing(anim, { toValue: fill, duration: GLIDE_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
  }, [anim, fill])
  return (
    <View style={styles.gauge} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {targetAt != null && <View style={[styles.gaugeZone, { left: `${targetAt * 95}%` }]} />}
      {width > 0 && (
        <Animated.View
          style={[styles.gaugeFill, {
            width, backgroundColor: color,
            transform: [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }],
          }]}
        />
      )}
      {targetAt != null && <View style={[styles.gaugeMark, { left: `${targetAt * 100}%` }]} />}
    </View>
  )
}

// A finished hold on the scale: how long and how hard, and a redo.
export function ScaleHoldDone({ result, unit, onRedo }: { result: ScaleHoldResult; unit: WeightUnit; onRedo: () => void }) {
  const C = useC()
  const styles = useSheet(sheet)
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.label}>Held</Text>
      <Text style={[styles.forceBig, { color: C.textPrimary }]}>{result.secs}<Text style={styles.forceUnit}> s</Text></Text>
      <Text style={styles.cardText}>
        {result.avgKg != null ? `Average ${forceLabel(result.avgKg, unit)}` : "Never on target"} · peak {forceLabel(result.peakKg, unit)}
      </Text>
      <Pressable onPress={onRedo} hitSlop={6}>
        <Text style={styles.link}>Redo hold</Text>
      </Pressable>
    </View>
  )
}

// ─── Styles ────────────────────────────────────────────────────────────────

const sheet = paperSheet((C) => StyleSheet.create({
  card: { gap: 10, backgroundColor: C.surface, borderRadius: 14, padding: 14 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: C.textPrimary },
  cardText: { fontSize: 14, lineHeight: 20, color: C.textSecondary },
  tip: { fontSize: 14, lineHeight: 20, color: C.textPrimary },
  liveKg: { fontSize: 17, fontWeight: "800", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  dot: { width: 10, height: 10, borderRadius: 5 },
  row: { flexDirection: "row", alignItems: "center", gap: 18 },
  link: { fontSize: 14, fontWeight: "700", color: C.green },
  mutedLink: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
  smallBtn: {
    alignSelf: "flex-start", height: 40, borderRadius: 12, paddingHorizontal: 16, backgroundColor: C.green,
    flexDirection: "row", alignItems: "center", gap: 6,
  },
  smallBtnSecondary: { backgroundColor: C.surfaceHigh },
  smallBtnText: { fontSize: 15, fontWeight: "800", color: C.onAccent },
  label: { fontSize: 12, fontWeight: "700", color: C.textMuted, textTransform: "uppercase", letterSpacing: 0.6 },
  forceRow: { flexDirection: "row", alignItems: "baseline", gap: 12, flexWrap: "wrap" },
  forceBig: { fontSize: 60, fontWeight: "800", fontVariant: ["tabular-nums"], lineHeight: 66 },
  forceUnit: { fontSize: 24, fontWeight: "700", color: C.textSecondary },
  forceTarget: { fontSize: 18, fontWeight: "700", color: C.textSecondary },
  gauge: { height: 22, borderRadius: 11, backgroundColor: C.surfaceHigh, overflow: "hidden", justifyContent: "center" },
  gaugeZone: { position: "absolute", top: 0, bottom: 0, right: 0, backgroundColor: C.tint("rgba(52,211,153,0.18)") },
  gaugeFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 11 },
  gaugeMark: { position: "absolute", top: 0, bottom: 0, width: 3, marginLeft: -1.5, backgroundColor: C.textPrimary },
  words: { fontSize: 17, fontWeight: "700", color: C.textPrimary },
  clockRow: { gap: 8 },
  clockBig: { fontSize: 44, fontWeight: "800", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  clockTrack: { height: 8, borderRadius: 4, backgroundColor: C.surfaceHigh, overflow: "hidden" },
  clockFill: { height: 8, borderRadius: 4, backgroundColor: C.green },
  raw: { fontSize: 11, color: C.textSecondary, fontFamily: Platform.OS === "ios" ? "Courier" : "monospace" },
  demoBtn: { borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: C.border, padding: 18, alignItems: "center" },
}))
