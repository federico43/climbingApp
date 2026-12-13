import { useRestNotification } from "@/hooks/useRestNotification"
import { useCallback, useEffect, useRef, useState } from "react"
import type { ScReviewLog } from "@/utils/scReview"
import type { CoachEvent } from "@/utils/projectCoach"
import { withoutRedoneRounds } from "@/utils/scRedo"

// ─── Types ────────────────────────────────────────────────────────────────────

export type WorkoutStatus = "idle" | "running" | "completed"

export interface Block {
  type: string
  blockName?: string
  timer?: number
  restTime?: number
  targetAttempts?: number
  description?: string
  // Optional time constraint (minutes) — shown as a countdown while the block runs.
  timeLimit?: number
  // Target training adaptation — drives pie chart slice color, day timeline,
  // and future adaptation-based analytics. See utils/adaptations.ts for the
  // taxonomy and per-type defaults when unset.
  adaptation?: string
  coached?: boolean // legacy (mode removed) — see workoutBlocks.tsx BaseBlock
}

export interface Attempt {
  success: boolean
  video?: string
  notes?: string
  level?: string
  scData?: Record<string, any>
  blockIndex: number
  type: string
  timestamp: number
  projectId?: string
  rpe?: number
  highPoint?: number
  routeId?: string    // sequence: which spray-wall route
  variation?: string  // sequence: which variation (easy/original/hard)
  coached?: boolean   // legacy: logged on a coached block (old sessions)
  // Project bouldering v2 (docs/project-bouldering-v2.md):
  fallReasons?: string[]  // FallReason keys tagged while resting
  videoId?: string        // `videos` row id of the clip filmed on this attempt
  reviewClip?: boolean    // filmed because the app asked (for the coach to review)
  reviewPrompted?: boolean // logging this one raised the "film your next attempt" prompt
  pbv?: number           // 2 = logged by the v2 runtime
  // Project bouldering coach (utils/projectCoach.ts): one tap of the coach
  // (an answer, Film, Step back…); the block's state is these replayed.
  pe?: CoachEvent
  // Route exploration (utils/routeExploration.ts): part 1 = one per route
  // (level = colour, wall, tries = the go it went on), part 2 = the answers
  // to the two questions after part 1: what went wrong (fallReasons, notes)
  // and what went well (wentWell = WENT_WELL keys, wellNotes).
  part?: number
  wall?: string
  tries?: number
  wentWell?: string[]
  wellNotes?: string
  // S&C end-of-block review (utils/scReview.ts): one per exercise — how it
  // compared to last time and, when it didn't improve, the athlete's answers.
  scReview?: ScReviewLog
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useWorkout(protocolInput: Block[]) {
  // Use the protocol reactively: the provider holds it as state and sets it via
  // openWorkout/resume, so derived values (currentBlock, totalBlocks) always
  // reflect the active protocol — and a restored protocol reaches the hook.
  const protocol = protocolInput

  const [currentBlockIndex, setCurrentBlockIndex] = useState(0)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [status, setStatus] = useState<WorkoutStatus>("idle")
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null)
  const [restTimeRemaining, setRestTimeRemaining] = useState<number | null>(null)
  // When the running rest ends (ms since the epoch), null when none — lets a
  // notification say so while the athlete is out of the app.
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null)
  const [blockDurations, setBlockDurations] = useState<Record<number, number>>({})
  const [blockStartTime, setBlockStartTime] = useState<number | null>(null)
  // When the whole workout started — drives the summary's total time. Persisted
  // and restored so a resumed workout reports its real total duration.
  const [workoutStartTime, setWorkoutStartTime] = useState<number | null>(null)
  // Indices the user chose to skip. Skipped blocks are omitted from the
  // summary and never persisted (see the save effect below).
  const [skippedBlocks, setSkippedBlocks] = useState<Set<number>>(new Set())
  // Indices the athlete left as homework (utils/homework.ts leftHomework):
  // what's logged stays in the session, what's left becomes homework.
  const [homeworkBlocks, setHomeworkBlocks] = useState<Set<number>>(new Set())

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const restTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const restEndTimeRef = useRef<number | null>(null)
  // A paused rest: ms it had left (every timer is pausable, 2026-11-25).
  const restPausedLeftRef = useRef<number | null>(null)
  const [restPaused, setRestPaused] = useState(false)

  useRestNotification(restEndsAt)

  const currentBlock = protocol[currentBlockIndex] ?? null
  const totalBlocks = protocol.length
  const isLastBlock = currentBlockIndex === totalBlocks - 1

  // Derive attemptsDone from attempts array — avoids stale state reads
  const attemptsDone = attempts.filter(
    (a) => a.blockIndex === currentBlockIndex
  ).length

  // ── Cleanup on unmount ──────────────────────────────────────────────────────

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearInterval(timerRef.current)
      if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
    }
  }, [])

  // A completed session is saved by the provider (contexts/WorkoutContext.tsx),
  // through the offline-safe sync queue.

  // ── Actions ─────────────────────────────────────────────────────────────────

  // Accumulate (not overwrite) the time spent on the block we're leaving, so
  // revisiting a block via Back/Continue doesn't discard or double-count time.
  const recordElapsed = useCallback((index: number) => {
    if (blockStartTime === null) return
    const elapsed = Math.floor((Date.now() - blockStartTime) / 1000)
    setBlockDurations((prev) => ({ ...prev, [index]: (prev[index] ?? 0) + elapsed }))
  }, [blockStartTime])

  // Landing on a block (via Back or Continue) means the user intends to do it,
  // so clear any prior "skipped" mark on the destination.
  const unskip = useCallback((index: number) => {
    const drop = (prev: Set<number>) => {
      if (!prev.has(index)) return prev
      const next = new Set(prev)
      next.delete(index)
      return next
    }
    setSkippedBlocks(drop)
    setHomeworkBlocks(drop)
  }, [])

  const goToNextBlock = useCallback(() => {
    recordElapsed(currentBlockIndex)
    const nextIndex = currentBlockIndex + 1
    if (nextIndex >= protocol.length) {
      setBlockStartTime(null)
      setStatus("completed")
    } else {
      unskip(nextIndex)
      setBlockStartTime(Date.now())
      setCurrentBlockIndex(nextIndex)
    }
  }, [currentBlockIndex, protocol.length, recordElapsed, unskip])

  const goToPreviousBlock = useCallback(() => {
    if (currentBlockIndex > 0) {
      recordElapsed(currentBlockIndex)
      const prevIndex = currentBlockIndex - 1
      unskip(prevIndex)
      setBlockStartTime(Date.now())
      setCurrentBlockIndex(prevIndex)
    }
  }, [currentBlockIndex, recordElapsed, unskip])

  // Skip the current block: mark it skipped (no time recorded) and advance.
  const skipBlock = useCallback(() => {
    setSkippedBlocks((prev) => new Set(prev).add(currentBlockIndex))
    const nextIndex = currentBlockIndex + 1
    if (nextIndex >= protocol.length) {
      setBlockStartTime(null)
      setStatus("completed")
    } else {
      setBlockStartTime(Date.now())
      setCurrentBlockIndex(nextIndex)
    }
  }, [currentBlockIndex, protocol.length])

  // Leave the current block as homework: record its time so far and advance.
  const leaveAsHomework = useCallback(() => {
    recordElapsed(currentBlockIndex)
    setHomeworkBlocks((prev) => new Set(prev).add(currentBlockIndex))
    const nextIndex = currentBlockIndex + 1
    if (nextIndex >= protocol.length) {
      setBlockStartTime(null)
      setStatus("completed")
    } else {
      setBlockStartTime(Date.now())
      setCurrentBlockIndex(nextIndex)
    }
  }, [currentBlockIndex, protocol.length, recordElapsed])

  const startWorkout = useCallback(() => {
    // Don't reset a workout that's already running — this guards against the
    // host's auto-start firing over a freshly restored (resumed) session.
    if (status === "running") return
    setCurrentBlockIndex(0)
    setAttempts([])
    setBlockDurations({})
    setBlockStartTime(Date.now())
    setWorkoutStartTime(Date.now())
    setSkippedBlocks(new Set())
    setHomeworkBlocks(new Set())
    setStatus("running")
  }, [status])

  // Re-enter a workout that was interrupted (app closed/killed), restoring the
  // logged progress. The current block's elapsed clock restarts from now so the
  // time spent while the app was gone isn't counted.
  const restoreWorkout = useCallback((saved: {
    currentBlockIndex: number
    attempts: Attempt[]
    blockDurations: Record<number, number>
    skippedBlocks: number[]
    homeworkBlocks?: number[]
    workoutStartTime?: number | null
  }) => {
    if (timerRef.current !== null) clearInterval(timerRef.current)
    if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
    setCurrentBlockIndex(saved.currentBlockIndex ?? 0)
    setAttempts(saved.attempts ?? [])
    setBlockDurations(saved.blockDurations ?? {})
    setSkippedBlocks(new Set(saved.skippedBlocks ?? []))
    setHomeworkBlocks(new Set(saved.homeworkBlocks ?? []))
    setBlockStartTime(Date.now())
    // Keep the ORIGINAL start so total time spans the real duration.
    setWorkoutStartTime(saved.workoutStartTime ?? Date.now())
    setTimeRemaining(null)
    setRestTimeRemaining(null)
    setRestEndsAt(null)
    restPausedLeftRef.current = null
    setRestPaused(false)
    setStatus("running")
  }, [])

  const resetWorkout = useCallback(() => {
    if (timerRef.current !== null) clearInterval(timerRef.current)
    if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
    setStatus("idle")
    setCurrentBlockIndex(0)
    setAttempts([])
    setTimeRemaining(null)
    setRestTimeRemaining(null)
    setRestEndsAt(null)
    restPausedLeftRef.current = null
    setRestPaused(false)
    setBlockDurations({})
    setBlockStartTime(null)
    setWorkoutStartTime(null)
    setSkippedBlocks(new Set())
    setHomeworkBlocks(new Set())
  }, [])

  const undoLastAttempt = useCallback(() => {
    setAttempts((prev) => {
      // Pop the most-recent attempt for the current block, if any
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].blockIndex === currentBlockIndex) {
          return [...prev.slice(0, i), ...prev.slice(i + 1)]
        }
      }
      return prev
    })
  }, [currentBlockIndex])

  // Remove one attempt of the current block by its timestamp — e.g. any
  // logged route in the route exploration list, not just the last one.
  const removeAttempt = useCallback((timestamp: number) => {
    setAttempts((prev) => prev.filter((a) => !(a.blockIndex === currentBlockIndex && a.timestamp === timestamp)))
  }, [currentBlockIndex])

  // Merge `patch` into the current block's most recent attempt — e.g. the
  // fall reasons a project attempt gets tagged with while the athlete rests.
  const updateLastAttempt = useCallback((patch: Partial<Omit<Attempt, "blockIndex" | "type" | "timestamp">>) => {
    setAttempts((prev) => {
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].blockIndex === currentBlockIndex) {
          const next = [...prev]
          next[i] = { ...prev[i], ...patch }
          return next
        }
      }
      return prev
    })
  }, [currentBlockIndex])

  const logAttempt = useCallback(
    ({ success, video, notes, level, scData, highPoint, projectId, rpe, routeId, variation, fallReasons, videoId, reviewClip, reviewPrompted, pbv, pe, part, wall, tries, scReview, wentWell, wellNotes }: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => {
      if (status !== "running" || !currentBlock) return

      const newAttempt: Attempt = {
        success,
        video,
        notes,
        level,
        scData,
        highPoint,
        projectId,
        rpe,
        routeId,
        variation,
        ...(fallReasons ? { fallReasons } : {}),
        ...(videoId ? { videoId } : {}),
        ...(reviewClip ? { reviewClip } : {}),
        ...(reviewPrompted ? { reviewPrompted } : {}),
        ...(pbv ? { pbv } : {}),
        ...(pe ? { pe } : {}),
        // Route exploration: which part, the wall and the go it went on.
        ...(part != null ? { part } : {}),
        ...(wall ? { wall } : {}),
        ...(tries != null ? { tries } : {}),
        // What went well (route exploration part 2). An empty list is kept:
        // it tells the coach's Stats the question was asked.
        ...(wentWell ? { wentWell } : {}),
        ...(wellNotes ? { wellNotes } : {}),
        ...(scReview ? { scReview } : {}),
        blockIndex: currentBlockIndex,
        type: currentBlock.type,
        timestamp: Date.now(),
      }

      // A redone S&C round (Back arrow, or the block reopened) replaces
      // the earlier log of that round, and a block's review its earlier
      // review (utils/scRedo.ts).
      setAttempts((prev) => newAttempt.scData || newAttempt.scReview ? withoutRedoneRounds([...prev, newAttempt]) : [...prev, newAttempt])
    },
    [status, currentBlock, currentBlockIndex]
  )

  // Runs the shared rest for `ms`. `startRestTimer` starts a new one;
  // resuming a paused rest runs it again for what it had left.
  const runRest = useCallback((ms: number) => {
    if (restTimerRef.current !== null) {
      clearInterval(restTimerRef.current)
      restTimerRef.current = null
    }
    restPausedLeftRef.current = null
    setRestPaused(false)

    const endTime = Date.now() + ms
    restEndTimeRef.current = endTime
    setRestTimeRemaining(Math.ceil(ms / 1000))
    setRestEndsAt(ms > 0 ? endTime : null)

    restTimerRef.current = setInterval(() => {
      const remaining = Math.ceil((restEndTimeRef.current! - Date.now()) / 1000)
      if (remaining <= 0) {
        clearInterval(restTimerRef.current!)
        restTimerRef.current = null
        setRestTimeRemaining(0)
        setRestEndsAt(null)
      } else {
        setRestTimeRemaining(remaining)
      }
    }, 200) // poll every 200ms so it catches up quickly when returning
  }, [])

  const startRestTimer = useCallback((duration: number) => runRest(duration * 1000), [runRest])

  // Pause / resume the running rest. Paused: the clock stops and the
  // background notification is cleared (restEndsAt null).
  const toggleRestPause = useCallback(() => {
    if (restPausedLeftRef.current != null) {
      runRest(restPausedLeftRef.current)
      return
    }
    if (restTimerRef.current === null || restEndTimeRef.current == null) return
    const left = restEndTimeRef.current - Date.now()
    if (left <= 0) return
    clearInterval(restTimerRef.current)
    restTimerRef.current = null
    restPausedLeftRef.current = left
    setRestPaused(true)
    setRestEndsAt(null)
  }, [runRest])

  return {
    currentBlock,
    currentBlockIndex,
    totalBlocks,
    isLastBlock,
    attemptsDone,
    status,
    timeRemaining,
    restTimeRemaining,
    attempts,
    goToNextBlock,
    goToPreviousBlock,
    skipBlock,
    leaveAsHomework,
    logAttempt,
    undoLastAttempt,
    removeAttempt,
    updateLastAttempt,
    startWorkout,
    restoreWorkout,
    startRestTimer,
    restPaused,
    toggleRestPause,
    resetWorkout,
    blockDurations,
    blockStartTime,
    workoutStartTime,
    skippedBlocks,
    homeworkBlocks,
  }
}