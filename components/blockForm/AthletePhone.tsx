import { ActiveScreen } from "@/components/ActiveScreen"
import { BlockIntro } from "@/components/BlockIntro"
import { BouldersInSet, WhatGrade } from "@/components/FourByFourBlock"
import { FreeSessionEnd } from "@/components/FreeSessionBlock"
import { PageFrameContext } from "@/components/home/day/pageSize"
import { timerColor } from "@/components/IntervalVisuals"
import { Facts } from "@/components/paper/PaperRows"
import { ProjectHow } from "@/components/ProjectBoulderingBlock"
import { WhyBreathing } from "@/components/RouteExplorationBlock"
import { moveCount, SequenceStart } from "@/components/SequenceBlock"
import { SprayWallViewer } from "@/components/SprayWallViewer"
import type { Block } from "@/components/workoutBlocks"
import { StepList } from "@/components/workout/Steps"
import { WorkoutStage } from "@/components/workout/WorkoutStage"
import { WorkoutHeader } from "@/components/WorkoutHeader"
import { useC } from "@/theme/paper/legacy"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { PHONE_SCREEN } from "@/utils/blockForm"
import {
  constraintScreen, exploreScreen, explorationScreen, fourByFourScreen, freeSessionRunning, freeSessionScreen, intervalsScreen, loggerScreen,
  projectScreen, sprayScreen,
} from "@/utils/blockIntro"
import { LevelLine } from "@/utils/blockRenderer"
import { authoredGrades, suggestNextFourByFour } from "@/utils/progression/fourByFour"
import { explorationStartColour } from "@/utils/routeExploration"
import { variationHolds } from "@/utils/sequenceVariations"
import { isSprayBlock } from "@/utils/sprayBlocks"
import { clockText } from "@/utils/timerDial"
import React, { useEffect, useRef, useState } from "react"
import { View } from "react-native"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"
import { holdsOf, wallOf } from "./SequenceSetting"
import type { BlockFormState } from "./useBlockForm"

// The athlete's phone beside the form on the Mac: the block as they'll see
// it, drawn with the workout's own screens from what's written so far (their
// words come from utils/blockIntro.ts, for the workout and for this phone).
// Nothing on it can be pressed.

const INSETS = { top: 54, bottom: 34, left: 0, right: 0 }
// Where a block starts: under the workout's header (WorkoutHeader: 4 + 40 + 12).
const CONTENT_TOP = INSETS.top + 56
const FRAME = 3
const NOOP = () => {}
// A clock that stands still, a third of the way in.
const still = () => 0

// The drawing behind the name takes a moment: while something is being
// written, the phone follows a few times a second, not at every key.
const EVERY_MS = 140
function useCalm<T>(value: T): T {
  const [shown, setShown] = useState(value)
  const last = useRef(0)
  useEffect(() => {
    const id = setTimeout(() => { last.current = Date.now(); setShown(value) }, Math.max(0, last.current + EVERY_MS - Date.now()))
    return () => clearTimeout(id)
  }, [value])
  return shown
}

export function AthletePhone({ f, scale, place }: {
  f: BlockFormState
  scale: number
  /** Its place in the workout, and how many blocks there are with it. */
  place: number
}) {
  const t = usePaper()
  const block = useCalm(f.finished)
  const width = Math.round(PHONE_SCREEN.width * scale)
  const height = Math.round(PHONE_SCREEN.height * scale)
  const limit = (block.timeLimit ?? 0) * 60
  const running = f.phoneMoment === "during" && limit > 0
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityRole="image"
      accessibilityLabel={`This block on ${f.who.poss} phone`}
      style={{
        width: width + FRAME * 2, height: height + FRAME * 2, borderWidth: FRAME, borderColor: t.ink, borderRadius: Math.round(44 * scale) + FRAME,
        overflow: "hidden", backgroundColor: t.paper,
      }}
    >
      <View style={{ position: "absolute", left: 0, top: 0, ...PHONE_SCREEN, transform: [{ scale }], transformOrigin: "top left" }}>
        <SafeAreaInsetsContext.Provider value={INSETS}>
          <PageFrameContext.Provider value={PHONE_SCREEN}>
            <WorkoutStage preview contentTop={CONTENT_TOP}>
              <WorkoutHeader
                topInset={INSETS.top}
                clock={running ? { total: limit, startedAt: -Math.round(limit / 3) * 1000, paused: false, now: still, toggle: NOOP } : null}
                blocks={place}
                current={place - 1}
                onBack={NOOP}
                onMenu={NOOP}
                onMinimize={NOOP}
                onClose={NOOP}
              />
              <View key={f.phoneMoment} style={{ flex: 1, paddingBottom: INSETS.bottom }}>
                <Screen f={f} block={block} />
              </View>
            </WorkoutStage>
          </PageFrameContext.Provider>
        </SafeAreaInsetsContext.Provider>
        {/* The phone's own: the camera and the bar at the bottom. */}
        <View style={{ position: "absolute", left: 134, top: 11, width: 125, height: 36, borderRadius: 18, backgroundColor: "#000000" }} />
        <View style={{ position: "absolute", left: 129, bottom: 8, width: 135, height: 5, borderRadius: 3, backgroundColor: t.ink }} />
      </View>
    </View>
  )
}

function Screen({ f, block: b }: { f: BlockFormState; block: Block }) {
  const C = useC()
  const start = { step: f.step, onStart: NOOP }
  if (isSprayBlock(b)) {
    const { steps, ...screen } = sprayScreen(b)
    return <BlockIntro {...screen} {...start}><StepList steps={steps} style={{ paddingHorizontal: 0 }} /></BlockIntro>
  }
  switch (b.type) {
    case "free_session": {
      if (f.phoneMoment === "during") {
        const { title, meta, notes, dial, next } = freeSessionRunning(b)
        return (
          <ActiveScreen
            title={title}
            meta={meta}
            notes={notes}
            film={b.recordVideo ? { saved: 0, onPress: NOOP } : undefined}
            ring={dial ? { fill: 67, color: timerColor(C, "work"), title: dial, seconds: 280, text: clockText(280), glow: true, onTogglePause: NOOP } : undefined}
            action={{ label: "Done", next, onPress: NOOP }}
          >
            {b.routeId ? <SprayWallViewer {...wallOf(b)} holds={holdsOf(b)} interactive={false} previewWidth={800} style={{ flex: 1 }} /> : null}
          </ActiveScreen>
        )
      }
      if (f.phoneMoment === "end") {
        // A new block goes last in the workout.
        return <FreeSessionEnd block={b} seconds={(b.timeLimit || 20) * 60} label={f.mode === "new" ? "Finish workout" : "Continue"} onDone={NOOP} />
      }
      return <BlockIntro {...freeSessionScreen(b)} {...start} />
    }
    case "project_bouldering":
      return <BlockIntro {...projectScreen(b)} {...start}><ProjectHow grade={b.grade ?? ""} /></BlockIntro>
    case "constraint_warmup":
      return (
        <BlockIntro {...constraintScreen(b)} {...start}>
          {b.level ? <LevelLine count={b.targetAttempts ?? 1} level={b.level} /> : null}
        </BlockIntro>
      )
    case "exploration_session":
      return <BlockIntro {...loggerScreen(b)} {...start} />
    case "sequence": {
      const starts = b.startingVariation ?? "original"
      const holds = f.route?.id === b.routeId ? variationHolds(f.route.versions, starts) : holdsOf(b)
      return <SequenceStart block={b} name={b.routeName ?? ""} level={f.route?.level ?? null} starts={starts} moves={moveCount(holds)} {...start} />
    }
    case "four_by_four": {
      // As the block does it: the coach's colours, or one below the flash level.
      const authored = authoredGrades(b)
      const suggestion = suggestNextFourByFour([], { bouldersPerSet: b.bouldersPerSet, flashLevel: f.flash, authored })
      const grades = authored ?? suggestion?.grades ?? (f.flash === undefined ? Array.from({ length: b.bouldersPerSet }, () => "[Colour]") : null)
      return (
        <BlockIntro {...fourByFourScreen(b)} {...start}>
          {grades
            ? <BouldersInSet grades={grades} suggestion={suggestion} onChange={NOOP} onOwn={NOOP} />
            : <WhatGrade value={null} onPick={NOOP} onEach={NOOP} />}
        </BlockIntro>
      )
    }
    case "intervals": {
      const { shape, ...screen } = intervalsScreen(b)
      return <BlockIntro {...screen} {...start}><Facts style={{ borderTopWidth: 0, paddingTop: 0 }} items={shape} /></BlockIntro>
    }
    case "route_exploration": {
      const colour = f.flash === undefined ? "[flash colour]" : explorationStartColour(f.flash)
      return f.phoneMoment === "explore"
        ? <BlockIntro part {...exploreScreen(b, colour)} {...start} />
        : <BlockIntro {...explorationScreen(b, colour)} onStart={NOOP}><WhyBreathing onPress={NOOP} /></BlockIntro>
    }
    default:
      return null
  }
}
