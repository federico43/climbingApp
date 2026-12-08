import { useAuth } from "@/components/auth-context"
import { dueFeatureIntro, showFeatureIntro } from "@/components/FeatureIntros"
import { useSessionTasks } from "@/contexts/SessionTasksContext"
import { saveProjectAfterSession } from "@/services/projectGuide"
import { isGuideBlock, type BlockGuide, type Reflection } from "@/utils/projectGuide"
import { closedTaskIds, fillIntroBlock, removeTasks, withTaskBlocks, type SessionTask } from "@/utils/sessionTasks"
import { useHoldUpdates } from "@/utils/updateHold"
import { useWorkout } from "@/hooks/WorkoutHook"
import { listBlocks, SessionLink } from "@/services/BoulderGraphService"
import { applyMainSwap, mainSwapFor } from "@/utils/mainSwap"
import { cloneLibraryBlock, findLibraryBlock } from "@/utils/planWorkout"
import { enqueueSession, onSessionsSynced } from "@/services/sessionSyncQueue"
import { serializeSession } from "@/utils/workoutSession"
import { blocksLeftOut, leftHomework } from "@/utils/homework"
import { localDateStr } from "@/utils/planRotation"
import {
  clearPersistedWorkout,
  loadPersistedWorkout,
  savePersistedWorkout,
} from "@/utils/workoutPersistence"
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake"
import React, { createContext, useCallback, useContext, useEffect, useState } from "react"
import { AppState } from "react-native"

const KEEP_AWAKE_TAG = "workout-active"

// ─── Types ────────────────────────────────────────────────────────────────────

interface WorkoutContextValue {
  // Workout hook (state + actions)
  workout: ReturnType<typeof useWorkout>
  // Active workout metadata
  protocol: any[]
  protocolName: string
  // The coach / plan workout it was started from (null for ad-hoc ones).
  link: SessionLink | null
  // UI state
  workoutActive: boolean
  workoutMinimized: boolean
  modalVisible: boolean
  // Actions
  // `link` = the coach / library workout it was started from, saved on the
  // session (plan progress). Omit for sequences, single blocks, coach tests.
  // `opts.tasks`: add a block per next-session task after the warm-up
  // (utils/sessionTasks.ts — tasksAllowedFor decides which workouts).
  openWorkout: (protocol: any[], name: string, link?: SessionLink, opts?: { tasks?: boolean }) => void
  // A task block's "Keep it" / "Close it" (docs/session-tasks.md) — this
  // session's copy; the task leaves the list once the workout is saved.
  setTaskClosed: (index: number, closed: boolean) => void
  setIntroTask: (index: number, task: SessionTask) => void
  // The project guide (docs/project-guide.md): the session's project, on
  // every guided project block, and the end-of-session answers on one.
  setProjectGuide: (guide: BlockGuide) => void
  setGuideReflection: (index: number, reflection: Reflection) => void
  // The athlete's ⇄ switch of a plan workout's main block to the other one
  // of its type (utils/mainSwap.ts) — this session only. Throws when the
  // library block can't be fetched (e.g. no connection).
  swapMainBlock: (index: number) => Promise<void>
  closeModal: () => void
  endWorkout: () => void
  minimize: () => void
  expand: () => void
  setWorkoutActive: (a: boolean) => void
  // Refresh signal — bumps when a workout ends so screens can reload data
  refreshKey: number
}

const WorkoutContext = createContext<WorkoutContextValue | undefined>(undefined)

// ─── Provider ─────────────────────────────────────────────────────────────────

export function WorkoutProvider({ children }: { children: React.ReactNode }) {
  const [protocol, setProtocol] = useState<any[]>([])
  const [protocolName, setProtocolName] = useState("")
  const [link, setLink] = useState<SessionLink | null>(null)
  const [workoutActive, setWorkoutActive] = useState(false)
  const [workoutMinimized, setWorkoutMinimized] = useState(false)
  const [modalVisible, setModalVisible] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const userId = useAuth().User?.$id ?? null

  // Workouts finished offline reach the server later — reload screens then.
  useEffect(() => onSessionsSynced(() => setRefreshKey((k) => k + 1)), [])

  // No OTA-update reloads mid-workout (see utils/updateHold.ts).
  useHoldUpdates(workoutActive)

  // Hook lives here so state survives modal close/reopen during minimize.
  const workout = useWorkout(protocol)
  const { current: currentTasks, update: updateTasks, isIntroSeen } = useSessionTasks()
  const role = useAuth().role

  // Keep the screen awake for the entire duration of an active workout —
  // including when it's minimized (rest timers, etc. keep running) and the
  // summary screen (workoutActive stays true until it closes).
  //
  // One activation at the start isn't enough: on Android it fails silently
  // when there's no current Activity yet, and nothing else turns it back on
  // (the native module only touches the window flag when its tag set goes
  // from empty to non-empty). So it's re-asserted every time the app comes
  // back to the foreground — deactivate first, so the native side really
  // sets the flag / idle timer again — and retried once if it fails.
  useEffect(() => {
    if (!workoutActive) return
    let retry: ReturnType<typeof setTimeout> | undefined
    const assertAwake = () => {
      clearTimeout(retry)
      deactivateKeepAwake(KEEP_AWAKE_TAG)
        .then(() => activateKeepAwakeAsync(KEEP_AWAKE_TAG))
        .catch(() => {
          retry = setTimeout(() => {
            activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {/* best effort */})
          }, 1000)
        })
    }
    assertAwake()
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") assertAwake() })
    return () => {
      sub.remove()
      clearTimeout(retry)
      deactivateKeepAwake(KEEP_AWAKE_TAG)
    }
  }, [workoutActive])

  // ── Crash/close recovery ────────────────────────────────────────────────────

  // On launch, recover an interrupted workout (app closed by the user or killed
  // by the OS mid-session):
  //   • recent → RESUME it (restored, minimized — the mini-bar reappears),
  //   • too old → save the logged work as a session so it isn't lost
  //     (through the sync queue, so it also survives having no signal),
  //   • empty  → just drop it.
  useEffect(() => {
    (async () => {
      const saved = await loadPersistedWorkout()
      if (!saved) return
      const ageMs = Date.now() - (saved.savedAt ?? 0)
      const STALE_MS = 12 * 60 * 60 * 1000 // 12h: don't resume an ancient session

      // A snapshot only ever gets written while a workout is genuinely
      // running (see the save effect below), so its mere existence here
      // means the app closed mid-session — even if the athlete hadn't
      // logged their first attempt yet. Requiring attempts.length > 0
      // used to silently drop that progress (block index, elapsed time)
      // on every relaunch until the first attempt was logged.
      if (ageMs > STALE_MS) {
        if ((saved.attempts?.length ?? 0) > 0) {
          const left = blocksLeftOut(new Set(saved.skippedBlocks ?? []), new Set(saved.homeworkBlocks ?? []), saved.attempts)
          saveProjectAfterSession(saved.userId ?? null, saved.protocol ?? [], saved.attempts, left)
          await enqueueSession(
            {
              ...serializeSession(
                saved.protocol ?? [],
                saved.attempts,
                saved.blockDurations ?? {},
                blocksLeftOut(new Set(saved.skippedBlocks ?? []), new Set(saved.homeworkBlocks ?? []), saved.attempts),
              ),
              ...saved.link,
            },
            {
              userId: saved.userId ?? null,
              homework: homeworkFor(saved.protocol ?? [], saved.attempts, new Set(saved.homeworkBlocks ?? []),
                saved.protocolName ?? "", saved.link ?? null),
            },
          )
        }
        await clearPersistedWorkout()
        return
      }

      // Resume: restore the live state and reopen minimized so it's unobtrusive.
      setProtocol(saved.protocol ?? [])
      setProtocolName(saved.protocolName ?? "")
      setLink(saved.link ?? null)
      workout.restoreWorkout({
        currentBlockIndex: saved.currentBlockIndex ?? 0,
        attempts: saved.attempts,
        blockDurations: saved.blockDurations ?? {},
        skippedBlocks: saved.skippedBlocks ?? [],
        homeworkBlocks: saved.homeworkBlocks ?? [],
        workoutStartTime: saved.workoutStartTime ?? null,
      })
      setWorkoutActive(true)
      setModalVisible(true)
      setWorkoutMinimized(true)
    })()
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Continuously snapshot the live workout while it runs, so it survives a
  // close/kill at any point.
  useEffect(() => {
    if (workout.status !== "running") return
    savePersistedWorkout({
      protocol,
      protocolName,
      link,
      userId,
      attempts: workout.attempts,
      blockDurations: workout.blockDurations,
      skippedBlocks: Array.from(workout.skippedBlocks),
      homeworkBlocks: Array.from(workout.homeworkBlocks),
      currentBlockIndex: workout.currentBlockIndex,
      workoutStartTime: workout.workoutStartTime,
      savedAt: Date.now(),
    })
  }, [
    workout.status,
    workout.attempts,
    workout.blockDurations,
    workout.skippedBlocks,
    workout.homeworkBlocks,
    workout.currentBlockIndex,
    protocol,
    protocolName,
    link,
    userId,
  ])

  // A completed workout goes into the sync queue (stored on the phone first,
  // then written to Appwrite and the coach pinged — now, or once there's a
  // connection again). Only once it's in the queue is the snapshot dropped,
  // so there's never a moment where the workout exists nowhere.
  useEffect(() => {
    if (workout.status !== "completed") return
    const left = blocksLeftOut(workout.skippedBlocks, workout.homeworkBlocks, workout.attempts)
    enqueueSession(
      {
        // Skipped blocks (and homework ones with nothing logged) are dropped
        // and indices remapped (see serializeSession).
        ...serializeSession(protocol, workout.attempts, workout.blockDurations, left),
        ...link,
      },
      {
        userId,
        notifyProtocolName: protocolName,
        homework: homeworkFor(protocol, workout.attempts, workout.homeworkBlocks, protocolName, link),
      },
    ).then(() => clearPersistedWorkout())
    // Tasks closed in this workout leave the list now that it's saved (a
    // cancelled workout never gets here, so it changes nothing).
    const closed = closedTaskIds(protocol, workout.skippedBlocks)
    if (closed.length) updateTasks((l) => removeTasks(l, closed, Date.now()))
    // The project moves on with this session's goes and answers (same rule:
    // only a saved workout changes it).
    saveProjectAfterSession(userId, protocol, workout.attempts, left)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per completion, with that moment's data
  }, [workout.status])

  const openWorkout = useCallback((p: any[], name: string, l?: SessionLink, opts?: { tasks?: boolean }) => {
    const open = () => {
      // Athletes with no tasks who haven't seen the intro get the intro block.
      setProtocol(opts?.tasks ? withTaskBlocks(p, currentTasks(), { intro: role === "athlete" && !isIntroSeen() }) : p)
      setProtocolName(name)
      setLink(l ?? null)
      setModalVisible(true)
      setWorkoutMinimized(false)
    }
    // A new feature in this workout the athlete hasn't seen: its slides
    // first, then the workout (Federico 2026-12-08, components/FeatureIntros.tsx).
    const intro = role === "athlete" ? dueFeatureIntro(p) : null
    if (intro) showFeatureIntro(intro, { finishLabel: "Start workout", onDone: open })
    else open()
  }, [currentTasks, isIntroSeen, role])

  const setTaskClosed = useCallback((index: number, closed: boolean) => {
    setProtocol((p) => p.map((b, i) => (i === index && b?.focusTask ? { ...b, focusTask: { ...b.focusTask, closed: closed || undefined } } : b)))
  }, [])

  // The intro block's task, just written: the block becomes that task's block.
  const setIntroTask = useCallback((index: number, task: SessionTask) => {
    setProtocol((p) => p.map((b, i) => (i === index ? fillIntroBlock(b, task) : b)))
  }, [])

  const setProjectGuide = useCallback((guide: BlockGuide) => {
    setProtocol((p) => p.map((b) => (isGuideBlock(b) ? { ...b, guide: { ...guide, ...(b.guide?.reflection && b.guide.project?.id === guide.project.id ? { reflection: b.guide.reflection } : {}) } } : b)))
  }, [])

  const setGuideReflection = useCallback((index: number, reflection: Reflection) => {
    setProtocol((p) => p.map((b, i) => (i === index && b?.guide ? { ...b, guide: { ...b.guide, reflection } } : b)))
  }, [])

  const swapMainBlock = useCallback(async (index: number) => {
    const swap = mainSwapFor(protocol, index)
    if (!swap) return
    const row = findLibraryBlock(swap.to, await listBlocks())
    if (!row) throw new Error(`No "${swap.to.name}" block in the library.`)
    const logged = new Set(workout.attempts.map((a) => a.blockIndex))
    setProtocol((p) => applyMainSwap(p, index, cloneLibraryBlock(row), logged))
  }, [protocol, workout.attempts])

  const closeModal = useCallback(() => {
    if (!workoutActive) setModalVisible(false)
  }, [workoutActive])

  const endWorkout = useCallback(() => {
    // Cancel = discard: drop the snapshot so it isn't recovered on next launch.
    clearPersistedWorkout()
    workout.resetWorkout()
    setWorkoutActive(false)
    setWorkoutMinimized(false)
    setModalVisible(false)
    setRefreshKey((k) => k + 1)
  }, [workout])

  const minimize = useCallback(() => setWorkoutMinimized(true), [])
  const expand   = useCallback(() => setWorkoutMinimized(false), [])

  const value: WorkoutContextValue = {
    workout,
    protocol,
    protocolName,
    link,
    workoutActive,
    workoutMinimized,
    modalVisible,
    openWorkout,
    setTaskClosed,
    setIntroTask,
    setProjectGuide,
    setGuideReflection,
    swapMainBlock,
    closeModal,
    endWorkout,
    minimize,
    expand,
    setWorkoutActive,
    refreshKey,
  }

  return <WorkoutContext.Provider value={value}>{children}</WorkoutContext.Provider>
}

// The homework to make from the blocks the athlete left (null = none), on
// the same plan slot as the workout.
function homeworkFor(
  protocol: any[], attempts: { blockIndex: number }[], marked: Set<number>, name: string, link: SessionLink | null,
) {
  const hw = leftHomework(protocol, attempts, marked, name, localDateStr(new Date()))
  if (!hw) return null
  return link?.planId && link.planIndex != null ? { ...hw, planId: link.planId, planIndex: link.planIndex } : hw
}

// ─── Consumer hook ────────────────────────────────────────────────────────────

// The running workout's link, or null outside a workout (a block rendered
// on its own, e.g. a preview).
export function useWorkoutLink(): SessionLink | null {
  return useContext(WorkoutContext)?.link ?? null
}

export function useWorkoutContext(): WorkoutContextValue {
  const ctx = useContext(WorkoutContext)
  if (!ctx) throw new Error("useWorkoutContext must be used inside <WorkoutProvider>")
  return ctx
}

// For the running task block (docs/session-tasks.md): "Not today" skips it,
// "Keep it" / "Close it" marks this session's copy. Null outside a workout.
export function useTaskBlockActions(): {
  skip: () => void
  closed: boolean
  setClosed: (closed: boolean) => void
  fillIntro: (task: SessionTask) => void
} | null {
  const ctx = useContext(WorkoutContext)
  if (!ctx) return null
  const index = ctx.workout.currentBlockIndex
  return {
    skip: ctx.workout.skipBlock,
    closed: !!ctx.protocol[index]?.focusTask?.closed,
    setClosed: (closed) => ctx.setTaskClosed(index, closed),
    fillIntro: (task) => ctx.setIntroTask(index, task),
  }
}

// For the running guided project block (docs/project-guide.md): set the
// session's project, save the end-of-session answers, and whether this is the
// session's last guided block (the answers come after it).
export function useProjectGuideActions(): {
  isLastGuideBlock: boolean
  setGuide: (guide: BlockGuide) => void
  setReflection: (reflection: Reflection) => void
} | null {
  const ctx = useContext(WorkoutContext)
  if (!ctx) return null
  const index = ctx.workout.currentBlockIndex
  const skipped = ctx.workout.skippedBlocks
  return {
    isLastGuideBlock: !ctx.protocol.some((b, i) => i > index && !skipped.has(i) && isGuideBlock(b)),
    setGuide: ctx.setProjectGuide,
    setReflection: (reflection) => ctx.setGuideReflection(index, reflection),
  }
}
