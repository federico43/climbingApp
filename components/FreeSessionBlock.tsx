import { ActiveScreen } from "@/components/ActiveScreen"
import { BlockIntro } from "@/components/BlockIntro"
import { freeSessionRunning, freeSessionScreen } from "@/utils/blockIntro"
import { useC, useSheet } from "@/theme/paper/legacy"
import { StartBar, usePaper } from "@/components/paper"
import { SettingName } from "@/components/paper/PaperRows"
import { font } from "@/theme/paper/tokens"
import VideoRecorder from "@/components/VideoRecorder"
import { SprayWallViewer } from "@/components/SprayWallViewer"
import { shared_stylesSheet, TopBar } from "@/utils/BlockStyles"
import type { Attempt } from "@/hooks/WorkoutHook"
import React, { useEffect, useMemo, useRef, useState } from "react"
import { ScrollView, StyleSheet, TextInput, View } from "react-native"
import { useNextBlockLabel, useNextBlockSub } from "@/utils/blockNav"
import { usePauseClock } from "@/hooks/usePauseClock"
import { useBlockSecondsLeft, useBlockTimer } from "@/utils/blockTimer"
import { timerColor } from "@/components/IntervalVisuals"
import { clockText } from "@/utils/timerDial"
import { clipsOf } from "@/utils/freeSession"
import { saveVideoLocally } from "@/utils/saveVideo"
import { ID } from "appwrite"
import * as Haptics from "expo-haptics"

const WALL_IMAGE = require("@/assets/images/spraywall.jpg")

// ─── Types ────────────────────────────────────────────────────────────────────

interface Block {
  type: "free_session"
  blockName: string
  description?: string
  timeLimit?: number   // minutes; when set, show a countdown instead of elapsed
  // Prompt shown above the notes field once the session ends, e.g. "What
  // did you try?" — set by the coach when building the block. Falls back to
  // a generic "Notes" label when unset.
  notePrompt?: string
  // Example text shown as the notes field's placeholder, e.g. "e.g. Tried
  // the blue overhang, fell on the last move" — set by the coach. Falls
  // back to a generic placeholder when unset.
  noteExample?: string
  // Optional attached sequence — shown for reference only, no attempt tracking.
  routeHolds?: string  // JSON stringified PlacedHold[]
  wallImageUri?: string
  wallWidth?: number
  wallHeight?: number
  // A plan block the athlete may leave out today (Mental's Fall practice,
  // utils/planDrills.ts): "Not today" on its first screen skips it.
  skippable?: boolean
  // The coach's "Record video": a green Film button while the block runs.
  recordVideo?: boolean
}

interface Props {
  block: Block
  attempts?: Attempt[]   // this block's
  goToNextBlock?: () => void
  goToPreviousBlock?: () => void
  skipBlock?: () => void
  logAttempt?: (attempt: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => void
}

type Phase = "intro" | "running" | "done"

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatElapsed(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

// ─── Component ────────────────────────────────────────────────────────────────

export function FreeSessionBlock({ block, attempts = [], goToNextBlock, goToPreviousBlock, skipBlock, logAttempt }: Props) {
  const C = useC()
  const nextLabel = useNextBlockLabel("Continue")
  const nextSub = useNextBlockSub()
  const [phase, setPhase] = useState<Phase>("intro")
  const [elapsed, setElapsed] = useState(0)
  const startTimeRef = useRef<number | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [note, setNote] = useState("")
  const [filming, setFilming] = useState(false)
  const saved = clipsOf(attempts).length
  // With a time limit the clock is the workout header's timer pill (it beeps
  // at 0:00); with none, the dial here counts up (pausable).
  const limitSec = (block.timeLimit ?? 0) * 60
  const hasLimit = limitSec > 0
  const blockTimer = useBlockTimer()
  const left = useBlockSecondsLeft()
  const clock = usePauseClock()

  const holds = useMemo(() => {
    if (!block.routeHolds) return []
    try { return JSON.parse(block.routeHolds) } catch { return [] }
  }, [block.routeHolds])
  const hasRoute = holds.length > 0
  const wallImageSource = block.wallImageUri ? { uri: block.wallImageUri } : WALL_IMAGE
  const wallSize = block.wallWidth && block.wallHeight ? { w: block.wallWidth, h: block.wallHeight } : null

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [])

  function start() {
    if (hasLimit) {
      blockTimer.start()
      setPhase("running")
      return
    }
    clock.reset()
    startTimeRef.current = Date.now()
    intervalRef.current = setInterval(() => {
      setElapsed(Math.floor((clock.now() - startTimeRef.current!) / 1000))
    }, 500)
    setPhase("running")
  }

  function stop(next: Phase = "done") {
    if (hasLimit) {
      // The time spent, for the done screen (past 0:00 it's the whole limit and more).
      if (left != null) setElapsed(Math.max(0, limitSec - left))
      blockTimer.stop()
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    clock.reset()
    setPhase(next)
  }

  // A clip: saved (and sent to the coach) when the camera closes, and logged
  // as an attempt with its videoId, like Project bouldering's.
  function onVideo(uri: string) {
    setFilming(false)
    const rowId = ID.unique()
    saveVideoLocally(uri, "free_session", { projectName: `${block.blockName || "Free session"} · clip ${saved + 1}`, rowId })
    logAttempt?.({ success: true, videoId: rowId })
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
  }

  function finish() {
    if (note.trim()) {
      logAttempt?.({ success: true, notes: note.trim() })
    }
    goToNextBlock?.()
  }

  // ── Intro ──────────────────────────────────────────────────────────────────

  if (phase === "intro") {
    return (
      <BlockIntro
        {...freeSessionScreen(block)}
        onBack={goToPreviousBlock}
        onStart={start}
        secondary={block.skippable && skipBlock ? { label: "Not today", onPress: skipBlock } : undefined}
      />
    )
  }

  // ── Running ────────────────────────────────────────────────────────────────

  if (phase === "running") {
    // The running screen (components/ActiveScreen.tsx). With a time limit
    // the header's pill counts down (no dial here); with none, the standard
    // timer ring counts up, one lap a minute. Back goes to the intro and
    // drops the timer, like route exploration's.
    const running = freeSessionRunning(block)
    return (
      <View style={{ flex: 1 }}>
      <ActiveScreen
        title={running.title}
        meta={running.meta}
        onBack={filming ? () => setFilming(false) : () => { stop("intro"); setElapsed(0) }}
        film={block.recordVideo ? { saved, onPress: () => setFilming(true) } : undefined}
        notes={running.notes}
        ring={!running.dial ? undefined : {
          fill: ((elapsed % 60) / 60) * 100,
          color: timerColor(C, "work"),
          title: running.dial,
          seconds: elapsed,
          text: clockText(elapsed),
          glow: true,
          paused: clock.paused,
          onTogglePause: clock.toggle,
        }}
        action={{ label: "Done", next: running.next, onPress: () => stop() }}
      >
        {hasRoute ? (
          <SprayWallViewer
            imageSource={wallImageSource}
            holds={holds}
            style={{ flex: 1 }}
            freeGesture
            naturalSize={wallSize}
          />
        ) : null}
      </ActiveScreen>
      {/* Under the workout header, like Project bouldering's: the block's clock stays in view. */}
      {filming && (
        <View style={styles.camera}>
          <VideoRecorder onFinish={onVideo} onClose={() => setFilming(false)} />
        </View>
      )}
      </View>
    )
  }

  // ── Done ───────────────────────────────────────────────────────────────────
  return <FreeSessionEnd block={block} seconds={elapsed} note={note} onNote={setNote} label={nextLabel} sub={nextSub} onDone={finish} />
}

// Restyle canvas (board "Free session · done: a note"): the block is done
// as the big name, its name and time as level 2, the coach's question and
// a note field on the paper, Continue as the ink bar. The coach's form shows
// it too, with nothing to write (components/blockForm/AthletePhone.tsx).
export function FreeSessionEnd({ block, seconds, note = "", onNote, label, sub, onDone }: {
  block: Pick<Block, "blockName" | "notePrompt" | "noteExample">
  /** The time it took. */
  seconds: number
  note?: string
  onNote?: (text: string) => void
  label: string
  sub?: string | null
  onDone: () => void
}) {
  const shared_styles = useSheet(shared_stylesSheet)
  const t = usePaper()
  return (
    <View style={shared_styles.screen}>
      <TopBar title="Session complete" l2={`${block.blockName || "Free session"} · ${formatElapsed(seconds)}`} l2Lines={2} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 26, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SettingName>{block.notePrompt || "Notes"}</SettingName>
        <TextInput
          value={note}
          onChangeText={onNote}
          editable={!!onNote}
          placeholder={block.noteExample || "Add a note (optional)"}
          placeholderTextColor={t.muted}
          accessibilityLabel={block.notePrompt || "Notes"}
          style={{
            marginTop: 10, minHeight: 112, borderRadius: 14, backgroundColor: t.inputFill, padding: 14,
            fontFamily: font.body, fontSize: 15, lineHeight: 21, color: t.ink, textAlignVertical: "top",
          }}
          multiline
        />
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
        <StartBar label={label} sub={sub ?? undefined} icon="arrow-forward" onPress={onDone} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  camera: { ...StyleSheet.absoluteFillObject, zIndex: 10, backgroundColor: "#000" },
})
