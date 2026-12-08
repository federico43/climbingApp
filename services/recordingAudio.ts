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
