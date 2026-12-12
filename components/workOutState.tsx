import {
  Body, Card, CardTitle, GhostButton, hexAlpha, IconButton, Melt, Mono, PosterHeadline, PrimaryCTA,
  SectionHeader, SpecsRow, usePaper, usePaperStyles,
} from "@/components/paper"
import { useC } from "@/theme/paper/legacy"
import { font, PaperTheme, radius, space } from "@/theme/paper/tokens"
import { useBlockTimerAlert } from "@/hooks/useBlockTimerAlert"
import { usePauseClock } from "@/hooks/usePauseClock"
import { useWorkout } from "@/hooks/WorkoutHook"
import { useSessionSyncState } from "@/services/sessionSyncQueue"
import { BlockRenderer } from "@/utils/blockRenderer"
import {
  BlockMenuContext, BlockProgressContext, BlockTimerContext, HeaderBackContext, HeaderLeftContext, RestPauseContext,
  headerLeftSignature, type BlockMenuItem, type BlockStart, type BlockTimerApi, type HeaderBack, type HeaderLeft,
} from "@/utils/blockTimer"
import { LastBlockContext, NextBlockNameContext } from "@/utils/blockNav"
import { WorkoutHeader } from "@/components/WorkoutHeader"
import { WorkoutStage } from "@/components/workout/WorkoutStage"
import { Ionicons } from "@expo/vector-icons"
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated"
import { router } from "expo-router"
import { ProjectSummaryCard } from "./ProjectBoulderingBlock"
import { CoachSummaryCard } from "@/components/project/CoachSummaryView"
import { isCoachEvent, replay, summarize } from "@/utils/projectCoach"
import { mainSwapFor } from "@/utils/mainSwap"
import { isTaskBlock, isTaskIntroBlock, isTaskSlot, type SessionTask } from "@/utils/sessionTasks"
import { NextSessionCard, TaskSheet } from "./SessionTasks"
import { openTasksIntro } from "./SessionTasksIntro"

// ─── Block slide-in wrapper ───────────────────────────────────────────────────

function BlockEntry({ children }: { children: React.ReactNode }) {
  const opacity = useSharedValue(0)
  const translateX = useSharedValue(28)

  useEffect(() => {
    opacity.value = withTiming(1, { duration: 240 })
    translateX.value = withSpring(0, { damping: 20, stiffness: 260 })
  }, [opacity, translateX])

  const animStyle = useAnimatedStyle(() => ({
    flex: 1,
    opacity: opacity.value,
    transform: [{ translateX: translateX.value }],
  }))

  return <Animated.View style={animStyle}>{children}</Animated.View>
}

// ─── WorkOutState ─────────────────────────────────────────────────────────────

export function WorkOutState({
  protocol,
  protocolName,
  onWorkoutEnd,
  onWorkoutStart,
  onClose,
  onMinimize,
  autoStart = false,
  workout,
  onSwapMain,
}: {
  protocol: any[]
  protocolName: string
  onWorkoutEnd: () => void
  onWorkoutStart: () => void
  onClose?: () => void
  onMinimize?: () => void
  autoStart?: boolean
  workout: ReturnType<typeof useWorkout>
  // ⇄ the current main block to the other one of its type (plan workouts,
  // utils/mainSwap.ts). Omitted → no switch.
  onSwapMain?: (index: number) => Promise<void>
}) {
  const C = useC()
  const t = usePaper()
  const styles = usePaperStyles(makeStyles)
  const {
    currentBlock,
    attemptsDone,
    status,
    timeRemaining,
    restTimeRemaining,
    logAttempt,
    undoLastAttempt,
    removeAttempt,
    updateLastAttempt,
    startWorkout,
    startRestTimer,
    restPaused,
    toggleRestPause,
    currentBlockIndex,
    totalBlocks,
    isLastBlock,
    resetWorkout,
    goToNextBlock,
    goToPreviousBlock,
    skipBlock,
    leaveAsHomework,
    attempts,
    blockDurations,
    blockStartTime,
    workoutStartTime,
    skippedBlocks,
    homeworkBlocks,
  } = workout

  // ⋯ menu on the block: leave it as homework (what's logged is kept, the
  // rest goes to the Plan page's homework — utils/homework.ts) or skip it,
  // plus the block's own items (useBlockMenuItems: Project's "Skip time").
  const [blockMenu, setBlockMenu] = useState(false)
  // Where the block's content starts on the screen (under the header), for its big name and melt.
  const [contentTop, setContentTop] = useState(0)
  const [menuItems, setMenuItems] = useState<BlockMenuItem[]>([])

  const [swapping, setSwapping] = useState(false)
  const nothingLogged = !attempts.some((a) => a.blockIndex === currentBlockIndex)
  const mainSwap = onSwapMain && nothingLogged ? mainSwapFor(protocol, currentBlockIndex) : null

  function handleSwapMain() {
    if (!mainSwap || !onSwapMain) return
    Alert.alert(
      `Switch to ${mainSwap.to.name}?`,
      `You'll do ${mainSwap.to.name} instead of ${mainSwap.from.name} today. Your plan stays the same.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Switch",
          onPress: () => {
            setSwapping(true)
            onSwapMain(currentBlockIndex)
              .catch((e: any) => Alert.alert("Couldn't switch", e?.message ?? "Check your connection and try again."))
              .finally(() => setSwapping(false))
          },
        },
      ]
    )
  }

  const insets = useSafeAreaInsets()
  const didAutoStart = useRef(false)
  const taskBlock = isTaskSlot(currentBlock)

  // Next-session tasks (docs/session-tasks.md): set on the summary. Opening
  // the task sheet, or scrolling the summary, stops it from closing itself.
  const [sheet, setSheet] = useState<{ task: SessionTask | null } | null>(null)
  const [holdSummary, setHoldSummary] = useState(false)
  useEffect(() => {
    if (status !== "completed") { setSheet(null); setHoldSummary(false) }
  }, [status])
  const [workoutElapsed, setWorkoutElapsed] = useState(0)

  // The block's clock: the header's timer pill (utils/blockTimer.ts). It
  // starts when the block says so (its Start), not on block entry, and it
  // belongs to that block — moving to another block starts over.
  type ClockRun = { index: number; at: number; total: number }
  const runRef = useRef<ClockRun | null>(null)
  const [run, setRunState] = useState<ClockRun | null>(null)
  const setRun = useCallback((r: ClockRun | null) => { runRef.current = r; setRunState(r) }, [])
  const blockClock = usePauseClock()
  const { now: clockNow, toggle: clockToggle, reset: clockReset, paused: clockPaused, real: clockReal } = blockClock
  const running = run && run.index === currentBlockIndex ? run : null
  const limitSecs = Math.max(0, Math.round((currentBlock?.timeLimit ?? 0) * 60))
  // start / stop / skip stay the same functions while the block is on
  // screen (they read the run through runRef): a block may list them in an
  // effect's deps (route exploration stops and starts the clock per part),
  // and if they changed with every run that effect would restart the clock
  // forever (stuck pill, 2026-12-08).
  const startClock = useCallback((opts?: BlockStart) => {
    if (runRef.current?.index === currentBlockIndex) return
    clockReset()
    setRun({ index: currentBlockIndex, at: opts?.at ?? Date.now(), total: Math.max(0, Math.round(opts?.total ?? limitSecs)) })
  }, [currentBlockIndex, limitSecs, clockReset, setRun])
  const stopClock = useCallback(() => {
    if (runRef.current?.index === currentBlockIndex) setRun(null)
  }, [currentBlockIndex, setRun])
  // Forward = an earlier start; the pill, the block's own countdown and the
  // 0:00 alert all read the run.
  const skipClock = useCallback((seconds: number) => {
    const r = runRef.current
    if (r?.index === currentBlockIndex && seconds) setRun({ ...r, at: r.at - Math.round(seconds) * 1000 })
  }, [currentBlockIndex, setRun])
  const blockTimer = useMemo<BlockTimerApi>(() => ({
    start: startClock,
    stop: stopClock,
    skip: skipClock,
    toggle: clockToggle,
    total: running?.total ?? limitSecs,
    startedAt: running?.at ?? null,
    paused: clockPaused,
    now: clockNow,
  }), [startClock, stopClock, skipClock, running, limitSecs, clockPaused, clockNow, clockToggle])
  // Beeps at 0:00 and notifies when it runs out with the app in the
  // background. Blocks never move on by themselves at 0:00 (Project shows
  // its summary).
  useBlockTimerAlert(
    running && running.total > 0 ? clockReal(running.at + running.total * 1000) : null,
    currentBlock?.blockName || "Block",
  )
  const restPause = useMemo(() => ({ paused: restPaused, toggle: toggleRestPause }), [restPaused, toggleRestPause])

  // The header's back button: the previous block, unless the block on screen
  // says otherwise (one step back inside it, or none).
  const backRef = useRef<HeaderBack>(undefined)
  const [backMode, setBackMode] = useState<"default" | "custom" | "hidden">("default")
  const setBack = useCallback((b: HeaderBack) => {
    backRef.current = b
    setBackMode(b === undefined ? "default" : b === null ? "hidden" : "custom")
  }, [])
  // How far through the block the athlete is, when the block says (S&C).
  const [inBlock, setInBlock] = useState<number | null>(null)

  // The header's left when no block clock runs (useHeaderLeft): the
  // highest-priority registration wins; the header only re-renders when
  // what it shows changes.
  const leftsRef = useRef(new Map<string, { left: HeaderLeft; priority: number; order: number }>())
  const leftOrder = useRef(0)
  const [headerLeft, setHeaderLeft] = useState<{ sig: string; left: HeaderLeft | null }>({ sig: "", left: null })
  const registerLeft = useCallback((id: string, left: HeaderLeft | null, priority: number) => {
    const map = leftsRef.current
    if (left) map.set(id, { left, priority, order: map.get(id)?.order ?? ++leftOrder.current })
    else map.delete(id)
    let best: { left: HeaderLeft; priority: number; order: number } | null = null
    for (const e of map.values()) if (!best || e.priority > best.priority || (e.priority === best.priority && e.order > best.order)) best = e
    const next = best?.left ?? null
    const sig = headerLeftSignature(next)
    setHeaderLeft((prev) => (prev.sig === sig && prev.left?.kind === next?.kind && (next?.kind !== "clock") ? prev : { sig, left: next }))
  }, [])


  // Total time spans the real workout — workoutStartTime lives in the hook, so
  // it's the original start even after a resume (not the resume moment).
  useEffect(() => {
    if (status === "completed" && workoutStartTime !== null) {
      setWorkoutElapsed(Math.floor((Date.now() - workoutStartTime) / 1000))
    }
  }, [status, workoutStartTime])

  // The session is saved the moment it completes (see WorkoutContext — kept on
  // the phone until it reaches the server), so the summary just closes itself after AUTO_CLOSE_SECS — doing what "Save
  // workout" used to — unless the athlete leaves first.
  // Pausable like every timer: tapping "closing in" keeps the summary open.
  const [autoCloseIn, setAutoCloseIn] = useState(AUTO_CLOSE_SECS)
  const autoCloseClock = usePauseClock()
  const sync = useSessionSyncState()
  const closeSummaryRef = useRef(() => {})
  closeSummaryRef.current = () => { onWorkoutEnd(); resetWorkout() }
  const { now: autoCloseNow, reset: resetAutoClose } = autoCloseClock
  useEffect(() => {
    if (status !== "completed" || holdSummary) return
    resetAutoClose()
    setAutoCloseIn(AUTO_CLOSE_SECS)
    const end = Date.now() + AUTO_CLOSE_SECS * 1000
    const id = setInterval(() => {
      const r = Math.max(0, Math.ceil((end - autoCloseNow()) / 1000))
      setAutoCloseIn(r)
      if (r <= 0) {
        clearInterval(id)
        closeSummaryRef.current()
      }
    }, 250)
    return () => clearInterval(id)
  }, [status, holdSummary, autoCloseNow, resetAutoClose])

  function handleStartWorkout() {
    onWorkoutStart()
    startWorkout()
  }

  useEffect(() => {
    if (autoStart && !didAutoStart.current && currentBlock) {
      didAutoStart.current = true
      onWorkoutStart()
      startWorkout()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- auto-start is decided once, on mount
  }, [])

  const blockMenuNode = (
    <Modal visible={blockMenu} transparent animationType="fade" onRequestClose={() => setBlockMenu(false)}>
      <Pressable style={styles.menuBackdrop} onPress={() => setBlockMenu(false)}>
        <Pressable style={[styles.menuSheet, { paddingBottom: insets.bottom + 16 }]} onPress={() => {}}>
          <Mono style={styles.menuTitle}>{currentBlock?.blockName || "This block"}</Mono>
          {menuItems.map((it) => (
            <Pressable
              key={it.key}
              style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
              onPress={() => { setBlockMenu(false); it.onPress() }}
              accessibilityRole="button"
              accessibilityLabel={`${it.label}. ${it.sub}`}
            >
              <View style={[styles.menuIcon, { borderColor: t.ghostBorder }]}>
                <Ionicons name={it.icon} size={18} color={t.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Body weight={800} size={16}>{it.label}</Body>
                <Body muted size={13} style={{ marginTop: 2 }}>{it.sub}</Body>
              </View>
            </Pressable>
          ))}
          {/* A task can't be left as homework: "Not today" keeps it for next session. */}
          {!taskBlock && <Pressable
            style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
            onPress={() => { setBlockMenu(false); leaveAsHomework() }}
          >
            <View style={[styles.menuIcon, { borderColor: hexAlpha(t.pink, 0.45) }]}>
              <Ionicons name="school-outline" size={18} color={t.pink} />
            </View>
            <View style={{ flex: 1 }}>
              <Body weight={800} size={16}>Leave as homework</Body>
              <Body muted size={13} style={{ marginTop: 2 }}>Finish it another day</Body>
            </View>
          </Pressable>}
          <Pressable
            style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
            onPress={() => { setBlockMenu(false); skipBlock() }}
          >
            <View style={[styles.menuIcon, { borderColor: t.ghostBorder }]}>
              <Ionicons name="play-skip-forward" size={18} color={C.red} />
            </View>
            <View style={{ flex: 1 }}>
              <Body weight={800} size={16} style={{ color: C.red }}>{taskBlock ? "Not today" : "Skip block"}</Body>
              <Body muted size={13} style={{ marginTop: 2 }}>
                {isTaskIntroBlock(currentBlock)
                  ? "You can set a task at the end of the workout"
                  : taskBlock ? "The task stays for next session" : "It won't be saved"}
              </Body>
            </View>
          </Pressable>
          <GhostButton label="Cancel" onPress={() => setBlockMenu(false)} style={{ marginTop: 6 }} />
        </Pressable>
      </Pressable>
    </Modal>
  )

  if (status === "idle") {
    return (
      <SafeAreaView style={[styles.container, styles.centeredScreen, { paddingTop: insets.top }]} edges={["bottom"]}>
        {onClose && (
          <IconButton
            icon="close"
            label="Close"
            size={36}
            onPress={() => { onWorkoutEnd(); resetWorkout() }}
            style={{ alignSelf: "flex-end" }}
          />
        )}
        <Mono style={{ alignSelf: "flex-start", marginTop: 16 }}>Training protocol</Mono>
        {currentBlock ? (
          <Card style={{ width: "100%", marginTop: 12, gap: 6 }}>
            <CardTitle size={30}>{protocolName}</CardTitle>
            <Mono>{totalBlocks} block{totalBlocks !== 1 ? "s" : ""}</Mono>
            <PrimaryCTA label="Start workout" onPress={handleStartWorkout} style={{ marginTop: 14 }} />
          </Card>
        ) : (
          <Body muted style={{ marginTop: 40 }}>No protocol available.</Body>
        )}
      </SafeAreaView>
    )
  }

  if (status === "completed") {
    const h = Math.floor(workoutElapsed / 3600)
    const m = Math.floor((workoutElapsed % 3600) / 60)
    const s = workoutElapsed % 60
    const timeStr = h > 0
      ? `${h}h ${m}m`
      : m > 0 ? `${m}m ${s}s` : `${s}s`

    // Skipped blocks are omitted from the summary (and never saved).
    const completedBlocks = protocol
      .map((block: any, i: number) => ({ block, originalIndex: i }))
      .filter(({ originalIndex }) => !skippedBlocks.has(originalIndex))
    const doneCount = completedBlocks.filter(({ originalIndex }) => !homeworkBlocks.has(originalIndex)).length

    return (
      <SafeAreaView style={[styles.container, { paddingTop: insets.top }]} edges={["bottom"]}>
        <View style={styles.topRow}>
          <Mono color={t.mintText}>Summary · saved</Mono>
          <IconButton icon="close" label="Close summary" size={36} onPress={() => closeSummaryRef.current()} />
        </View>

        <ScrollView
          contentContainerStyle={styles.summaryScroll}
          showsVerticalScrollIndicator={false}
          // Reading the summary: don't close it under the athlete's finger.
          onScrollBeginDrag={() => setHoldSummary(true)}
        >
          {/* Melt kept short and soft, behind the headline only, so the
              mint "Back to home" button sits on plain paper and stands out. */}
          <View pointerEvents="none" style={styles.summaryMelt}>
            <Melt top={0} height={190} />
          </View>
          <Mono>Workout complete</Mono>
          <PosterHeadline style={{ marginTop: 6 }}>Done</PosterHeadline>
          <SpecsRow left={[`*${protocolName}*`]} right={[`${doneCount} of ${totalBlocks} blocks`]} />

          <Card style={styles.summaryStats}>
            <View style={styles.summaryStat}>
              <Text style={styles.summaryStatNum}>{timeStr}</Text>
              <Mono>Total time</Mono>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryStat}>
              <Text style={styles.summaryStatNum}>{doneCount}</Text>
              <Mono>Block{doneCount !== 1 ? "s" : ""} done</Mono>
            </View>
          </Card>

          {/* Above the blocks, so it's on screen before the summary closes itself. */}
          <NextSessionCard
            onOpen={(task) => { setHoldSummary(true); setSheet({ task }) }}
            onHelp={() => { setHoldSummary(true); openTasksIntro() }}
            style={{ marginTop: 24 }}
          />

          {completedBlocks.length > 0 && <SectionHeader>Blocks</SectionHeader>}
          {completedBlocks.length > 0 && <Card padded={false}>
            {completedBlocks.map(({ block, originalIndex }, i) => {
              const dur = blockDurations[originalIndex] ?? 0
              const dm = Math.floor(dur / 60)
              const ds = dur % 60
              const durStr = dm > 0
                ? (ds === 0 ? `${dm}m` : `${dm}m ${ds}s`)
                : `${ds}s`
              // Project bouldering: grade · attempts · sent + fall reasons under the row.
              const projectAttempts = block.type === "project_bouldering"
                ? attempts.filter((a) => a.blockIndex === originalIndex)
                : null
              const homework = homeworkBlocks.has(originalIndex)
              return (
                <View key={originalIndex} style={i > 0 && styles.summaryRowDivider}>
                  <View style={styles.summaryBlockRow}>
                    <Mono style={styles.summaryBlockIndex}>{String(i + 1).padStart(2, "0")}</Mono>
                    <Body weight={700} size={16} style={{ flex: 1 }} numberOfLines={1}>
                      {block.blockName || "Block"}
                    </Body>
                    {homework ? (
                      <View style={styles.summaryHomework}>
                        <Ionicons name="school" size={12} color={t.pink} />
                        <Mono color={t.pink}>Homework</Mono>
                      </View>
                    ) : (
                      <>
                        <Mono color={t.ink}>{durStr}</Mono>
                        <View style={styles.summaryCheck}>
                          <Ionicons name="checkmark" size={14} color={t.onMint} />
                        </View>
                      </>
                    )}
                  </View>
                  {!!projectAttempts?.length && (
                    <View style={styles.summaryProject}>
                      {projectAttempts.some((a) => isCoachEvent(a.pe)) ? (
                        // The coach: what to start with next time, the keys.
                        <CoachSummaryCard summary={summarize(replay(projectAttempts.map((a) => a.pe)).log)} compact />
                      ) : (
                        <ProjectSummaryCard attempts={projectAttempts} compact />
                      )}
                      {isTaskBlock(block) && (
                        <Mono color={t.mintText} style={{ marginTop: 6 }}>
                          {block.focusTask.closed ? "Task closed" : "Task stays for next session"}
                        </Mono>
                      )}
                    </View>
                  )}
                </View>
              )
            })}
          </Card>}

          {homeworkBlocks.size > 0 && (
            <Body muted size={13} style={styles.summaryHomeworkNote}>
              {"What's left is on your Plan page as homework — pick a day to finish it in the next 5 days."}
            </Body>
          )}

          <PrimaryCTA
            label="Back to home"
            icon="home"
            style={{ marginTop: 24 }}
            onPress={() => {
              closeSummaryRef.current()
              router.navigate("/")
            }}
          />
          {holdSummary ? (
            <Mono style={styles.summaryAutoClose}>
              {sync.pending > 0 && sync.offline
                ? "No connection — saved on this phone, it uploads once you're back online"
                : "Workout saved"}
            </Mono>
          ) : (
            <Pressable
              onPress={autoCloseClock.toggle}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={autoCloseClock.paused ? "Resume closing" : "Keep the summary open"}
            >
              <Mono style={styles.summaryAutoClose}>
                {sync.pending > 0 && sync.offline
                  ? "No connection — saved on this phone, it uploads once you're back online"
                  : "Workout saved"} · {autoCloseClock.paused
                  ? `paused at ${autoCloseIn}s · tap to resume`
                  : `closing in ${autoCloseIn}s · tap to pause`}
              </Mono>
            </Pressable>
          )}
        </ScrollView>
        {sheet && <TaskSheet task={sheet.task} onClose={() => setSheet(null)} insets={insets} />}
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <WorkoutStage contentTop={contentTop}>
      <View onLayout={(e) => setContentTop(Math.round(e.nativeEvent.layout.y + e.nativeEvent.layout.height))}>
      <WorkoutHeader
        topInset={insets.top}
        left={headerLeft.left}
        clock={running && running.total > 0
          ? { total: running.total, startedAt: running.at, paused: clockPaused, now: clockNow, toggle: clockToggle }
          : null}
        onBack={backMode === "custom" ? () => backRef.current?.() : backMode === "default" && currentBlockIndex > 0 ? goToPreviousBlock : undefined}
        onMenu={() => setBlockMenu(true)}
        onMinimize={onMinimize}
        onClose={() => {
          Alert.alert(
            "Exit workout",
            "Are you sure you want to cancel this workout?",
            [
              { text: "Keep going", style: "cancel" },
              {
                text: "Exit",
                style: "destructive",
                onPress: () => {
                  onWorkoutEnd()
                  resetWorkout()
                },
              },
            ]
          )
        }}
        blocks={totalBlocks}
        current={currentBlockIndex}
        fraction={inBlock}
        started={!!running || inBlock != null || !nothingLogged}
      />
      {/* ⇄ main block — only before anything's logged on the block. */}
      <View style={styles.blockSwitches}>
        {mainSwap && (
          <Pressable style={styles.switchPill} onPress={handleSwapMain} disabled={swapping} hitSlop={6}>
            <Ionicons name="swap-horizontal" size={15} color={t.ink} />
            <Text style={styles.switchPillText}>
              {swapping ? "Switching…" : `Switch to ${mainSwap.to.name}`}
            </Text>
          </Pressable>
        )}
      </View>
      </View>
      <BlockEntry key={`${currentBlockIndex}-${currentBlock?.blockName ?? ""}`}>
        <BlockTimerContext.Provider value={blockTimer}>
          <RestPauseContext.Provider value={restPause}>
          <BlockProgressContext.Provider value={setInBlock}>
          <HeaderBackContext.Provider value={setBack}>
          <HeaderLeftContext.Provider value={registerLeft}>
          <BlockMenuContext.Provider value={setMenuItems}>
          <LastBlockContext.Provider value={isLastBlock}>
          <NextBlockNameContext.Provider value={(protocol?.[currentBlockIndex + 1]?.blockName as string | undefined) ?? null}>
            <BlockRenderer
              block={currentBlock}
              attemptsDone={attemptsDone}
              logAttempt={logAttempt}
              undoLastAttempt={undoLastAttempt}
              removeAttempt={removeAttempt}
              updateLastAttempt={updateLastAttempt}
              timeRemaining={timeRemaining}
              restTimeRemaining={restTimeRemaining}
              startRestTimer={startRestTimer}
              attempts={attempts}
              currentBlockIndex={currentBlockIndex}
              goToNextBlock={goToNextBlock}
              goToPreviousBlock={goToPreviousBlock}
              skipBlock={skipBlock}
              blockStartTime={blockStartTime}
            />
          </NextBlockNameContext.Provider>
          </LastBlockContext.Provider>
          </BlockMenuContext.Provider>
          </HeaderLeftContext.Provider>
          </HeaderBackContext.Provider>
          </BlockProgressContext.Provider>
          </RestPauseContext.Provider>
        </BlockTimerContext.Provider>
      </BlockEntry>
      </WorkoutStage>
      {blockMenuNode}
    </SafeAreaView>
  )
}

// How long the summary stays up before closing itself.
const AUTO_CLOSE_SECS = 10

const makeStyles = (t: PaperTheme) => StyleSheet.create({
  container: { flex: 1 },
  centeredScreen: { alignItems: "center", padding: space.gutter },
  pressed: { opacity: 0.7 },
  topRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: space.gutter, paddingTop: 8, paddingBottom: 4,
  },
  countdownChip: {
    flexDirection: "row", alignItems: "center", gap: 5, height: 34,
    borderRadius: 17, paddingHorizontal: 11, borderWidth: 1.5, borderColor: t.mintDeep,
  },
  blockSwitches: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginHorizontal: space.gutter },
  // Mock-up 2026-11-25: 36 pt pills, 14 pt text.
  switchPill: {
    flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 8,
    marginTop: 4, marginBottom: 2, height: 36,
    paddingHorizontal: 15, borderRadius: 18,
    borderWidth: 1.5, borderColor: t.ghostBorder,
  },
  switchPillText: { fontFamily: font.bold, fontSize: 14, color: t.ink },
  menuBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  menuSheet: {
    backgroundColor: t.paper, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card,
    borderWidth: 1, borderColor: t.cardBorder,
    paddingTop: 20, paddingHorizontal: space.gutter, gap: 8,
  },
  menuTitle: { textAlign: "center", marginBottom: 6 },
  menuItem: {
    flexDirection: "row", alignItems: "center", gap: 14,
    backgroundColor: t.card, borderWidth: 1, borderColor: t.cardBorder,
    borderRadius: 20, paddingHorizontal: 14, paddingVertical: 12,
  },
  menuIcon: {
    width: 36, height: 36, borderRadius: 18, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center",
  },

  // Summary screen
  summaryMelt: { position: "absolute", left: 0, right: 0, top: 10, height: 190, opacity: 0.55 },
  summaryScroll: { flexGrow: 1, paddingHorizontal: space.gutter, paddingTop: 20, paddingBottom: 40 },
  summaryStats: { flexDirection: "row", marginTop: 40, paddingVertical: 20 },
  summaryStat: { flex: 1, alignItems: "center", gap: 6 },
  summaryDivider: { width: 1, backgroundColor: t.hairline, marginVertical: 4 },
  summaryStatNum: { fontFamily: font.title, fontSize: 40, color: t.ink, letterSpacing: -0.4, fontVariant: ["tabular-nums"] },
  summaryRowDivider: { borderTopWidth: 1, borderTopColor: t.hairline },
  summaryBlockRow: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: space.cardPad, paddingVertical: 14, gap: 12,
  },
  summaryBlockIndex: { width: 20 },
  summaryCheck: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: t.mint,
    borderWidth: 1.5, borderColor: t.mode === "dark" ? t.mint : t.ink,
    alignItems: "center", justifyContent: "center",
  },
  summaryHomework: { flexDirection: "row", alignItems: "center", gap: 5 },
  summaryProject: { paddingLeft: 50, paddingRight: 12, paddingBottom: 12 },
  summaryHomeworkNote: { textAlign: "center", marginTop: 14 },
  summaryAutoClose: { textAlign: "center", marginTop: 4, lineHeight: 16 },
})
