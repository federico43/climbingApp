// The portable scale (WH-C06, utils/scale/whc06.ts) over Bluetooth: one
// store for the whole app, read with useScale() (useSyncExternalStore — the
// React Compiler would cache a plain read in render).
//
// The scale doesn't pair: "connecting" is scanning for its advertisements
// and reading the weight out of each one. The first scale heard is used and
// remembered; another one only takes over once ours has been silent a while.
//
// Bluetooth needs react-native-ble-plx's native code, which only builds made
// after it was added have. On an older build (an EAS update reaching it) the
// module is missing: scaleSupported() is false and the app never shows the
// scale — nothing here imports the library until it's there. In development
// without it (the simulator has no Bluetooth) a demo scale stands in, pulled
// with a button on the hold screen.
//
// Holds on the scale run with no taps, so the phone would dim and lock in
// the middle of a warm-up, and a locked phone stops hearing the scale
// (Android pauses a search like this one with the screen off): the screen
// stays on while the scale is in use, and a search that goes quiet is
// started afresh.

import AsyncStorage from "@react-native-async-storage/async-storage"
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake"
import { useEffect, useSyncExternalStore } from "react"
import { AppState, Linking, NativeModules, PermissionsAndroid, Platform, TurboModuleRegistry } from "react-native"
import { HOLD } from "@/utils/scale/hold"
import { base64ToBytes, bytesToHex, parseWhC06 } from "@/utils/scale/whc06"

export type ScaleStatus =
  | "off"            // not looking
  | "starting"       // asking for Bluetooth
  | "searching"      // looking, no reading yet
  | "ready"          // readings coming in
  | "bluetooth_off"
  | "location_off"   // Android: some phones need Location on to scan
  | "unauthorized"   // Bluetooth (or, on Android, location) not allowed
  | "unsupported"
  | "error"

export interface ScaleSnapshot {
  enabled: boolean        // the athlete trains Edge Lifts with the scale (saved on the device)
  status: ScaleStatus
  kg: number | null       // the last reading, zeroed (kg)
  at: number              // when it came (Date.now(); 0 = none yet)
  searchingSince: number
  demo: boolean
  deviceName: string | null
  rawHex: string | null   // the last packet, to check the format on a real scale
  rate: number            // readings per second lately (what the scale and phone manage)
  allRate: number         // advertisements per second from every device nearby (diagnostics)
  restarts: number        // searches started afresh this session, the scale gone quiet (diagnostics)
  error: string | null
}

const ENABLED_KEY = "scale.edgeLifts"
const DEVICE_KEY = "scale.deviceId"
// Our scale silent this long → another one may take over.
const SWITCH_MS = 5000
// Nobody needs the scale → stop scanning after this (Android limits how
// often a scan can start, so moving between screens mustn't restart it).
const STOP_AFTER_MS = 15000
const KEEP_AWAKE_TAG = "scale"

let snap: ScaleSnapshot = {
  enabled: false, status: "off", kg: null, at: 0, searchingSince: 0, demo: false, deviceName: null, rawHex: null, rate: 0,
  allRate: 0, restarts: 0, error: null,
}
const listeners = new Set<() => void>()
const sampleListeners = new Set<(t: number, kg: number) => void>()

function emit(patch: Partial<ScaleSnapshot>) {
  snap = { ...snap, ...patch }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  loadEnabled()
  return () => { listeners.delete(l) }
}
const getSnapshot = () => snap

// Everything, re-rendering on every reading: only for the screens that show it.
export function useScale(): ScaleSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

// Just whether the athlete uses the scale: re-renders only when that changes
// (the workout screens around the scale mustn't re-render on every reading).
const getEnabled = () => snap.enabled
export function useScaleEnabled(): boolean {
  return useSyncExternalStore(subscribe, getEnabled, getEnabled)
}

// Every reading as it comes (time ms, kg) — for a hold, which mustn't miss any.
export function addScaleListener(fn: (t: number, kg: number) => void): () => void {
  sampleListeners.add(fn)
  return () => { sampleListeners.delete(fn) }
}

// Readings are coming in now (not just found once).
export function scaleLive(s: ScaleSnapshot, now: number): boolean {
  return s.status === "ready" && s.kg != null && now - s.at < HOLD.staleMs
}

// ─── Support ────────────────────────────────────────────────────────────────

function nativeBle(): boolean {
  if (Platform.OS === "web") return false
  try {
    return !!(NativeModules as any).BlePlx || !!TurboModuleRegistry.get("BlePlx")
  } catch {
    return false
  }
}

// Whether this build can use the scale (or, in development, the demo one).
export function scaleSupported(): boolean {
  return nativeBle() || __DEV__
}

// ─── The athlete's choice ───────────────────────────────────────────────────

let enabledLoaded = false
function loadEnabled() {
  if (enabledLoaded) return
  enabledLoaded = true
  AsyncStorage.getItem(ENABLED_KEY)
    .then((v) => { if (v === "1" && scaleSupported()) emit({ enabled: true }) })
    .catch(() => {})
}

export function setScaleEnabled(on: boolean) {
  emit({ enabled: on && scaleSupported() })
  AsyncStorage.setItem(ENABLED_KEY, on ? "1" : "0").catch(() => {})
}

// ─── Zero ───────────────────────────────────────────────────────────────────

// The app's own zero on top of the scale's (kg); the scale zeroes itself
// when switched on, so this is only for "Zero" by hand.
let zero = 0
let lastRaw: number | null = null

export function zeroScale() {
  if (lastRaw == null) return
  zero = lastRaw
  emit({ kg: 0 })
}

// When the last readings came, for the rate.
const RATE_WINDOW_MS = 2000
const recent: number[] = []

// Nobody pulling (under this, kg) since when: 0 = pulled now.
const IDLE_KG = 2
let idleSince = 0

function reading(raw: number, hex: string | null, name: string | null) {
  lastRaw = raw
  const now = Date.now()
  recent.push(now)
  while (recent.length && now - recent[0] > RATE_WINDOW_MS) recent.shift()
  const kg = Math.round((raw - zero) * 100) / 100
  idleSince = Math.abs(kg) < IDLE_KG ? idleSince || now : 0
  emit({ status: "ready", kg, at: now, rawHex: hex, deviceName: name ?? snap.deviceName, rate: recent.length / (RATE_WINDOW_MS / 1000), error: null })
  sampleListeners.forEach((fn) => fn(now, kg))
}

// ─── Diagnostics ────────────────────────────────────────────────────────────

// "[scale] …" lines in the terminal running Metro (development builds): what
// Bluetooth did, to tell a scale that switched off from a search that stalled.
function log(...args: unknown[]) {
  if (__DEV__) console.log("[scale]", ...args)
}

const SUMMARY_MS = 10000
let advertsAll = 0     // advertisements handed over since the last summary, any device
let advertsScale = 0   // … of them from a WH-C06
let lastSummary = 0

function summary(now: number) {
  const secs = (now - lastSummary) / 1000
  if (lastSummary > 0 && secs > 0) {
    const allRate = Math.round(advertsAll / secs)
    const ago = snap.at ? `${((now - snap.at) / 1000).toFixed(1)} s ago` : "never"
    log(`last ${Math.round(secs)} s: ${allRate}/s from all devices, ${(advertsScale / secs).toFixed(1)}/s from the scale, last reading ${ago}, ${snap.status}, app ${AppState.currentState}`)
    if (allRate !== snap.allRate) emit({ allRate })
  }
  advertsAll = 0
  advertsScale = 0
  lastSummary = now
}

// ─── Bluetooth ──────────────────────────────────────────────────────────────

let manager: any = null
let stateSub: { remove: () => void } | null = null
let appStateSub: { remove: () => void } | null = null
let scanning = false
let scanStartedAt = 0
let heardSinceStart = false
// Android quietly turns a scan running over 30 min into one that hears
// almost nothing: start it afresh before that (a long S&C block).
const RESCAN_MS = 20 * 60 * 1000
let rescanTimer: ReturnType<typeof setTimeout> | null = null
// Android blocks an app's 5th scan start within 30 s, without a word (the
// scan just hears nothing): stay under that, waiting when needed.
const SCAN_WINDOW_MS = 30000
const SCAN_STARTS_MAX = 4
const scanStarts: number[] = []
let deferTimer: ReturnType<typeof setTimeout> | null = null
// No reading for this long → start the search afresh: soon at first (before
// the screen says it's lost), then less and less often (the scale may
// simply be off).
const QUIET_STEPS_MS = [2500, 8000, 15000, 30000, 60000]
// Some phones stop handing over a long scan's results after a few minutes
// (on Android the scale dropped ~4 min into the warm-up, twice): a scan that
// has run this long is started afresh while nobody is pulling, so a stall
// doesn't land in the middle of a hold.
const REFRESH_MS = 2 * 60 * 1000
const REFRESH_IDLE_MS = 3000
let quietRestarts = 0   // since the last reading
let watchTimer: ReturnType<typeof setInterval> | null = null
let lockedId: string | null = null
let lockedAt = 0
let deviceLoaded = false

async function androidPermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return true
  const api = typeof Platform.Version === "number" ? Platform.Version : parseInt(String(Platform.Version), 10)
  const P = PermissionsAndroid.PERMISSIONS
  // Android 12+: "Nearby devices" (scan + connect, one prompt) and location —
  // the scale's data is in its advertisements, which some phones only hand
  // over with location allowed.
  const wanted = api >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT, P.ACCESS_FINE_LOCATION] : [P.ACCESS_FINE_LOCATION]
  try {
    const res = await PermissionsAndroid.requestMultiple(wanted)
    const ok = wanted.every((p) => res[p] === PermissionsAndroid.RESULTS.GRANTED)
    if (!ok) log("permissions:", JSON.stringify(res))
    return ok
  } catch {
    return false
  }
}

function onAdvert(id: string, name: string | null, b64: string | null) {
  advertsAll += 1
  // Not company 0x0100 (bytes 00 01 → base64 "AA…"): skip the decode, most
  // of what's heard is other devices.
  if (!b64 || !b64.startsWith("AA")) return
  const raw = base64ToBytes(b64)
  const r = parseWhC06(raw)
  if (!r) return
  advertsScale += 1
  const now = Date.now()
  if (lockedId && id !== lockedId && now - lockedAt < SWITCH_MS) return
  if (id !== lockedId) {
    log(`using scale ${name ?? "(no name)"} ${id}${lockedId ? `, was ${lockedId}` : ""}`)
    lockedId = id
    zero = 0
    AsyncStorage.setItem(DEVICE_KEY, id).catch(() => {})
  }
  if (!heardSinceStart) {
    heardSinceStart = true
    log(`hearing the scale, ${((now - scanStartedAt) / 1000).toFixed(1)} s after the search started`)
  }
  quietRestarts = 0
  lockedAt = now
  reading(r.kg, bytesToHex(raw), name)
}

function startScan() {
  if (scanning || deferTimer || !manager) return
  const now = Date.now()
  if (snap.status !== "ready" && snap.status !== "searching") emit({ status: "searching", searchingSince: now })
  while (scanStarts.length && now - scanStarts[0] > SCAN_WINDOW_MS) scanStarts.shift()
  if (scanStarts.length >= SCAN_STARTS_MAX) {
    const wait = scanStarts[0] + SCAN_WINDOW_MS - now + 200
    log(`many searches lately: the next one in ${(wait / 1000).toFixed(1)} s`)
    deferTimer = setTimeout(() => { deferTimer = null; startScan() }, wait)
    return
  }
  scanStarts.push(now)
  scanning = true
  scanStartedAt = now
  heardSinceStart = false
  log("search started")
  if (Platform.OS === "android") {
    rescanTimer = setTimeout(() => { rescanTimer = null; if (scanning) { stopScan("20 min"); startScan() } }, RESCAN_MS)
  }
  manager.startDeviceScan(
    null,
    // Every advertisement, as fast as the phone gives them (Android: low
    // latency, all matches; iOS: duplicates on, in the foreground).
    { allowDuplicates: true, scanMode: 2, callbackType: 1 },
    (error: any, device: any) => {
      if (error) {
        scanning = false
        // Drop the library's listener now (a new scan would add a second one).
        try { manager?.stopDeviceScan()?.catch?.(() => {}) } catch { /* stopped */ }
        const code = Number(error.errorCode)
        log(`search failed: ${code} ${error.message ?? ""} ${error.reason ?? ""} ${error.androidErrorCode ?? ""}`)
        emit(code === 101 ? { status: "unauthorized" }
          : code === 102 ? { status: "bluetooth_off" }
          : code === 601 ? { status: "location_off" }
          : code === 100 ? { status: "unsupported" }
          : { status: "error", error: String(error.message ?? error) })
        return
      }
      if (device) onAdvert(device.id, device.localName ?? device.name ?? null, device.manufacturerData ?? null)
    },
  )?.catch?.(() => {})
}

function stopScan(why: string) {
  if (rescanTimer) { clearTimeout(rescanTimer); rescanTimer = null }
  if (deferTimer) { clearTimeout(deferTimer); deferTimer = null }
  if (scanning) log(`search stopped (${why})`)
  scanning = false
  // Even after a failed scan: the library keeps its listener until told
  // (and a new scan would add a second one).
  try { manager?.stopDeviceScan()?.catch?.(() => {}) } catch { /* already stopped */ }
}

// Every second while the scale is wanted: the summary line, a search that's
// gone quiet started afresh, and a long one refreshed between pulls.
function watch() {
  const now = Date.now()
  if (now - lastSummary >= SUMMARY_MS) summary(now)
  if (!scanning) return
  const quietMs = now - Math.max(snap.at, scanStartedAt)
  if (quietMs >= QUIET_STEPS_MS[Math.min(quietRestarts, QUIET_STEPS_MS.length - 1)]) {
    quietRestarts += 1
    emit({ restarts: snap.restarts + 1 })
    stopScan(`no reading for ${(quietMs / 1000).toFixed(1)} s`)
    startScan()
  } else if (now - scanStartedAt >= REFRESH_MS && quietMs < 1000 && idleSince > 0 && now - idleSince >= REFRESH_IDLE_MS) {
    stopScan("refresh between pulls")
    startScan()
  }
}

async function startBle() {
  emit({ status: "starting", demo: false, error: null })
  quietRestarts = 0
  idleSince = 0
  if (!deviceLoaded) {
    deviceLoaded = true
    lockedId = await AsyncStorage.getItem(DEVICE_KEY).catch(() => null)
  }
  if (!(await androidPermissions())) return emit({ status: "unauthorized" })
  if (want === 0) return emit({ status: "off" })   // left the screen meanwhile
  try {
    if (!manager) {
      // Only here: the library needs its native code (see the top of the file).
      const { BleManager } = require("react-native-ble-plx")
      manager = new BleManager()
    }
    stateSub?.remove()
    // iOS asks for Bluetooth the first time this runs.
    stateSub = manager.onStateChange((state: string) => {
      log(`Bluetooth ${state}`)
      if (state === "PoweredOn") startScan()
      else if (state === "PoweredOff") { stopScan("Bluetooth off"); emit({ status: "bluetooth_off" }) }
      else if (state === "Unauthorized") { stopScan("not allowed"); emit({ status: "unauthorized" }) }
      else if (state === "Unsupported") emit({ status: "unsupported" })
    }, true)
    appStateSub?.remove()
    appStateSub = __DEV__ ? AppState.addEventListener("change", (st) => log(`app ${st}`)) : null
    if (!watchTimer) {
      lastSummary = Date.now()
      watchTimer = setInterval(watch, 1000)
    }
  } catch (e: any) {
    log("couldn't start Bluetooth:", String(e?.message ?? e))
    emit({ status: "error", error: String(e?.message ?? e) })
  }
}

function stopBle(why: string) {
  stopScan(why)
  stateSub?.remove()
  stateSub = null
  appStateSub?.remove()
  appStateSub = null
  if (watchTimer) { clearInterval(watchTimer); watchTimer = null }
}

// ─── Demo scale (development without Bluetooth) ─────────────────────────────

let demoTimer: ReturnType<typeof setInterval> | null = null
let demoStartTimer: ReturnType<typeof setTimeout> | null = null
let demoPulling = false
let demoTarget = 30
let demoKg = 0

// The demo's "pull" button: held = pulling, a bit over the target.
export function setDemoPull(on: boolean) { demoPulling = on }
export function setDemoTarget(kg: number) { if (kg > 0) demoTarget = kg }

function startDemo() {
  emit({ status: "searching", searchingSince: Date.now(), demo: true, deviceName: "Demo scale", error: null })
  demoStartTimer = setTimeout(() => {
    demoKg = 0
    demoTimer = setInterval(() => {
      const goal = demoPulling ? demoTarget * 1.03 : 0
      demoKg += (goal - demoKg) * (demoPulling ? 0.25 : 0.4) + (demoPulling ? (Math.random() - 0.5) * 0.6 : 0)
      reading(Math.max(0, Math.round(demoKg * 100) / 100), null, "Demo scale")
    }, 150)
  }, 1200)
}

function stopDemo() {
  if (demoStartTimer) clearTimeout(demoStartTimer)
  if (demoTimer) clearInterval(demoTimer)
  demoStartTimer = null
  demoTimer = null
  demoPulling = false
}

// ─── Start / stop ───────────────────────────────────────────────────────────

let want = 0
let stopTimer: ReturnType<typeof setTimeout> | null = null

function start() {
  if (stopTimer) { clearTimeout(stopTimer); stopTimer = null }
  // Holds run with no taps: the screen mustn't dim and lock (see the top).
  activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {})
  if (snap.status !== "off" && snap.status !== "error" && snap.status !== "unsupported") return
  if (nativeBle()) void startBle()
  else if (__DEV__) startDemo()
  else emit({ status: "unsupported" })
}

function stop() {
  stopBle("nobody needs the scale")
  stopDemo()
  deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {})
  emit({ status: "off", kg: null, at: 0, error: null, restarts: 0, allRate: 0 })
}

// Look for the scale while `active` (any screen that uses it); stops a while
// after the last one is gone.
export function useScaleSession(active: boolean) {
  useEffect(() => {
    if (!active) return
    want += 1
    start()
    return () => {
      want -= 1
      if (want === 0) {
        if (stopTimer) clearTimeout(stopTimer)
        stopTimer = setTimeout(() => { stopTimer = null; if (want === 0) stop() }, STOP_AFTER_MS)
      }
    }
  }, [active])
}

// Try again after fixing Bluetooth / permissions (or a stuck search).
export function retryScale() {
  stopBle("Search again tapped")
  stopDemo()
  emit({ status: "off" })
  if (want > 0) start()
}

export function openBluetoothSettings() {
  Linking.openSettings().catch(() => {})
}
