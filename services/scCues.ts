import { Audio } from "expo-av"
import * as Haptics from "expo-haptics"
import { Platform } from "react-native"

// What an S&C block's timers say (docs/sc-block-ux.md, Phase 8): one
// meaning per cue, so the athlete can follow the block with the phone on
// the floor and music in their ears.
// - tick:   the last 3 s of any countdown (light tap)
// - go:     a hold starts, a rest ends (strong tap)
// - stop:   a hold ends (success vibration)
// - logged: a set was saved (light tap, no sound)
// The rest's own end beep comes from useRestNotification (the same go beep).

type Sound = "tick" | "go" | "stop"

const sounds: Partial<Record<Sound, Audio.Sound>> = {}
let loading: Promise<void> | null = null

/** Loads the sounds ahead of time so they play on the dot. Best-effort. */
export function preloadCues(): Promise<void> {
  if (Platform.OS === "web") return Promise.resolve()
  loading ??= (async () => {
    try {
      // Rings with the iPhone's silent switch on, mixing with any music.
      await Audio.setAudioModeAsync({ playsInSilentModeIOS: true })
      const [tick, go, stop] = await Promise.all([
        Audio.Sound.createAsync(require("@/assets/images/sounds/tick.mp3")),
        Audio.Sound.createAsync(require("@/assets/images/sounds/beepExercise.mp3")),
        Audio.Sound.createAsync(require("@/assets/images/sounds/beepRest.mp3")),
      ])
      sounds.tick = tick.sound
      sounds.go = go.sound
      sounds.stop = stop.sound
    } catch (e) {
      console.log("S&C cue sounds failed to load", e)
      loading = null
    }
  })()
  return loading
}

function play(s: Sound) {
  const sound = sounds[s]
  if (sound) sound.replayAsync().catch(() => {})
  else preloadCues()
}

export const cue = {
  tick() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    play("tick")
  },
  go() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {})
    play("go")
  },
  stop() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    play("stop")
  },
  logged() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
  },
}
