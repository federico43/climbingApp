import { Mono, PosterHeadline } from "@/components/paper"
import { ActiveColumn, HoldButtons, HoldColumns, HoldStrip, ScaleHoldColumns, ScaleMaxPull, type HoldResult, type StripBar } from "@/components/sc/HoldColumns"
import { LoadSheet, ScSetScreen, WeightStepper, type SetNote } from "@/components/sc/ScSet"
import { EdgeChoose, EdgeConfirm, NextCard, NextRest, ScaleSetup, WarmupSummary, type EdgeHow } from "@/components/sc/EdgeScreens"
import { ScRestDeck, WheelCard, type DeckCard } from "@/components/sc/ScRestDeck"
import { useTimedRest } from "@/components/sc/TimedRest"
import { ScIntro, type IntroRow } from "@/components/sc/ScIntro"
import { Kicker, Link, OutlineButton, ScFooter, ScTitle } from "@/components/sc/ui"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { cue, preloadCues } from "@/services/scCues"
import { paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { shared_stylesSheet } from "@/utils/BlockStyles"
import { amountLabel, ExerciseUnit, isTimedExercise } from "@/utils/exerciseUnit"
import { useBlockMenuItems, useBlockTimer, useHeaderBack, useHeaderLeft, useReportBlockProgress, type HeaderLeft } from "@/utils/blockTimer"
import { scBlockFraction } from "@/utils/scFlow"
import { deckValue, keepCardNumbers, middleOf, wheelTop, withDeckEdit } from "@/utils/scDeck"
import { loadWeightUnit, saveWeightUnit, WeightUnit } from "@/utils/weightUnit"
import { getSessions, getUsers, setBandCombos, setEdgeLiftMax, setHangMax, setPullupTest, type ExerciseRow as LibraryExercise, type SessionRow } from "@/services/BoulderGraphService"
import { currentMax, EDGE_WARMUP, isEdgeLift, needsWarmup, warmupRamp, type WarmupSet } from "@/utils/edgeWarmup"
import { fmtKg, forceLabel, type ScaleHoldResult } from "@/components/scale/ScaleViews"
import { scaleSupported, setScaleEnabled, useScaleEnabled, useScaleSession } from "@/services/scale"
import { bestTry, roundForce, type MaxTry } from "@/utils/scale/hold"
import { loadCachedEdgeMax, saveCachedEdgeMax } from "@/utils/edgeMaxCache"
import {
  bestHeld, biggerEdge, HANG_TEST_JUMP, hangEdgeOf, hangLoadLabel, hangMaxFor, hangTriesSummary, hangWarmupRamp, isMaxHang, MAX_HANGS,
  needsHangWarmup, nextHangTry, parseHangLog, SCAPULA_CUE, withHangMax, type HangMaxEntry, type HangTestNext, type HangTry,
} from "@/utils/maxHangs"
import { loadCachedHangLog, saveCachedHangLog } from "@/utils/hangMaxCache"
import { localDateStr } from "@/utils/planRotation"
import {
  BAND_HEX, BAND_LADDER, bandRoundChange, comboId, comboLabel, DEFAULT_START_INDEX, isBandAssisted, ladderIndexOf, nextTestStep,
  parseSavedBands, planBandNext, withSavedBand, type BandCombo, type SavedBands, type TestAttempt, type TestDoneReason,
} from "@/utils/bands"
import { loadCachedBands, loadCachedPullupTest, saveCachedBands, saveCachedPullupTest } from "@/utils/bandCache"
import {
  bandStartFor, easierThanBands, isPullupLadder, NEGATIVES_ASKED_UP_TO, planFromTest, retestDue, testIsNewer, stepForVariation, variationFor, VARIATION_LABEL,
  parsePullupTest, type PullupTestResult, type SavedPullupTest,
} from "@/utils/pullupAssessment"
import {
  Direction, Effort, EFFORT_LABEL, effortToRpe, EFFORTS, Focus, FOCUSES, FOCUS_LABEL, convertWeight, DEFAULT_LOAD_STEP, LevelStep, LoadMode, planRoundDrop, planRoundRaise, targetFor, type RoundDrop,
} from "@/utils/scProgression"
import { readRound, setsAtFinalLoad } from "@/utils/scHistory"
import { basisLine, planNextForFocus, type FocusEntry, type NextPlan } from "@/utils/scNext"
import { planFromHistory, type ExerciseSetting } from "@/utils/scPrefill"
import { isRepsOnly } from "@/utils/scRepsOnly"
import { chainIds, chainIndexOf, findLibraryRow, isWeightedStep, usableAt, type ResolvedChain } from "@/utils/levelChain"
import { getExerciseLibrary } from "@/utils/exerciseLibraryCache"
import { MOVEMENT_TYPE_LABEL, MOVEMENT_TYPES, type MovementType } from "@/utils/movementTypes"
import { planPickFor, swapCandidates, swappedExercise, type PatternPicks, type SwapReason, type SwapScope } from "@/utils/scSwap"
import { useWorkoutLink } from "@/contexts/WorkoutContext"
import { useRestNotification } from "@/hooks/useRestNotification"
import { usePauseClock } from "@/hooks/usePauseClock"
import { useAuth } from "@/components/auth-context"
import { planForWorkout, swapExerciseInPlan } from "@/services/planSwap"
import React, { useEffect, useRef, useState } from "react"
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native"
import { Image } from "expo-image"
import { Ionicons } from "@expo/vector-icons"
import { useNextBlockLabel, useNextBlockSub } from "@/utils/blockNav"
import { ScReviewSlides } from "@/components/ScReviewSlides"
import { reviewExercise, reviewLog, type ExerciseReview, type ReviewAnswers } from "@/utils/scReview"

// ─── Types ────────────────────────────────────────────────────────────────────

export interface RepExercise {
  type: "reps"
  name: string
  exerciseId?: string  // back-reference to the library row this was added from
  reps: string
  unit?: ExerciseUnit
  photoUri?: string
  notes?: string
  focus?: Focus
  loadMode?: LoadMode
  levels?: LevelStep[]
  loadStep?: number     // weight mode: smallest jump; the live library's value wins
  settingHarder?: string // adjustable-setting hints; the live library's win
  settingEasier?: string
  movementType?: string // "mobility" = no weight/RPE/progression, just done
  maxTest?: boolean     // Edge Lifts / Max Hangs max test (utils/edgeWarmup.ts, utils/maxHangs.ts)
  edge?: string         // Max Hangs: the grip, as an edge size (utils/maxHangs.ts)
}

export interface BothSidesExercise {
  type: "both_sides"
  name: string
  exerciseId?: string  // back-reference to the library row this was added from
  reps: string
  unit?: ExerciseUnit
  photoUri?: string
  notes?: string
  focus?: Focus
  loadMode?: LoadMode
  levels?: LevelStep[]
  loadStep?: number     // weight mode: smallest jump; the live library's value wins
  settingHarder?: string // adjustable-setting hints; the live library's win
  settingEasier?: string
  movementType?: string // "mobility" = no weight/RPE/progression, just done
  maxTest?: boolean     // Edge Lifts / Max Hangs max test (utils/edgeWarmup.ts, utils/maxHangs.ts)
  edge?: string         // Max Hangs: the grip, as an edge size (utils/maxHangs.ts)
}

export interface SevenThreesExercise {
  type: "7/3s"
  name: string
  exerciseId?: string  // back-reference to the library row this was added from
  edge: string
  series: number
  photoUri?: string
  notes?: string
}

export type Exercise = RepExercise | BothSidesExercise | SevenThreesExercise

export interface StrengthConditioningBlockData {
  type: "strength_conditioning"
  description?: string
  rounds: number
  restBetweenRounds: number
  exercises: Exercise[]
}

interface ExerciseLog {
  exerciseIndex: number
  exerciseName: string
  round: number
  // reps
  repsCompleted?: string
  weight?: string
  weightUnit?: WeightUnit
  // When the exercise's loadMode is "level", the level actually performed —
  // its identity (id + exerciseName above) is what gets logged and matched
  // against next time, not the container exercise's.
  levelId?: string
  // Band-assisted: the band combo used (utils/bands.ts comboId, "" = none).
  band?: string
  rpe?: string
  effort?: Effort   // what the athlete tapped; rpe is its mapping
  notes?: string
  // both sides
  repsLeft?: string
  repsRight?: string
  weightLeft?: string
  weightRight?: string
  rpeLeft?: string
  rpeRight?: string
  // 7/3s, and Max Hangs' grip
  edge?: string
  seriesDone?: number
  // Set when this round ran at an automatic easier load (planRoundDrop) and
  // the athlete kept it: what the load was before the drop.
  adjustedFrom?: { weight?: string; levelId?: string; band?: string }
  // Done as another library exercise the athlete swapped in (its id), and why.
  swappedTo?: string
  swapReason?: SwapReason
  swapScope?: SwapScope
  // How the exercise done was measured (a swap can change it).
  unit?: ExerciseUnit
  // Exercises with an adjustable setting: the athlete's "I'm on the
  // hardest setting" switch for this round.
  atHardestSetting?: boolean
}

type Phase = "intro" | "circuit" | "rest" | "review"

interface Props {
  block: StrengthConditioningBlockData
  goToNextBlock: () => void
  goToPreviousBlock?: () => void
  logAttempt: (attempt: any) => void
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function StrengthConditioningBlock({ block, goToNextBlock, goToPreviousBlock, logAttempt }: Props) {
  const shared_styles = useSheet(shared_stylesSheet)
  const styles = useSheet(sheet)
  const nextLabel = useNextBlockLabel("Continue")
  const nextSub = useNextBlockSub()
  const blockTimer = useBlockTimer()
  // The plan workout this block belongs to, if any: a "Change exercise" can
  // then also be made for the rest of the plan (utils/scSwap).
  const link = useWorkoutLink()
  const { User } = useAuth()
  const [planPatterns, setPlanPatterns] = useState<PatternPicks[] | null>(null)
  useEffect(() => {
    if (!link?.planId || !User?.$id) return
    let cancelled = false
    planForWorkout(User.$id, link.planId).then((plan) => { if (!cancelled && plan) setPlanPatterns(plan.scPatterns) })
    return () => { cancelled = true }
  }, [link?.planId, User?.$id])
  // The plan pick behind a block exercise — a ladder step stands for the
  // pick on its ladder (the plan prescribes the athlete's step).
  const planPickAt = (idx: number) => planPatterns
    ? planPickFor(planPatterns, block.exercises[idx]?.exerciseId, chains[idx] ? chainIds(chains[idx]) : [])
    : undefined
  const canSwapInPlan = (idx: number) => !!planPickAt(idx)
  const [phase, setPhase] = useState<Phase>("intro")
  const [currentRound, setCurrentRound] = useState(0)
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0)
  const [logs, setLogs] = useState<ExerciseLog[]>([])
  // The workout's bar moves set by set (docs/sc-block-ux.md, Phase 8).
  useReportBlockProgress(phase === "intro" ? 0 : phase === "review" ? 1 : scBlockFraction(logs.length, block.rounds, block.exercises.length))
  useEffect(() => { preloadCues() }, [])
  // The rest's end reads the latest logs (the round's numbers are fixed on
  // its cards while the timer runs).
  const logsRef = useRef(logs)
  useEffect(() => { logsRef.current = logs })
  // Remembered per device (utils/weightUnit) and switched from the weight
  // stepper itself, so blocks without weights never ask for it.
  const [weightUnit, setWeightUnitState] = useState<WeightUnit>("kg")
  // Switching converts the remembered weights too, so 20 kg becomes 44 lb
  // rather than "20 lb".
  function setWeightUnit(u: WeightUnit) {
    if (u === weightUnit) return
    const from = weightUnit
    setLastWeights((prev) => Object.fromEntries(Object.entries(prev).map(([k, w]) => [k, String(convertWeight(parseFloat(w) || 0, from, u))])))
    setOriginals((prev) => Object.fromEntries(Object.entries(prev).map(([k, p]) => [k, p.weight ? { ...p, weight: String(convertWeight(parseFloat(p.weight) || 0, from, u)) } : p])))
    setWeightUnitState(u)
    saveWeightUnit(u)
  }
  // Last weight / level used per exercise, so later rounds prefill them
  // (set once, adjust only when they change). Seeded from the athlete's own
  // history on mount (see the effect below), then kept up to date round to
  // round within this session by handleExerciseDone.
  const [lastWeights, setLastWeights] = useState<Record<number, string>>({})
  const [lastLevels, setLastLevels] = useState<Record<number, LevelStep>>({})
  // Each level exercise's full chain, resolved from the live library on
  // mount (see resolveExerciseChain). Absent = weight mode.
  const [chains, setChains] = useState<Record<number, ResolvedChain>>({})
  // Each weight-mode exercise's smallest weight jump (library first).
  const [loadSteps, setLoadSteps] = useState<Record<number, number | undefined>>({})
  // Adjustable-setting hints per exercise (library first, block copy offline)
  // and the "hardest setting" switch to start each round on.
  const [settings, setSettings] = useState<Record<number, ExerciseSetting>>({})
  const [lastHardest, setLastHardest] = useState<Record<number, boolean>>({})
  // Each exercise's recent sessions (any focus, newest first) — the
  // end-of-block card judges today on top of them (deload / stall rules,
  // explosiveness following max force).
  const [pastSessions, setPastSessions] = useState<Record<number, FocusEntry[]>>({})
  // History + library loaded (or given up on) — Start waits for it so round
  // 1 doesn't mount before its prefill exists.
  const [prefillReady, setPrefillReady] = useState(false)
  // Why the seeded weight/level is what it is, e.g. "▲ 20 → 21 kg — 6 reps
  // on every set" (see planNextForFocus). Unset when there's nothing to judge.
  const [suggestionNotes, setSuggestionNotes] = useState<Record<number, string>>({})
  // What each note is based on ("Last time · Sep 30 · 10, 9, 8 reps").
  const [suggestionDetails, setSuggestionDetails] = useState<Record<number, string>>({})
  // Joints and balance (reps only, utils/scRepsOnly.ts): today's target from
  // last time — one more than every set reached, up to 15 — in place of the
  // reps the workout was built with.
  const [repsTargets, setRepsTargets] = useState<Record<number, string>>({})
  // An exercise's last round came in under the floor: its next round is one
  // step easier (already applied to lastWeights / lastLevels), with this
  // banner + Undo. Cleared once that round is logged.
  const [roundDrops, setRoundDrops] = useState<Record<number, RoundDrop>>({})
  // The live exercise library (null offline) — the swap picker reads it.
  // Swaps: block exercise index → the library exercise the athlete picked
  // instead (an easier one after a missed floor, or any one by choice), used
  // for the rest of the block. This session only; the block isn't changed.
  const [library, setLibrary] = useState<LibraryExercise[] | null>(null)
  const [swaps, setSwaps] = useState<Record<number, ActiveSwap>>({})
  // While swapped: the block exercise's own prefill / in-session state, put
  // back on Undo (and used by the review to judge its own rounds).
  const [originals, setOriginals] = useState<Record<number, Prefill>>({})
  // Sessions read on mount — a swapped-in exercise is prefilled from them.
  const sessionsRef = useRef<SessionRow[] | null>(null)
  // Which exercise the picker is for, and why; kept after closing so the
  // sheet's content doesn't change while it slides away.
  const [pickerFor, setPickerFor] = useState<{ idx: number; reason: SwapReason } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  // The athlete's Edge Lifts max (kg; null = none yet, undefined = couldn't
  // read it, e.g. offline), read on mount — max force Edge Lifts start on
  // it, after a warm-up built from it (utils/edgeWarmup.ts).
  const [edgeMax, setEdgeMax] = useState<number | null | undefined>(undefined)
  // Edge Lifts on the portable scale (services/scale.ts): the athlete's
  // choice is on the device; while it's on, the scale is looked for for the
  // whole block, so it's found by the time Edge Lifts come up.
  const scaleOffered = scaleSupported()
  const scaleOn = useScaleEnabled()
  const hasEdgeLift = block.exercises.some((ex) => ex.type !== "7/3s" && isEdgeLift(ex))
  useScaleSession(scaleOffered && scaleOn && hasEdgeLift && phase !== "review")
  // Band-assisted exercises (utils/bands.ts): the athlete's band per focus
  // (users.bandCombos, device copy offline), each exercise's planned band
  // for round 1 (ladder index, -1 = no band yet → guided test), and the
  // band used in its last round this session.
  const savedBandsRef = useRef<SavedBands>({})
  const [bandStarts, setBandStarts] = useState<Record<number, number>>({})
  // Pull-up assessment (utils/pullupAssessment.ts): the athlete's result
  // (null = never tested), and the pull-up ladders that ask for it in
  // round 1 — only for athletes with no pull-up data at all.
  const pullupTestRef = useRef<SavedPullupTest | null>(null)
  const [needsPullupTest, setNeedsPullupTest] = useState<Record<number, boolean>>({})
  const [lastBands, setLastBands] = useState<Record<number, number>>({})
  // The athlete's Max Hangs maxes, one per edge (undefined = couldn't read
  // them) — max force hangs start on the max for their edge
  // (utils/maxHangs.ts).
  const [hangLog, setHangLog] = useState<HangMaxEntry[] | undefined>(undefined)
  // Max Hangs: the max for the exercise's edge (kg added; null = none yet,
  // undefined = not a max force hang, or the maxes couldn't be read).
  function hangMaxOf(ex: Exercise, log: HangMaxEntry[] | undefined = hangLog): number | null | undefined {
    if (ex.type === "7/3s" || !needsHangWarmup(ex) || !log) return undefined
    return hangMaxFor(log, hangEdgeOf(ex))
  }

  // The setting hints for the exercise as it's being done (a swap's prefill
  // brings its own).
  function settingFor(idx: number): ExerciseSetting | undefined {
    return settings[idx]
  }

  // The exercise as it's actually being done: a swap takes the picked
  // exercise's identity, photo, notes and ladder, and keeps the block's
  // target where it fits (see swappedExercise).
  function effectiveExercise(idx: number): Exercise {
    const ex = block.exercises[idx]
    const swap = swaps[idx]
    if (ex.type === "7/3s") return ex
    const done = swap ? swappedExercise(ex, swap.row) as RepExercise | BothSidesExercise : ex
    const reps = repsTargets[idx]
    return reps && isRepsOnly(done) && done.unit !== "seconds" ? { ...done, reps } : done
  }

  // One exercise's prefill / in-session state, read from (or written to) the
  // per-index maps below — so a swap can stash the original's and Undo can
  // put it back.
  function prefillAt(idx: number): Prefill {
    return {
      chain: chains[idx], loadStep: loadSteps[idx], setting: settings[idx], weight: lastWeights[idx], level: lastLevels[idx],
      note: suggestionNotes[idx], detail: suggestionDetails[idx], hardest: lastHardest[idx], past: pastSessions[idx],
      reps: repsTargets[idx],
    }
  }
  function applyPrefill(idx: number, p: Prefill | null) {
    const put = <V,>(set: React.Dispatch<React.SetStateAction<Record<number, V>>>, v: V | undefined) =>
      set((prev) => { const n = { ...prev }; if (v === undefined) delete n[idx]; else n[idx] = v; return n })
    put(setChains, p?.chain)
    put<number | undefined>(setLoadSteps, p?.loadStep)
    put(setSettings, p?.setting)
    put(setLastWeights, p?.weight)
    put(setLastLevels, p?.level)
    put(setSuggestionNotes, p?.note)
    put(setSuggestionDetails, p?.detail)
    put(setLastHardest, p?.hardest)
    put(setPastSessions, p?.past)
    put(setRepsTargets, p?.reps)
  }

  function swapExercise(idx: number, row: LibraryExercise, reason: SwapReason, scope: SwapScope = "session") {
    // Stash the block exercise's own state the first time only — swapping
    // again from a swap still undoes back to the original.
    if (!swaps[idx]) setOriginals((prev) => ({ ...prev, [idx]: prefillAt(idx) }))
    const pickId = swaps[idx]?.pick?.id ?? planPickAt(idx)
    const pick = pickId ? { id: pickId, name: chains[idx]?.chain.find((l) => l.exerciseId === pickId)?.name ?? block.exercises[idx].name } : undefined
    setSwaps((prev) => ({ ...prev, [idx]: { row, reason, scope, ...(scope === "plan" && pick ? { pick } : {}) } }))
    if (scope === "plan" && pick) changePlan(idx, swaps[idx]?.scope === "plan" ? swaps[idx].row.$id : pick.id, row.$id, row.name, false, pick.name)
    // The picked exercise starts from its own history (nothing carried over
    // from a different exercise); a pending easier-round banner was for the
    // old one.
    applyPrefill(idx, prefillFor(swappedExercise(block.exercises[idx], row) as Exercise, sessionsRef.current, library, weightUnit))
    setRoundDrops((prev) => { const n = { ...prev }; delete n[idx]; return n })
  }

  // Replace the plan's pick (and later built workouts) on the server. On
  // failure the swap stays for today only and the athlete is told.
  function changePlan(idx: number, fromId: string, toId: string, toName: string, undoing = false, pickName?: string) {
    if (!link?.planId) return
    const fromName = undoing ? swaps[idx]?.row.name ?? "" : swaps[idx]?.scope === "plan" ? swaps[idx].row.name : pickName ?? block.exercises[idx].name
    swapExerciseInPlan({ planId: link.planId, fromExerciseId: fromId, fromExerciseName: fromName, toExerciseId: toId, afterPlanIndex: link.planIndex })
      .then(() => {
        setPlanPatterns((prev) => prev?.map((p) => ({ ...p, exerciseIds: p.exerciseIds.map((id) => (id === fromId ? toId : id)) })) ?? prev)
      })
      .catch((e: any) => {
        if (!undoing) setSwaps((prev) => (prev[idx]?.row.$id === toId ? { ...prev, [idx]: { ...prev[idx], scope: "session" } } : prev))
        Alert.alert(
          undoing ? "Plan not changed back" : "Plan not changed",
          `${e?.message ?? "Couldn't reach the server."} ${undoing ? `Your plan still uses ${fromName}.` : `${toName} is used for today only.`}`,
        )
      })
  }

  function undoSwap(idx: number) {
    // A plan swap is undone in the plan too.
    const swap = swaps[idx]
    const original = swap?.pick ?? (block.exercises[idx]?.exerciseId ? { id: block.exercises[idx].exerciseId!, name: block.exercises[idx].name } : undefined)
    if (swap?.scope === "plan" && original) changePlan(idx, swap.row.$id, original.id, original.name, true)
    applyPrefill(idx, originals[idx] ?? null)
    setOriginals((prev) => { const n = { ...prev }; delete n[idx]; return n })
    setSwaps((prev) => { const n = { ...prev }; delete n[idx]; return n })
    setRoundDrops((prev) => { const n = { ...prev }; delete n[idx]; return n })
  }
  const [, setRestTimeRemaining] = useState<number | null>(null)
  // The rest's length, −15 / +15 s included (the dial's fill).
  const [restTotal, setRestTotal] = useState(block.restBetweenRounds)
  const restTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const restEndTimeRef = useRef<number | null>(null)
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null)
  // Pausable like every timer: the rest reads `restClock.now()`.
  const restClock = usePauseClock()
  useRestNotification(restClock.real(restEndsAt))

  useEffect(() => {
    return () => {
      if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
    }
  }, [])

  // Seed round-1 prefills from the athlete's most recent prior session, run
  // through the focus-vs-RPE-band suggestion so the first round of a new
  // session already reflects last time's result rather than starting blank.
  // Level chains come from the live library, so a chain edited after this
  // block was saved (or one the block's copy never knew about) still applies.
  useEffect(() => {
    let cancelled = false
    Promise.all([
      withTimeout(getSessions(), PREFILL_TIMEOUT_MS).catch(() => null),
      withTimeout(getExerciseLibrary(), PREFILL_TIMEOUT_MS).catch(() => null),
      loadWeightUnit(),
      User?.$id ? readEdgeMax(User.$id) : Promise.resolve(undefined),
      User?.$id ? readPullupProfile(User.$id) : Promise.resolve({ bands: {} as SavedBands, test: null }),
      User?.$id ? readHangLog(User.$id) : Promise.resolve(undefined),
    ])
      .then(([sessions, library, unit, max, { bands: savedBands, test: pullupTest }, hangs]) => {
        if (cancelled) return
        setWeightUnitState(unit)
        setEdgeMax(max)
        setHangLog(hangs)
        savedBandsRef.current = savedBands
        pullupTestRef.current = pullupTest
        const bandIdx: Record<number, number> = {}
        const needsTest: Record<number, boolean> = {}
        const resolved: Record<number, ResolvedChain> = {}
        const weights: Record<number, string> = {}
        const levels: Record<number, LevelStep> = {}
        const notes: Record<number, string> = {}

        const steps: Record<number, number | undefined> = {}
        const sets: Record<number, ExerciseSetting> = {}
        const details: Record<number, string> = {}
        const hardest: Record<number, boolean> = {}
        const past: Record<number, FocusEntry[]> = {}
        const repsTo: Record<number, string> = {}

        sessionsRef.current = sessions
        block.exercises.forEach((ex, idx) => {
          const p = prefillFor(ex, sessions, library, unit)
          if (!p) return
          if (p.chain) resolved[idx] = p.chain
          steps[idx] = p.loadStep
          if (p.setting) sets[idx] = p.setting
          if (p.past) past[idx] = p.past
          if (p.hardest != null) hardest[idx] = p.hardest
          if (p.level) levels[idx] = p.level
          if (p.weight != null) weights[idx] = p.weight
          if (p.note) notes[idx] = p.note
          if (p.detail) details[idx] = p.detail
          if (p.reps) repsTo[idx] = p.reps
          // Band-assisted: bands move before the level (planBandNext).
          if (ex.type !== "7/3s" && ex.focus) {
            const basis = p.basis
            const lastWasBand = !!basis && basis.focus === ex.focus && isBandAssisted(basis.exerciseName)
            const plan = planBandNext(ladderIndexOf(savedBands[ex.focus]), p.direction, lastWasBand)
            bandIdx[idx] = plan.bandIdx
            const lastStep = lastWasBand && p.chain ? p.chain.chain.find((l) => l.exerciseId === basis!.summary.exerciseId) : undefined
            if (plan.keepLevel && lastStep) levels[idx] = lastStep
            if (plan.note) notes[idx] = plan.note
            else if (plan.keepLevel && lastStep && lastStep.exerciseId !== p.level?.exerciseId) delete notes[idx]
          }
          // Pull-up ladder: no pull-up data at all → the assessment in
          // round 1. With a result and no history at today's focus → the
          // variation it assigns (history, when there is some, wins).
          if (ex.type !== "7/3s" && ex.focus && p.chain && isPullupLadder(p.chain.chain)) {
            const today = localDateStr(new Date())
            if (!p.past?.length && !pullupTest && Object.keys(savedBands).length === 0) needsTest[idx] = true
            else if (retestDue(pullupTest, today, savedBands)) needsTest[idx] = true
            if (pullupTest && testIsNewer(pullupTest, p.basis?.focus === ex.focus ? p.basis.date : undefined)) {
              const at = stepForVariation(p.chain.chain, variationFor(ex.focus, pullupTest))
              if (at >= 0) {
                levels[idx] = p.chain.chain[at]
                notes[idx] = `From your pull-up test: ${p.chain.chain[at].name}`
                delete details[idx]
              }
            }
          }
          // Edge Lifts with a max: the rounds are at the max, not last
          // time's weight.
          if (max != null && ex.type !== "7/3s" && needsWarmup(ex)) {
            weights[idx] = String(convertWeight(max, "kg", unit))
            delete notes[idx]
            delete details[idx]
          }
          // Max Hangs with a max for their edge: the same (kg added).
          const hangMax = hangMaxOf(ex, hangs)
          if (hangMax != null) {
            weights[idx] = String(convertWeight(hangMax, "kg", unit))
            delete notes[idx]
            delete details[idx]
          }
        })

        setChains(resolved)
        setBandStarts(bandIdx)
        setNeedsPullupTest(needsTest)
        setLibrary(library)
        setLoadSteps(steps)
        setSettings(sets)
        setSuggestionDetails(details)
        setLastHardest((prev) => ({ ...hardest, ...prev }))
        setPastSessions(past)
        setRepsTargets(repsTo)
        setLastWeights((prev) => ({ ...weights, ...prev }))
        setLastLevels((prev) => ({ ...levels, ...prev }))
        setSuggestionNotes((prev) => ({ ...notes, ...prev }))
      })
      .finally(() => { if (!cancelled) setPrefillReady(true) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function startRestTimer(duration: number, onDone: () => void) {
    if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
    restClock.reset()
    const end = Date.now() + duration * 1000
    restEndTimeRef.current = end
    setRestTimeRemaining(duration)
    setRestTotal(duration)
    setRestEndsAt(duration > 0 ? end : null)

    // The last 3 s tick; the end beeps through useRestNotification.
    let ticked = -1
    restTimerRef.current = setInterval(() => {
      const remaining = Math.ceil((restEndTimeRef.current! - restClock.now()) / 1000)
      if (remaining >= 1 && remaining <= 3 && remaining !== ticked) {
        ticked = remaining
        cue.tick()
      }
      if (remaining <= 0) {
        clearInterval(restTimerRef.current!)
        restTimerRef.current = null
        setRestTimeRemaining(0)
        setRestEndsAt(null)
        onDone()
      } else {
        setRestTimeRemaining(remaining)
      }
    }, 200)
  }

  // The band the athlete used (or found in the test) becomes their band at
  // this focus: on the device first, then their users row (best effort — a
  // missing column or no signal keeps the device copy).
  function saveBand(focus: Focus, idx: number) {
    if (!User?.$id || savedBandsRef.current[focus] === comboId(BAND_LADDER[idx])) return
    const next = withSavedBand(savedBandsRef.current, focus, idx)
    savedBandsRef.current = next
    saveCachedBands(User.$id, next)
    setBandCombos(User.$id, next).catch(() => {})
  }

  // The assessment's result: kept on the device and on the users row (best
  // effort), and no other exercise in the block asks for it again.
  function savePullupTest(r: PullupTestResult) {
    const saved: SavedPullupTest = { ...r, date: localDateStr(new Date()) }
    pullupTestRef.current = saved
    setNeedsPullupTest({})
    if (!User?.$id) return
    saveCachedPullupTest(User.$id, saved)
    setPullupTest(User.$id, saved).catch(() => {})
  }

  // What goes to the session's attempts for a set (a later one for the same
  // slot and round replaces it, utils/scRedo.ts).
  function attemptFor(idx: number, log: ExerciseLog) {
    const ex = effectiveExercise(idx)
    return {
      success: true,
      scData: {
        // A level round is logged under the LEVEL's identity, not the
        // container's — reps/sets belong to whichever exercise was actually
        // performed, and next time's history lookup needs to find it there.
        exerciseId: log.levelId ?? ex?.exerciseId,
        exerciseName: log.exerciseName,
        band: log.band,
        // The focus it was programmed for, so next time's prefill only
        // compares against rounds done at the same focus.
        focus: ex.type !== "7/3s" ? ex.focus : undefined,
        round: log.round + 1,
        // The exercise's place in the block: a redone round replaces the
        // earlier log of the same slot and round (utils/scRedo.ts).
        slot: idx,
        repsCompleted: log.repsCompleted,
        weight: log.weight,
        weightUnit: log.weightUnit ?? "kg",
        rpe: log.rpe,
        effort: log.effort,
        repsLeft: log.repsLeft,
        repsRight: log.repsRight,
        weightLeft: log.weightLeft,
        weightRight: log.weightRight,
        rpeLeft: log.rpeLeft,
        rpeRight: log.rpeRight,
        edge: log.edge,
        seriesDone: log.seriesDone,
        notes: log.notes,
        adjustedFrom: log.adjustedFrom,
        atHardestSetting: log.atHardestSetting,
        // A swapped round belongs to the picked exercise's history; this
        // points back at what the block prescribed, and why it was swapped
        // (for the coach — see utils/scSwap).
        swappedFrom: log.swappedTo ? { exerciseId: block.exercises[idx]?.exerciseId, exerciseName: block.exercises[idx]?.name } : undefined,
        swapReason: log.swapReason,
        // "plan" = the athlete also replaced it for the rest of the plan.
        swapScope: log.swappedTo ? log.swapScope : undefined,
      },
    }
  }

  // Done on the set screen: the set is kept with the target's middle (or
  // what the hold measured) and goes to the session right away, so nothing
  // is lost if the app closes; the rest's cards fix the numbers and log it
  // again (commitRound).
  function recordSet(log: Omit<ExerciseLog, "round">) {
    const idx = currentExerciseIndex
    const round = currentRound
    const swap = swaps[idx]
    const ex = effectiveExercise(idx)
    const timed = ex.type !== "7/3s" && isTimedExercise(ex)
    let full: ExerciseLog = {
      ...log, exerciseIndex: idx, round, swappedTo: swap?.row.$id, swapReason: swap?.reason, swapScope: swap?.scope,
      unit: ex.type === "7/3s" ? undefined : timed ? "seconds" : ex.unit,
    }
    // A set done again (Back): the numbers set on its card stay (a new
    // hold measures again).
    if (!timed && ex.type !== "7/3s") full = keepCardNumbers(logs.find((l) => l.exerciseIndex === idx && l.round === round), full)
    setLogs((prev) => [...prev.filter((l) => l.exerciseIndex !== idx || l.round !== round), full])

    // Remember the weight / level for this exercise so the next round prefills them.
    const usedWeight = log.weight ?? log.weightRight ?? log.weightLeft
    if (usedWeight) setLastWeights((prev) => ({ ...prev, [idx]: usedWeight }))
    // Always remember the level picked, the prescribed step included — so
    // stepping back down in round 2 isn't undone by round 3 reopening on
    // round 1's harder level.
    if (chains[idx]) setLastLevels((prev) => ({ ...prev, [idx]: { exerciseId: log.levelId ?? "", name: log.exerciseName } }))
    if (settingFor(idx)) setLastHardest((prev) => ({ ...prev, [idx]: !!log.atHardestSetting }))
    const bandAt = log.band != null ? ladderIndexOf(log.band) : -1
    if (bandAt >= 0) {
      setLastBands((prev) => ({ ...prev, [idx]: bandAt }))
      if (ex.type !== "7/3s" && ex.focus) saveBand(ex.focus, bandAt)
    }
    logAttempt(attemptFor(idx, full))
    cue.logged()

    const isLastExercise = idx === block.exercises.length - 1
    const isLastRound = round === block.rounds - 1
    if (!isLastExercise) {
      setCurrentExerciseIndex((i) => i + 1)
      return
    }
    const roundLogs = [...logs.filter((l) => l.round === round && l.exerciseIndex !== idx), full]
    // The block's last round with nothing to fix: straight to the review.
    if (isLastRound && !roundLogs.some((l) => deckable(l.exerciseIndex))) {
      commitRound(round, roundLogs)
      setPhase("review")
      return
    }
    setPhase("rest")
    if (!isLastRound && block.restBetweenRounds > 0) startRestTimer(block.restBetweenRounds, () => endRestRef.current())
  }

  // Exercises whose numbers the rest's cards ask for (not mobility, not a
  // max test: those are done when they're done).
  function deckable(idx: number): boolean {
    const ex = effectiveExercise(idx)
    return ex.type === "7/3s" || (ex.movementType !== "mobility" && !ex.maxTest)
  }

  // The round's numbers are final: the next round's easier (or harder)
  // loads from them, and each set goes to the session again with them.
  function commitRound(round: number, roundLogs: ExerciseLog[] = logsRef.current.filter((l) => l.round === round)) {
    const drops: Record<number, RoundDrop | null> = {}
    for (const log of roundLogs) {
      const idx = log.exerciseIndex
      drops[idx] = dropFor(idx, log, round)
      if (deckable(idx)) logAttempt(attemptFor(idx, log))
    }
    setRoundDrops((prev) => {
      const next = { ...prev }
      for (const [i, d] of Object.entries(drops)) {
        if (d) next[Number(i)] = d
        else delete next[Number(i)]
      }
      return next
    })
    for (const [i, d] of Object.entries(drops)) {
      const idx = Number(i)
      if (d?.weight != null) setLastWeights((prev) => ({ ...prev, [idx]: String(d.weight) }))
      if (d?.level) setLastLevels((prev) => ({ ...prev, [idx]: d.level! }))
      if (d?.band != null) setLastBands((prev) => ({ ...prev, [idx]: d.band! }))
      if (d?.bannerOnly && !d.raise && settingFor(idx)) setLastHardest((prev) => ({ ...prev, [idx]: false }))
    }
  }

  // Under the floor → the next round of this exercise starts one step
  // easier (weaker side for both-sides); over the range → a suggestion to
  // make it harder. Only when there is a next round.
  function dropFor(idx: number, log: ExerciseLog, round: number): RoundDrop | null {
    const ex = effectiveExercise(idx)
    if (!ex || ex.type === "7/3s" || ex.movementType === "mobility" || round >= block.rounds - 1) return null
    // Joints and balance: reps only, never a weight or level change.
    if (isRepsOnly(ex)) return null
    const setting = settingFor(idx)
    const chain = chains[idx]
    const bandAt = log.band != null ? ladderIndexOf(log.band) : -1
    const r = readRound(log)
    const target = targetFor(ex.focus, ex.reps, ex.unit === "seconds" ? "seconds" : "reps")
    let drop: RoundDrop | null = null
    if (setting?.easier) {
      // An adjustable setting: the note says how to make it easier;
      // nothing changes automatically (sc-modifications-plan Q5).
      drop = planRoundDrop(target, r.amount, { kind: "weight", weight: 0, unit: weightUnit }, setting.easier)
    } else if (bandAt >= 0 && ex.focus && (drop = bandRoundChange(ex.focus, r.amount, bandAt))) {
      // Band-assisted: more help / less help before any level change.
    } else if (chain) {
      const at = chainIndexOf(chain, log.levelId)
      // Only levels tagged for today's focus ("Used for") — e.g. never a
      // negative pull-up on an explosiveness day.
      drop = planRoundDrop(target, r.amount, { kind: "level", chain: chain.chain, idx: at >= 0 ? at : chain.prescribedIdx, usable: usableAt(chain, ex.focus) })
    } else {
      drop = planRoundDrop(target, r.amount, { kind: "weight", weight: r.weight ?? 0, loadStep: loadSteps[idx], unit: weightUnit })
    }
    drop ??= planRoundRaise(target, r.amount, ex.focus, {
      settingHarder: setting?.harder, atHardest: !!log.atHardestSetting,
      weight: r.weight, loadStep: loadSteps[idx], unit: weightUnit, level: !!chain,
    })
    return drop
  }

  // The rest ends (its time is up, Skip rest, Next, Done): the round's
  // numbers are committed and the next round (or the review) opens.
  function endRest() {
    if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
    restTimerRef.current = null
    setRestEndsAt(null)
    restClock.reset()
    commitRound(currentRound)
    if (currentRound >= block.rounds - 1) {
      setPhase("review")
      return
    }
    setCurrentRound((r) => r + 1)
    setCurrentExerciseIndex(0)
    setPhase("circuit")
  }
  const endRestRef = useRef(endRest)
  useEffect(() => { endRestRef.current = endRest })

  // A card's number or effort, changed in the rest.
  function editLog(idx: number, round: number, patch: { value?: number; effort?: Effort | null }) {
    const ex = effectiveExercise(idx)
    const rpeOf = (e: Effort) => effortToRpe(e, ex.type !== "7/3s" ? ex.focus : undefined)
    setLogs((prev) => prev.map((l) => (l.exerciseIndex === idx && l.round === round ? withDeckEdit(l, patch, rpeOf) : l)))
  }

  // A round's set as a card in the rest.
  function deckCard(l: ExerciseLog): DeckCard {
    const idx = l.exerciseIndex
    const ex = effectiveExercise(idx)
    const split = l.repsLeft != null || l.repsRight != null
    const value = deckValue(l)
    let top: number
    let unit: string
    if (ex.type === "7/3s") {
      top = ex.series
      unit = "series"
    } else {
      const timed = isTimedExercise(ex)
      const t = targetFor(ex.focus, ex.reps, timed ? "seconds" : "reps")
      const high = t?.high ?? targetNumber(ex.reps)
      top = wheelTop(high, value)
      unit = split ? (timed ? "seconds each side" : "each side") : timed ? "seconds" : "reps"
    }
    const weight = l.weight ?? l.weightLeft
    const bandIdx = l.band != null ? ladderIndexOf(l.band) : -1
    const meta = bandIdx >= 0 ? comboLabel(BAND_LADDER[bandIdx]) : weight ? `${weight} ${l.weightUnit ?? weightUnit}` : ex.type === "7/3s" ? ex.edge : undefined
    const chain = chains[idx]
    return {
      key: `${idx}`,
      name: l.exerciseName,
      photoUri: ex.photoUri,
      meta,
      values: Array.from({ length: Math.round(top) + 1 }, (_, i) => i),
      value: Math.round(value),
      unit,
      effort: l.effort ?? null,
      // A bodyweight step on a ladder moves by reps alone (no effort asked).
      askEffort: !(chain && !isWeightedStep(l.exerciseName)),
    }
  }

  // ── Intro ───────────────────────────────────────────────────────────────────

  // An exercise as it'll be done: the level on its ladder (or the swap),
  // and its load ("12 kg", "Green band"), for the intro list and Up next.
  const plannedName = (idx: number) => lastLevels[idx]?.name || effectiveExercise(idx).name
  function plannedLoad(idx: number): string | undefined {
    const ex = effectiveExercise(idx)
    if (ex.type === "7/3s" || ex.movementType === "mobility") return undefined
    const bandIdx = lastBands[idx] ?? bandStarts[idx]
    if (ex.focus && isBandAssisted(plannedName(idx)) && bandIdx != null && bandIdx >= 0) return comboLabel(BAND_LADDER[bandIdx])
    const w = parseFloat(lastWeights[idx] ?? "")
    return w > 0 ? `${w} ${weightUnit}` : undefined
  }
  // The intro's card for an exercise: the target big, the load under it.
  function introRow(idx: number): IntroRow {
    const ex = effectiveExercise(idx)
    const name = plannedName(idx)
    if (ex.type === "7/3s") return { key: `${idx}`, name, amount: `${ex.series}`, unit: "series", sub: ex.edge, photoUri: ex.photoUri }
    const { big } = targetParts(ex)
    const timed = isTimedExercise(ex)
    const sub = [plannedLoad(idx), ex.type === "both_sides" ? "each side" : undefined].filter(Boolean).join(" · ")
    return { key: `${idx}`, name, amount: timed ? `${big} s` : big, unit: timed ? undefined : "reps", sub: sub || undefined, photoUri: ex.photoUri }
  }

  // The workout header's Back (useHeaderBack): one step back inside the
  // circuit (previous exercise, then the previous round, then the intro);
  // from the rest, back to the round's last set (its numbers stay); the
  // intro goes to the previous block; the review shows no Back.
  const headerBack = phase === "rest"
    ? () => {
        if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
        restTimerRef.current = null
        setRestEndsAt(null)
        restClock.reset()
        setCurrentExerciseIndex(block.exercises.length - 1)
        setPhase("circuit")
      }
    : phase === "circuit"
    ? () => {
        if (currentExerciseIndex > 0) {
          setCurrentExerciseIndex((i) => i - 1)
        } else if (currentRound > 0) {
          setCurrentRound((r) => r - 1)
          setCurrentExerciseIndex(block.exercises.length - 1)
        } else {
          setPhase("intro")
        }
      }
    : phase === "intro" ? goToPreviousBlock : null
  useHeaderBack(headerBack)

  // The header's left side (components/WorkoutHeader.tsx): the block's name
  // on the intro, the rounds ring during the circuit, the rest's clock.
  const headerLeft: HeaderLeft | null = phase === "intro"
    ? { kind: "label", text: "Strength & conditioning" }
    : phase === "circuit"
    ? { kind: "rounds", round: currentRound + 1, rounds: block.rounds, exercise: currentExerciseIndex + 1, exercises: block.exercises.length }
    : phase === "rest" && restEndsAt != null
    ? { kind: "clock", total: restTotal, startedAt: restEndsAt - restTotal * 1000, paused: restClock.paused, now: restClock.now, toggle: restClock.toggle, tag: "Rest" }
    : phase === "rest"
    ? { kind: "rounds", round: currentRound + 1, rounds: block.rounds, exercise: block.exercises.length, exercises: block.exercises.length, done: true }
    : null
  useHeaderLeft(headerLeft)

  // "Change exercise" lives in the header's ⋯ menu (canvas spotlight 1).
  const current = phase === "circuit" ? effectiveExercise(currentExerciseIndex) : undefined
  const canChange = !!current && current.type !== "7/3s" && !current.maxTest
  useBlockMenuItems(canChange ? [{
    key: "sc-change", label: "Change exercise", icon: "swap-horizontal",
    sub: "Swap it for another one",
    onPress: () => { setPickerFor({ idx: currentExerciseIndex, reason: "choice" }); setPickerOpen(true) },
  }] : [])

  if (phase === "intro") {
    const blockTitle = (block as any).blockName || "Strength & conditioning"
    return (
      <ScIntro
        title={blockTitle}
        l2={(block as any).timeLimit ? `${(block as any).timeLimit} min` : `${block.exercises.length} exercise${block.exercises.length === 1 ? "" : "s"}`}
        startSub={`${block.rounds} round${block.rounds === 1 ? "" : "s"}`}
        rows={block.exercises.map((_, i) => introRow(i))}
        note={block.description}
        startLabel={prefillReady ? "Start" : "Loading…"}
        startDisabled={!prefillReady}
        onStart={() => { blockTimer.start(); setPhase("circuit") }}
      />
    )
  }

  // ── Rest between rounds: the round's cards ──────────────────────────────────

  if (phase === "rest") {
    const lastRound = currentRound >= block.rounds - 1
    const cards = logs
      .filter((l) => l.round === currentRound && deckable(l.exerciseIndex))
      .sort((a, b) => a.exerciseIndex - b.exerciseIndex)
      .map(deckCard)
    const first = effectiveExercise(0)
    return (
      <ScRestDeck
        kicker={lastRound ? "Last round done" : restEndsAt != null ? `Rest · round ${currentRound + 2} next` : `Round ${currentRound + 2} next`}
        title={`How did round ${currentRound + 1} go?`}
        cards={cards}
        onChange={(key, patch) => editLog(Number(key), currentRound, patch)}
        empty={first ? (
          <NextCard
            photoUri={first.photoUri}
            title={plannedName(0)}
            meta={plannedLoad(0)}
            cols={[{ label: "Round", value: `${currentRound + 2} of ${block.rounds}` }]}
          />
        ) : undefined}
        footer={lastRound
          ? { label: "Done", icon: "checkmark", onPress: endRest }
          : restEndsAt != null
          ? { label: "Skip rest", icon: "play-skip-forward", onPress: endRest }
          : { label: "Next round", icon: "arrow-forward", onPress: endRest }}
      />
    )
  }

  // ── Circuit ─────────────────────────────────────────────────────────────────

  if (phase === "circuit") {
    const exercise = effectiveExercise(currentExerciseIndex)
    const swapped = swaps[currentExerciseIndex]
    const roundKey = `${currentRound}-${currentExerciseIndex}-${swapped?.row.$id ?? ""}`
    const pickEasier = () => { setPickerFor({ idx: currentExerciseIndex, reason: "easier" }); setPickerOpen(true) }
    const undoCurrentSwap = () => undoSwap(currentExerciseIndex)
    const swapNote = swapped
      ? swapped.scope === "plan"
        ? `Replaces ${block.exercises[currentExerciseIndex].name} from now on in your plan`
        : `Replaces ${block.exercises[currentExerciseIndex].name} for the rest of this block (today only)`
      : undefined
    const justSwapped = !!swapped && !logs.some((l) => l.exerciseIndex === currentExerciseIndex && l.swappedTo === swapped.row.$id)
    // A set already done this round (the Back arrow): it reopens on its set
    // screen, and Done replaces it.
    const redoLog = logs.find((l) => l.exerciseIndex === currentExerciseIndex && l.round === currentRound)
    // Round 1 with a max: the warm-up is built on the main set's weight
    // (it changes with "Change it" on the confirm screen).
    const loadStep = loadSteps[currentExerciseIndex]
    const firstRound = currentRound === 0 && !swapped
    const edgeWarmup = exercise.type !== "7/3s" && firstRound && edgeMax != null && needsWarmup(exercise)
    const hangWarmup = exercise.type !== "7/3s" && firstRound && hangMaxOf(exercise) != null
    const warmupFor = edgeWarmup
      ? (w: number) => warmupRamp(convertWeight(w, weightUnit, "kg"), weightUnit, loadStep)
      : hangWarmup
      ? (w: number) => hangWarmupRamp(convertWeight(w, weightUnit, "kg"), weightUnit, loadStep)
      : undefined

    return (
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        {exercise.type !== "7/3s" && exercise.maxTest && isMaxHang(exercise) ? (
          <HangTestUI
            key={roundKey}
            exercise={exercise}
            userId={User?.$id}
            hangLog={hangLog}
            weightUnit={weightUnit}
            onSaved={(edge, kg) => {
              const next = withHangMax(hangLog ?? [], { edge, kg, date: localDateStr(new Date()), source: "test" })
              setHangLog(next)
              if (User?.$id) saveCachedHangLog(User.$id, next)
            }}
            onDone={recordSet}
          />
        ) : exercise.type !== "7/3s" && exercise.maxTest ? (
          <MaxTestUI
            key={roundKey}
            exercise={exercise}
            scaleOffered={scaleOffered && isEdgeLift(exercise)}
            userId={User?.$id}
            currentMaxKg={edgeMax}
            weightUnit={weightUnit}
            onSaved={(kg) => { setEdgeMax(kg); if (User?.$id) saveCachedEdgeMax(User.$id, kg) }}
            onDone={recordSet}
          />
        ) : exercise.type !== "7/3s" && exercise.movementType === "mobility" ? (
          <MobilityExerciseUI
            key={roundKey}
            exercise={exercise}
            swapNote={swapNote}
            onUndoSwap={undoCurrentSwap}
            onDone={recordSet}
          />
        ) : exercise.type !== "7/3s" ? (
          <LoggedExerciseUI
            key={roundKey}
            exercise={exercise}
            levelChain={chains[currentExerciseIndex]}
            weightUnit={weightUnit}
            onWeightUnitChange={setWeightUnit}
            initialWeight={lastWeights[currentExerciseIndex] ?? ""}
            initialLevel={lastLevels[currentExerciseIndex]}
            initialBand={lastBands[currentExerciseIndex] ?? bandStarts[currentExerciseIndex] ?? (exercise.focus ? ladderIndexOf(savedBandsRef.current[exercise.focus]) : -1)}
            suggestedBand={bandStarts[currentExerciseIndex]}
            onBandFound={(i) => { if (exercise.focus) saveBand(exercise.focus, i) }}
            pullupTest={pullupTestRef.current ?? undefined}
            pullupRetest={!!pullupTestRef.current}
            needsPullupTest={currentRound === 0 && !swapped && !!needsPullupTest[currentExerciseIndex]}
            onPullupTestDone={savePullupTest}
            setting={settingFor(currentExerciseIndex)}
            initialHardest={!!lastHardest[currentExerciseIndex]}
            suggestionNote={currentRound === 0 || justSwapped ? suggestionNotes[currentExerciseIndex] : undefined}
            suggestionDetail={currentRound === 0 || justSwapped ? suggestionDetails[currentExerciseIndex] : undefined}
            // A redo keeps what that set was done at; a drop is for the next round.
            roundDrop={redoLog ? undefined : roundDrops[currentExerciseIndex]}
            onPickEasier={pickEasier}
            swapNote={swapNote}
            onUndoSwap={undoCurrentSwap}
            warmupFor={warmupFor}
            noMax={firstRound && ((edgeMax === null && needsWarmup(exercise)) || hangMaxOf(exercise) === null)}
            grip={isMaxHang(exercise) ? hangEdgeOf(exercise) : undefined}
            scaleOffered={scaleOffered && isEdgeLift(exercise)}
            firstRound={currentRound === 0}
            initialLog={redoLog}
            onDone={recordSet}
          />
        ) : (
          <SevenThreesUI
            key={roundKey}
            exercise={exercise}
            onDone={recordSet}
          />
        )}
        <ExerciseSwapPicker
          visible={pickerOpen}
          reason={pickerFor?.reason ?? "choice"}
          original={pickerFor !== null ? block.exercises[pickerFor.idx] : undefined}
          current={pickerFor !== null ? swaps[pickerFor.idx]?.row : undefined}
          planOption={pickerFor !== null && pickerFor.reason === "choice" && canSwapInPlan(pickerFor.idx)}
          library={library}
          onClose={() => setPickerOpen(false)}
          onPick={(row, scope) => {
            swapExercise(pickerFor!.idx, row, pickerFor!.reason, scope)
            setPickerOpen(false)
          }}
        />
      </KeyboardAvoidingView>
    )
  }

  // ── Review ──────────────────────────────────────────────────────────────────

  if (phase === "review") {
    // What next session will start on, per exercise — the same rule the
    // prefill applies, run over today's rounds.
    // Today's working sets at the load the block ended on.
    const todaySets = (ex: Exercise, roundLogs: ExerciseLog[]) => setsAtFinalLoad(roundLogs
      .sort((a, b) => a.round - b.round)
      .map((l) => readRound({ ...l, exerciseId: l.levelId ?? ex.exerciseId }, weightUnit)))
    const judge = (ex: Exercise, roundLogs: ExerciseLog[], p: Prefill): string => {
      if (ex.type === "7/3s" || ex.movementType === "mobility") return ""
      // The max decides Edge Lifts' weight (utils/edgeWarmup.ts), not the
      // progression rule.
      if (ex.maxTest || (edgeMax != null && needsWarmup(ex)) || hangMaxOf(ex) != null) return ""
      const summary = todaySets(ex, roundLogs)
      // Joints and balance: judged on the target the athlete was given today.
      const reps = p.reps && isRepsOnly(ex) ? p.reps : ex.reps
      const today: FocusEntry | null = summary ? { focus: ex.focus, date: new Date().toISOString(), prescribed: reps, unit: ex.unit === "seconds" ? "seconds" : "reps", summary } : null
      return today ? planNextForFocus({ ...ex, reps, setting: p.setting }, p.chain, p.loadStep, weightUnit, [today, ...(p.past ?? [])], "today").note : ""
    }
    const nextTime = block.exercises.flatMap((ex, idx) => {
      const out: { name: string; note: string }[] = []
      const swap = swaps[idx]
      // Swapped rounds were a different exercise — they don't judge this
      // one; the block exercise is judged on its own rounds and state.
      const note = judge(ex, logs.filter((l) => l.exerciseIndex === idx && !l.swappedTo), swap ? originals[idx] ?? {} : prefillAt(idx))
      const easier = logs.find((l) => l.exerciseIndex === idx && l.swappedTo && l.swapReason === "easier")
      const swapNote = easier ? `Swapped to ${easier.exerciseName} — this exercise needs an easier version on its ladder` : ""
      const text = [note, swapNote].filter(Boolean).join("\n")
      if (text) out.push({ name: ex.name, note: text })
      // The exercise swapped in is judged on its own rounds and history.
      if (swap) {
        const now = effectiveExercise(idx)
        const swappedNote = judge(now, logs.filter((l) => l.exerciseIndex === idx && l.swappedTo === swap.row.$id), prefillAt(idx))
        if (swappedNote) out.push({ name: now.name, note: swappedNote })
      }
      return out
    })
    // The slides: each exercise today vs last time at the same focus
    // (utils/scReview). Mobility and 7/3s don't progress, so they're left out.
    const review = (key: string, ex: Exercise, roundLogs: ExerciseLog[], p: Prefill) => {
      if (ex.type === "7/3s" || ex.movementType === "mobility") return null
      const today = todaySets(ex, roundLogs)
      if (!today) return null
      const lastLog = roundLogs.reduce<ExerciseLog | undefined>((a, l) => (!a || l.round > a.round ? l : a), undefined)
      return reviewExercise({
        key, name: lastLog?.exerciseName ?? ex.name, focus: ex.focus, today, past: p.past,
        ladder: p.chain?.chain, amountUnit: (lastLog?.unit ?? ex.unit) === "seconds" ? "seconds" : "reps", weightUnit,
      })
    }
    const reviews = block.exercises.flatMap((ex, idx) => {
      const swap = swaps[idx]
      const own = review(`${idx}`, ex, logs.filter((l) => l.exerciseIndex === idx && !l.swappedTo), swap ? originals[idx] ?? {} : prefillAt(idx))
      const swapped = swap
        ? review(`${idx}:${swap.row.$id}`, effectiveExercise(idx), logs.filter((l) => l.exerciseIndex === idx && l.swappedTo === swap.row.$id), prefillAt(idx))
        : null
      return [own, swapped].filter((r): r is ExerciseReview => !!r)
    })
    const finish = (answers: Record<string, ReviewAnswers>) => {
      for (const r of reviews) logAttempt({ success: true, scReview: reviewLog(r, answers[r.key]) })
      goToNextBlock()
    }
    const details = (
        <ScrollView contentContainerStyle={styles.reviewContainer} showsVerticalScrollIndicator={false}>
          <View style={styles.introHead}>
            <Text style={styles.exKicker}>{reviews.length ? "Summary" : "Block done"}</Text>
            <Text style={styles.introTitle}>{reviews.length ? "Your rounds" : "Circuit complete"}</Text>
          </View>

          {nextTime.length > 0 && (
            <View style={styles.nextTimeCard}>
              <Text style={styles.nextTimeTitle}>Next time</Text>
              {nextTime.map((n, i) => (
                <View key={i} style={styles.nextTimeRow}>
                  <Text style={styles.nextTimeName}>{n.name}</Text>
                  <Text style={styles.nextTimeNote}>{n.note}</Text>
                </View>
              ))}
            </View>
          )}

          {Array.from({ length: block.rounds }).map((_, roundIndex) => (
            <View key={roundIndex} style={styles.reviewRound}>
              <Text style={styles.reviewRoundTitle}>Round {roundIndex + 1}</Text>
              {logs
                .filter((l) => l.round === roundIndex)
                .map((l, i) => {
                  const exUnit = l.unit ?? (block.exercises[l.exerciseIndex] as any)?.unit as ExerciseUnit | undefined
                  return (
                  <View key={i} style={styles.reviewRow}>
                    <Text style={styles.reviewExerciseName}>{l.exerciseName}</Text>
                    {!!l.swappedTo && (
                      <Text style={styles.reviewDetail}>In place of {block.exercises[l.exerciseIndex]?.name}</Text>
                    )}

                    {l.repsCompleted != null && (
                      <Text style={styles.reviewDetail}>
                        {Number(l.repsCompleted) === 0 ? "Skipped" : amountLabel(l.repsCompleted, exUnit)}
                        {l.weight ? ` · ${l.weight}${l.weightUnit ?? "kg"}` : ""}
                        {l.band != null && ladderIndexOf(l.band) >= 0 ? ` · ${comboLabel(BAND_LADDER[ladderIndexOf(l.band)])}` : ""}
                        {l.rpe ? ` · RPE ${l.rpe}` : ""}
                      </Text>
                    )}

                    {l.repsLeft != null && (
                      <>
                        <Text style={styles.reviewDetail}>
                          L: {amountLabel(l.repsLeft, exUnit)}
                          {l.weightLeft ? ` · ${l.weightLeft}${l.weightUnit ?? "kg"}` : ""}
                          {l.rpeLeft ? ` · RPE ${l.rpeLeft}` : ""}
                        </Text>
                        <Text style={styles.reviewDetail}>
                          R: {amountLabel(l.repsRight, exUnit)}
                          {l.weightRight ? ` · ${l.weightRight}${l.weightUnit ?? "kg"}` : ""}
                          {l.rpeRight ? ` · RPE ${l.rpeRight}` : ""}
                        </Text>
                      </>
                    )}

                    {l.seriesDone != null && (
                      <Text style={styles.reviewDetail}>
                        {l.seriesDone} series · {l.edge}
                        {l.rpe ? ` · RPE ${l.rpe}` : ""}
                      </Text>
                    )}

                    {l.notes ? (
                      <Text style={styles.reviewNotes}>&quot;{l.notes}&quot;</Text>
                    ) : null}
                  </View>
                  )
                })}
            </View>
          ))}
        </ScrollView>
    )
    return (
      <View style={shared_styles.screen}>
        <ScReviewSlides reviews={reviews} details={details} finishLabel={nextLabel} finishSub={nextSub} onFinish={finish} />
      </View>
    )
  }

  return null
}

// Named-step equivalent of RPEChips, for exercises that progress by level
// (e.g. calisthenics) instead of a numeric weight. Wraps rather than scrolls
// since most lists are short enough to fit two rows.
//
// Shows the whole chain, easiest → hardest, including levels easier than
// the one the coach prescribed — the athlete can always step down.
// ─── Band-assisted exercises (utils/bands.ts) ────────────────────────────────

// The bands of a combo as coloured dots ("No band" = an empty ring).
function BandDots({ combo, size = 12 }: { combo: BandCombo; size?: number }) {
  const C = useC()
  const styles = useSheet(sheet)
  if (!combo.length) return <View style={[styles.bandDot, { width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: C.textMuted }]} />
  return (
    <View style={styles.bandDots}>
      {combo.map((c) => (
        <View key={c} style={[styles.bandDot, { width: size, height: size, borderRadius: size / 2, backgroundColor: BAND_HEX[c] }, c === "black" && styles.bandDotBlack]} />
      ))}
    </View>
  )
}

// The band to use, one chip per ladder step (most help first), like the
// level chips. "Suggested" marks last time's plan.
function BandPicker({ value, suggested, onChange, onRetest }: {
  value: number; suggested?: number; onChange: (i: number) => void; onRetest?: () => void
}) {
  const styles = useSheet(sheet)
  return (
    <View style={{ width: "100%", gap: 12 }}>
      <View style={styles.weightLabelRow}>
        <Text style={styles.sectionLabel}>Band</Text>
        {!!onRetest && (
          <Pressable onPress={onRetest} hitSlop={6}>
            <Text style={styles.linkText}>Test again</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.levelPickerRow}>
        {BAND_LADDER.map((combo, i) => {
          const selected = value === i
          return (
            <Pressable key={comboId(combo) || "none"} style={[styles.levelChip, selected && styles.levelChipSelected]} onPress={() => onChange(i)}>
              <View style={styles.bandChipRow}>
                <BandDots combo={combo} />
                <Text style={[styles.levelChipText, selected && styles.levelChipTextSelected]} numberOfLines={1}>{comboLabel(combo)}</Text>
              </View>
              {suggested === i && (
                <Text style={[styles.levelChipSuggested, selected && styles.levelChipSuggestedSelected]}>Suggested</Text>
              )}
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

// The pull-up assessment: max strict pull-ups, then (0–2 of them) max slow
// negatives; the result picks each focus's pull-up (planFromTest).
function PullupTestUI({ exercise, name, onDone, onCancel, onSkip }: {
  exercise: RepExercise | BothSidesExercise; name: string
  onDone: (r: PullupTestResult) => void; onCancel: () => void
  /** A retest: "Not today". */
  onSkip?: () => void
}) {
  const [phase, setPhase] = useState<"max" | "maxLog" | "negatives" | "negLog">("max")
  const [maxReps, setMaxReps] = useState(0)
  const [negatives, setNegatives] = useState(0)
  const askNegatives = maxReps <= NEGATIVES_ASKED_UP_TO
  const result: PullupTestResult = askNegatives ? { maxReps, negatives } : { maxReps }
  const out = onSkip ? { label: "Not today", onPress: onSkip } : { label: "Cancel test", onPress: onCancel }

  if (phase === "max" || phase === "negatives") {
    const isMax = phase === "max"
    return (
      <ScSetScreen
        name={isMax ? "Pull-ups" : "Negative pull-ups"}
        photoUri={exercise.photoUri}
        kicker={`Pull-up test${isMax ? "" : " · 2 of 2"}`}
        amountLabel="Reps"
        amount="Max"
        loadLabel={isMax ? "Band" : "Down"}
        load={isMax ? "None" : "5 s"}
        notes={[{ text: isMax ? "Strict, scapulas retracted. 0 is fine." : "Rest 3 min first. Start at the top, lower in 5 s." }]}
        details={{
          chips: isMax ? ["As many as you can", "No band"] : ["As many as you can", "5 s down"],
          notes: isMax
            ? "One set: as many strict pull-ups as you can, no band. Scapulas retracted on every rep. 0 is fine."
            : "One set: as many slow negatives as you can. Start at the top, lower in 5 s, scapulas retracted.",
        }}
        footer={{ label: "Done", icon: "checkmark", onPress: () => setPhase(isMax ? "maxLog" : "negLog"), link: out }}
      />
    )
  }

  // How many: the wheel, and (once it's final) what it picks for each focus.
  const isMax = phase === "maxLog"
  const final = !isMax || !askNegatives
  const plan = planFromTest(result)
  return (
    <TestLogScreen
      kicker="Pull-up test"
      title={isMax ? "How many did you do?" : "How many negatives?"}
      card={{
        key: phase, name: isMax ? "Pull-ups" : "Negative pull-ups", meta: isMax ? "No band" : "5 s down",
        values: Array.from({ length: 41 }, (_, i) => i), value: isMax ? maxReps : negatives, unit: "reps", effort: null, askEffort: false,
      }}
      onChange={isMax ? setMaxReps : setNegatives}
      footer={final ? { label: "Save", icon: "checkmark", onPress: () => onDone(result) } : { label: "Next", icon: "arrow-forward", onPress: () => setPhase("negatives") }}
    >
      {final && (
        <>
          <Kicker style={{ marginTop: 22 }}>Your pull-ups</Kicker>
          <View style={{ marginTop: 4 }}>
            {FOCUSES.map((f) => <TestRow key={f} left={FOCUS_LABEL[f]} right={VARIATION_LABEL[plan[f]]} />)}
          </View>
        </>
      )}
    </TestLogScreen>
  )
}

// A test's "how many?" screen: the wheel card, what it means under it.
function TestLogScreen({ kicker, title, card, onChange, footer, rest, children }: {
  kicker: string; title: string; card: DeckCard; onChange: (v: number) => void
  footer: { label: string; icon?: React.ComponentProps<typeof Ionicons>["name"]; onPress: () => void }
  /** Seconds of rest on the header's pill (between tries). */
  rest?: number
  children?: React.ReactNode
}) {
  const { height } = useWindowDimensions()
  return (
    <View style={{ flex: 1 }}>
      {rest != null && <TestRestClock secs={rest} />}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <Kicker>{kicker}</Kicker>
        <ScTitle size={30} style={{ marginTop: 4 }}>{title}</ScTitle>
        <View style={{ marginTop: 18, alignSelf: "center", width: "100%", maxWidth: 360 }}>
          <WheelCard card={card} small={height < 760} onChange={(p) => { if (p.value != null) onChange(p.value) }} />
        </View>
        {children}
      </ScrollView>
      <ScFooter label={footer.label} icon={footer.icon} onPress={footer.onPress} />
    </View>
  )
}

// The rest between tries on the header's pill; nothing happens at its end.
function TestRestClock({ secs }: { secs: number }) {
  useTimedRest(secs, () => {})
  return null
}

function TestRow({ left, right, n, dots }: { left: string; right: string; n?: number; dots?: BandCombo }) {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, borderBottomWidth: 1, borderBottomColor: t.hairline }}>
      {n != null && <Mono size={12} color={t.textMuted} style={{ width: 16 }}>{String(n)}</Mono>}
      {!!dots && <BandDots combo={dots} size={14} />}
      <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 17, color: t.ink }} numberOfLines={1}>{left}</Text>
      <Text style={{ fontFamily: font.body, fontSize: 15, color: t.textMuted }} numberOfLines={1}>{right}</Text>
    </View>
  )
}

// The guided test: one set per try, aiming at the focus's rep range. Too
// many reps → less help, too few → more (nextTestStep), until a set lands
// in the range; that band is kept for this focus.
function BandTestUI({ exercise, name, focus, start, onFound, onCancel }: {
  exercise: RepExercise | BothSidesExercise; name: string; focus: Focus; start: number
  onFound: (idx: number, reason: TestDoneReason) => void; onCancel: () => void
}) {
  const t = usePaper()
  const target = targetFor(focus, undefined, "reps")!
  const [attempts, setAttempts] = useState<TestAttempt[]>([])
  const [current, setCurrent] = useState(start)
  const [phase, setPhase] = useState<"set" | "log" | "found">("set")
  const [reps, setReps] = useState(Math.round((target.low + target.high) / 2))
  const [found, setFound] = useState<{ index: number; reason: TestDoneReason } | null>(null)
  const [pickOpen, setPickOpen] = useState(false)
  const range = `${target.low}–${target.high}`
  const n = attempts.length + 1

  if (phase === "set") {
    return (
      <>
        <ScSetScreen
          name={name}
          photoUri={exercise.photoUri}
          kicker={`Band test · try ${n}`}
          amountLabel="Reps"
          amount={range}
          loadLabel="Band"
          load={comboLabel(BAND_LADDER[current])}
          onChangeLoad={attempts.length === 0 ? () => setPickOpen(true) : undefined}
          details={{ chips: [`${range} reps`, comboLabel(BAND_LADDER[current])], notes: exercise.notes }}
          footer={{ label: "Done", icon: "checkmark", onPress: () => setPhase("log"), link: { label: "Cancel test", onPress: onCancel } }}
        />
        <LoadSheet visible={pickOpen} onClose={() => setPickOpen(false)} name={name} title="Band">
          <BandPicker value={current} onChange={setCurrent} />
        </LoadSheet>
      </>
    )
  }

  if (phase === "found" && found) {
    const last = attempts[attempts.length - 1]
    const label = comboLabel(BAND_LADDER[found.index])
    const line = found.reason === "in_range" && last
      ? `${last.reps} reps with it, inside ${range}. It's saved for this focus.`
      : found.reason === "max_help" ? "The most help there is. It's saved for this focus."
      : found.reason === "no_band" ? "No band needed. It's saved for this focus."
      : "The one that kept you in range. It's saved for this focus."
    return (
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          <Kicker>{`Your band · ${FOCUS_LABEL[focus].toLowerCase()}`}</Kicker>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 10 }}>
            <BandDots combo={BAND_LADDER[found.index]} size={BAND_LADDER[found.index].length > 1 ? 40 : 64} />
            <View style={{ flex: 1 }}>
              <PosterHeadline size={label.length > 8 ? 56 : 84} wordPerLine={false} numberOfLines={2}>{label}</PosterHeadline>
            </View>
          </View>
          <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 23, color: t.ink, marginTop: 14 }}>{line}</Text>
          <Kicker style={{ marginTop: 26 }}>Tries</Kicker>
          <View style={{ marginTop: 6 }}>
            {attempts.map((a, i) => (
              <TestRow key={i} n={i + 1} dots={BAND_LADDER[a.index]} left={comboLabel(BAND_LADDER[a.index])} right={`${a.reps} reps`} />
            ))}
          </View>
        </ScrollView>
        <ScFooter label="Use this band" icon="checkmark" onPress={() => onFound(found.index, found.reason)} />
      </View>
    )
  }

  // How did the try go: the wheel, and what comes next from it.
  const all = [...attempts, { index: current, reps }]
  const r = nextTestStep(focus, all)
  const verdict = r.done
    ? `${reps} is in range.`
    : `${reps} is too ${reps > target.high ? "easy" : "hard"}. Next try:`
  return (
    <TestLogScreen
      key={attempts.length}
      kicker="Rest · band test"
      title={`How did try ${n} go?`}
      rest={150}
      card={{
        key: `try${n}`, name, photoUri: exercise.photoUri, meta: comboLabel(BAND_LADDER[current]),
        values: Array.from({ length: 41 }, (_, i) => i), value: reps, unit: "reps", effort: null, askEffort: false,
      }}
      onChange={setReps}
      footer={r.done
        ? { label: "Done", icon: "checkmark", onPress: () => { setAttempts(all); setFound({ index: r.index, reason: r.reason }); setPhase("found") } }
        : { label: "Next try", icon: "arrow-forward", onPress: () => { setAttempts(all); setCurrent(r.next); setReps(Math.round((target.low + target.high) / 2)); setPhase("set") } }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 16, backgroundColor: t.inputFill }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 22, color: t.ink }}>{verdict}</Text>
          {!r.done && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <BandDots combo={BAND_LADDER[r.next]} size={14} />
              <Text style={{ fontFamily: font.bold, fontSize: 18, color: t.ink }}>{comboLabel(BAND_LADDER[r.next])}</Text>
            </View>
          )}
        </View>
      </View>
    </TestLogScreen>
  )
}

function LevelPicker({ levelChain, value, suggested, onChange }: {
  levelChain: ResolvedChain; value?: string; suggested?: string; onChange: (v: LevelStep) => void
}) {
  const styles = useSheet(sheet)
  const prescribedId = levelChain.chain[levelChain.prescribedIdx]?.exerciseId
  return (
    <>
      <Text style={styles.sectionLabel}>Level</Text>
      <View style={styles.levelPickerRow}>
        {levelChain.chain.map((lvl) => {
          const selected = value === lvl.exerciseId
          // One tag per chip: the recommended step wins over the coach's
          // pick, and stays marked after the athlete picks something else so
          // they can still see (and return to) it.
          const tag = suggested === lvl.exerciseId ? "Suggested" : prescribedId === lvl.exerciseId ? "Prescribed" : null
          return (
            <Pressable
              key={lvl.exerciseId || lvl.name}
              style={[styles.levelChip, selected && styles.levelChipSelected]}
              onPress={() => onChange(lvl)}
            >
              <Text style={[styles.levelChipText, selected && styles.levelChipTextSelected]} numberOfLines={1}>
                {lvl.name}
              </Text>
              {!!tag && (
                <Text style={[styles.levelChipSuggested, selected && styles.levelChipSuggestedSelected]}>
                  {tag}
                </Text>
              )}
            </Pressable>
          )
        })}
      </View>
    </>
  )
}

// A block exercise swapped for another library exercise (see utils/scSwap).
// `pick`: the plan pick a plan-scope swap replaced, restored on undo.
interface ActiveSwap { row: LibraryExercise; reason: SwapReason; scope: SwapScope; pick?: { id: string; name: string } }

// What an exercise starts on: its ladder, weight jump and setting hints from
// the live library, and the weight / level / note from the athlete's own
// history at today's focus (see planNextForFocus).
interface Prefill {
  chain?: ResolvedChain
  loadStep?: number
  setting?: ExerciseSetting
  weight?: string
  level?: LevelStep
  note?: string
  detail?: string     // what the note is based on
  hardest?: boolean
  past?: FocusEntry[] // recent sessions, any focus, newest first
  basis?: FocusEntry  // the session the plan is based on
  direction?: Direction // its decision, same focus only
  reps?: string       // joints and balance: today's target (utils/scRepsOnly.ts)
}

// null for exercises that don't progress (mobility, 7/3s).
function prefillFor(ex: Exercise, sessions: SessionRow[] | null, library: LibraryExercise[] | null, unit: WeightUnit): Prefill | null {
  if (ex.type === "7/3s" || ex.movementType === "mobility") return null
  const { next, ...out }: Prefill & { next?: NextPlan } = planFromHistory(ex, sessions, library, unit)
  if (!next) return out
  if (next.atHardest != null) out.hardest = next.atHardest
  if (next.level) out.level = next.level
  if (next.weight != null) out.weight = String(next.weight)
  if (next.note) out.note = next.note
  if (next.basis) out.basis = next.basis
  if (next.decision) out.direction = next.decision.direction
  if (next.reps != null) out.reps = String(next.reps)
  const basis = basisLine(next, ex.focus, next.level?.name ?? ex.name, unit)
  if (basis) out.detail = basis
  return out
}

// History + library fetches can hang offline; past this, start without them
// (the block's own copy of each chain is the fallback).
const PREFILL_TIMEOUT_MS = 6000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms)
    promise.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}

// The prescribed amount may be a single value or a range ("10", "4-6"). Use the
// largest number as the default "completed" value for the stepper.
function targetNumber(s: string): number {
  const nums = (s.match(/\d+/g) ?? []).map(Number)
  return nums.length ? Math.max(...nums) : 0
}

// ─── − value + stepper ────────────────────────────────────────────────────────

// The library exercises to swap to (utils/scSwap swapCandidates).
// "easier": offered when nothing on the prescribed exercise can be lowered —
// same movement pattern first, then the rest, never mobility. "choice": the
// athlete replaces it themselves — search + a pattern filter (starting on
// the exercise's own pattern) over the whole library. Either way the pick is
// used for the rest of this block only and the logs point back to the
// original.
function ExerciseSwapPicker({ visible, reason, original, current, planOption, library, onPick, onClose }: {
  visible: boolean
  reason: SwapReason
  original?: Exercise
  current?: LibraryExercise // already swapped in, if any
  planOption: boolean        // can also be changed for the rest of the plan
  library: LibraryExercise[] | null
  onPick: (row: LibraryExercise, scope: SwapScope) => void
  onClose: () => void
}) {
  const C = useC()
  const styles = useSheet(sheet)
  const [scope, setScope] = useState<SwapScope>("session")
  const own = original && library ? findLibraryRow(original, library) : undefined
  const pattern = (own?.movementType ?? (original && original.type !== "7/3s" ? original.movementType : undefined)) as MovementType | undefined
  const [query, setQuery] = useState("")
  const [patternFilter, setPatternFilter] = useState<MovementType | null>(null)
  // Fresh search each time it opens, filtered to the exercise's own pattern.
  useEffect(() => {
    if (!visible) return
    setQuery("")
    setScope("session")
    setPatternFilter(reason === "choice" ? pattern ?? null : null)
  }, [visible, reason, pattern])

  const easier = reason === "easier"
  const exclude = [own?.$id, original?.exerciseId, current?.$id]
  const candidates = swapCandidates(library ?? [], exclude, pattern, easier ? {} : { query, movementType: patternFilter }, easier)
  // Patterns that have something to offer, for the filter chips.
  const patterns = MOVEMENT_TYPES.filter((m) => (library ?? []).some((row) => row.movementType === m && row.type !== "7/3s"))
  const row = (r: LibraryExercise) => (
    <Pressable key={r.$id} style={styles.pickerRow} onPress={() => onPick(r, planOption ? scope : "session")}>
      {r.photoUri ? (
        <Image source={{ uri: r.photoUri }} style={styles.exRowThumb} contentFit="cover" />
      ) : (
        <View style={[styles.exRowThumb, styles.exRowIcon]}>
          <Ionicons name={r.movementType === "mobility" ? "body-outline" : "barbell-outline"} size={20} color={C.green} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.pickerName} numberOfLines={2}>{r.name}</Text>
        {!!r.movementType && (
          <Text style={styles.pickerMeta} numberOfLines={1}>{MOVEMENT_TYPE_LABEL[r.movementType as MovementType] ?? r.movementType}</Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
    </Pressable>
  )
  const section = (title: string, rows: LibraryExercise[]) => rows.length > 0 && (
    <>
      <Text style={styles.pickerSection}>{title}</Text>
      {rows.map(row)}
    </>
  )
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.pickerBackdrop}>
        <View style={[styles.pickerSheet, !easier && styles.pickerSheetTall]}>
          <View style={styles.pickerHeader}>
            <Text style={styles.pickerTitle}>{easier ? "Pick an easier exercise" : "Change exercise"}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={C.textSecondary} />
            </Pressable>
          </View>
          {planOption && (
            <View style={styles.scopeRow}>
              {(["session", "plan"] as const).map((sc) => {
                const sel = scope === sc
                return (
                  <Pressable key={sc} style={[styles.scopeBtn, sel && styles.scopeBtnSelected]} onPress={() => setScope(sc)}>
                    <Text style={[styles.scopeText, sel && styles.scopeTextSelected]}>{sc === "session" ? "Today only" : "Rest of the plan"}</Text>
                  </Pressable>
                )
              })}
            </View>
          )}
          <Text style={styles.pickerHint}>
            {planOption && scope === "plan"
              ? `Replaces ${original?.name ?? "this exercise"} today and in every later workout of your plan.`
              : `Used instead of ${original?.name ?? "this exercise"} for the rest of this block, today only.`}
            {" "}Your coach will see the change.
          </Text>
          {!easier && library !== null && (
            <>
              <View style={styles.pickerSearch}>
                <Ionicons name="search" size={16} color={C.textMuted} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search exercises"
                  placeholderTextColor={C.textMuted}
                  style={styles.pickerSearchInput}
                  autoCorrect={false}
                />
                {!!query && (
                  <Pressable onPress={() => setQuery("")} hitSlop={10}>
                    <Ionicons name="close-circle" size={18} color={C.textMuted} />
                  </Pressable>
                )}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerChips} keyboardShouldPersistTaps="handled">
                {[null, ...patterns].map((m) => {
                  const sel = patternFilter === m
                  return (
                    <Pressable key={m ?? "all"} style={[styles.pickerChip, sel && styles.pickerChipSelected]} onPress={() => setPatternFilter(m)}>
                      <Text style={[styles.pickerChipText, sel && styles.pickerChipTextSelected]}>
                        {m ? MOVEMENT_TYPE_LABEL[m] : "All"}
                      </Text>
                    </Pressable>
                  )
                })}
              </ScrollView>
            </>
          )}
          <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            {library === null ? (
              <Text style={styles.pickerHint}>{"Couldn't load the exercise library — check your connection."}</Text>
            ) : easier ? (
              <>
                {section(pattern ? `${MOVEMENT_TYPE_LABEL[pattern] ?? pattern} exercises` : "Exercises", candidates.filter((r) => !pattern || r.movementType === pattern))}
                {!!pattern && section("Other exercises", candidates.filter((r) => r.movementType !== pattern))}
              </>
            ) : candidates.length === 0 ? (
              <Text style={styles.pickerHint}>No exercises match.</Text>
            ) : (
              candidates.map(row)
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

// The pre-drop load to log on a round done at the easier load — only while
// the athlete is still on it (not undone, not changed by hand).
function adjustedFromFor(drop: RoundDrop | undefined, weight: number, level: LevelStep | undefined, band: number): ExerciseLog["adjustedFrom"] {
  if (!drop?.undo) return undefined
  if (drop.band != null && band === drop.band && drop.undo.band != null) return { band: comboId(BAND_LADDER[drop.undo.band]) }
  if (drop.weight != null && weight === drop.weight) return { weight: String(drop.undo.weight) }
  if (drop.level && level?.exerciseId === drop.level.exerciseId) return { levelId: drop.undo.level?.exerciseId || undefined }
  return undefined
}

// ─── Exercise Photo (shown directly, not behind a tap) ────────────────────────

// ─── Exercise Notes (text-only fallback, no photo to show by default) ────────

// ─── Screen scaffolding (same look as Home / Plan) ───────────────────────────

// The target as the running screens show it: the number big ("8–12", "30")
// and what it counts in words ("Reps · each side").
function targetParts(ex: RepExercise | BothSidesExercise): { big: string; unit: string } {
  const range = ex.reps.match(/\d+(\s*[-–]\s*\d+)?/)?.[0]
  const big = range ? range.replace(/\s*[-–]\s*/, "–") : ex.reps.trim() || "—"
  return { big, unit: `${isTimedExercise(ex) ? "Seconds" : "Reps"}${ex.type === "both_sides" ? " · each side" : ""}` }
}

// 90 → "1:30", 60 → "1 min", 45 → "45 s".
function formatRest(secs: number): string {
  if (secs < 60) return `${secs} s`
  const m = Math.floor(secs / 60)
  const r = secs % 60
  return r ? `${m}:${String(r).padStart(2, "0")}` : `${m} min`
}

// ─── Reps / both-sides exercise: the set screen → (hold) → Done ─────────────
// Federico's canvas (2026-12-08). The set screen: photo, name, REPS | LOAD
// (Change opens the load sheet), Done. Nothing is logged during the set: the
// rest after the round has a card per exercise with a wheel for the reps
// (on the target's middle) and an optional effort. Timed: Start runs the
// hold as Left | Right columns by itself (components/sc/HoldColumns.tsx);
// the seconds it measured go to the rest's card. Edge Lifts, round 1:
// weights or scale → (scale setup) → "Last time you did 48 kg" → warm-up as
// rising columns → warm-up holds and rests → the main set.

type Side = "left" | "right"
type Step = "set" | "pullupTest" | "bandTest" | "choose" | "scaleSetup" | "confirm" | "warmupSummary" | "warmup" | "warmupRest" | "timer"

interface LoggedExerciseUIProps {
  exercise: RepExercise | BothSidesExercise
  levelChain?: ResolvedChain
  weightUnit: WeightUnit
  onWeightUnitChange: (u: WeightUnit) => void
  initialWeight?: string
  initialLevel?: LevelStep
  // Band-assisted (utils/bands.ts): the band to start on (ladder index,
  // -1 = none yet → the guided test), the one planned from last time, and
  // where a test result goes.
  initialBand: number
  suggestedBand?: number
  onBandFound: (idx: number) => void
  // Pull-up assessment: the saved result, whether round 1 asks for it, and
  // where a new result goes.
  pullupTest?: PullupTestResult
  needsPullupTest?: boolean
  pullupRetest?: boolean     // the athlete has a result: this is the 6-week retest (skippable)
  onPullupTestDone: (r: PullupTestResult) => void
  suggestionNote?: string
  suggestionDetail?: string   // what the note is based on
  roundDrop?: RoundDrop
  onPickEasier?: () => void
  swapNote?: string        // set while swapped for another exercise
  onUndoSwap?: () => void
  setting?: ExerciseSetting  // adjustable setting: the coach's hints
  initialHardest?: boolean   // the "hardest setting" switch to start on
  /** Round 1 with a max: the warm-up for a main-set weight (Edge Lifts, Max Hangs). */
  warmupFor?: (weight: number) => WarmupSet[]
  noMax?: boolean          // Edge Lifts / Max Hangs, round 1, and the athlete has no max yet
  grip?: string            // Max Hangs: the edge size it's done on
  scaleOffered?: boolean   // Edge Lifts on a build with Bluetooth: the portable scale can be used
  /** Round 1: Edge Lifts ask weights or scale first. */
  firstRound?: boolean
  initialLog?: Omit<ExerciseLog, "round">  // a set already done (Back): reopens on its set screen
  onDone: (log: Omit<ExerciseLog, "round">) => void
}

function LoggedExerciseUI({
  exercise, levelChain, weightUnit, onWeightUnitChange, initialWeight, initialLevel, initialBand, suggestedBand, onBandFound, pullupTest, needsPullupTest, pullupRetest, onPullupTestDone, suggestionNote, suggestionDetail,
  roundDrop, onPickEasier, swapNote, onUndoSwap, setting, initialHardest, warmupFor, noMax, grip, scaleOffered, firstRound, initialLog, onDone,
}: LoggedExerciseUIProps) {
  const sides = exercise.type === "both_sides"
  const isTimed = exercise.unit === "seconds"
  const isLevelMode = !!levelChain
  const target = targetFor(exercise.focus, exercise.reps, isTimed ? "seconds" : "reps")
  const timerTarget = targetNumber(exercise.reps)
  const parts = targetParts(exercise)
  const startWeight = parseFloat(initialWeight ?? "") || 0
  // With no suggested level (no history yet), start on the prescribed step.
  const startLevel = initialLevel ?? (levelChain ? levelChain.chain[levelChain.prescribedIdx] : undefined)
  const weightStep = 0.5
  // A redo starts from what that set was done at, not from the next
  // round's prefill (a drop may have moved it since).
  const num = (v?: string) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? n : null }
  const redo = initialLog
  const redoLevel = redo && levelChain
    ? levelChain.chain.find((l) => (redo.levelId ? l.exerciseId === redo.levelId : l.name === redo.exerciseName))
    : undefined
  const redoBand = redo?.band != null ? ladderIndexOf(redo.band) : -1

  // One load for the exercise (both sides included) — it's set before lifting.
  const [weight, setWeight] = useState<number>(redo ? num(redo.weight ?? redo.weightLeft) ?? 0 : startWeight)
  const [level, setLevel] = useState<LevelStep | undefined>(redoLevel ?? startLevel)
  const [band, setBand] = useState<number>(redoBand >= 0 ? redoBand : initialBand)
  // Fresh result from this exercise (a retest's starts empty: the old one
  // is what's being redone).
  const [testResult, setTestResult] = useState<PullupTestResult | undefined>(pullupRetest ? undefined : pullupTest)
  const [retestSkipped, setRetestSkipped] = useState(false)
  // After the band finder couldn't reach the range even with the most help.
  const [fallbackNote, setFallbackNote] = useState<string | null>(null)
  const askPullupTest = !!needsPullupTest && !testResult && !retestSkipped
  // Set in the load sheet, like the load: the app can't measure the setting,
  // so the athlete says when they're on the hardest one.
  const [hardest, setHardest] = useState(redo?.atHardestSetting ?? !!initialHardest)
  const [loadOpen, setLoadOpen] = useState(false)
  // Warm-up: which hold is up (or which one the rest leads to).
  const [warmIdx, setWarmIdx] = useState(0)
  const [warmedUp, setWarmedUp] = useState(!!initialLog)   // a redo was warmed up already
  const [warmupSkipped, setWarmupSkipped] = useState(false)
  const ramp = warmupFor ? warmupFor(weight) : []
  const hasWarmup = ramp.length > 0
  const warmupDue = hasWarmup && !warmedUp && !warmupSkipped
  // Edge Lifts on the portable scale (components/scale/ScaleViews.tsx).
  const scaleShown = !!scaleOffered && isTimed
  const scaleEnabled = useScaleEnabled()
  const onScale = scaleShown && scaleEnabled
  const toKg = (w: number) => (weightUnit === "kg" ? w : convertWeight(w, weightUnit, "kg"))
  // On the scale: needs a weight to pull to and a hold length.
  const scaleHold = onScale && weight > 0 && timerTarget > 0

  const [dropUndone, setDropUndone] = useState(false)
  const activeDrop = roundDrop && !dropUndone ? roundDrop : undefined
  function undoDrop() {
    if (roundDrop?.undo?.band != null) setBand(roundDrop.undo.band)
    if (roundDrop?.undo?.weight != null) setWeight(roundDrop.undo.weight)
    if (roundDrop?.undo?.level) setLevel(roundDrop.undo.level)
    setDropUndone(true)
  }
  // The suggestion (why the load moved since last time) shows in the load
  // sheet while the load is still the suggested one.
  const stillMatchesSuggestion = (isLevelMode ? level?.exerciseId === startLevel?.exerciseId && weight === startWeight : weight === startWeight)
    && band === initialBand
  const activeSuggestionNote = stillMatchesSuggestion ? suggestionNote : undefined

  // The displayed/logged identity — once in level mode, this exercise IS
  // whichever level is selected, not the container it was authored under.
  const displayName = isLevelMode && level ? level.name : exercise.name
  // A weighted ladder step (Weighted pull-ups) carries a weight too.
  const usesWeight = !isLevelMode || isWeightedStep(displayName)
  // Band-assisted (by the name actually done). Needs a focus: the test aims at its rep range.
  const bandFocus = exercise.focus && isBandAssisted(displayName) ? exercise.focus : undefined
  const needsBandTest = !!bandFocus && band < 0
  const weightText = (w: number) => (w > 0 ? `${grip ? "+" : ""}${w} ${weightUnit}` : "Bodyweight")
  const loadLabel = bandFocus && band >= 0 ? comboLabel(BAND_LADDER[band])
    : usesWeight && weight > 0 ? weightText(weight) : undefined

  // Where round 1 starts: a test, Edge Lifts' choice, the weight to confirm,
  // or the set screen.
  const chooseFirst = scaleShown && !!firstRound && !redo
  const confirmFirst = !!warmupFor && !redo && startWeight > 0
  const afterSetup = (): Step => (confirmFirst ? "confirm" : warmupDue ? "warmupSummary" : "set")
  const [step, setStep] = useState<Step>(() =>
    redo ? "set"
    : askPullupTest ? "pullupTest"
    : needsBandTest ? "bandTest"
    : chooseFirst ? "choose"
    : confirmFirst ? "confirm"
    : warmupDue ? "warmupSummary"
    : "set",
  )
  const [how, setHow] = useState<EdgeHow>(scaleEnabled ? "scale" : "weights")

  // The set as done, with the reps on the target's middle (the rest's card
  // starts there) or the seconds the hold measured.
  function record(measured?: HoldResult, forces?: Partial<Record<Side, ScaleHoldResult>>) {
    const mid = target ? middleOf(target.low, target.high) : timerTarget || 10
    const left = measured ? measured.left : mid
    const right = measured ? measured.right ?? measured.left : mid
    const w = usesWeight && weight > 0 ? String(weight) : undefined
    const forceText = (r: ScaleHoldResult) =>
      `${r.avgKg != null ? `avg ${forceLabel(r.avgKg, weightUnit)}` : "no force on target"} · peak ${forceLabel(r.peakKg, weightUnit)}`
    const logSides: Side[] = sides ? ["left", "right"] : ["left"]
    const scaleNote = forces && logSides.some((s) => forces[s])
      ? `Scale: ${logSides.filter((s) => forces[s]).map((s) => `${sides ? (s === "left" ? "left " : "right ") : ""}${forceText(forces[s]!)}`).join("; ")}`
      : redo?.notes
    const base = {
      exerciseIndex: 0,
      exerciseName: displayName,
      weightUnit,
      // "" = an id-less fallback step; log it as no id so name matching works.
      levelId: isLevelMode ? level?.exerciseId || undefined : undefined,
      ...(bandFocus && band >= 0 ? { band: comboId(BAND_LADDER[band]) } : {}),
      // A redo keeps the easier round its first log recorded.
      adjustedFrom: activeDrop ? adjustedFromFor(activeDrop, weight, level, band) : redo?.adjustedFrom,
      ...(setting ? { atHardestSetting: hardest } : {}),
      ...(grip ? { edge: grip } : {}),
      ...(scaleNote ? { notes: scaleNote } : {}),
    }
    onDone(sides
      ? { ...base, repsLeft: String(left), repsRight: String(right), weightLeft: w, weightRight: w }
      : { ...base, repsCompleted: String(left), weight: w })
  }

  // The load sheet: weight, band, ladder step and setting in one place.
  const sheetTitle = bandFocus ? "Band" : isLevelMode && !usesWeight ? "Level" : "Load"
  const loadSheet = (
    <LoadSheet
      visible={loadOpen}
      onClose={() => setLoadOpen(false)}
      name={displayName}
      title={sheetTitle}
      reason={activeSuggestionNote ? [activeSuggestionNote, suggestionDetail].filter(Boolean).join("\n") : undefined}
    >
      {!!levelChain && (
        <LevelPicker levelChain={levelChain} value={level?.exerciseId} suggested={initialLevel?.exerciseId} onChange={setLevel} />
      )}
      {usesWeight && !bandFocus && (
        <WeightStepper weight={weight} unit={weightUnit} step={weightStep} onChange={setWeight} onUnit={onWeightUnitChange} />
      )}
      {!!bandFocus && !needsBandTest && (
        <BandPicker value={band} suggested={suggestedBand} onChange={setBand} onRetest={() => { setLoadOpen(false); setStep("bandTest") }} />
      )}
      {!!setting && <SettingCard setting={setting} hardest={hardest} onChange={setHardest} />}
    </LoadSheet>
  )

  // ── Pull-up assessment ──
  if (step === "pullupTest") {
    return (
      <PullupTestUI
        exercise={exercise}
        name={displayName}
        onSkip={pullupRetest ? () => { setRetestSkipped(true); setStep("set") } : undefined}
        onDone={(r) => {
          onPullupTestDone(r)
          setTestResult(r)
          const focus = exercise.focus
          const at = levelChain && focus ? stepForVariation(levelChain.chain, variationFor(focus, r)) : -1
          if (at >= 0) setLevel(levelChain!.chain[at])
          // Band-assisted today and no band yet → straight to the band finder.
          setStep(at >= 0 && isBandAssisted(levelChain!.chain[at].name) && band < 0 ? "bandTest" : "set")
        }}
        onCancel={() => setStep("set")}
      />
    )
  }

  // ── Band test ──
  if (step === "bandTest" && bandFocus) {
    return (
      <BandTestUI
        exercise={exercise}
        name={displayName}
        focus={bandFocus}
        start={band >= 0 ? band : testResult ? bandStartFor(bandFocus, testResult) : DEFAULT_START_INDEX}
        onFound={(i, reason) => {
          setBand(i)
          onBandFound(i)
          // Short of the range even with the most help: the step below the
          // bands today, if the ladder has one; otherwise the most help and
          // as many clean reps as they can.
          if (reason === "max_help" && levelChain) {
            const easier = easierThanBands(levelChain.chain)
            if (easier >= 0) {
              setLevel(levelChain.chain[easier])
              setFallbackNote(`Not in range yet even with ${comboLabel(BAND_LADDER[i])}: ${levelChain.chain[easier].name} today.`)
            } else {
              setFallbackNote(`Not in range yet even with ${comboLabel(BAND_LADDER[i])}: as many clean reps as you can.`)
            }
          }
          setStep("set")
        }}
        onCancel={() => setStep("set")}
      />
    )
  }

  // ── Edge Lifts: weights or scale ──
  if (step === "choose") {
    return (
      <EdgeChoose
        name={displayName}
        photoUri={exercise.photoUri}
        value={how}
        onChange={setHow}
        onNext={() => {
          setScaleEnabled(how === "scale")
          setStep(how === "scale" ? "scaleSetup" : afterSetup())
        }}
      />
    )
  }
  if (step === "scaleSetup") {
    return (
      <ScaleSetup
        name={displayName}
        unit={weightUnit}
        onNext={() => setStep(afterSetup())}
        onWeights={() => { setScaleEnabled(false); setHow("weights"); setStep(afterSetup()) }}
      />
    )
  }

  // ── "Last time you did 48 kg" ──
  if (step === "confirm") {
    return (
      <>
        <EdgeConfirm
          name={displayName}
          photoUri={exercise.photoUri}
          how={scaleShown ? (onScale ? "scale" : "weights") : undefined}
          weight={weight}
          last={startWeight}
          unit={weightUnit}
          sign={grip ? "+" : undefined}
          onChange={() => setLoadOpen(true)}
          onUse={() => setStep(warmupDue ? "warmupSummary" : "set")}
        />
        {loadSheet}
      </>
    )
  }

  // ── Warm up first ──
  if (step === "warmupSummary" && hasWarmup) {
    return (
      <WarmupSummary
        name={displayName}
        photoUri={exercise.photoUri}
        how={scaleShown ? (onScale ? "scale" : "weights") : undefined}
        sets={ramp}
        unit={weightUnit}
        sides={sides}
        restSecs={EDGE_WARMUP.restSecs}
        onStart={() => { setWarmIdx(0); setStep("warmup") }}
        onSkip={() => { setWarmupSkipped(true); setStep("set") }}
      />
    )
  }

  // The warm-up as bars on top of the holds (the main set's bar after it).
  const strip = (now: number, main: boolean): StripBar[] => hasWarmup && (main ? warmedUp : true)
    ? [
        ...ramp.map((w, i): StripBar => ({ label: w.weight > 0 ? `${w.weight}` : "BW", state: main || i < now ? "done" : i === now ? "now" : "todo" })),
        ...(main ? [{ label: `${weight} main`, state: "now" as const, main: true }] : []),
      ]
    : []

  // ── Warm-up hold ──
  if (step === "warmup" && hasWarmup) {
    const set = ramp[Math.min(warmIdx, ramp.length - 1)]
    const kicker = `Warm-up ${warmIdx + 1} of ${ramp.length}`
    const done = () => setStep("warmupRest")
    return onScale && set.weight > 0 ? (
      <ScaleHoldColumns
        key={`w${warmIdx}`}
        kicker={`${kicker} · on the scale`}
        strip={strip(warmIdx, false)}
        targetKg={toKg(set.weight)}
        secs={set.secs}
        sides={sides}
        unit={weightUnit}
        onDone={done}
      />
    ) : (
      <HoldColumns
        key={`w${warmIdx}`}
        kicker={kicker}
        strip={strip(warmIdx, false)}
        target={set.secs}
        sides={sides}
        kg={weightText(set.weight)}
        word={grip ? "Hang" : "Hold"}
        onDone={done}
      />
    )
  }

  // ── Rest after a warm-up hold ──
  if (step === "warmupRest" && hasWarmup) {
    const last = warmIdx >= ramp.length - 1
    const next = last ? undefined : ramp[warmIdx + 1]
    return (
      <WarmupRestScreen
        key={warmIdx}
        secs={last ? EDGE_WARMUP.lastRestSecs : EDGE_WARMUP.restSecs}
        title={last ? "Main set next" : `Warm-up ${warmIdx + 2} of ${ramp.length} next`}
        card={
          <NextCard
            photoUri={exercise.photoUri}
            title={last ? displayName : `Warm-up ${warmIdx + 2} of ${ramp.length}`}
            meta={last ? undefined : weightText(next!.weight)}
            cols={last
              ? [{ label: "Hold", value: `${timerTarget} s` }, { label: grip ? "Added" : "Load", value: weightText(weight) }]
              : [{ label: "Hold", value: `${next!.secs} s` }, ...(sides ? [{ label: "Each side", value: "L + R" }] : [])]}
          />
        }
        onSkipWarmup={last ? undefined : () => { setWarmedUp(true); setStep("set") }}
        onDone={() => {
          if (last) {
            setWarmedUp(true)
            setStep("set")
          } else {
            setWarmIdx((i) => i + 1)
            setStep("warmup")
          }
        }}
      />
    )
  }

  // ── The hold (timed) ──
  if (step === "timer" && isTimed) {
    const main = hasWarmup && warmedUp
    if (scaleHold) {
      return (
        <ScaleHoldColumns
          kicker={main ? "Main set · on the scale" : `${displayName} · on the scale`}
          strip={strip(ramp.length, true)}
          targetKg={toKg(weight)}
          secs={timerTarget}
          sides={sides}
          unit={weightUnit}
          onDone={(r) => record(r, r.forces)}
        />
      )
    }
    return (
      <HoldColumns
        kicker={main ? "Main set" : displayName}
        strip={strip(ramp.length, true)}
        target={timerTarget}
        sides={sides}
        kg={usesWeight && weight > 0 ? weightText(weight) : loadLabel}
        word={grip ? "Hang" : "Hold"}
        onDone={(r) => record(r)}
      />
    )
  }

  // ── The set screen ──
  const notes: SetNote[] = []
  if (activeDrop) {
    notes.push({
      text: activeDrop.note,
      action: activeDrop.undo ? { label: "Undo", onPress: undoDrop }
        : activeDrop.pickEasier && onPickEasier ? { label: "Pick another", onPress: onPickEasier } : undefined,
    })
  }
  if (swapNote && onUndoSwap) notes.push({ text: swapNote, action: { label: "Undo", onPress: onUndoSwap } })
  if (noMax) notes.push({ text: grip ? `No max yet on ${grip}. Warm up by feel today.` : "No max yet. Warm up by feel today." })
  if (fallbackNote) notes.push({ text: fallbackNote })
  if (askPullupTest) notes.push({ text: pullupRetest ? "Time to test your pull-ups again." : "A short test picks your pull-up.", action: { label: "Start it", onPress: () => setStep("pullupTest") } })
  if (needsBandTest) notes.push({ text: "No band yet: a short test finds it.", action: { label: "Start it", onPress: () => setStep("bandTest") } })
  const amount = isTimed ? `${parts.big}s` : parts.big
  const load = bandFocus ? (band >= 0 ? comboLabel(BAND_LADDER[band]) : "None yet")
    : usesWeight ? weightText(weight)
    : isLevelMode && levelChain ? (() => {
        const at = level ? levelChain.chain.findIndex((l) => l.exerciseId === level.exerciseId && l.name === level.name) : -1
        return at >= 0 ? `Step ${at + 1} of ${levelChain.chain.length}` : undefined
      })()
    : undefined
  const canChange = (usesWeight && !bandFocus) || (!!bandFocus && !needsBandTest) || isLevelMode || !!setting
  return (
    <>
      <ScSetScreen
        name={displayName}
        photoUri={exercise.photoUri}
        kicker={hasWarmup && warmedUp && !redo ? "Warm-up done · main set" : undefined}
        amountLabel={isTimed ? (grip ? "Hang" : "Hold") : "Reps"}
        amount={amount}
        loadLabel={bandFocus ? "Band" : grip ? "Added" : isLevelMode && !usesWeight ? "Level" : "Load"}
        load={load}
        onChangeLoad={canChange ? () => setLoadOpen(true) : undefined}
        notes={notes}
        details={{
          chips: [
            `${parts.big}${isTimed ? " s" : " reps"}`,
            ...(load ? [load] : []),
            ...(grip ? [`${grip} edge`] : []),
            ...(sides ? ["each side"] : []),
          ],
          notes: exercise.notes,
        }}
        footer={isTimed
          ? { label: "Start", icon: "play", onPress: () => setStep("timer") }
          : { label: "Done", icon: "checkmark", onPress: () => record() }}
      />
      {loadSheet}
    </>
  )
}

/** The rest between warm-up holds: the next hold's card; the time is the header's pill. */
function WarmupRestScreen({ secs, title, card, onDone, onSkipWarmup }: {
  secs: number; title: string; card: React.ReactNode; onDone: () => void; onSkipWarmup?: () => void
}) {
  useTimedRest(secs, onDone)
  return (
    <NextRest
      kicker="Rest · warm-up"
      title={title}
      card={card}
      footer={{ label: "Skip rest", onPress: onDone }}
      link={onSkipWarmup ? { label: "Skip the warm-up", onPress: onSkipWarmup } : undefined}
    />
  )
}

// ─── Edge Lifts warm-up and max test (utils/edgeWarmup.ts) ────────────────────

// The athlete's max from their `users` row (kg; null = none yet), kept on
// the device too; when the row can't be read, the device's copy
// (undefined = no copy either).
async function readEdgeMax(userId: string): Promise<number | null | undefined> {
  const me = await withTimeout(getUsers(userId), PREFILL_TIMEOUT_MS).catch(() => null)
  if (!me) return loadCachedEdgeMax(userId)
  const max = currentMax(me as any)
  saveCachedEdgeMax(userId, max)
  return max
}

// The athlete's band combos from their `users` row, kept on the device too;
// when the row can't be read, the device's copy. A combo found offline
// (device copy has a focus the row lacks) isn't lost: the device wins for it.
// …and the pull-up assessment the same way (the newer one wins).
async function readPullupProfile(userId: string): Promise<{ bands: SavedBands; test: SavedPullupTest | null }> {
  const [me, cached, cachedTest] = await Promise.all([
    withTimeout(getUsers(userId), PREFILL_TIMEOUT_MS).catch(() => null),
    loadCachedBands(userId),
    loadCachedPullupTest(userId),
  ])
  if (!me) return { bands: cached ?? {}, test: cachedTest ?? null }
  const bands = { ...parseSavedBands((me as any).bandCombos), ...(cached ?? {}) }
  saveCachedBands(userId, bands)
  const rowTest = parsePullupTest((me as any).pullupTest)
  const test = !rowTest ? cachedTest ?? null : !cachedTest || rowTest.date >= cachedTest.date ? rowTest : cachedTest
  if (test) saveCachedPullupTest(userId, test)
  return { bands, test }
}

// The athlete's Max Hangs log, the same way (undefined = neither the row
// nor a device copy).
async function readHangLog(userId: string): Promise<HangMaxEntry[] | undefined> {
  const me = await withTimeout(getUsers(userId), PREFILL_TIMEOUT_MS).catch(() => null)
  if (!me) return loadCachedHangLog(userId)
  const log = parseHangLog((me as any).hangMaxLog)
  saveCachedHangLog(userId, log)
  return log
}

// The Max Hangs test (homework the coach sends for one edge), try by try:
// set the load → 10 s hang on the hold timer → held: how hard was it? /
// let go early: a mistake (same load again) or too hard? → rest → the
// next load (utils/maxHangs.ts nextHangTry). Ends on the heaviest load held,
// saved as the edge's max. Can't hang bodyweight on the edge → offers the
// next bigger one (its max is saved for that edge instead).
type HangTestStep = "set" | "hang" | "held" | "failed" | "rest" | "summary"

function HangTestUI({ exercise, userId, hangLog, weightUnit, onSaved, onDone }: {
  exercise: RepExercise | BothSidesExercise
  userId?: string
  hangLog: HangMaxEntry[] | undefined
  weightUnit: WeightUnit
  onSaved: (edge: string, kg: number) => void
  onDone: (log: Omit<ExerciseLog, "round">) => void
}) {
  const t = usePaper()
  const [edge, setEdge] = useState(hangEdgeOf(exercise))
  const lastMaxKg = hangLog ? hangMaxFor(hangLog, edge) : null
  // Start a bit under the last max (or at bodyweight) — the test builds up.
  const startFor = (maxKg: number | null) => maxKg ? Math.max(0, convertWeight(maxKg, "kg", weightUnit) - HANG_TEST_JUMP[weightUnit].easy) : 0
  const [tries, setTries] = useState<HangTry[]>([])
  const [weight, setWeight] = useState(() => startFor(lastMaxKg))
  const [secs, setSecs] = useState(0)
  const [step, setStep] = useState<HangTestStep>("set")
  const [result, setResult] = useState<HangTestNext | null>(null)
  const [saving, setSaving] = useState(false)
  const [loadOpen, setLoadOpen] = useState(false)
  const hold = MAX_HANGS.holdSecs
  const best = bestHeld(tries)

  function record(t: HangTry) {
    const all = [...tries, t]
    setTries(all)
    const next = nextHangTry(all, weightUnit, edge)
    setResult(next)
    if (next.kind === "try") {
      setWeight(next.weight)
      setStep("rest")
    } else {
      setStep("summary")
    }
  }

  function switchEdge(to: string) {
    setEdge(to)
    setTries([])
    setResult(null)
    setWeight(startFor(hangLog ? hangMaxFor(hangLog, to) : null))
    setStep("set")
  }

  function finish(maxWeight: number | null) {
    onDone({
      exerciseIndex: 0, exerciseName: exercise.name, edge, weightUnit,
      repsCompleted: String(maxWeight != null ? hold : Math.max(0, ...tries.map((t) => t.secs ?? 0))),
      weight: maxWeight != null ? String(maxWeight) : undefined,
      notes: `Max test on ${edge}: ${hangTriesSummary(tries, weightUnit)}`,
    })
  }

  async function save(maxWeight: number) {
    if (!userId) return finish(maxWeight)
    const kg = weightUnit === "kg" ? maxWeight : convertWeight(maxWeight, "lb", "kg")
    setSaving(true)
    try {
      await setHangMax(userId, edge, kg, "test")
      onSaved(edge, kg)
      finish(maxWeight)
    } catch (e: any) {
      setSaving(false)
      Alert.alert("Max not saved", `${e?.message ?? "Couldn't reach the server."} Tell your coach: ${hangLoadLabel(maxWeight, weightUnit)} on ${edge}.`, [
        { text: "Try again", onPress: () => { void save(maxWeight) } },
        { text: "Continue", style: "cancel", onPress: () => finish(maxWeight) },
      ])
    }
  }

  const tryRow = (x: HangTry) => x.held ? `Held${x.effort ? ` · ${EFFORT_LABEL[x.effort]}` : ""}` : `${x.secs ?? 0} s · ${x.reason === "mistake" ? "Mistake" : "Too hard"}`
  const kicker = `Max test · ${edge} · try ${tries.length + 1}`

  // ── Set the load: HANG 10s | ADDED +8 kg ──
  if (step === "set") {
    return (
      <>
        <ScSetScreen
          name={exercise.name}
          photoUri={exercise.photoUri}
          icon="hand-left-outline"
          kicker={kicker}
          amountLabel="Hang"
          amount={`${hold}s`}
          loadLabel="Added"
          load={hangLoadLabel(weight, weightUnit)}
          onChangeLoad={() => setLoadOpen(true)}
          notes={tries.length === 0 ? [{ text: `Warm up by feel first. ${edge} edge.` }] : []}
          details={{
            chips: [`${hold} s hang`, `${edge} edge`, hangLoadLabel(weight, weightUnit)],
            notes: `Each try is a ${hold} s hang on the ${edge} edge, ${formatRest(MAX_HANGS.testRestSecs)} rest between tries. The app picks the next load from how it went. ${SCAPULA_CUE}`,
          }}
          footer={{
            label: "Start", icon: "play", onPress: () => setStep("hang"),
            link: tries.length > 0 ? { label: "End the test here", onPress: () => { setResult(best != null ? { kind: "done", weight: best } : { kind: "bigger_edge", edge: biggerEdge(edge) }); setStep("summary") } } : undefined,
          }}
        />
        <LoadSheet visible={loadOpen} onClose={() => setLoadOpen(false)} name={`${exercise.name} · ${edge}`} title="Added">
          <WeightStepper weight={weight} unit={weightUnit} step={DEFAULT_LOAD_STEP[weightUnit]} onChange={setWeight} onUnit={() => {}} />
        </LoadSheet>
      </>
    )
  }

  // ── The hang: one big column, the tries on top ──
  if (step === "hang") {
    const strip: StripBar[] = [
      ...tries.map((x): StripBar => ({ label: x.weight > 0 ? `+${x.weight}` : "BW", state: x.held ? "done" : "todo" })),
      { label: weight > 0 ? `+${weight}` : "BW", state: "now" },
      { label: "", state: "next" },
    ]
    return (
      <HoldColumns
        kicker={kicker}
        strip={strip}
        target={hold}
        sides={false}
        kg={hangLoadLabel(weight, weightUnit)}
        word="Hang"
        onDone={(r) => { setSecs(r.left); setStep(r.leftEarly ? "failed" : "held") }}
      />
    )
  }

  // ── Held: how hard? / Came off early: what happened? ──
  if (step === "held" || step === "failed") {
    const ok = step === "held"
    const choices: { label: string; onPress: () => void }[] = ok
      ? EFFORTS.map((e) => ({ label: EFFORT_LABEL[e], onPress: () => record({ weight, held: true, secs, effort: e }) }))
      : [
          { label: "A mistake", onPress: () => record({ weight, held: false, secs, reason: "mistake" }) },
          { label: "Too hard", onPress: () => record({ weight, held: false, secs, reason: "too_hard" }) },
        ]
    return (
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
        <Kicker>{kicker}</Kicker>
        <ScTitle size={40} style={{ marginTop: 4 }}>{ok ? "How hard was it?" : `Off at ${secs} s. Why?`}</ScTitle>
        <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 23, color: t.ink, marginTop: 8 }}>
          {ok ? "Max = nothing left in the tank." : "A mistake (grip, slip) gets the same load again."}
        </Text>
        <View style={{ flex: 1 }} />
        <View style={{ gap: 10 }}>
          {choices.map((c) => <OutlineButton key={c.label} label={c.label} onPress={c.onPress} strong />)}
        </View>
      </View>
    )
  }

  // ── Rest before the next try ──
  if (step === "rest" && result?.kind === "try") {
    const why = result.why === "retry" ? "same load" : result.why === "down" ? "lighter" : "heavier"
    return (
      <HangRest
        key={tries.length}
        secs={MAX_HANGS.testRestSecs}
        title={`Try ${tries.length + 1} next · ${why}`}
        card={<NextCard photoUri={exercise.photoUri} title={`${exercise.name} · ${edge}`} cols={[{ label: "Hang", value: `${hold} s` }, { label: "Added", value: hangLoadLabel(result.weight, weightUnit) }]} />}
        onDone={() => setStep("set")}
      />
    )
  }

  // ── Summary: the max, big, and the tries ──
  const max = result?.kind === "done" ? result.weight : best
  const bigger = result?.kind === "bigger_edge" ? result.edge : null
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <Kicker>{`Your max · ${edge}`}</Kicker>
        <PosterHeadline size={max != null ? 110 : 64} wordPerLine={false} numberOfLines={2} style={{ marginTop: 8 }}>
          {max != null ? (max > 0 ? `+${max} ${weightUnit}` : "Bodyweight") : "No hang yet"}
        </PosterHeadline>
        <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 23, color: t.ink, marginTop: 12 }}>
          {max != null ? `The heaviest load you held ${hold} s.`
            : bigger ? `Bodyweight was too hard on this edge. Rest, then test the ${bigger} edge.` : "Tell your coach how it went."}
        </Text>
        {tries.length > 0 && (
          <>
            <Kicker style={{ marginTop: 26 }}>Tries</Kicker>
            <View style={{ marginTop: 6 }}>
              {tries.map((x, i) => <TestRow key={i} n={i + 1} left={hangLoadLabel(x.weight, weightUnit)} right={tryRow(x)} />)}
            </View>
          </>
        )}
      </ScrollView>
      {max != null ? (
        <ScFooter label={saving ? "Saving…" : "Save"} icon="checkmark" onPress={() => { if (!saving) void save(max) }} />
      ) : bigger ? (
        <ScFooter label={`Try the ${bigger} edge`} icon="arrow-forward" onPress={() => switchEdge(bigger)}>
          <Link label="Finish without a max" onPress={() => finish(null)} align="center" />
        </ScFooter>
      ) : (
        <ScFooter label="Finish" icon="checkmark" onPress={() => finish(null)} />
      )}
    </View>
  )
}

function HangRest({ secs, title, card, onDone }: { secs: number; title: string; card: React.ReactNode; onDone: () => void }) {
  useTimedRest(secs, onDone)
  return <NextRest kicker="Rest · max test" title={title} card={card} footer={{ label: "Skip rest", onPress: onDone }} />
}

// The max test (homework the coach sends, done together): each try runs on
// the usual hold timer (fixed to the test's length; "Redo hold" for the
// next try), then the athlete logs the heaviest weight held and it becomes
// their max.
function MaxTestUI({ exercise, scaleOffered, userId, currentMaxKg, weightUnit, onSaved, onDone }: {
  exercise: RepExercise | BothSidesExercise
  scaleOffered?: boolean  // Edge Lifts on a build with Bluetooth: the test can run on the portable scale
  userId?: string
  currentMaxKg: number | null | undefined
  weightUnit: WeightUnit
  onSaved: (kg: number) => void
  onDone: (log: Omit<ExerciseLog, "round">) => void
}) {
  const t = usePaper()
  const start = currentMaxKg ? convertWeight(currentMaxKg, "kg", weightUnit) : 0
  const [weight, setWeight] = useState(start)
  const [saving, setSaving] = useState(false)
  const secs = EDGE_WARMUP.testHoldSecs
  // On the portable scale: max pulls of the test's length; the best
  // average force becomes the max (utils/scale/hold.ts).
  const scaleEnabled = useScaleEnabled()
  const onScale = !!scaleOffered && scaleEnabled
  const [how, setHow] = useState<EdgeHow>(scaleEnabled ? "scale" : "weights")
  const [step, setStep] = useState<"choose" | "setup" | "set" | "hold" | "pull" | "save">(scaleOffered ? "choose" : "set")
  // Weights: each try's load and whether it was held the full time.
  const [held, setHeld] = useState<{ weight: number; held: boolean }[]>([])
  // Scale: each pull's average and peak.
  const [tries, setTries] = useState<MaxTry[]>([])
  const [letGo, setLetGo] = useState(false)
  const [loadOpen, setLoadOpen] = useState(false)
  const best = onScale ? (bestTry(tries)?.avg ?? null) : held.filter((h) => h.held).reduce<number | null>((m, h) => (m == null || h.weight > m ? h.weight : m), null)
  const [saveWeight, setSaveWeight] = useState(0)
  const triesNote = tries.map((x, i) => `try ${i + 1} avg ${forceLabel(x.avg, weightUnit)}, peak ${forceLabel(x.peak, weightUnit)}`).join("; ")
  const stepKg = weightUnit === "kg" ? 2 : 5

  function finish(w: number) {
    onDone({
      exerciseIndex: 0, exerciseName: exercise.name, repsCompleted: String(secs), weight: String(w), weightUnit,
      ...(onScale && tries.length ? { notes: `Max test on the scale: ${triesNote}` } : {}),
    })
  }
  async function save(w: number) {
    if (!(w > 0)) return
    if (!userId) return finish(w)
    const kg = weightUnit === "kg" ? w : convertWeight(w, "lb", "kg")
    setSaving(true)
    try {
      await setEdgeLiftMax(userId, kg, "test")
      onSaved(kg)
      finish(w)
    } catch (e: any) {
      setSaving(false)
      Alert.alert("Max not saved", `${e?.message ?? "Couldn't reach the server."} Tell your coach: ${w} ${weightUnit}.`, [
        { text: "Try again", onPress: () => { void save(w) } },
        { text: "Continue", style: "cancel", onPress: () => finish(w) },
      ])
    }
  }
  const toSave = (w: number | null) => { setSaveWeight(w ?? weight); setStep("save") }

  if (step === "choose") {
    return (
      <EdgeChoose
        name={`${exercise.name} · max test`}
        photoUri={exercise.photoUri}
        value={how}
        onChange={setHow}
        onNext={() => { setScaleEnabled(how === "scale"); setStep(how === "scale" ? "setup" : "set") }}
      />
    )
  }
  if (step === "setup") {
    return <ScaleSetup name={exercise.name} unit={weightUnit} onNext={() => setStep("pull")} onWeights={() => { setScaleEnabled(false); setStep("set") }} />
  }

  // Scale: one pull as hard as possible, then the save screen (pull again from there).
  if (step === "pull" && onScale) {
    const strip: StripBar[] = [
      ...tries.map((x): StripBar => ({ label: `${fmtKg(x.avg, weightUnit)}`, state: "done" })),
      { label: "now", state: "now" },
      { label: "", state: "next" },
    ]
    return (
      <ScaleMaxPull
        key={tries.length}
        kicker={`Max test · on the scale · try ${tries.length + 1}`}
        strip={strip}
        secs={secs}
        unit={weightUnit}
        bestKg={bestTry(tries)?.avg ?? null}
        onDone={(r) => {
          let all = tries
          if (r.endedEarly || r.avgKg == null) setLetGo(true)
          else {
            all = [...tries, { avg: r.avgKg, peak: r.peakKg }]
            setTries(all)
            setLetGo(false)
          }
          const b = bestTry(all)
          toSave(b ? roundForce(convertWeight(b.avg, "kg", weightUnit), DEFAULT_LOAD_STEP[weightUnit]) : null)
        }}
      />
    )
  }

  // Weights: one hold at the try's load, as one big column.
  if (step === "hold") {
    const strip: StripBar[] = [
      ...held.map((h): StripBar => ({ label: `${h.weight}`, state: h.held ? "done" : "todo" })),
      { label: `${weight}`, state: "now" },
      { label: "", state: "next" },
    ]
    return (
      <HoldColumns
        kicker={`Max test · ${exercise.name} · try ${held.length + 1}`}
        strip={strip}
        target={secs}
        sides={false}
        kg={`${weight} ${weightUnit}`}
        word="Hold it"
        onDone={(r) => {
          const ok = !r.leftEarly
          const all = [...held, { weight, held: ok }]
          setHeld(all)
          if (ok) {
            setWeight((w) => w + stepKg)
            setStep("set")
          } else {
            toSave(all.filter((h) => h.held).reduce<number | null>((m, h) => (m == null || h.weight > m ? h.weight : m), null))
          }
        }}
      />
    )
  }

  // "Heaviest you held 10 s": the wheel, then Save.
  if (step === "save") {
    const unitStep = DEFAULT_LOAD_STEP[weightUnit] < 1 ? 0.5 : 1
    const center = saveWeight || start || 40
    const lo = Math.max(0, Math.floor(center - 20))
    const values = Array.from({ length: Math.round(40 / unitStep) + 1 }, (_, i) => Math.round((lo + i * unitStep) * 10) / 10)
    const value = values.reduce((a, v) => (Math.abs(v - center) < Math.abs(a - center) ? v : a), values[0])
    return (
      <TestLogScreen
        kicker={`Max test · ${exercise.name}`}
        title={onScale ? `Best ${secs} s average` : `Heaviest you held ${secs} s`}
        card={{
          key: "max", name: exercise.name, photoUri: exercise.photoUri,
          meta: `${onScale ? tries.length : held.length} ${(onScale ? tries.length : held.length) === 1 ? "try" : "tries"}`,
          values, value, unit: weightUnit, effort: null, askEffort: false,
        }}
        onChange={setSaveWeight}
        footer={{ label: saving ? "Saving…" : "Save", icon: "checkmark", onPress: () => { if (!saving) void save(saveWeight || value) } }}
      >
        {letGo && <Text style={{ fontFamily: font.body, fontSize: 15, color: t.textMuted, marginTop: 14 }}>{`You let go before ${secs} s: that try doesn't count.`}</Text>}
        <View style={{ marginTop: 14 }}>
          <Link
            label={onScale ? "Pull again (rest 3 min first)" : "One more try (rest 3 min first)"}
            onPress={() => setStep(onScale ? "pull" : "set")}
            align="center"
          />
        </View>
      </TestLogScreen>
    )
  }

  // The try's set screen: HOLD 10s | LOAD (Change); the rest between tries on the pill.
  const last = held[held.length - 1]
  return (
    <>
      {held.length > 0 && <TestRestClock key={held.length} secs={180} />}
      <ScSetScreen
        name={exercise.name}
        photoUri={exercise.photoUri}
        kicker={`Max test · try ${held.length + 1}`}
        amountLabel="Hold"
        amount={`${secs}s`}
        loadLabel="Load"
        load={`${weight} ${weightUnit}`}
        onChangeLoad={() => setLoadOpen(true)}
        notes={last ? [{ text: `${last.weight} ${weightUnit} held. Rest, then go heavier.` }] : currentMaxKg ? [{ text: `Last max: ${start} ${weightUnit}` }] : []}
        details={{ chips: [`${secs} s hold`, `${weight} ${weightUnit}`], notes: exercise.notes }}
        footer={{
          label: "Start", icon: "play", onPress: () => setStep("hold"),
          link: best != null ? { label: "Save my max", onPress: () => toSave(best) } : undefined,
        }}
      />
      <LoadSheet visible={loadOpen} onClose={() => setLoadOpen(false)} name={exercise.name} title="Load">
        <WeightStepper weight={weight} unit={weightUnit} step={DEFAULT_LOAD_STEP[weightUnit]} onChange={setWeight} onUnit={() => {}} />
      </LoadSheet>
    </>
  )
}

// The exercise's adjustable setting on the brief: the coach's hints and the
// athlete's own call on whether they're at the hardest one. Progression
// only moves past the setting once that switch is on (scNext.planNext).
function SettingCard({ setting, hardest, onChange }: { setting: ExerciseSetting; hardest: boolean; onChange: (v: boolean) => void }) {
  const C = useC()
  const styles = useSheet(sheet)
  return (
    <View style={styles.settingCard}>
      <Text style={styles.sectionLabel}>Exercise setup</Text>
      {!!setting.harder && (
        <Text style={styles.settingHint}><Text style={styles.settingHintLabel}>Harder  </Text>{setting.harder}</Text>
      )}
      {!!setting.easier && (
        <Text style={styles.settingHint}><Text style={styles.settingHintLabel}>Easier  </Text>{setting.easier}</Text>
      )}
      <Pressable style={styles.settingSwitchRow} onPress={() => onChange(!hardest)}>
        <Text style={styles.settingSwitchText}>{"I'm on the hardest setup"}</Text>
        <Switch
          value={hardest}
          onValueChange={onChange}
          trackColor={{ false: C.surfaceHigh, true: C.green }}
          thumbColor={C.textPrimary}
        />
      </Pressable>
    </View>
  )
}

// ─── Mobility Exercise UI ─────────────────────────────────────────────────────

// Mobility doesn't progress: no weight, RPE, level or suggestions — the
// athlete does the target and taps Done. Timed ones (isTimedExercise) run on
// the same one-tap hold as other timed exercises (components/sc/ScHold.tsx:
// get ready 5 s, hold, switch sides by itself) to Held, without effort.
// "Log it without the timer" logs the target, as Done did before.
function MobilityExerciseUI({ exercise, swapNote, onUndoSwap, onDone }: {
  exercise: RepExercise | BothSidesExercise
  swapNote?: string
  onUndoSwap?: () => void
  onDone: (log: Omit<ExerciseLog, "round">) => void
}) {
  const isTimed = isTimedExercise(exercise)
  const sides = exercise.type === "both_sides"
  const target = targetNumber(exercise.reps)
  const parts = targetParts(exercise)
  const [holding, setHolding] = useState(false)

  // Mobility is just done: the seconds held (or the reps as prescribed).
  function save(r?: HoldResult) {
    const base = { exerciseIndex: 0, exerciseName: exercise.name }
    if (!isTimed) return onDone({ ...base, repsCompleted: exercise.reps || undefined })
    const v = (n?: number) => String(n ?? target)
    onDone(sides ? { ...base, repsLeft: v(r?.left), repsRight: v(r?.right ?? r?.left) } : { ...base, repsCompleted: v(r?.left) })
  }

  if (holding) {
    return <HoldColumns kicker={exercise.name} target={target} sides={sides} onDone={save} />
  }
  return (
    <ScSetScreen
      name={exercise.name}
      photoUri={exercise.photoUri}
      kicker="Mobility"
      amountLabel={isTimed ? "Hold" : "Reps"}
      amount={isTimed ? `${parts.big}s` : parts.big}
      notes={swapNote && onUndoSwap ? [{ text: swapNote, action: { label: "Undo", onPress: onUndoSwap } }] : []}
      details={{ chips: [`${parts.big}${isTimed ? " s" : " reps"}`, ...(sides ? ["each side"] : [])], notes: exercise.notes }}
      footer={isTimed
        ? { label: "Start", icon: "play", onPress: () => setHolding(true) }
        : { label: "Done", icon: "checkmark", onPress: () => save() }}
    />
  )
}

// ─── 7/3s Exercise UI ─────────────────────────────────────────────────────────

interface SevenThreesUIProps {
  exercise: SevenThreesExercise
  onDone: (log: Omit<ExerciseLog, "round">) => void
}

type SevenThreesPhase = "ready" | "hanging" | "prepare" | "resting"

// 7 s hang / 3 s rest repeaters on the hold screen (components/sc/ScHold.tsx
// HoldFrame): HANG and REST as words, "Series 3 of 6", the big dial (tap to
// pause). Go cue when a hang starts, stop cue when it ends; no ticks (the
// rests are 3 s).
function SevenThreesUI({ exercise, onDone }: SevenThreesUIProps) {
  const [seriesDone, setSeriesDone] = useState(0)
  const [innerPhase, setInnerPhase] = useState<SevenThreesPhase>("ready")
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    preloadCues()
    return () => {
      if (timerRef.current !== null) clearInterval(timerRef.current)
    }
  }, [])

  // The running countdown: when it ends and what runs next. Kept in refs so
  // pause can stash the time left and resume can pick the same step back up.
  const endRef = useRef(0)
  const stepDoneRef = useRef<() => void>(() => {})
  const pausedMsRef = useRef(0)
  const [paused, setPaused] = useState(false)

  function tick() {
    if (timerRef.current !== null) clearInterval(timerRef.current)
    let last = -1
    timerRef.current = setInterval(() => {
      const remaining = Math.ceil((endRef.current - Date.now()) / 1000)
      if (remaining !== last) {
        last = remaining
        if (remaining >= 1 && remaining <= 2) cue.tick()
      }
      if (remaining <= 0) {
        clearInterval(timerRef.current!)
        timerRef.current = null
        setTimeRemaining(0)
        stepDoneRef.current()
      } else {
        setTimeRemaining(remaining)
      }
    }, 100)
  }

  function startTimer(duration: number, next: () => void) {
    endRef.current = Date.now() + duration * 1000
    stepDoneRef.current = next
    setTimeRemaining(duration)
    tick()
  }

  function togglePause() {
    if (paused) {
      endRef.current = Date.now() + pausedMsRef.current
      setPaused(false)
      tick()
    } else {
      if (timerRef.current !== null) clearInterval(timerRef.current)
      timerRef.current = null
      pausedMsRef.current = Math.max(0, endRef.current - Date.now())
      setPaused(true)
    }
  }

  function finish(done: number) {
    if (timerRef.current !== null) clearInterval(timerRef.current)
    timerRef.current = null
    onDone({ exerciseIndex: 0, exerciseName: exercise.name, edge: exercise.edge, seriesDone: done })
  }

  function handleStart() {
    setSeriesDone(0)
    setInnerPhase("prepare")
    startTimer(5, () => {
      cue.go()
      runNextSeries(0)
    })
  }

  function runNextSeries(done: number) {
    setInnerPhase("hanging")
    startTimer(7, () => {
      cue.stop()
      if (done + 1 >= exercise.series) {
        setSeriesDone(done + 1)
        finish(done + 1)
      } else {
        setInnerPhase("resting")
        startTimer(3, () => {
          cue.go()
          const next = done + 1
          setSeriesDone(next)
          runNextSeries(next)
        })
      }
    })
  }

  const name = exercise.name || "7/3s"
  if (innerPhase === "ready") {
    return (
      <ScSetScreen
        name={name}
        photoUri={exercise.photoUri}
        amountLabel="Series"
        amount={String(exercise.series)}
        loadLabel="Edge"
        load={exercise.edge}
        details={{ chips: [`${exercise.series} series`, "7 s hang", "3 s rest", exercise.edge].filter(Boolean), notes: exercise.notes }}
        footer={{ label: "Start", icon: "play", onPress: handleStart }}
      />
    )
  }

  // Running: the series as bars on top, one column with the step's seconds.
  const hanging = innerPhase === "hanging"
  const total = innerPhase === "prepare" ? 5 : hanging ? 7 : 3
  const left = timeRemaining ?? total
  const bars: StripBar[] = Array.from({ length: exercise.series }, (_, i) => ({
    label: `${i + 1}`, state: i < seriesDone ? "done" : i === seriesDone ? "now" : "todo",
  }))
  return (
    <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
      <Kicker>{`${name} · series ${Math.min(seriesDone + 1, exercise.series)} of ${exercise.series}`}</Kicker>
      <View style={{ marginTop: 8 }}><HoldStrip bars={bars} rise={0} /></View>
      <View style={{ flex: 1, flexDirection: "row", marginTop: 14, marginBottom: 16 }}>
        <ActiveColumn
          word={innerPhase === "prepare" ? "Get ready" : hanging ? "Hang" : "Rest"}
          kg={exercise.edge}
          big={String(left)}
          unit="seconds"
          fill={hanging ? (7 - left) / 7 : 0}
          dim={paused || !hanging}
          max={220}
        />
      </View>
      <HoldButtons paused={paused} onPause={togglePause} second={{ label: "End early", onPress: () => finish(seriesDone) }} />
    </View>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sheet = paperSheet((C) => StyleSheet.create({
  // Shared type scale / layout with Home & Plan (LatestWorkoutCard)
  screenContent: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 24, gap: 16 },
  // The Start bar's place on every screen (as BlockIntro / ActiveScreen).
  screenFooter: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, backgroundColor: C.bg },
  sideGlow: { ...StyleSheet.absoluteFillObject },

  introHead: { gap: 4 },
  introTitle: { fontSize: 28, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.5 },
  exRow: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: C.surfaceHigh, borderRadius: 14, padding: 10,
  },
  exRowThumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: C.surface },
  exRowIcon: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(111,207,151,0.12)" },
  exRowName: { fontSize: 15, fontWeight: "600", color: C.textPrimary },
  exRowDetail: { flexShrink: 1, fontSize: 12.5, color: C.textSecondary },
  exRowLoad: { fontSize: 13, fontWeight: "700", color: C.textPrimary, marginTop: 2 },
  warmupRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 14, height: 44, paddingHorizontal: 14 },
  warmupRowNum: { width: 22, fontSize: 14, fontWeight: "700", color: C.textSecondary },
  warmupRowWeight: { flex: 1, fontSize: 17, fontWeight: "800", color: C.textPrimary },
  warmupRowSecs: { fontSize: 17, fontWeight: "700", color: C.textSecondary },
  warmupRowNote: { fontSize: 14, color: C.textSecondary },
  noMaxCard: { gap: 6, backgroundColor: "rgba(254,215,102,0.12)", borderRadius: 14, padding: 12 },
  noMaxTitle: { fontSize: 15, fontWeight: "700", color: C.textPrimary },
  noMaxText: { fontSize: 14, lineHeight: 20, color: C.textSecondary },
  timerSideTitle: { fontSize: 28, fontWeight: "800", color: C.side, letterSpacing: -0.5 },
  alignRight: { textAlign: "right", alignItems: "flex-end" },
  rowReverse: { flexDirection: "row-reverse" },

  exKicker: { fontSize: 12, fontWeight: "700", color: C.green, textTransform: "uppercase", letterSpacing: 0.8 },
  exTargetRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  exFocusDot: { width: 8, height: 8, borderRadius: 4 },
  inputSection: { gap: 10 },
  hairline: { height: StyleSheet.hairlineWidth, backgroundColor: C.border },
  logRows: { gap: 12 },
  ghostStart: { alignItems: "flex-start" },
  sectionLabel: { fontSize: 12, fontWeight: "700", color: C.textMuted, textTransform: "uppercase", letterSpacing: 0.6 },

  roundDropBanner: { gap: 10, width: "100%", backgroundColor: "rgba(254,215,102,0.12)", borderRadius: 14, padding: 12 },
  roundDropTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  swapBanner: { backgroundColor: "rgba(111,207,151,0.10)", borderColor: C.green },
  pickerBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  pickerSheet: { maxHeight: "85%", backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 16 },
  pickerHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pickerTitle: { fontSize: 22, fontWeight: "800", color: C.textPrimary },
  pickerHint: { fontSize: 14, color: C.textSecondary, marginTop: 6, marginBottom: 8 },
  pickerSection: { fontSize: 12, fontWeight: "800", color: C.green, letterSpacing: 1, textTransform: "uppercase", marginTop: 14, marginBottom: 8 },
  pickerRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: C.surface, borderRadius: 16, padding: 10, marginBottom: 8 },
  pickerName: { fontSize: 15, fontWeight: "700", color: C.textPrimary },
  pickerMeta: { fontSize: 12, color: C.textSecondary, marginTop: 2 },
  pickerSearch: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surfaceHigh, borderRadius: 14, paddingHorizontal: 12, height: 44, marginTop: 4 },
  pickerSearchInput: { flex: 1, fontSize: 15, color: C.textPrimary, paddingVertical: 0 },
  pickerChips: { gap: 8, paddingVertical: 12 },
  pickerChip: { paddingHorizontal: 12, height: 34, justifyContent: "center", borderRadius: 999, backgroundColor: C.surfaceHigh },
  pickerChipSelected: { backgroundColor: C.green },
  pickerChipText: { fontSize: 13, fontWeight: "700", color: C.textSecondary },
  pickerChipTextSelected: { color: C.onAccent },
  pickerSheetTall: { height: "85%" },
  scopeRow: { flexDirection: "row", backgroundColor: C.surfaceHigh, borderRadius: 14, padding: 4, gap: 4, marginTop: 10 },
  scopeBtn: { flex: 1, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  scopeBtnSelected: { backgroundColor: C.green },
  scopeText: { fontSize: 14, fontWeight: "700", color: C.textSecondary },
  scopeTextSelected: { color: C.onAccent },
  roundDropText: { flex: 1, fontSize: 14, fontWeight: "600", color: C.textPrimary, lineHeight: 19 },
  roundDropUndo: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: C.surfaceHigh },
  roundDropUndoText: { fontSize: 13, fontWeight: "700", color: C.textPrimary },
  nextTimeCard: { width: "100%", borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border, paddingTop: 16, gap: 12 },
  nextTimeTitle: { fontSize: 12, fontWeight: "800", color: C.green, letterSpacing: 1, textTransform: "uppercase" },
  nextTimeRow: { gap: 2 },
  nextTimeName: { fontSize: 15, fontWeight: "700", color: C.textPrimary },
  nextTimeNote: { fontSize: 14, color: C.textSecondary },
  weightLabelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  unitToggle: { flexDirection: "row", gap: 6 },
  unitChip: { paddingHorizontal: 14, height: 36, justifyContent: "center", borderRadius: 18, backgroundColor: C.surfaceHigh },
  unitChipSelected: { backgroundColor: C.green, borderColor: C.green },
  unitChipText: { fontSize: 14, fontWeight: "700", color: C.textSecondary },
  unitChipTextSelected: { color: C.onAccent },

  // Full-bleed: the negative margin cancels screenContent's side padding.
  exercisePhotoBanner: { marginHorizontal: -16, aspectRatio: 4 / 3, overflow: "hidden", backgroundColor: C.surface },
  exercisePhotoCompact: { borderRadius: 22, borderWidth: 1, borderColor: C.border, overflow: "hidden", backgroundColor: C.surface },
  exercisePhotoExpand44: {
    position: "absolute", top: 8, right: 8, width: 44, height: 44, borderRadius: 22,
    backgroundColor: C.bg, alignItems: "center", justifyContent: "center",
  },
  exercisePhotoFade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 90 },
  exercisePhotoBannerImage: { width: "100%", height: "100%" },
  exercisePhotoBannerLoading: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    alignItems: "center", justifyContent: "center",
  },
  exercisePhotoProgressText: { fontSize: 11, fontWeight: "700", color: C.textPrimary },
  exercisePhotoExpandBadge: {
    position: "absolute", bottom: 8, right: 8, width: 26, height: 26, borderRadius: 13,
    backgroundColor: C.green, alignItems: "center", justifyContent: "center",
  },
  exercisePhotoExpandBadgeHero: { top: 12, right: 12, bottom: undefined },
  exerciseInfoIconWrap: {
    width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
  },
  exercisePhotoModalBackdrop: {
    flex: 1, backgroundColor: "rgba(0,0,0,0.9)", alignItems: "center", justifyContent: "center",
  },
  exercisePhotoFullBackdrop: { flex: 1, backgroundColor: "#000" },
  exercisePhotoCloseBtn: {
    position: "absolute", top: 50, right: 20, width: 40, height: 40, borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center",
  },
  // maxHeight is set inline (a pixel value derived from the window height) —
  // the static value here is just a fallback.
  exerciseInfoSheet: {
    width: "88%", maxHeight: "75%", backgroundColor: C.surface, borderRadius: 16, overflow: "hidden",
  },
  exerciseInfoSheetImage: { width: "100%", height: 220, backgroundColor: C.surfaceHigh },
  exerciseInfoNotesContent: { padding: 20 },
  exerciseInfoNotesText: { fontSize: 15, color: C.textPrimary, lineHeight: 22 },


  input: { width: "100%", borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 12, fontSize: 15, color: C.textPrimary, backgroundColor: C.surfaceHigh },

  miniLabel: { fontSize: 12, fontWeight: "700", color: C.textMuted, textTransform: "uppercase", letterSpacing: 0.6 },

  // − value + stepper
  stepperRow: {
    flexDirection: "row", alignItems: "center", width: "100%",
    backgroundColor: C.surfaceHigh, borderRadius: 14, overflow: "hidden",
  },
  stepperBtn: { width: 60, paddingVertical: 16, alignItems: "center", justifyContent: "center" },
  stepperBtnText: { fontSize: 28, fontWeight: "400", color: C.green },
  stepperValueTouch: {
    flex: 1, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: C.border, borderStyle: "dashed",
  },
  stepperValue: { textAlign: "center", fontSize: 24, fontWeight: "800", color: C.textPrimary },
  stepperInput: {
    flex: 1, textAlign: "center", fontSize: 24, fontWeight: "800", color: C.textPrimary,
    paddingVertical: 16, borderBottomWidth: 2, borderBottomColor: C.green,
  },
  stepperSuffix: { fontSize: 15, fontWeight: "600", color: C.textSecondary },

  restCircle: { alignItems: "center", justifyContent: "center", paddingVertical: 12 },
  restTimerText: { fontSize: 64, fontWeight: "800", color: C.textPrimary, textAlign: "center", fontVariant: ["tabular-nums"] },

  // Timed amount control — stepper box with the hold button on its right
  timerCard: { width: "100%", backgroundColor: C.surfaceHigh, borderRadius: 14, padding: 12, gap: 12 },
  timerLengthRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  timerAdjustBtn: { width: 64, height: 40, borderRadius: 12, backgroundColor: C.surface, alignItems: "center", justifyContent: "center" },
  timerAdjustText: { fontSize: 14, fontWeight: "700", color: C.textSecondary },
  timerLengthValue: { fontSize: 32, fontWeight: "800", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  timerLengthCaption: { fontSize: 11, fontWeight: "700", color: C.textMuted, textTransform: "uppercase", letterSpacing: 0.6 },
  timerStartBtn: {
    height: 48, borderRadius: 14, backgroundColor: "rgba(111,207,151,0.12)",
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  timerStartText: { fontSize: 15, fontWeight: "800", color: C.green },
  timedAgainBtn: { height: 40 },
  timedActive: { width: "100%", alignItems: "center", gap: 8, paddingVertical: 8 },
  timedPhaseLabel: { fontSize: 12, fontWeight: "800", letterSpacing: 1.5, color: C.textSecondary },
  timedBig: { fontSize: 60, fontWeight: "800", fontVariant: ["tabular-nums"], lineHeight: 66 },
  timedBigUnit: { fontSize: 24, fontWeight: "700", color: C.textSecondary },
  timedStopBtn: { alignSelf: "stretch" },
  holdTimerBtn: {
    paddingHorizontal: 18, borderRadius: 14,
    backgroundColor: "rgba(111,207,151,0.12)",
    alignItems: "center", justifyContent: "center",
  },
  holdTimerBtnStop: { backgroundColor: C.red },
  holdTimerBtnText: { fontSize: 14, fontWeight: "800", color: C.green, textAlign: "center" },

  // Collapsible weight/RPE toggle
  detailToggle: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  detailCaret: { fontSize: 12, color: C.textSecondary, width: 12, textAlign: "center" },
  detailToggleText: { fontSize: 12, fontWeight: "700", color: C.textSecondary, textTransform: "uppercase", letterSpacing: 0.6 },

  chipGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, width: "100%" },
  repChip: { minWidth: 52, height: 52, paddingHorizontal: 14, borderRadius: 16, backgroundColor: C.surfaceHigh, alignItems: "center", justifyContent: "center" },
  repChipWide: { minWidth: 76 },
  effortChip: { flex: 1 },
  repChipSelected: { backgroundColor: C.green },
  repChipText: { fontSize: 18, fontWeight: "700", color: C.textPrimary },
  repChipTextSelected: { color: C.onAccent },
  linkText: { fontSize: 14, fontWeight: "700", color: C.green },
  settingCard: { backgroundColor: C.surface, borderRadius: 16, padding: 14, gap: 8, width: "100%" },
  settingHint: { fontSize: 15, color: C.textPrimary, lineHeight: 20 },
  settingHintLabel: { fontWeight: "800", color: C.textMuted },
  settingSwitchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
  settingSwitchText: { fontSize: 15, fontWeight: "700", color: C.textPrimary, flex: 1 },
  weightLine: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.surface, borderRadius: 16, paddingHorizontal: 14, height: 52 },
  weightLineValue: { flex: 1, fontSize: 16, fontWeight: "700", color: C.textPrimary },
  suggestionBanner: {
    backgroundColor: "rgba(111,207,151,0.12)", borderRadius: 14,
    paddingVertical: 10, paddingHorizontal: 12, width: "100%",
  },
  suggestionBannerText: { fontSize: 12.5, fontWeight: "600", color: C.green, lineHeight: 17 },
  suggestionBannerDetail: { fontSize: 12, color: C.textSecondary, lineHeight: 16, marginTop: 4 },
  levelPickerRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, width: "100%" },
  levelChip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.surfaceHigh, alignItems: "center" },
  levelChipSelected: { backgroundColor: C.green },
  levelChipText: { fontSize: 14, fontWeight: "500", color: C.textSecondary },
  levelChipTextSelected: { color: C.onAccent, fontWeight: "700" },
  levelChipSuggested: { fontSize: 9.5, fontWeight: "700", color: C.green, letterSpacing: 0.4, marginTop: 2, textTransform: "uppercase" },
  levelChipSuggestedSelected: { color: C.onAccent },
  bandDots: { flexDirection: "row", gap: 3 },
  bandDot: {},
  bandDotBlack: { borderWidth: 1, borderColor: C.textMuted },
  bandChipRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  bandBig: { fontSize: 22, fontWeight: "700", color: C.textPrimary },
  levelEmptyHint: { fontSize: 12.5, color: C.textMuted, fontStyle: "italic" },

  reviewContainer: { padding: 20, gap: 16 },
  // Rows on the paper with hairlines, no cards (restyle rule, docs/design-system.md §12).
  reviewRound: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border, paddingTop: 16, gap: 12 },
  reviewRoundTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.8, color: C.textMuted },
  reviewRow: { gap: 2 },
  reviewExerciseName: { fontSize: 15, fontWeight: "600", color: C.textPrimary },
  reviewDetail: { fontSize: 14, color: C.textSecondary },
  reviewNotes: { fontSize: 13, color: C.textMuted, fontStyle: "italic", marginTop: 2 },
}))
