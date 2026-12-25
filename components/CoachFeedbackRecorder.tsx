import { useHoldUpdates } from "@/utils/updateHold"
import { PaperDark, paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { DebugLogOverlay } from "@/components/DebugLogOverlay"
import { DrawingCanvas } from "@/components/DrawingCanvas"
import { useFeedbackReplay } from "@/hooks/useFeedbackReplay"
import { canHoldRecordingAudio, describeRecordingAudio, holdRecordingAudio } from "@/services/recordingAudio"
import { COACH_BUBBLE_BITRATE, RECORDING_CODEC } from "@/services/recordingQuality"
import { getCachedVideoAspect, loadVideoAspect, VideoAspectSize } from "@/services/videoAspect"
import { retryCoachUpload, useCoachUploads, waitForCoachUpload } from "@/services/coachUpload"
import { sendFeedbackNotification } from "@/services/notifications"
import { createVideoFeedback, Stroke, TimelineEvent, uploadBubbleVideo, VideoRow } from "@/services/videoStorage"
import { elapsedLabel, formatBytes, recorderContextLine } from "@/utils/recordingAttempt"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { CameraView, useCameraPermissions, useMicrophonePermissions } from "expo-camera"
import Constants from "expo-constants"
import * as Device from "expo-device"
import * as FileSystem from "expo-file-system/legacy"
import * as Updates from "expo-updates"
import { useVideoPlayer, VideoPlayer, VideoView } from "expo-video"
import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Alert, Linking, PanResponder, Platform, Pressable, StyleSheet, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, "0")}`
}

// Deliberately not gated on __DEV__: DebugLogOverlay (rendered below) is how
// these get read back on a real phone with no Metro/Xcode console attached
// (🐞 → Share).
function dbg(...args: any[]) {
  console.log("[feedback]", ...args)
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// How long "reviewing" is allowed to sit without a bubbleUri before we give
// the coach an escape hatch instead of leaving them on an unexplained spinner
// forever (the camera can fail to finish the file).
const FINALIZE_TIMEOUT_MS = 12_000

// How long "recording" is allowed to sit without the camera ever reporting
// onCameraReady before we give up and tell the coach, instead of silently
// never calling recordAsync() at all.
const CAMERA_READY_TIMEOUT_MS = 5_000

const MAX_RECORDING_MS = 180_000

// ready → recording → reviewing → sending → sent. "reviewing" (preview the
// take, discard-and-retry or send) exists so a botched recording doesn't
// force sending garbage or fully closing the modal.
type RecPhase = "ready" | "recording" | "reviewing" | "sending" | "sent"
type InteractionMode = "control" | "draw"

// One Start → recording → saved (or failed) cycle. A late result from a take
// the coach already left (discarded, closed, started again) is ignored.
interface Take {
  id: number
  tappedAt: number
  // When recordAsync was called, 0 before that: the recording's t=0, which
  // every timeline event's atMs counts from.
  startedAt: number
  stopRequested: boolean
  stoppedAt: number
}

let takeCount = 0

// "fb#2 +4.1s": which take, and the time since its Start tap.
function tag(take: Take): string {
  return `fb#${take.id} ${elapsedLabel(take.tappedAt, Date.now())}`
}

// Whether another app's music is still playing at this step of a take, plus
// the phone's audio setup (see describeRecordingAudio). Nothing on builds
// that can't tell.
function logAudio(take: Take, step: string) {
  const audio = describeRecordingAudio()
  if (audio) dbg(`${tag(take)} audio ${step} · ${audio}`)
}

interface Props {
  player: VideoPlayer
  video: VideoRow
  // The whole clip on the phone, when `player` plays from a file (see
  // VideoPlayerModal): read for the clip's shape instead of R2.
  clipFileUri?: string | null
  positionMs: number
  durationMs: number
  onClose: () => void
  onSent: () => void
  // Set while the clip itself is a video the coach just added, maybe still
  // uploading (services/coachUpload.ts): the header shows how far it is, and
  // sending waits for it.
  uploadId?: string
  athleteName?: string
}

// The coach's narrated review: their camera+mic bubble records while they
// play/pause/seek the reference clip (rendered here, wrapped in
// DrawingCanvas) and draw over it. Every action gets timestamped into a
// TimelineEvent log, which — together with the bubble recording — is all the
// athlete's replay needs to reconstruct the session (see
// hooks/useFeedbackReplay.ts). No flattened video is ever produced.
// Media screen: always dark Paper (photos and video read best on a dark frame).
export function CoachFeedbackRecorder(props: Props) {
  return (
    <PaperDark>
      <CoachFeedbackRecorderBody {...props} />
    </PaperDark>
  )
}

function CoachFeedbackRecorderBody({ player, video, clipFileUri, positionMs, durationMs, onClose, onSent, uploadId, athleteName }: Props) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  // A reload here would lose unsaved work — see utils/updateHold.ts.
  useHoldUpdates()
  const [recPhase, setRecPhase] = useState<RecPhase>("ready")
  const [interactionMode, setInteractionMode] = useState<InteractionMode>("control")
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [bubbleUri, setBubbleUri] = useState<string | null>(null)
  const [videoAspect, setVideoAspect] = useState<VideoAspectSize | null>(() => getCachedVideoAspect(video))
  const [finalizeTimedOut, setFinalizeTimedOut] = useState(false)
  // Surfaced on the "Finalizing recording…" screen so a stuck finalize is
  // visibly a stuck finalize (a climbing counter, not a frozen spinner).
  const [finalizeElapsedSec, setFinalizeElapsedSec] = useState(0)
  // Frozen snapshot of timelineRef.current taken the moment recording stops.
  // The live timelineRef mutates on every draw/seek during "recording"
  // without triggering a re-render (that's the point — see logEvent), so it
  // can't be handed to useFeedbackReplay directly. This copy is what
  // "reviewing" replays from instead.
  const [reviewTimeline, setReviewTimeline] = useState<TimelineEvent[]>([])
  const [replayStrokes, setReplayStrokes] = useState<Stroke[]>([])
  // onCameraReady is expo-camera's own signal that the native view and
  // hardware are ready for recordAsync() (a non-null ref isn't: on Android
  // the native view registers asynchronously, "Unable to find the class
  // ExpoCameraView view with tag N").
  const [cameraReady, setCameraReady] = useState(false)
  // True while recordAsync() runs. The clip, the drawing and the scrub bar
  // only respond from then on, so nothing the coach does lands before the
  // recording's t=0 (it would be missing from the athlete's replay).
  const [recordingLive, setRecordingLive] = useState(false)
  const [recElapsedMs, setRecElapsedMs] = useState(0)
  // player.playing for the Control button: a native property, so changing it
  // doesn't re-render this screen by itself.
  const [clipPlaying, setClipPlaying] = useState(false)
  const [cameraPermission, requestCameraPermission] = useCameraPermissions()
  const [micPermission, requestMicPermission] = useMicrophonePermissions()
  const clipUpload = useCoachUploads().find((u) => u.id === uploadId) ?? null
  // How much of the coach's recording is up (0-1), while sending.
  const [bubbleProgress, setBubbleProgress] = useState(0)
  // The recording's file once it's up, so sending again after the clip (or
  // the feedback row) failed doesn't upload it twice.
  const sentBubbleRef = useRef<{ uri: string; url: string; key: string } | null>(null)

  const cameraRef = useRef<CameraView>(null)
  const timelineRef = useRef<TimelineEvent[]>([])
  const takeRef = useRef<Take | null>(null)
  const recordedDurationMsRef = useRef(0)
  const progressBarWidthRef = useRef(0)
  // The recording's async work outlives renders: it reads the player through
  // this, and stops touching state once the screen is gone.
  const playerRef = useRef(player)
  playerRef.current = player
  const unmountedRef = useRef(false)
  useEffect(() => {
    unmountedRef.current = false
    return () => { unmountedRef.current = true }
  }, [])

  // Which phone, build and update these logs come from, and whether this
  // build can keep the clip from cutting the recording's sound (see
  // services/recordingAudio.ts).
  useEffect(() => {
    const hold = canHoldRecordingAudio()
      ? "yes"
      : Platform.OS === "ios"
        ? "NO, this build predates the fix (playing the clip can cut the recording)"
        : "not needed"
    dbg(`open · ${recorderContextLine({
      model: Device.modelName,
      os: Platform.OS,
      osVersion: Platform.Version,
      nativeBuild: Platform.OS === "ios" ? Constants.platform?.ios?.buildNumber : null,
      updateId: Updates.updateId,
      updateCreatedAt: Updates.createdAt,
      channel: Updates.channel,
    })} · clip ${video.$id} from ${clipFileUri ? "a file on the phone" : "the stream"} · clip audio hold: ${hold}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per screen
  }, [])

  // The clip stays muted on this screen: only the coach's narration matters,
  // and the bubble's mic shouldn't pick the clip up (it also stays muted in
  // "reviewing", same as the athlete's replay). Muting resets the audio
  // session (expo-video), so it happens here, long before Start, rather than
  // as the camera starts. Restored when the coach leaves.
  useEffect(() => {
    try {
      if (!player.muted) player.muted = true
    } catch {}
    return () => {
      try {
        player.muted = false
      } catch (e) {
        // `player` belongs to VideoPlayerModal. Closing the whole modal
        // unmounts both with no ordering guarantee, so it may already be
        // released: nothing to restore then.
        if (__DEV__) console.log("[feedback] player already released on cleanup, skipping unmute:", (e as any)?.message ?? e)
      }
    }
  }, [player])

  // `player` autoplays as soon as its source loads (see VideoPlayerModal),
  // and the pencil icon on a clip card opens this screen directly. Without
  // this the clip would keep playing behind "ready" while the coach reads
  // the hint, and that elapsed position would become the recording's start.
  useEffect(() => {
    if (recPhase === "ready") player.pause()
  }, [recPhase, player])

  useEffect(() => {
    const sub = player.addListener("playingChange", ({ isPlaying }) => {
      setClipPlaying(isPlaying)
      const take = takeRef.current
      if (take?.startedAt && !take.stopRequested) {
        dbg(`${tag(take)} clip ${isPlaying ? "playing" : "stopped"} at ${formatTime(player.currentTime * 1000)}`)
      }
    })
    return () => sub.remove()
  }, [player])

  // The camera stays mounted until the recording's file is saved (see
  // cameraShouldBeMounted in the render), and clips stay off the audio
  // session for exactly that long: every play, pause or end of the clip
  // would otherwise switch the phone to "playback only" and cut the
  // microphone mid-recording (services/recordingAudio.ts).
  const cameraShouldBeMounted = recPhase === "recording" || (recPhase === "reviewing" && !bubbleUri)
  useEffect(() => {
    if (!cameraShouldBeMounted) return
    return holdRecordingAudio()
  }, [cameraShouldBeMounted])

  // Preview of the just-recorded bubble during "reviewing"/"sending"/"sent" —
  // autoplay + loop. timeUpdateEventInterval defaults to effectively never
  // firing; useFeedbackReplay below drives the whole composited preview off
  // this player's timeUpdate. Matches FeedbackViewer.tsx's bubblePlayer.
  const bubblePlayer = useVideoPlayer(bubbleUri ? { uri: bubbleUri } : null, (p) => {
    // Keeps the coach's music going while the take plays back (see the clip
    // player in VideoPlayerModal).
    p.audioMixingMode = "mixWithOthers"
    p.loop = true
    p.timeUpdateEventInterval = 0.1
    // Not playing here: the statusChange listener below starts it once it
    // has loaded, a beat after its VideoView first attaches (playing in the
    // same commit sometimes rendered the bubble blank).
  })

  useEffect(() => {
    const sub = bubblePlayer.addListener("statusChange", ({ status, error }) => {
      console.log("[feedback] bubblePlayer status:", status, error ? `error: ${error.message}` : "")
      if (status === "readyToPlay" && !bubblePlayer.playing) bubblePlayer.play()
    })
    return () => sub.remove()
  }, [bubblePlayer])

  // Drives the reference clip + drawing overlay during "reviewing" off the
  // bubble's own clock — the same engine FeedbackViewer.tsx uses for the
  // athlete's replay — so the coach previews what the athlete will see.
  // No-ops before Stop (reviewTimeline is empty, bubblePlayer has no source).
  useFeedbackReplay(reviewTimeline, bubblePlayer, player, setReplayStrokes)

  // DrawingCanvas needs the clip's displayed aspect ratio (rotation applied,
  // which player.videoTrack.size doesn't do). Render waits on it instead of
  // guessing 16:9 and visibly snapping once it resolves.
  useEffect(() => {
    const cached = getCachedVideoAspect(video)
    if (cached) { setVideoAspect(cached); return }
    let cancelled = false
    loadVideoAspect(video, clipFileUri).then((size) => {
      if (!cancelled) setVideoAspect(size)
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on clip identity, not the video object
  }, [video.$id, video.url, video.thumb, clipFileUri])

  // After Stop the file still has to be written. If that never finishes,
  // offer a way out instead of an endless spinner.
  useEffect(() => {
    if (recPhase !== "reviewing" || bubbleUri) {
      setFinalizeTimedOut(false)
      return
    }
    const t = setTimeout(() => {
      const take = takeRef.current
      console.warn(`${take ? tag(take) : "[feedback]"} recording still not saved ${FINALIZE_TIMEOUT_MS / 1000}s after stop`)
      setFinalizeTimedOut(true)
    }, FINALIZE_TIMEOUT_MS)
    return () => clearTimeout(t)
  }, [recPhase, bubbleUri])

  // Ticks once a second alongside the timeout above, for the on-screen counter.
  useEffect(() => {
    if (recPhase !== "reviewing" || bubbleUri) {
      setFinalizeElapsedSec(0)
      return
    }
    const start = Date.now()
    const id = setInterval(() => setFinalizeElapsedSec(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(id)
  }, [recPhase, bubbleUri])

  // If onCameraReady never fires (no camera hardware — the iOS Simulator —
  // or a native failure to start), say so instead of sitting on "recording"
  // with recordAsync() never attempted.
  useEffect(() => {
    if (recPhase !== "recording" || cameraReady) return
    const t = setTimeout(() => {
      const take = takeRef.current
      console.warn(`${take ? tag(take) : "[feedback]"} camera did not report ready within ${CAMERA_READY_TIMEOUT_MS / 1000}s`)
      takeRef.current = null
      resetToReady()
      Alert.alert(
        "Camera didn't start",
        "The camera never became ready to record. If you're on a simulator, this feature needs a real device. Otherwise, try again."
      )
    }, CAMERA_READY_TIMEOUT_MS)
    return () => clearTimeout(t)
  }, [recPhase, cameraReady])

  // The recording's clock for the header.
  useEffect(() => {
    if (recPhase !== "recording" || !recordingLive) return
    const id = setInterval(() => {
      const startedAt = takeRef.current?.startedAt
      if (startedAt) setRecElapsedMs(Date.now() - startedAt)
    }, 500)
    return () => clearInterval(id)
  }, [recPhase, recordingLive])

  function elapsedMs() {
    const startedAt = takeRef.current?.startedAt
    return startedAt ? Date.now() - startedAt : 0
  }

  function logEvent(ev: TimelineEvent) {
    timelineRef.current = [...timelineRef.current, ev]
  }

  // Back to "ready" with nothing recorded. Also called from the recording's
  // async work, so it only uses refs and state setters.
  function resetToReady() {
    setBubbleUri(null)
    timelineRef.current = []
    setStrokes([])
    setReviewTimeline([])
    setReplayStrokes([])
    setRecordingLive(false)
    setCameraReady(false)
    setInteractionMode("control")
    try {
      playerRef.current.pause()
      playerRef.current.currentTime = 0
    } catch {}
    setRecPhase("ready")
  }

  async function handleStart() {
    const cam = cameraPermission?.granted ? cameraPermission : await requestCameraPermission()
    const mic = micPermission?.granted ? micPermission : await requestMicPermission()
    if (!cam.granted || !mic.granted) {
      dbg(`start: camera ${cam.granted ? "allowed" : "not allowed"}, microphone ${mic.granted ? "allowed" : "not allowed"}`)
      Alert.alert("Camera & microphone access needed", "Allow both for this app in Settings to record feedback.", [
        { text: "Cancel", style: "cancel" },
        { text: "Open Settings", onPress: () => { Linking.openSettings().catch(() => {}) } },
      ])
      return
    }
    const take: Take = { id: ++takeCount, tappedAt: Date.now(), startedAt: 0, stopRequested: false, stoppedAt: 0 }
    takeRef.current = take
    dbg(`${tag(take)} start tapped, clip at ${formatTime(player.currentTime * 1000)}`)
    logAudio(take, "before the camera")
    timelineRef.current = []
    setStrokes([])
    setInteractionMode("control")
    setCameraReady(false)
    setRecordingLive(false)
    setRecElapsedMs(0)
    setRecPhase("recording")
    // The clip stays paused (wherever "ready" left it) until the coach taps
    // play: it used to start on its own under a coach who went straight to
    // drawing. The recording's first timeline event records whichever state
    // it's in when recordAsync() actually starts (see below).
  }

  // Fires recordAsync() once <CameraView> has mounted (it only renders in
  // "recording", so cameraRef is still null inside handleStart) AND the
  // native side has confirmed onCameraReady.
  //
  // On iOS, mode="video" sets up the movie output in a separate async step
  // that can trail onCameraReady, so recordAsync() can briefly reject with
  // "Camera is not ready yet". That resolves itself within a beat, so it's
  // retried here instead of shown as an error.
  //
  // Deliberately no cleanup: recordAsync()'s promise settles *after* Stop
  // has already moved recPhase on, and the take (takeRef) is what decides
  // whether its result still counts.
  useEffect(() => {
    if (recPhase !== "recording" || !cameraReady) return
    const take = takeRef.current
    if (!take || take.startedAt || take.stopRequested) return
    const camera = cameraRef.current
    if (!camera) {
      console.warn(`${tag(take)} camera reported ready but its ref is missing, recording not started`)
      return
    }
    const isCurrent = () => takeRef.current === take && !unmountedRef.current
    dbg(`${tag(take)} camera ready`)
    logAudio(take, "camera open")

    async function startWithRetry() {
      await wait(300)
      const maxAttempts = 8
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (!isCurrent()) return
        if (take!.stopRequested) {
          dbg(`${tag(take!)} stopped before the recording started`)
          takeRef.current = null
          resetToReady()
          return
        }
        const p = playerRef.current
        // Stamped right before each attempt: whichever one succeeds is the
        // recording's t=0, and the clip's state at that moment (playing or
        // paused, and where) is the replay's starting point.
        take!.startedAt = Date.now()
        timelineRef.current = [{ type: p.playing ? "play" : "pause", atMs: 0, videoPositionMs: p.currentTime * 1000 }]
        setRecordingLive(true)
        dbg(`${tag(take!)} recordAsync (attempt ${attempt} of ${maxAttempts})`)
        setTimeout(() => logAudio(take!, "while recording"), 1500)
        try {
          // The codec makes iOS apply the bubble's videoBitrate (services/recordingQuality.ts).
          const result = await camera!.recordAsync({ maxDuration: MAX_RECORDING_MS / 1000, codec: RECORDING_CODEC })
          if (!isCurrent()) {
            dbg(`${tag(take!)} saved after the coach left this take, ignored`)
            return
          }
          if (!result?.uri) throw new Error("The camera returned no file")
          onTakeSaved(take!, result.uri)
          return
        } catch (e: any) {
          const message = e?.message ?? String(e)
          if (!isCurrent()) return
          if (message.toLowerCase().includes("not ready yet") && attempt < maxAttempts) {
            take!.startedAt = 0
            setRecordingLive(false)
            dbg(`${tag(take!)} camera output not ready yet, retrying in 250 ms`)
            await wait(250)
            continue
          }
          onTakeFailed(take!, message)
          return
        }
      }
    }

    startWithRetry()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recPhase, cameraReady])

  // The file is saved: after Stop, or because the camera ended the
  // recording by itself (the 3-minute limit, or the phone cut it).
  function onTakeSaved(take: Take, uri: string) {
    logAudio(take, "after stop")
    if (take.stopRequested) {
      dbg(`${tag(take)} saved ${Date.now() - take.stoppedAt} ms after stop`)
    } else {
      take.stopRequested = true
      take.stoppedAt = Date.now()
      recordedDurationMsRef.current = take.stoppedAt - take.startedAt
      console.warn(`${tag(take)} the camera ended the recording by itself after ${(recordedDurationMsRef.current / 1000).toFixed(1)}s`)
      setReviewTimeline(timelineRef.current)
      setRecPhase("reviewing")
      const atLimit = recordedDurationMsRef.current >= MAX_RECORDING_MS - 2000
      Alert.alert(
        atLimit ? "3 minutes reached" : "Recording stopped",
        atLimit
          ? "Feedback recordings are up to 3 minutes. Check it, then send it or record again."
          : `The phone stopped the recording at ${formatTime(recordedDurationMsRef.current)}. Check what was saved, then send it or record again.`
      )
    }
    // Only now, with the file saved, does the clip get touched: back to the
    // recording's first frame, paused, for the review to start from there.
    // (Pausing it while the file was still being written could cut its
    // sound on builds without the audio hold.)
    const first = timelineRef.current[0]
    try {
      const p = playerRef.current
      if (first?.type === "play" || first?.type === "pause") p.currentTime = first.videoPositionMs / 1000
      p.pause()
    } catch {}
    setRecordingLive(false)
    setBubbleUri(uri)
  }

  function onTakeFailed(take: Take, message: string) {
    console.warn(`${tag(take)} recording failed${take.stopRequested ? " after stop" : ""}: ${message}`)
    takeRef.current = null
    resetToReady()
    Alert.alert(
      take.stopRequested ? "Couldn't save the recording" : "Recording failed",
      "Please try again. If it keeps happening, tap 🐞, then Share, and send the log."
    )
  }

  function handleTogglePlayPause() {
    const take = takeRef.current
    if (interactionMode !== "control" || recPhase !== "recording" || !recordingLive || !take) return
    if (player.playing) {
      player.pause()
      setClipPlaying(false)
      logEvent({ type: "pause", atMs: elapsedMs(), videoPositionMs: player.currentTime * 1000 })
      dbg(`${tag(take)} pause tapped at ${formatTime(player.currentTime * 1000)}`)
      return
    }
    // At the end of the clip, play starts it over (AVPlayer would just sit
    // on the last frame).
    const atEnd = player.duration > 0 && player.currentTime >= player.duration - 0.25
    const fromMs = atEnd ? 0 : player.currentTime * 1000
    if (atEnd) {
      player.currentTime = 0
      logEvent({ type: "seek", atMs: elapsedMs(), videoPositionMs: 0 })
    }
    player.play()
    setClipPlaying(true)
    logEvent({ type: "play", atMs: elapsedMs(), videoPositionMs: fromMs })
    dbg(`${tag(take)} play tapped at ${formatTime(fromMs)}${atEnd ? " (from the start)" : ""}`)
  }

  function handleSeek(fraction: number) {
    if (recPhase !== "recording" || !recordingLive || durationMs <= 0) return
    const ms = Math.max(0, Math.min(durationMs, fraction * durationMs))
    player.currentTime = ms / 1000
    logEvent({ type: "seek", atMs: elapsedMs(), videoPositionMs: ms })
  }
  // PanResponder below is created once (via useRef) — these refs keep it
  // seeing the current handleSeek/interactionMode closure instead of the one
  // from whichever render first mounted it.
  const handleSeekRef = useRef(handleSeek)
  handleSeekRef.current = handleSeek
  const interactionModeRef = useRef(interactionMode)
  interactionModeRef.current = interactionMode
  const scrubStartFractionRef = useRef(0)

  const scrubPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => interactionModeRef.current === "control",
      onPanResponderGrant: (e) => {
        if (!progressBarWidthRef.current) return
        const fraction = e.nativeEvent.locationX / progressBarWidthRef.current
        scrubStartFractionRef.current = fraction
        handleSeekRef.current(fraction)
      },
      onPanResponderMove: (_, { dx }) => {
        if (!progressBarWidthRef.current) return
        handleSeekRef.current(scrubStartFractionRef.current + dx / progressBarWidthRef.current)
      },
    })
  ).current

  function handleStrokesChange(next: Stroke[]) {
    if (recPhase !== "recording" || !recordingLive) return
    if (next.length > strokes.length) {
      logEvent({ type: "stroke", atMs: elapsedMs(), stroke: next[next.length - 1] })
    } else if (next.length < strokes.length) {
      logEvent({ type: "undo", atMs: elapsedMs() })
    }
    setStrokes(next)
  }

  function handleClear() {
    if (strokes.length === 0 || !recordingLive) return
    setStrokes([])
    logEvent({ type: "clear", atMs: elapsedMs() })
  }

  function handleStop() {
    const take = takeRef.current
    if (!take || take.stopRequested) return
    take.stopRequested = true
    take.stoppedAt = Date.now()
    if (!take.startedAt) {
      // Stopped before the camera got going: nothing was recorded.
      dbg(`${tag(take)} stop tapped before the recording started`)
      takeRef.current = null
      resetToReady()
      return
    }
    recordedDurationMsRef.current = take.stoppedAt - take.startedAt
    dbg(`${tag(take)} stop tapped after ${(recordedDurationMsRef.current / 1000).toFixed(1)}s of recording, ${timelineRef.current.length} timeline events`)
    // The camera first, and nothing touches the clip until the file is saved
    // (onTakeSaved): a pause now could still cut the sound while it's written.
    try {
      cameraRef.current?.stopRecording()
    } catch (e: any) {
      console.warn(`${tag(take)} stopRecording threw: ${e?.message ?? e}`)
    }
    // Frozen for the review: the live timelineRef keeps no more events.
    setReviewTimeline(timelineRef.current)
    setRecPhase("reviewing")
  }

  function handleDiscard() {
    const take = takeRef.current
    dbg(`${take ? tag(take) : "[feedback]"} discard`)
    takeRef.current = null
    resetToReady()
  }

  async function handleSend() {
    if (!bubbleUri) return
    setBubbleProgress(sentBubbleRef.current?.uri === bubbleUri ? 1 : 0)
    setRecPhase("sending")
    const startedAt = Date.now()
    // The player's own measured duration (once loaded) is more accurate
    // than our wall-clock approximation, but that approximation is a
    // reasonable fallback if playback metadata isn't ready yet. Read now:
    // the player may be gone by the time the uploads end.
    const bubbleDurationMs = bubblePlayer.duration > 0
      ? Math.round(bubblePlayer.duration * 1000)
      : recordedDurationMsRef.current
    const uploadBubble = async () => {
      const sent = sentBubbleRef.current
      if (sent?.uri === bubbleUri) return sent
      const file = await uploadBubbleVideo(bubbleUri, uploadId ? setBubbleProgress : undefined)
      sentBubbleRef.current = { uri: bubbleUri, ...file }
      setBubbleProgress(1)
      return file
    }
    try {
      const info = await FileSystem.getInfoAsync(bubbleUri).catch(() => null)
      dbg(`send: uploading the bubble (${formatBytes(info?.exists ? info.size : null)}, ${(recordedDurationMsRef.current / 1000).toFixed(0)}s)`)
      // Both to the end, even when one fails: a retry then only sends what's missing.
      const [bubbleResult, clipResult] = await Promise.allSettled([
        uploadBubble(),
        uploadId ? waitForCoachUpload(uploadId) : Promise.resolve(video),
      ])
      if (bubbleResult.status === "rejected") throw bubbleResult.reason
      if (clipResult.status === "rejected") throw clipResult.reason
      const bubble = bubbleResult.value
      dbg("send: bubble uploaded after", Date.now() - startedAt, "ms")
      dbg("send: creating feedback row, timeline events:", timelineRef.current.length)
      const feedback = await createVideoFeedback({
        video,
        bubbleVideoUrl: bubble.url,
        bubbleVideoKey: bubble.key,
        bubbleDurationMs,
        timeline: timelineRef.current,
      })
      // The athlete's "Coach feedback" push. Best effort: the feedback is
      // already saved, and they see it on their Home either way.
      sendFeedbackNotification(feedback.$id).catch((e: any) =>
        console.warn("[feedback] push to the athlete failed:", e?.message ?? e)
      )
      dbg("send: done after", Date.now() - startedAt, "ms total")
      setRecPhase("sent")
      onSent()
    } catch (e: any) {
      console.warn("[feedback] send failed after", Date.now() - startedAt, "ms:", e?.message ?? e)
      Alert.alert("Couldn't send feedback", e?.message ?? "Please try again.")
      setRecPhase("reviewing")
    }
  }

  // Leaving while a new video and its feedback go up: the recording only
  // exists on this screen, so a failed upload after that would lose it.
  function handleClose() {
    if (recPhase !== "sending" || !uploadId) { onClose(); return }
    Alert.alert("Still sending", "If you leave and the connection drops, this feedback is lost.", [
      { text: "Stay", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: onClose },
    ])
  }

  const displayProgress = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0
  const progressPct = `${(displayProgress * 100).toFixed(1)}%` as any
  const canInteract = recPhase === "recording" && recordingLive

  return (
    <View style={styles.root}>
      <DebugLogOverlay />
      {(recPhase === "ready" || recPhase === "recording") && (
        <>
          {/* Tap-to-play only in control mode — DrawingCanvas below owns
              touches in draw mode. */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleTogglePlayPause}
            disabled={interactionMode !== "control" || !canInteract}
          />
          {videoAspect ? (
            // DrawingCanvas always renders the video (its children) — only its
            // gesture layer is conditional. The wrapping pointerEvents toggle
            // is what actually routes touches to draw-mode vs. the
            // tap-to-play Pressable / scrub bar underneath.
            <View
              style={StyleSheet.absoluteFill}
              pointerEvents={interactionMode === "draw" && canInteract ? "auto" : "none"}
            >
              <DrawingCanvas
                naturalSize={videoAspect}
                strokes={strokes}
                onStrokesChange={handleStrokesChange}
                editable={interactionMode === "draw" && canInteract}
                style={styles.canvasFill}
                debugLabel="recording"
              >
                <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="fill" nativeControls={false} pointerEvents="none" />
              </DrawingCanvas>
            </View>
          ) : (
            // Waiting on the clip's real aspect ratio (see loadVideoAspect
            // above) — a beat of spinner beats rendering into a wrong-shaped
            // box and visibly snapping once it resolves.
            <View style={[StyleSheet.absoluteFill, styles.centerFill]} pointerEvents="none">
              <ActivityIndicator color={C.green} size="large" />
            </View>
          )}
        </>
      )}

      {/* Stays mounted until bubbleUri lands, not just while recording:
          recordAsync() resolves once the file is written, which trails Stop
          by a beat, and unmounting the camera before that can leave it
          never settling. Invisible once "recording" is over. */}
      {cameraPermission?.granted && micPermission?.granted && cameraShouldBeMounted && (
        <CameraView
          ref={cameraRef}
          style={recPhase === "recording" ? styles.bubble : styles.bubbleHidden}
          facing="front"
          mode="video"
          videoQuality="720p"
          videoBitrate={COACH_BUBBLE_BITRATE}
          pointerEvents="none"
          onCameraReady={() => setCameraReady(true)}
        />
      )}

      {recPhase === "reviewing" && (
        bubbleUri ? (
          // Same composited "screen recording" illusion the athlete gets in
          // FeedbackViewer.tsx — reference clip + drawn strokes as the main
          // view, coach's talking-head bubble small in the corner, both
          // driven by the timeline off the bubble's own clock (see
          // useFeedbackReplay above).
          <View style={StyleSheet.absoluteFill}>
            {videoAspect ? (
              <DrawingCanvas naturalSize={videoAspect} strokes={replayStrokes} editable={false} style={styles.canvasFill} debugLabel="reviewing">
                <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="fill" nativeControls={false} pointerEvents="none" />
              </DrawingCanvas>
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.centerFill]} pointerEvents="none">
                <ActivityIndicator color={C.green} size="large" />
              </View>
            )}
            <View style={styles.bubble} pointerEvents="none">
              {/* Android's default SurfaceView rendering doesn't composite
                  two overlapping VideoViews (this one + the fullscreen clip
                  above): the back one can render transparent. textureView is
                  expo-video's documented fix for overlapping video views. */}
              <VideoView player={bubblePlayer} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} surfaceType="textureView" />
            </View>
          </View>
        ) : (
          // recPhase flips to "reviewing" immediately on Stop, but bubbleUri
          // only lands once the camera has finished the file.
          <View style={[StyleSheet.absoluteFill, styles.centerFill]}>
            <ActivityIndicator color={C.green} size="large" />
            <Text style={styles.hint}>Finalizing recording{finalizeElapsedSec > 0 ? ` (${finalizeElapsedSec}s)` : "…"}</Text>
            {finalizeTimedOut && (
              <Pressable style={styles.secondaryBtn} onPress={handleDiscard}>
                <Text style={styles.secondaryBtnText}>Taking too long — discard &amp; retry</Text>
              </Pressable>
            )}
          </View>
        )
      )}

      {recPhase === "sending" && uploadId ? (
        <SafeAreaView style={[StyleSheet.absoluteFill, styles.sending]} edges={["bottom"]}>
          <Text style={styles.sendingTitle}>{`Sending to ${athleteName ?? "your athlete"}`}</Text>
          <Text style={styles.sendingHint}>Keep the app open until both are up.</Text>
          <SendingRow label="Their video" progress={clipUpload?.progress ?? 1} done={!clipUpload || clipUpload.status === "uploaded"} failed={clipUpload?.status === "failed"} />
          <SendingRow label="Your feedback" progress={bubbleProgress} done={bubbleProgress >= 1} />
        </SafeAreaView>
      ) : (recPhase === "sending" || recPhase === "sent") && (
        <View style={[StyleSheet.absoluteFill, styles.centerFill]}>
          <ActivityIndicator color={C.green} size="large" />
        </View>
      )}

      <SafeAreaView style={styles.chrome} edges={["top", "bottom"]} pointerEvents="box-none">
        <View style={styles.header} pointerEvents="box-none">
          <Pressable style={styles.closeBtn} onPress={handleClose} hitSlop={8}>
            <Text style={styles.closeBtnText}>✕</Text>
          </Pressable>
          <Text style={styles.headerTitle}>
            {recPhase === "ready" && "Record feedback"}
            {recPhase === "recording" && (recordingLive
              ? `● ${formatTime(recElapsedMs)} / ${formatTime(MAX_RECORDING_MS)}`
              : "Starting camera…")}
            {recPhase === "reviewing" && "Review"}
            {recPhase === "sending" && "Sending…"}
            {recPhase === "sent" && "Sent"}
          </Text>
          {clipUpload && clipUpload.status !== "uploaded" && recPhase !== "sending" ? (
            <Pressable
              style={styles.uploadPill}
              disabled={clipUpload.status !== "failed"}
              onPress={() => retryCoachUpload(clipUpload.id)}
              hitSlop={8}
              accessibilityRole={clipUpload.status === "failed" ? "button" : "text"}
            >
              <Ionicons name={clipUpload.status === "failed" ? "refresh" : "arrow-up"} size={14} color={C.green} />
              <Text style={styles.uploadPillText}>
                {clipUpload.status === "failed" ? "Retry upload" : `Uploading ${Math.round(clipUpload.progress * 100)}%`}
              </Text>
            </Pressable>
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>

        {recPhase === "ready" && (
          <View style={styles.centerFill} pointerEvents="box-none">
            <Text style={styles.hint}>
              Play the clip, talk through what you see, pause to draw whenever you want.
            </Text>
            <Pressable style={styles.primaryBtn} onPress={handleStart}>
              <Text style={styles.primaryBtnText}>Start recording</Text>
            </Pressable>
          </View>
        )}

        {recPhase === "recording" && (
          <View style={styles.recordingChrome} pointerEvents="box-none">
            <View style={styles.scrubRow}>
              <Text style={styles.timeText}>{formatTime(positionMs)}</Text>
              <View
                style={styles.progressTrack}
                onLayout={(e) => { progressBarWidthRef.current = e.nativeEvent.layout.width }}
                {...scrubPanResponder.panHandlers}
              >
                <View style={styles.progressBg} pointerEvents="none" />
                <View style={[styles.progressFilled, { width: progressPct }]} pointerEvents="none" />
              </View>
              <Text style={styles.timeText}>{formatTime(durationMs)}</Text>
            </View>

            <View style={styles.modeRow}>
              <Pressable
                style={[styles.modeBtn, interactionMode === "control" && styles.modeBtnActive]}
                onPress={() => setInteractionMode("control")}
              >
                <Text style={styles.modeBtnText}>{clipPlaying ? "⏸" : "▶"} Control</Text>
              </Pressable>
              <Pressable
                style={[styles.modeBtn, interactionMode === "draw" && styles.modeBtnActive]}
                onPress={() => setInteractionMode("draw")}
              >
                <Text style={styles.modeBtnText}>✏️ Draw</Text>
              </Pressable>
              {interactionMode === "draw" && (
                <Pressable style={styles.clearBtn} onPress={handleClear} disabled={strokes.length === 0}>
                  <Text style={[styles.modeBtnText, strokes.length === 0 && styles.disabledText]}>Clear</Text>
                </Pressable>
              )}
            </View>

            <Pressable style={styles.stopBtn} onPress={handleStop}>
              <View style={styles.stopSquare} />
            </Pressable>
          </View>
        )}

        {recPhase === "reviewing" && (
          <View style={styles.reviewChrome} pointerEvents="box-none">
            <Pressable style={[styles.secondaryBtn, styles.reviewBtnFlex]} onPress={handleDiscard}>
              <Text style={styles.secondaryBtnText}>Discard & retry</Text>
            </Pressable>
            <Pressable style={[styles.primaryBtn, styles.reviewBtnFlex]} onPress={handleSend}>
              <Text style={styles.primaryBtnText}>Send feedback</Text>
            </Pressable>
          </View>
        )}

        {recPhase === "sent" && (
          <View style={styles.centerFill} pointerEvents="box-none">
            <Text style={{ fontSize: 40 }}>✓</Text>
            <Text style={styles.headerTitle}>Feedback sent</Text>
            <Pressable style={styles.primaryBtn} onPress={onClose}>
              <Text style={styles.primaryBtnText}>Done</Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>
    </View>
  )
}

// One of the two uploads on the sending screen.
function SendingRow({ label, progress, done, failed }: { label: string; progress: number; done: boolean; failed?: boolean }) {
  const styles = useSheet(stylesSheet)
  const pct = done ? 100 : Math.min(99, Math.round(progress * 100))
  return (
    <View style={styles.sendingRow} accessible accessibilityLabel={`${label}, ${done ? "done" : failed ? "failed" : `${pct}%`}`}>
      <View style={styles.sendingRowHead}>
        <Text style={styles.sendingLabel}>{label}</Text>
        <Text style={styles.sendingPct}>{done ? "Done" : failed ? "Failed" : `${pct}%`}</Text>
      </View>
      <View style={styles.sendingTrack}>
        <View style={[styles.sendingFill, { width: `${pct}%` }]} />
      </View>
    </View>
  )
}

const stylesSheet = paperSheet((C) => StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  chrome: { flex: 1, justifyContent: "space-between" },
  canvasFill: { flex: 1, backgroundColor: "transparent" },

  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 12,
  },
  closeBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center",
  },
  closeBtnText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  headerTitle: { color: "#fff", fontSize: 15, fontWeight: "700" },

  uploadPill: {
    height: 32, borderRadius: 16, paddingLeft: 10, paddingRight: 12,
    flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(14,12,18,0.72)",
  },
  uploadPillText: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: "#F1ECE4" },

  sending: { justifyContent: "flex-end", paddingHorizontal: 24, paddingBottom: 40, backgroundColor: "#0E0C12" },
  sendingTitle: { fontFamily: font.bold, fontSize: 26, lineHeight: 32, color: "#F1ECE4" },
  sendingHint: { marginTop: 8, marginBottom: 22, fontFamily: font.body, fontSize: 15, lineHeight: 21, color: "#CFC7DA" },
  sendingRow: { paddingVertical: 16, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.14)" },
  sendingRowHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  sendingLabel: { fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: "#F1ECE4" },
  sendingPct: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: "#B9B0C6" },
  sendingTrack: { marginTop: 12, height: 5, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.22)" },
  sendingFill: { height: 5, borderRadius: 3, backgroundColor: C.green },

  centerFill: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingHorizontal: 32 },
  hint: { color: "rgba(255,255,255,0.75)", fontSize: 15, textAlign: "center", lineHeight: 22 },

  bubble: {
    position: "absolute", bottom: 100, right: 16,
    width: 100, height: 140, borderRadius: 16, overflow: "hidden",
    borderWidth: 2, borderColor: "rgba(255,255,255,0.5)",
  },
  // Same layout as bubble, just invisible — used to keep <CameraView> mounted
  // (rather than unmounted) while waiting on recordAsync() to resolve after
  // Stop. See the cameraShouldBeMounted comment above.
  bubbleHidden: {
    position: "absolute", bottom: 100, right: 16,
    width: 100, height: 140, opacity: 0,
  },

  recordingChrome: { paddingBottom: 16, gap: 12 },
  scrubRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20 },
  timeText: { color: "rgba(255,255,255,0.75)", fontSize: 12, fontWeight: "600", width: 38, textAlign: "center" },
  progressTrack: { flex: 1, height: 28, justifyContent: "center" },
  progressBg: { position: "absolute", left: 0, right: 0, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.3)" },
  progressFilled: { position: "absolute", left: 0, height: 3, borderRadius: 2, backgroundColor: "white" },

  modeRow: { flexDirection: "row", justifyContent: "center", gap: 10, paddingHorizontal: 20 },
  modeBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.1)" },
  modeBtnActive: { backgroundColor: C.green },
  modeBtnText: { color: "#fff", fontSize: 13, fontWeight: "700" },
  clearBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.1)" },
  disabledText: { opacity: 0.4 },

  stopBtn: {
    alignSelf: "center", width: 64, height: 64, borderRadius: 32,
    backgroundColor: C.red, alignItems: "center", justifyContent: "center",
  },
  stopSquare: { width: 22, height: 22, borderRadius: 4, backgroundColor: "#fff" },

  reviewChrome: { flexDirection: "row", gap: 12, padding: 16 },
  // primaryBtn/secondaryBtn are shared across "ready"/"sent" (inside a
  // centered column, where flex:1 would stretch them to fill all remaining
  // vertical space) and "reviewing" (a row that should split space evenly) —
  // reviewBtnFlex opts a button into the latter only.
  reviewBtnFlex: { flex: 1 },
  primaryBtn: { backgroundColor: C.green, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 24, alignItems: "center" },
  primaryBtnText: { color: C.bg, fontSize: 16, fontWeight: "700" },
  secondaryBtn: { backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 16, paddingVertical: 16, paddingHorizontal: 24, alignItems: "center" },
  secondaryBtnText: { color: "#fff", fontSize: 16, fontWeight: "700" },
}))
