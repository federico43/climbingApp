import { requireOptionalNativeModule } from "expo"

// While the coach records feedback, the camera needs the phone's audio
// session in "play and record". expo-video switches it to "playback only"
// every time any clip plays, pauses, reaches its end or is muted, which cuts
// the microphone of a recording that's running at the same time: the
// recording then stops early, fails, or never finishes saving.
//
// Builds with patches/expo-video+3.0.16.patch can hold expo-video off the
// audio session for the length of a recording. Older builds (and Android,
// where expo-video doesn't touch the recording) can't, and these helpers do
// nothing there.

type ExpoVideoModule = { setAudioSessionLocked?: (locked: boolean) => void }

const expoVideo = requireOptionalNativeModule<ExpoVideoModule>("ExpoVideo")

// Music (Spotify etc.) playing while the camera records. Since iOS 18 a
// camera that records with the mic stops other apps' audio unless iOS is told
// to mix: setting the audio session to mix by hand wasn't enough (Spotify
// still stopped on an iPhone 12 Pro Max, iOS 27.2.1, 2026-12-08). Builds with
// patches/expo-camera+17.0.10.patch from 2026-12-08 on take a strategy:
// - "auto": iOS sets the audio session up itself, like the Camera app, and
//   mixes with other apps (what react-native-vision-camera 5 does);
// - "manual": the app sets it up (mix, Bluetooth headphones as A2DP, speaker)
//   and iOS is told to mix too;
// - "legacy": the app sets it up and nothing else (older builds).
// Switching needs no new build: change it here and reload.
type CameraAudioStrategy = "auto" | "manual" | "legacy"
export const CAMERA_AUDIO_STRATEGY: CameraAudioStrategy = "auto"

type ExpoCameraModule = {
  setRecordingAudioStrategy?: (strategy: CameraAudioStrategy) => void
  describeRecordingAudio?: () => string
}

const expoCamera = requireOptionalNativeModule<ExpoCameraModule>("ExpoCamera")

// Before any camera opens: it's read when a camera is created.
try {
  expoCamera?.setRecordingAudioStrategy?.(CAMERA_AUDIO_STRATEGY)
} catch (err) {
  console.warn("recordingAudio: couldn't set the camera audio strategy:", err)
}

/**
 * The phone's audio right now, for the logs: whether another app's music is
 * still playing, the audio session and where sound goes in and out. Null on
 * builds without it (and on Android).
 */
export function describeRecordingAudio(): string | null {
  try {
    return expoCamera?.describeRecordingAudio?.() ?? null
  } catch {
    return null
  }
}

let holds = 0

/** Whether this build can keep clip playback from cutting a recording. */
export function canHoldRecordingAudio(): boolean {
  return typeof expoVideo?.setAudioSessionLocked === "function"
}

/**
 * Keeps clips from touching the audio session until the returned function is
 * called. Take it before the camera starts recording and give it back once
 * the recording is saved (or abandoned).
 */
export function holdRecordingAudio(): () => void {
  const lock = expoVideo?.setAudioSessionLocked
  if (typeof lock !== "function") return () => {}
  holds += 1
  if (holds === 1) lock(true)
  let released = false
  return () => {
    if (released) return
    released = true
    holds -= 1
    if (holds === 0) lock(false)
  }
}
