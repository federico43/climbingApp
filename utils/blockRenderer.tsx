import { BlockIntro } from "@/components/BlockIntro"
import { StartBar, usePaper } from "@/components/paper"
import { Facts, HoldDot } from "@/components/paper/PaperRows"
import { StepDeck } from "@/components/workout/Steps"
import { CONSTRAINT_WORDS, noteSteps } from "@/utils/blockNotes"
import { minutesLabel } from "@/utils/blockIntro"
import { useSheet } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { ExplorationSessionBlock } from "@/components/ExplorationSessionBlock"
import { FourByFourBlock } from "@/components/FourByFourBlock"
import { RouteExplorationBlock } from "@/components/RouteExplorationBlock"
import { IntervalsBlock } from "@/components/IntervalsBlock"
import { FreeSessionBlock } from "@/components/FreeSessionBlock"
import { ProjectBoulderingBlock } from "@/components/ProjectBoulderingBlock"
import { SprayBlock } from "@/components/SprayBlock"
import { isSprayBlock } from "@/utils/sprayBlocks"
import { BoulderLevelOptions } from "@/components/ProjectPickerModal"
import { SequenceBlock } from "@/components/SequenceBlock"
import { StrengthConditioningBlock } from "@/components/StrengthConditioningBlock"
import VideoRecorder from "@/components/VideoRecorder"
import type { Attempt, Block } from "@/hooks/WorkoutHook"
import { useBlockTimer } from "@/utils/blockTimer"
import React, { useEffect, useState } from "react"
import { ID } from "appwrite"
import { Pressable, ScrollView, Text, View } from "react-native"
import { shared_stylesSheet, TopBar, warmup_stylesSheet } from "../utils/BlockStyles"
import { saveVideoLocally } from "./saveVideo"
import { useNextBlockLabel, useNextBlockSub } from "@/utils/blockNav"

// ─── Types ────────────────────────────────────────────────────────────────────

interface BlockRendererProps {
  block: Block | null
  attemptsDone: number
  logAttempt: (attempt: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => void
  undoLastAttempt?: () => void
  removeAttempt?: (timestamp: number) => void
  updateLastAttempt?: (patch: Partial<Omit<Attempt, "blockIndex" | "type" | "timestamp">>) => void
  timeRemaining: number | null
  restTimeRemaining: number | null
  startRestTimer: (duration: number) => void
  attempts: Attempt[]
  currentBlockIndex: number
  goToNextBlock: () => void
  goToPreviousBlock: () => void   // always provided by parent; BlockRenderer gates it below
  // Leaves the block out (marked skipped): a skippable block's "Not today".
  skipBlock?: () => void
  blockStartTime?: number | null
}

// ─── Router ───────────────────────────────────────────────────────────────────

export function BlockRenderer({
  block,
  attemptsDone,
  logAttempt,
  timeRemaining,
  restTimeRemaining,
  startRestTimer,
  attempts,
  currentBlockIndex,
  goToNextBlock,
  goToPreviousBlock,
  blockStartTime,
  undoLastAttempt,
  removeAttempt,
  updateLastAttempt,
  skipBlock,
}: BlockRendererProps) {
  if (!block) return null

  const blockAttempts = attempts.filter((a) => a.blockIndex === currentBlockIndex)
  const onPrevBlock = currentBlockIndex > 0 ? goToPreviousBlock : undefined

  // The spray-wall blocks (Max bouldering, Base 1, Power and Coordination
  // boulders): choose a sequence, then Top / Fell with rest (components/SprayBlock.tsx).
  if (isSprayBlock(block)) {
    return (
      <SprayBlock
        key={currentBlockIndex}
        block={block as any}
        attempts={blockAttempts}
        workoutAttempts={attempts}
        logAttempt={logAttempt}
        undoLastAttempt={undoLastAttempt}
        restTimeRemaining={restTimeRemaining}
        startRestTimer={startRestTimer}
        goToNextBlock={goToNextBlock}
        goToPreviousBlock={onPrevBlock}
      />
    )
  }

  switch (block.type) {
    case "project_bouldering":
      return (
        <ProjectBoulderingBlock
          block={block}
          logAttempt={logAttempt}
          updateLastAttempt={updateLastAttempt}
          undoLastAttempt={undoLastAttempt}
          restTimeRemaining={restTimeRemaining}
          startRestTimer={startRestTimer}
          attempts={blockAttempts}
          allAttempts={attempts}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
        />
      )

    case "constraint_warmup":
      return (
        <ConstraintWarmupBlock
          block={block}
          attemptsDone={attemptsDone}
          logAttempt={logAttempt}
          attempts={blockAttempts}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
          blockStartTime={blockStartTime ?? null}
        />
      )

    case "strength_conditioning":
      return (
        <StrengthConditioningBlock
          key={currentBlockIndex}
          block={block as any}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
          logAttempt={logAttempt}
        />
      )

    case "exploration_session":
      return (
        <ExplorationSessionBlock
          block={block}
          logAttempt={logAttempt}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
        />
      )

    case "route_exploration":
      return (
        <RouteExplorationBlock
          key={currentBlockIndex}
          block={block}
          attempts={blockAttempts}
          logAttempt={logAttempt}
          removeAttempt={removeAttempt}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
        />
      )

    case "sequence":
      return (
        <SequenceBlock
          key={currentBlockIndex}
          block={block as any}
          logAttempt={logAttempt}
          restTimeRemaining={restTimeRemaining}
          startRestTimer={startRestTimer}
          attempts={blockAttempts}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
        />
      )

    case "free_session":
      return (
        <FreeSessionBlock
          block={block as any}
          attempts={blockAttempts}
          logAttempt={logAttempt}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
          skipBlock={skipBlock}
        />
      )

    case "four_by_four":
      return (
        <FourByFourBlock
          key={currentBlockIndex}
          block={block as any}
          logAttempt={logAttempt}
          restTimeRemaining={restTimeRemaining}
          startRestTimer={startRestTimer}
          attempts={blockAttempts}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
        />
      )

    case "intervals":
      return (
        <IntervalsBlock
          key={currentBlockIndex}
          block={block as any}
          logAttempt={logAttempt}
          attempts={blockAttempts}
          goToNextBlock={goToNextBlock}
          goToPreviousBlock={onPrevBlock}
        />
      )

    default:
      return <Text>Unknown block type: {block.type}</Text>
  }
}

// ─── Constraint Warmup ────────────────────────────────────────────────────────
// Restyle canvas (boards "Constraint warm-up", Federico 2026-12-12): the
// block's name centred before it starts, with "2 Blue boulders" (a hold dot)
// over the coach's steps as cards; while climbing the name stays big with
// which boulder as level 2, one box per boulder (done mint with a check,
// this one ink-edged, to come outlined), the same cards (he wants them here
// too), and the camera circle beside Register climb.

function levelOf(level: unknown) {
  return BoulderLevelOptions.find((o) => o.value === String(level ?? "").toLowerCase()) ?? null
}

function LevelLine({ count, level }: { count: number; level: unknown }) {
  const t = usePaper()
  const opt = levelOf(level)
  if (!opt) return null
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <HoldDot color={opt.color} size={16} />
      <Text style={{ fontFamily: font.bold, fontSize: 20, lineHeight: 26, color: t.ink }}>
        {count} {opt.label} {count === 1 ? "boulder" : "boulders"}
      </Text>
    </View>
  )
}

function BoulderSlots({ total, done, level }: { total: number; done: number; level: unknown }) {
  const t = usePaper()
  const opt = levelOf(level)
  const perRow = total <= 3 ? total : total <= 6 ? 3 : 4
  const rows: number[][] = []
  for (let i = 0; i < total; i += perRow) rows.push(Array.from({ length: Math.min(perRow, total - i) }, (_, k) => i + k))
  return (
    <View accessible accessibilityLabel={`Boulder ${Math.min(done + 1, total)} of ${total}`} style={{ gap: 8 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: "row", gap: 8 }}>
          {row.map((i) => {
            const isDone = i < done
            const now = i === done
            return (
              <View
                key={i}
                style={{
                  flex: 1, minWidth: 0, height: 52, borderRadius: 14, borderWidth: now ? 2 : 1.5,
                  borderColor: now ? t.ink : isDone ? t.mintDeep : t.outline,
                  backgroundColor: isDone ? "rgba(138,214,162,0.45)" : "transparent",
                  flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
                }}
              >
                {opt && <HoldDot color={opt.color} size={12} />}
                <Text style={{ fontFamily: font.bold, fontSize: 15, color: now || isDone ? t.ink : t.muted }}>
                  {total <= 3 ? `Boulder ${i + 1}` : String(i + 1)}
                </Text>
                {isDone && <Ionicons name="checkmark" size={15} color={t.ink} />}
              </View>
            )
          })}
          {row.length < perRow && Array.from({ length: perRow - row.length }, (_, k) => <View key={`gap${k}`} style={{ flex: 1 }} />)}
        </View>
      ))}
    </View>
  )
}

type Phase = "intro" | "ready" | "review"

interface ConstraintWarmupBlockProps {
  block: Block
  attemptsDone: number
  logAttempt: BlockRendererProps["logAttempt"]
  attempts: Attempt[]
  goToNextBlock: () => void
  goToPreviousBlock?: () => void
  blockStartTime?: number | null
}

function ConstraintWarmupBlock({
  block,
  logAttempt,
  attempts,
  goToNextBlock,
  goToPreviousBlock,
  blockStartTime,
}: ConstraintWarmupBlockProps) {
  const t = usePaper()
  const shared_styles = useSheet(shared_stylesSheet)
  const warmup_styles = useSheet(warmup_stylesSheet)
  const nextLabel = useNextBlockLabel("Continue")
  const nextSub = useNextBlockSub()
  const targetAttempts = block.targetAttempts ?? 1
  const attemptsDone = attempts.length
  // Revisiting a block that already met its target lands on the review state
  // (not the logging UI), so attempts are preserved and can't be over-logged.
  const [phase, setPhase] = useState<Phase>(() =>
    attemptsDone >= targetAttempts ? "review" : "intro"
  )
  const blockTimer = useBlockTimer()
  const [showCamera, setShowCamera] = useState(false)
  const [reviewElapsed, setReviewElapsed] = useState<number | null>(null)

  const blockTitle = block.blockName || "Constraint warmup"
  const level = (block as any).level
  const opt = levelOf(level)
  // Never display more than the target (clamps a stray over-log at N/N).
  const displayDone = Math.min(attemptsDone, targetAttempts)
  const minutes = minutesLabel(block.timeLimit)

  // Snapshot block duration when entering review
  useEffect(() => {
    if (phase === "review" && reviewElapsed === null) {
      const start = blockStartTime ?? attempts[0]?.timestamp ?? Date.now()
      setReviewElapsed(Math.floor((Date.now() - start) / 1000))
    }
  }, [phase, blockStartTime, attempts, reviewElapsed])

  async function handleFinishRecording(videoUri: string) {
    setShowCamera(false)
    // The recorder's uri is a temp file that saveVideoLocally moves away, so
    // the attempt has to point at the saved copy. The clip carries the
    // constraint's name, and the attempt its row id, for the coach's review.
    const rowId = ID.unique()
    const saved = await saveVideoLocally(videoUri, block.type, { grade: level, projectName: blockTitle, rowId })
    logAttempt({ success: true, video: saved ?? undefined, videoId: saved ? rowId : undefined })
    if (attemptsDone + 1 >= targetAttempts) {
      setPhase("review")
    }
  }

  if (phase === "intro") {
    return (
      <BlockIntro
        title={blockTitle}
        onBack={goToPreviousBlock}
        facts={[minutes]}
        note={block.description}
        words={CONSTRAINT_WORDS}
        startSub={["Constraint warm-up", minutes].filter(Boolean).join(" · ")}
        onStart={() => { blockTimer.start(); setPhase("ready") }}
      >
        {opt ? <LevelLine count={targetAttempts} level={level} /> : null}
      </BlockIntro>
    )
  }

  if (phase === "ready") {
    const steps = noteSteps(block.description)
    const which = `Boulder ${Math.min(displayDone + 1, targetAttempts)} of ${targetAttempts}`
    return (
      <View style={shared_styles.screen}>
        <TopBar title={blockTitle} l2={opt ? `${which} · ${opt.label}` : which} onBack={() => setPhase("intro")} />
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 22, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          <View style={{ paddingHorizontal: 24 }}>
            <BoulderSlots total={targetAttempts} done={displayDone} level={level} />
          </View>
          {steps.length > 0 && <StepDeck steps={steps} words={CONSTRAINT_WORDS} style={{ marginTop: 22 }} />}
        </ScrollView>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
          <Pressable
            onPress={() => setShowCamera(true)}
            accessibilityRole="button"
            accessibilityLabel="Record"
            style={({ pressed }) => ({
              width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderColor: t.outline,
              backgroundColor: pressed ? t.inputFill : t.paper, alignItems: "center", justifyContent: "center",
            })}
          >
            <Ionicons name="camera-outline" size={24} color={t.ink} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <StartBar
              label="Register climb"
              sub={which}
              icon="add"
              onPress={() => {
                logAttempt({ success: true })
                if (attemptsDone + 1 >= targetAttempts) setTimeout(() => setPhase("review"), 200)
              }}
            />
          </View>
        </View>
        {showCamera && (
          <View style={warmup_styles.cameraOverlay}>
            <VideoRecorder onFinish={handleFinishRecording} onClose={() => setShowCamera(false)} />
          </View>
        )}
      </View>
    )
  }

  if (phase === "review") {
    const secs = reviewElapsed ?? 0
    const mm = Math.floor(secs / 60)
    const ss = secs % 60
    const timeStr = mm > 0
      ? (ss === 0 ? `${mm}m` : `${mm}m ${ss}s`)
      : `${ss}s`
    return (
      <View style={shared_styles.screen}>
        <TopBar title="Exercise complete" l2={blockTitle} />
        <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 26 }}>
          <Facts
            items={[
              { value: String(displayDone), label: opt ? `${opt.label} boulders` : "Boulders", dot: opt?.color },
              { value: timeStr, label: "Total time" },
            ]}
          />
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
          <StartBar label={nextLabel} sub={nextSub ?? undefined} icon="arrow-forward" onPress={goToNextBlock} />
        </View>
      </View>
    )
  }

  return null
}
