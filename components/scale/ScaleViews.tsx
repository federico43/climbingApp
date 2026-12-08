// The portable scale's shared pieces (services/scale.ts), used by the S&C
// screens (components/sc/EdgeScreens.tsx, components/sc/HoldColumns.tsx):
// - ScaleStatusLine: where the scale is at, and what to do when it isn't found.
// - useScaleHold: a hold on the scale — target (or max) and live force, and a
//   clock the pull runs by itself (utils/scale/hold.ts), so the hands stay on
//   the edge. Its first-time intro shows in the workout preview
//   (components/FeatureIntros.tsx).

import {
  addScaleListener, openBluetoothSettings, retryScale, scaleLive, setDemoPull, setDemoTarget, useScale, zeroScale,
  type ScaleSnapshot,
} from "@/services/scale"
import { paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import {
  holdAverage, holdPaused, holdSecs, holdShownMs, holdStep, holdStopped, newHold, pullZone, type HoldMode, type HoldState,
} from "@/utils/scale/hold"
import { convertWeight, type WeightUnit } from "@/utils/scProgression"
import { Ionicons } from "@expo/vector-icons"
import { Audio } from "expo-av"
import * as Haptics from "expo-haptics"
import React, { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native"

// ─── First-time intro ───────────────────────────────────────────────────────
// Shown in the workout preview, before the workout opens (Federico
// 2026-12-08: not a pop-up a second after the S&C block appears):
// SCALE_INTRO in components/FeatureIntros.tsx, same seen-flag.

// ─── A clock for the screen (the scale's last reading goes stale) ──────────

export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

export function fmtKg(kg: number, unit: WeightUnit): string {
  const v = convertWeight(kg, "kg", unit)
  return (Math.round(v * 10) / 10).toFixed(1)
}

// A force read on the scale, in the athlete's unit ("40.3 kg").
export function forceLabel(kg: number, unit: WeightUnit): string {
  return `${fmtKg(kg, unit)} ${unit}`
}

// How long the search runs before the tips get louder.
const SEARCH_HINT_MS = 15000

// Where the scale is at, and what to do about it.
export function ScaleStatusLine({ s, now, unit }: { s: ScaleSnapshot; now: number; unit: WeightUnit }) {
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
// The scale hold's logic (shared by ScaleHold and the S&C hold columns,
// components/sc/HoldColumns.tsx): the hold state from the scale's readings,
// pause / stop, the last-3-s ticks and the words for where it's at.
export function useScaleHold(mode: HoldMode, unit: WeightUnit, onDone: (r: ScaleHoldResult) => void) {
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
  return {
    s, now, live, kg, h, paused, holding, left, shownMs, goalMs, target, zone, words, top, fill, targetAt,
    togglePause, stop,
  }
}

export type ScaleHoldApi = ReturnType<typeof useScaleHold>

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
