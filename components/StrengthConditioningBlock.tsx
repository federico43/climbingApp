import { BlockIntro } from "@/components/BlockIntro"
import { CardTitle, Mono, PosterHeadline, StartBar } from "@/components/paper"
import { Ghost, Label, RepChips, EffortRow, ScSheet, TextLink } from "@/components/sc/parts"
import { HoldFrame, ScHold, type HoldResult } from "@/components/sc/ScHold"
import { ScExerciseList, ScHeld, ScLoadCard, ScRest, ScSetLogHero, ScTargetHead, type HeldNote } from "@/components/sc/ScScreens"
import { ScStrip } from "@/components/sc/ScStrip"
import { cue, preloadCues } from "@/services/scCues"
import { Palette, paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { ringFill, timerColor, TimerRing } from "@/components/IntervalVisuals"
import { shared_stylesSheet } from "@/utils/BlockStyles"
import { amountLabel, ExerciseUnit, isTimedExercise } from "@/utils/exerciseUnit"
import { useBlockTimer, useHeaderBack, useReportBlockProgress } from "@/utils/blockTimer"
import { adjustRest, loggedText, nextAfter, scBlockFraction } from "@/utils/scFlow"
import { loadWeightUnit, saveWeightUnit, WeightUnit } from "@/utils/weightUnit"
import { getSessions, getUsers, setBandCombos, setEdgeLiftMax, setHangMax, setPullupTest, type ExerciseRow as LibraryExercise, type SessionRow } from "@/services/BoulderGraphService"
import { currentMax, EDGE_WARMUP, isEdgeLift, needsWarmup, warmupRamp, type WarmupSet } from "@/utils/edgeWarmup"
import { forceLabel, ScaleCard, ScaleHold, ScaleHoldDone, type ScaleHoldResult } from "@/components/scale/ScaleViews"
import { scaleSupported, useScaleEnabled, useScaleSession } from "@/services/scale"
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
  Direction, Effort, EFFORT_LABEL, effortToRpe, EFFORTS, Focus, FOCUSES, FOCUS_CUE, FOCUS_LABEL, convertWeight, DEFAULT_LOAD_STEP, LevelStep, LoadMode, planRoundDrop, planRoundRaise, repChoices, targetFor, type RoundDrop, type Target,
} from "@/utils/scProgression"
import { readRound, setsAtFinalLoad } from "@/utils/scHistory"
import { basisLine, planNextForFocus, type FocusEntry, type NextPlan } from "@/utils/scNext"
import { planFromHistory, type ExerciseSetting } from "@/utils/scPrefill"
import { chainIds, chainIndexOf, findLibraryRow, isWeightedStep, usableAt, type ResolvedChain } from "@/utils/levelChain"
import { getExerciseLibrary } from "@/utils/exerciseLibraryCache"
import { MOVEMENT_TYPE_LABEL, MOVEMENT_TYPES, type MovementType } from "@/utils/movementTypes"
import { planPickFor, swapCandidates, swappedExercise, type PatternPicks, type SwapReason, type SwapScope } from "@/utils/scSwap"
import { useWorkoutLink } from "@/contexts/WorkoutContext"
import { useRestNotification } from "@/hooks/useRestNotification"
import { usePauseClock } from "@/hooks/usePauseClock"
import { useAuth } from "@/components/auth-context"
import { planForWorkout, swapExerciseInPlan } from "@/services/planSwap"
import * as Haptics from "expo-haptics"
import React, { useEffect, useRef, useState } from "react"
import {
  ActivityIndicator,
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
import { ZoomableImage } from "@/components/ZoomableImage"
import { Ionicons } from "@expo/vector-icons"
import { LinearGradient } from "expo-linear-gradient"
import { AnimatedCircularProgress } from "react-native-circular-progress"
import { useNextBlockLabel } from "@/utils/blockNav"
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
  const C = useC()
  const shared_styles = useSheet(shared_stylesSheet)
  const styles = useSheet(sheet)
  const nextLabel = useNextBlockLabel("Continue")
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
  // "Logged · 10 reps" with Undo in the strip for 5 s after Done. Undo
  // reopens that set on its log screen with what was logged.
  const [toast, setToast] = useState<{ text: string; idx: number; round: number } | null>(null)
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(id)
  }, [toast])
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
    if (!swap || ex.type === "7/3s") return ex
    return swappedExercise(ex, swap.row) as Exercise
  }

  // One exercise's prefill / in-session state, read from (or written to) the
  // per-index maps below — so a swap can stash the original's and Undo can
  // put it back.
  function prefillAt(idx: number): Prefill {
    return {
      chain: chains[idx], loadStep: loadSteps[idx], setting: settings[idx], weight: lastWeights[idx], level: lastLevels[idx],
      note: suggestionNotes[idx], detail: suggestionDetails[idx], hardest: lastHardest[idx], past: pastSessions[idx],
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
  const [restTimeRemaining, setRestTimeRemaining] = useState<number | null>(null)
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

  // −15 / +15 s on the rest: moves its end (never under 1 s from now) and
  // its length, so the dial's fill stays honest (utils/scFlow adjustRest).
  function adjustRestBy(deltaSecs: number) {
    if (restEndTimeRef.current == null || restTimerRef.current == null) return
    const now = restClock.now()
    const next = adjustRest(restEndTimeRef.current, now, restTotal, deltaSecs)
    restEndTimeRef.current = next.endsAt
    setRestTotal(next.total)
    setRestEndsAt(next.endsAt)
    setRestTimeRemaining(Math.max(1, Math.ceil((next.endsAt - now) / 1000)))
  }

  // The strip's Undo: back to the set just logged, on its log screen with
  // what was logged (the redo replaces it). From the rest, the rest stops.
  function undoLast() {
    if (!toast) return
    if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
    restTimerRef.current = null
    setRestEndsAt(null)
    restClock.reset()
    setCurrentRound(toast.round)
    setCurrentExerciseIndex(toast.idx)
    setPhase("circuit")
    setToast(null)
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

  function handleExerciseDone(log: Omit<ExerciseLog, "round">) {
    const idx = currentExerciseIndex
    const swap = swaps[idx]
    const ex = effectiveExercise(idx)
    const fullLog: ExerciseLog = {
      ...log, exerciseIndex: idx, round: currentRound, swappedTo: swap?.row.$id, swapReason: swap?.reason, swapScope: swap?.scope,
      unit: ex.type === "7/3s" ? undefined : isTimedExercise(ex) ? "seconds" : ex.unit,
    }
    // A redone round (Back arrow) replaces the one logged before.
    setLogs((prev) => [...prev.filter((l) => l.exerciseIndex !== idx || l.round !== currentRound), fullLog])

    // Remember the weight / level for this exercise so the next round prefills them.
    // (Reps and effort are never prefilled — see AmountInput.)
    const usedWeight = log.weight ?? log.weightRight ?? log.weightLeft
    if (usedWeight) setLastWeights((prev) => ({ ...prev, [idx]: usedWeight }))
    // Always remember the level picked, the prescribed step included — so
    // stepping back down in round 2 isn't undone by round 3 reopening on
    // round 1's harder level.
    const chainNow = chains[idx]
    if (chainNow) setLastLevels((prev) => ({ ...prev, [idx]: { exerciseId: log.levelId ?? "", name: log.exerciseName } }))
    const setting = settingFor(idx)
    if (setting) setLastHardest((prev) => ({ ...prev, [idx]: !!log.atHardestSetting }))
    const bandAt = log.band != null ? ladderIndexOf(log.band) : -1
    if (bandAt >= 0) {
      setLastBands((prev) => ({ ...prev, [idx]: bandAt }))
      if (ex.type !== "7/3s" && ex.focus) saveBand(ex.focus, bandAt)
    }

    // Under the floor → the next round of this exercise starts one step
    // easier (weaker side for both-sides). Only when there is a next round.
    let drop: RoundDrop | null = null
    if (ex && ex.type !== "7/3s" && ex.movementType !== "mobility" && currentRound < block.rounds - 1) {
      const round = readRound(log)
      const chain = chainNow
      const target = targetFor(ex.focus, ex.reps, ex.unit === "seconds" ? "seconds" : "reps")
      if (setting?.easier) {
        // An adjustable setting: the banner says how to make it easier;
        // nothing changes automatically (sc-modifications-plan Q5).
        drop = planRoundDrop(target, round.amount, { kind: "weight", weight: 0, unit: weightUnit }, setting.easier)
      } else if (bandAt >= 0 && ex.focus && (drop = bandRoundChange(ex.focus, round.amount, bandAt))) {
        // Band-assisted: more help / less help before any level change.
      } else if (chain) {
        const at = chainIndexOf(chain, log.levelId)
        // Only levels tagged for today's focus ("Used for") — e.g. never a
        // negative pull-up on an explosiveness day.
        drop = planRoundDrop(target, round.amount, { kind: "level", chain: chain.chain, idx: at >= 0 ? at : chain.prescribedIdx, usable: usableAt(chain, ex.focus) })
      } else {
        drop = planRoundDrop(target, round.amount, { kind: "weight", weight: round.weight ?? 0, loadStep: loadSteps[idx], unit: weightUnit })
      }
      // Above the range: make it harder now (setup hint, or a little more
      // weight) — a suggestion only.
      drop ??= planRoundRaise(target, round.amount, ex.focus, {
        settingHarder: setting?.harder, atHardest: !!log.atHardestSetting,
        weight: round.weight, loadStep: loadSteps[idx], unit: weightUnit, level: !!chain,
      })
    }
    setRoundDrops((prev) => {
      const next = { ...prev }
      if (drop) next[idx] = drop
      else delete next[idx]
      return next
    })
    if (drop?.weight != null) setLastWeights((prev) => ({ ...prev, [idx]: String(drop!.weight) }))
    if (drop?.level) setLastLevels((prev) => ({ ...prev, [idx]: drop!.level! }))
    if (drop?.band != null) setLastBands((prev) => ({ ...prev, [idx]: drop!.band! }))
    if (drop?.bannerOnly && !drop.raise && setting) setLastHardest((prev) => ({ ...prev, [idx]: false }))

    logAttempt({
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
        round: currentRound + 1,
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
        swappedFrom: swap ? { exerciseId: block.exercises[idx]?.exerciseId, exerciseName: block.exercises[idx]?.name } : undefined,
        swapReason: swap?.reason,
        // "plan" = the athlete also replaced it for the rest of the plan.
        swapScope: swap ? swap.scope : undefined,
      },
    })

    // No mid-session popup on reaching the top of the range: a single round
    // at the ceiling isn't the rule (every set is — see decideNext), and the
    // old "add weight" alert contradicted next session's call. The review
    // screen's "Next time" card says what the rule decided.

    const isLastExercise = currentExerciseIndex === block.exercises.length - 1
    const isLastRound = currentRound === block.rounds - 1

    // A light tap, and "Logged · …" with Undo in the strip. Not after a max
    // test (saved on its own) or the block's last set (the review is next).
    cue.logged()
    const maxTest = ex.type !== "7/3s" && !!ex.maxTest
    setToast(maxTest || (isLastExercise && isLastRound) ? null : { text: loggedNote(ex, log), idx, round: currentRound })

    if (isLastExercise) {
      if (isLastRound) {
        setPhase("review")
      } else {
        setPhase("rest")
        startRestTimer(block.restBetweenRounds, () => {
          setCurrentRound((r) => r + 1)
          setCurrentExerciseIndex(0)
          setPhase("circuit")
        })
      }
    } else {
      setCurrentExerciseIndex((i) => i + 1)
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
  const plannedDetail = (idx: number) => {
    const { amount } = targetLine(effectiveExercise(idx), C)
    const load = plannedLoad(idx)
    return [amount, load].filter(Boolean).join(" · ")
  }

  // The workout header's Back (useHeaderBack): one step back inside the
  // circuit (previous exercise, then the previous round, then the intro);
  // the intro's BlockIntro sets its own; rest and review show no Back.
  const headerBack = phase === "circuit"
    ? () => {
        setToast(null)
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

  if (phase === "intro") {
    const blockTitle = (block as any).blockName || "Strength & conditioning"
    const plural = (n: number, w: string) => `${n} ${w}${n !== 1 ? "s" : ""}`
    return (
      <BlockIntro
        title={blockTitle}
        onBack={goToPreviousBlock}
        facts={[plural(block.rounds, "round"), plural(block.exercises.length, "exercise"), block.restBetweenRounds > 0 && `${formatRest(block.restBetweenRounds)} rest`]}
        note={block.description}
        startLabel={prefillReady ? "Start" : "Loading your last session…"}
        startSub={block.exercises.length ? `Round 1 · ${plannedName(0)}` : undefined}
        startDisabled={!prefillReady}
        onStart={() => { blockTimer.start(); setPhase("circuit") }}
      >
        <ScExerciseList rows={block.exercises.map((_, i) => ({ name: plannedName(i), detail: plannedDetail(i) }))} />
      </BlockIntro>
    )
  }

  // ── Rest between rounds ─────────────────────────────────────────────────────

  // The strip's "Logged · …" with Undo, while it's up.
  const stripToast = toast ? { text: toast.text, onUndo: undoLast } : null

  if (phase === "rest") {
    const skipRest = () => {
      if (restTimerRef.current !== null) clearInterval(restTimerRef.current)
      restTimerRef.current = null
      setRestEndsAt(null)
      restClock.reset()
      setCurrentRound((r) => r + 1)
      setCurrentExerciseIndex(0)
      setPhase("circuit")
    }
    const first = effectiveExercise(0)
    return (
      <View style={shared_styles.screen}>
        <ScStrip left={`Round ${currentRound + 1} / ${block.rounds} done`} toast={stripToast} />
        <ScRest
          secsLeft={restTimeRemaining ?? 0}
          total={restTotal}
          paused={restClock.paused}
          onTogglePause={restClock.toggle}
          nextRound={`Round ${currentRound + 2} of ${block.rounds} next`}
          // One line per exercise made easier (or harder) for the next round.
          changes={Object.entries(roundDrops).map(([i, d]) => ({ name: plannedName(Number(i)), note: d.note, raise: d.raise }))}
          upNext={first ? { name: plannedName(0), detail: plannedDetail(0), photoUri: first.photoUri } : undefined}
          onAdjust={adjustRestBy}
        />
        <View style={styles.screenFooter}>
          <StartBar
            label="Skip rest"
            sub={first ? `Next · round ${currentRound + 2} · ${plannedName(0)}` : undefined}
            icon="play-skip-forward"
            onPress={skipRest}
          />
        </View>
      </View>
    )
  }

  // ── Circuit ─────────────────────────────────────────────────────────────────

  if (phase === "circuit") {
    const exercise = effectiveExercise(currentExerciseIndex)
    const swapped = swaps[currentExerciseIndex]
    const roundKey = `${currentRound}-${currentExerciseIndex}-${swapped?.row.$id ?? ""}`
    const openPicker = (reason: SwapReason) => { setPickerFor({ idx: currentExerciseIndex, reason }); setPickerOpen(true) }
    const pickEasier = () => openPicker("easier")
    const changeExercise = () => openPicker("choice")
    const undoCurrentSwap = () => undoSwap(currentExerciseIndex)
    const swapNote = swapped
      ? swapped.scope === "plan"
        ? `Replaces ${block.exercises[currentExerciseIndex].name} from now on in your plan`
        : `Replaces ${block.exercises[currentExerciseIndex].name} for the rest of this block (today only)`
      : undefined
    // Round 2+ skips the brief (the athlete knows the exercise) unless the
    // load was just made easier or the exercise was just swapped.
    const justSwapped = !!swapped && !logs.some((l) => l.exerciseIndex === currentExerciseIndex && l.swappedTo === swapped.row.$id)
    // A set already logged (Undo, or the Back arrow): it reopens on its log
    // screen with what was logged, and Done replaces it.
    const redoLog = logs.find((l) => l.exerciseIndex === currentExerciseIndex && l.round === currentRound)
    const startOnBrief = !redoLog && (currentRound === 0 || !!roundDrops[currentExerciseIndex] || justSwapped)
    // The Done bar's "Next · …": the next exercise, the rest or the review.
    const nextIdx = currentExerciseIndex + 1
    const doneNext = `Next · ${nextAfter({
      exerciseIndex: currentExerciseIndex, exercises: block.exercises.length, round: currentRound, rounds: block.rounds,
      restSecs: block.restBetweenRounds, nextName: nextIdx < block.exercises.length ? plannedName(nextIdx) : undefined,
    })}`

    return (
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        <ScStrip
          left={`Round ${currentRound + 1} / ${block.rounds}`}
          right={`Exercise ${currentExerciseIndex + 1} / ${block.exercises.length}`}
          toast={stripToast}
        />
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
            onDone={(log) => handleExerciseDone(log)}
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
            onDone={(log) => handleExerciseDone(log)}
          />
        ) : exercise.type !== "7/3s" && exercise.movementType === "mobility" ? (
          <MobilityExerciseUI
            key={roundKey}
            exercise={exercise}
            initialLog={redoLog}
            nextLabel={doneNext}
            onChangeExercise={changeExercise}
            swapNote={swapNote}
            onUndoSwap={undoCurrentSwap}
            onDone={(log) => handleExerciseDone(log)}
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
            onChangeExercise={changeExercise}
            swapNote={swapNote}
            onUndoSwap={undoCurrentSwap}
            startOnBrief={startOnBrief}
            warmup={currentRound !== 0 || swapped ? undefined
              : edgeMax != null && needsWarmup(exercise) ? warmupRamp(edgeMax, weightUnit, loadSteps[currentExerciseIndex])
              : hangMaxOf(exercise) != null ? hangWarmupRamp(hangMaxOf(exercise), weightUnit, loadSteps[currentExerciseIndex])
              : undefined}
            noMax={currentRound === 0 && !swapped && ((edgeMax === null && needsWarmup(exercise)) || hangMaxOf(exercise) === null)}
            grip={isMaxHang(exercise) ? hangEdgeOf(exercise) : undefined}
            scaleOffered={scaleOffered && isEdgeLift(exercise)}
            initialLog={redoLog}
            nextLabel={doneNext}
            onDone={(log) => handleExerciseDone(log)}
          />
        ) : (
          <SevenThreesUI
            key={roundKey}
            exercise={exercise}
            initialLog={redoLog}
            nextLabel={doneNext}
            onDone={(log) => handleExerciseDone(log)}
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
      const today: FocusEntry | null = summary ? { focus: ex.focus, date: new Date().toISOString(), prescribed: ex.reps, unit: ex.unit === "seconds" ? "seconds" : "reps", summary } : null
      return today ? planNextForFocus({ ...ex, setting: p.setting }, p.chain, p.loadStep, weightUnit, [today, ...(p.past ?? [])], "today").note : ""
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
                        {amountLabel(l.repsCompleted, exUnit)}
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
        <ScReviewSlides reviews={reviews} details={details} finishLabel={nextLabel} onFinish={finish} />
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
function PullupTestUI({ exercise, name, onDone, onCancel }: {
  exercise: RepExercise | BothSidesExercise; name: string
  onDone: (r: PullupTestResult) => void; onCancel: () => void
}) {
  const C = useC()
  const styles = useSheet(sheet)
  const [phase, setPhase] = useState<"max" | "negatives" | "result">("max")
  const [maxReps, setMaxReps] = useState(0)
  const [negatives, setNegatives] = useState(0)
  const askNegatives = maxReps <= NEGATIVES_ASKED_UP_TO
  const result: PullupTestResult = askNegatives ? { maxReps, negatives } : { maxReps }
  const head = <View style={{ marginTop: 16 }}><ExerciseRow exercise={exercise} name={name} /></View>

  if (phase === "result") {
    const plan = planFromTest(result)
    return (
      <ExerciseScreen scrollKey="pullupResult" footer={<PillButton title="Continue" icon="checkmark" onPress={() => onDone(result)} />}>
        {head}
        <Text style={styles.sectionLabel}>Your pull-ups</Text>
        {FOCUSES.map((f) => (
          <View key={f} style={styles.bandChipRow}>
            <View style={[styles.exFocusDot, { backgroundColor: C.textSecondary }]} />
            <Text style={styles.noMaxText}>
              <Text style={{ color: C.textPrimary }}>{FOCUS_LABEL[f]}</Text> · {VARIATION_LABEL[plan[f]]}
            </Text>
          </View>
        ))}
      </ExerciseScreen>
    )
  }

  const isMax = phase === "max"
  return (
    <ExerciseScreen
      scrollKey={`pullupTest-${phase}`}
      footer={<PillButton title="Next" icon="arrow-forward" onPress={() => setPhase(isMax && askNegatives ? "negatives" : "result")} />}
    >
      {head}
      <Text style={[styles.sectionLabel, { color: C.yellow }]}>Pull-up test · {isMax ? "1" : "2"} of {isMax && !askNegatives ? "1" : "2"}</Text>
      <Text style={styles.noMaxText}>
        {isMax
          ? "One set: as many strict pull-ups as you can, no band. Scapulas retracted on every rep. 0 is fine."
          : "Rest 3 min. One set: as many slow negatives as you can. Start at the top, lower in 5 s, scapulas retracted."}
      </Text>
      <View style={styles.inputSection}>
        <Text style={styles.sectionLabel}>{isMax ? "Pull-ups" : "Negatives (5 s down)"}</Text>
        <Stepper value={isMax ? maxReps : negatives} onChange={isMax ? setMaxReps : setNegatives} />
      </View>
      <Pressable onPress={onCancel} hitSlop={6}>
        <Text style={styles.linkText}>Cancel test</Text>
      </Pressable>
    </ExerciseScreen>
  )
}

// The guided test: one set per try, aiming at the focus's rep range. Too
// many reps → less help, too few → more (nextTestStep), until a set lands
// in the range; that band is kept for this focus.
function BandTestUI({ exercise, name, focus, start, onFound, onCancel }: {
  exercise: RepExercise | BothSidesExercise; name: string; focus: Focus; start: number
  onFound: (idx: number, reason: TestDoneReason) => void; onCancel: () => void
}) {
  const C = useC()
  const styles = useSheet(sheet)
  const target = targetFor(focus, undefined, "reps")!
  const [attempts, setAttempts] = useState<TestAttempt[]>([])
  const [current, setCurrent] = useState(start)
  const [reps, setReps] = useState<number | null>(null)
  const [found, setFound] = useState<number | null>(null)
  const [reason, setReason] = useState<TestDoneReason>("in_range")
  const range = `${target.low}–${target.high}`

  function next() {
    if (reps == null) return
    const all = [...attempts, { index: current, reps }]
    setAttempts(all)
    setReps(null)
    const r = nextTestStep(focus, all)
    if (r.done) { setFound(r.index); setReason(r.reason) }
    else setCurrent(r.next)
  }

  const tries = attempts.length > 0 && (
    <View style={{ gap: 6 }}>
      {attempts.map((a, i) => (
        <View key={i} style={styles.bandChipRow}>
          <BandDots combo={BAND_LADDER[a.index]} size={10} />
          <Text style={styles.noMaxText}>{comboLabel(BAND_LADDER[a.index])} · {a.reps} reps</Text>
        </View>
      ))}
    </View>
  )

  if (found != null) {
    return (
      <ExerciseScreen scrollKey="bandFound" footer={<PillButton title="Use this band" icon="checkmark" onPress={() => onFound(found, reason)} />}>
        <View style={{ marginTop: 16 }}><ExerciseRow exercise={exercise} name={name} /></View>
        <Text style={styles.sectionLabel}>Your band · {FOCUS_LABEL[focus]}</Text>
        <View style={styles.bandChipRow}>
          <BandDots combo={BAND_LADDER[found]} size={18} />
          <Text style={styles.bandBig}>{comboLabel(BAND_LADDER[found])}</Text>
        </View>
        {tries}
      </ExerciseScreen>
    )
  }

  const first = attempts.length === 0
  return (
    <ExerciseScreen
      scrollKey={`bandTest-${attempts.length}`}
      footer={<PillButton title={reps == null ? "Pick your reps first" : "Next"} icon="arrow-forward" onPress={next} disabled={reps == null} />}
    >
      <View style={{ marginTop: 16 }}><ExerciseRow exercise={exercise} name={name} /></View>
      <Text style={[styles.sectionLabel, { color: C.yellow }]}>Band test · try {attempts.length + 1}</Text>
      <Text style={styles.noMaxText}>
        {first ? `Do ${range} reps with the band you think fits. Not sure? Green.` : `Rest 2–3 min, then ${range} reps with:`}
      </Text>
      {first
        ? <BandPicker value={current} onChange={setCurrent} />
        : (
          <View style={styles.bandChipRow}>
            <BandDots combo={BAND_LADDER[current]} size={18} />
            <Text style={styles.bandBig}>{comboLabel(BAND_LADDER[current])}</Text>
          </View>
        )}
      <View style={styles.inputSection}>
        <Text style={styles.sectionLabel}>How many reps?</Text>
        <AmountInput key={attempts.length} target={target} value={reps} onChange={setReps} />
      </View>
      {tries}
      <Pressable onPress={onCancel} hitSlop={6}>
        <Text style={styles.linkText}>Cancel test</Text>
      </Pressable>
    </ExerciseScreen>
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

// "Logged · 10 reps", "Logged · 9 left · 10 right", "Logged · 30 s each side", "Logged · 6 series".
function loggedNote(ex: Exercise, log: Omit<ExerciseLog, "round">): string {
  if (ex.type === "7/3s") return `Logged · ${log.seriesDone ?? 0} series`
  const num = (v?: string) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? n : null }
  const timed = isTimedExercise(ex)
  return log.repsLeft != null || log.repsRight != null
    ? loggedText({ timed, left: num(log.repsLeft), right: num(log.repsRight) })
    : loggedText({ timed, left: num(log.repsCompleted) })
}

// The prescribed amount may be a single value or a range ("10", "4-6"). Use the
// largest number as the default "completed" value for the stepper.
function targetNumber(s: string): number {
  const nums = (s.match(/\d+/g) ?? []).map(Number)
  return nums.length ? Math.max(...nums) : 0
}

// ─── − value + stepper ────────────────────────────────────────────────────────

function Stepper({ value, onChange, step = 1, min = 0, suffix }: {
  value: number; onChange: (v: number) => void; step?: number; min?: number; suffix?: string
}) {
  const styles = useSheet(sheet)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(String(value))

  const set = (v: number) => onChange(Math.max(min, parseFloat(v.toFixed(2))))

  function startEditing() {
    setText(value ? String(value) : "")
    setEditing(true)
  }

  function commit() {
    const parsed = parseFloat(text.replace(",", "."))
    if (!Number.isNaN(parsed)) set(parsed)
    setEditing(false)
  }

  // If a +/- tap lands while the field is mid-edit, step from the typed
  // value (not the last committed one) so an in-progress edit isn't lost.
  function stepBy(delta: number) {
    const base = editing ? (parseFloat(text.replace(",", ".")) || 0) : value
    setEditing(false)
    set(base + delta)
  }

  return (
    <View style={styles.stepperRow}>
      <Pressable style={styles.stepperBtn} onPress={() => stepBy(-step)} hitSlop={6}>
        <Text style={styles.stepperBtnText}>−</Text>
      </Pressable>
      {editing ? (
        <TextInput
          style={styles.stepperInput}
          value={text}
          onChangeText={setText}
          onBlur={commit}
          onSubmitEditing={commit}
          keyboardType="decimal-pad"
          returnKeyType="done"
          autoFocus
          selectTextOnFocus
        />
      ) : (
        <Pressable style={styles.stepperValueTouch} onPress={startEditing} hitSlop={4}>
          <Text style={styles.stepperValue}>
            {value}{suffix ? <Text style={styles.stepperSuffix}>{suffix}</Text> : null}
          </Text>
        </Pressable>
      )}
      <Pressable style={styles.stepperBtn} onPress={() => stepBy(step)} hitSlop={6}>
        <Text style={styles.stepperBtnText}>+</Text>
      </Pressable>
    </View>
  )
}

// ─── Timed amount control ─────────────────────────────────────────────────────
// A real countdown timer for timed exercises: set the timer length (±5 s,
// captioned so it doesn't read as the logged value), then Start → a short
// "get ready" prep countdown → the hold counts DOWN to zero (or Stop early).
// The completed seconds are reported via onChange and shown as "Logged".

const TIMED_PREP_SECS = 5

// `fixed`: the length isn't the athlete's to change (warm-up holds).
function TimedAmountControl({ target, onChange, fixed }: { target: number; onChange: (v: number) => void; fixed?: boolean }) {
  const C = useC()
  const styles = useSheet(sheet)
  type Phase = "idle" | "prepare" | "running" | "done"
  const [phase, setPhase] = useState<Phase>("idle")
  const [dur, setDur] = useState(Math.max(1, target || 30))
  const [remaining, setRemaining] = useState(Math.max(1, target || 30))
  const [prep, setPrep] = useState(TIMED_PREP_SECS)
  const [completed, setCompleted] = useState(0)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastSecRef = useRef(-1)
  // Pausable like every timer (get ready and the hold).
  const clock = usePauseClock()

  // Sounds and taps, one meaning each (services/scCues.ts): tick on the
  // last 3 s, go when the hold starts, stop when it ends.
  useEffect(() => {
    preloadCues()
    return () => { if (intervalRef.current) clearInterval(intervalRef.current) }
  }, [])
  function clearTick() { if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null } }

  function startPrepare() {
    clock.reset()
    setPhase("prepare")
    setPrep(TIMED_PREP_SECS)
    lastSecRef.current = -1
    const end = Date.now() + TIMED_PREP_SECS * 1000
    intervalRef.current = setInterval(() => {
      const r = Math.ceil((end - clock.now()) / 1000)
      if (r !== lastSecRef.current) { lastSecRef.current = r; if (r >= 1 && r <= 3) cue.tick() }
      if (r <= 0) { clearTick(); cue.go(); beginRun() } else setPrep(r)
    }, 100)
  }
  function beginRun() {
    setPhase("running")
    setRemaining(dur)
    lastSecRef.current = -1
    const end = clock.now() + dur * 1000
    intervalRef.current = setInterval(() => {
      const r = Math.max(0, Math.ceil((end - clock.now()) / 1000))
      if (r !== lastSecRef.current) { lastSecRef.current = r; if (r >= 1 && r <= 3) cue.tick() }
      setRemaining(r)
      if (r <= 0) { clearTick(); cue.stop(); finish(dur) }
    }, 100)
  }
  function finish(secs: number) { setCompleted(secs); setPhase("done"); onChange(secs) }
  function stopEarly() { clearTick(); clock.reset(); finish(dur - remaining) }
  function reset() { clearTick(); clock.reset(); setPhase("idle"); setRemaining(dur) }

  if (phase === "idle") {
    return (
      <View style={styles.timerCard}>
        <View style={styles.timerLengthRow}>
          {!fixed && <Pressable style={styles.timerAdjustBtn} hitSlop={6} onPress={() => setDur((d) => Math.max(5, d - 5))}>
            <Text style={styles.timerAdjustText}>−5 s</Text>
          </Pressable>}
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={styles.timerLengthValue}>{dur}<Text style={styles.timedBigUnit}> s</Text></Text>
            <Text style={styles.timerLengthCaption}>{fixed ? "Hold" : "Timer length"}</Text>
          </View>
          {!fixed && <Pressable style={styles.timerAdjustBtn} hitSlop={6} onPress={() => setDur((d) => d + 5)}>
            <Text style={styles.timerAdjustText}>+5 s</Text>
          </Pressable>}
        </View>
        <Pressable style={({ pressed }) => [styles.timerStartBtn, pressed && { opacity: 0.8 }]} onPress={startPrepare}>
          <Ionicons name="play" size={16} color={C.green} />
          <Text style={styles.timerStartText}>Start {dur} s hold</Text>
        </Pressable>
      </View>
    )
  }

  if (phase === "prepare") {
    return (
      <View style={styles.timedActive}>
        <TimerRing size={190} fill={ringFill(TIMED_PREP_SECS, prep)} color={timerColor(C, "prepare")} title="Get ready" seconds={prep} paused={clock.paused} onTogglePause={clock.toggle} />
      </View>
    )
  }

  if (phase === "running") {
    return (
      <View style={styles.timedActive}>
        <TimerRing size={190} fill={ringFill(dur, remaining)} color={timerColor(C, "work")} title="Hold" seconds={remaining} glow paused={clock.paused} onTogglePause={clock.toggle} />
        <Pressable style={[styles.holdTimerBtn, styles.holdTimerBtnStop, styles.timedStopBtn]} onPress={stopEarly}>
          <Text style={[styles.holdTimerBtnText, { color: C.onAccent }]}>Stop</Text>
        </Pressable>
      </View>
    )
  }

  // done
  return (
    <View style={styles.timedActive}>
      <Text style={styles.timedPhaseLabel}>LOGGED</Text>
      <Text style={[styles.timedBig, { color: C.textPrimary }]}>
        {completed}<Text style={styles.timedBigUnit}> s</Text>
      </Text>
      <Pressable style={[styles.holdTimerBtn, styles.timedAgainBtn]} onPress={reset}>
        <Text style={styles.holdTimerBtnText}>Redo hold</Text>
      </Pressable>
    </View>
  )
}

// ─── Logging controls ────────────────────────────────────────────────────────

// How many reps (or seconds) were done. Nothing is preselected: Done stays
// locked until the athlete picks, so a tap-through can't log a perfect set
// by accident. Buttons run one under the floor to one over the top ("13+");
// "Other" opens a stepper for anything else. (Timed holds use the Timer
// step instead — see LoggedExerciseUI.)
function AmountInput({ target, value, onChange }: {
  target: Target | null
  value: number | null
  onChange: (v: number) => void
}) {
  const styles = useSheet(sheet)
  const [manual, setManual] = useState(false)
  if (!target || manual) {
    return <Stepper value={value ?? target?.low ?? 0} onChange={onChange} />
  }
  const choices = repChoices(target)
  const top = choices[choices.length - 1]
  const inChoices = value != null && choices.includes(value)
  return (
    <View style={styles.chipGrid}>
      {choices.map((n) => {
        const selected = value === n
        return (
          <Pressable key={n} style={[styles.repChip, selected && styles.repChipSelected]} onPress={() => onChange(n)}>
            <Text style={[styles.repChipText, selected && styles.repChipTextSelected]}>{n === top ? `${n}+` : n}</Text>
          </Pressable>
        )
      })}
      <Pressable
        style={[styles.repChip, styles.repChipWide, value != null && !inChoices && styles.repChipSelected]}
        onPress={() => { setManual(true); if (value == null) onChange(target.low) }}
      >
        <Text style={[styles.repChipText, value != null && !inChoices && styles.repChipTextSelected]}>Other</Text>
      </Pressable>
    </View>
  )
}

// The load, as a line ("20 kg" / "Bodyweight") that opens the stepper and
// the kg / lb switch only when tapped. Level mode shows the ladder instead.
function LoadControl({
  weight, setWeight, weightUnit, onWeightUnitChange, weightStep,
  levelChain, level, setLevel, weightWithLevel, suggestedLevelId, suggestionNote, suggestionDetail, prefix, open,
}: {
  open?: boolean              // in the brief's load sheet: the stepper and kg / lb right away
  weightWithLevel?: boolean   // level mode on a weighted step: the ladder and the weight
  weight: number; setWeight: (v: number) => void; weightUnit: WeightUnit; weightStep: number
  onWeightUnitChange: (u: WeightUnit) => void
  levelChain?: ResolvedChain   // present = level mode
  level?: LevelStep; setLevel?: (v: LevelStep) => void
  suggestedLevelId?: string
  suggestionNote?: string
  suggestionDetail?: string
  prefix?: string   // before the weight on the line ("Then 30 kg")
}) {
  const C = useC()
  const styles = useSheet(sheet)
  const [editing, setEditing] = useState(!!open)
  return (
    <View style={{ width: "100%", gap: 12 }}>
      {!!suggestionNote && (
        <View style={styles.suggestionBanner}>
          <Text style={styles.suggestionBannerText}>{suggestionNote}</Text>
          {!!suggestionDetail && <Text style={styles.suggestionBannerDetail}>{suggestionDetail}</Text>}
        </View>
      )}
      {!!levelChain && (
        <LevelPicker
          levelChain={levelChain} value={level?.exerciseId} suggested={suggestedLevelId}
          onChange={(v) => setLevel?.(v)}
        />
      )}
      {levelChain && !weightWithLevel ? null : editing ? (
        <View style={styles.inputSection}>
          <View style={styles.weightLabelRow}>
            <Text style={styles.sectionLabel}>Weight</Text>
            <View style={styles.unitToggle}>
              {(["kg", "lb"] as WeightUnit[]).map((u) => (
                <Pressable
                  key={u}
                  style={[styles.unitChip, weightUnit === u && styles.unitChipSelected]}
                  onPress={() => { if (u !== weightUnit) setWeight(convertWeight(weight, weightUnit, u)); onWeightUnitChange(u) }}
                  hitSlop={6}
                >
                  <Text style={[styles.unitChipText, weightUnit === u && styles.unitChipTextSelected]}>{u}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Stepper value={weight} onChange={setWeight} step={weightStep} suffix={` ${weightUnit}`} />
        </View>
      ) : (
        <Pressable style={styles.weightLine} onPress={() => setEditing(true)}>
          <Ionicons name="barbell-outline" size={18} color={C.textSecondary} />
          <Text style={styles.weightLineValue}>{weight > 0 ? `${prefix ? `${prefix} ` : ""}${weight} ${weightUnit}` : "Bodyweight"}</Text>
          <Text style={styles.linkText}>{weight > 0 ? "Change" : "Add weight"}</Text>
        </Pressable>
      )}
    </View>
  )
}

// ─── Swap banner ──────────────────────────────────────────────────────────────

// Shown while a block exercise is swapped for another one; Undo goes back.
function SwapBanner({ note, onUndo }: { note: string; onUndo: () => void }) {
  const C = useC()
  const styles = useSheet(sheet)
  return (
    <View style={[styles.roundDropBanner, styles.swapBanner]}>
      <View style={styles.roundDropTop}>
        <Ionicons name="swap-horizontal" size={20} color={C.green} />
        <Text style={styles.roundDropText}>{note}</Text>
        <Pressable onPress={onUndo} hitSlop={8} style={styles.roundDropUndo}>
          <Text style={styles.roundDropUndoText}>Undo</Text>
        </Pressable>
      </View>
    </View>
  )
}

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

// The exercise's demo photo is the first thing on the screen — what to do
// matters most when an exercise comes up — so it renders as a full-bleed
// hero (4:3, cover-cropped, fading into the name below) whenever the
// exercise has one. Tapping still opens a larger view
// (useful for reading the coach's notes, if any, or zooming in), but seeing
// the photo itself no longer requires that tap.
// `height`: a compact photo card instead (the brief, docs/sc-block-ux.md
// Phase 8), so the target and load stay above the fold.
function ExercisePhotoBanner({ photoUri, notes, height }: { photoUri?: string; notes?: string; height?: number }) {
  const C = useC()
  const styles = useSheet(sheet)
  // "sheet" = photo + coach's notes; "full" = photo alone, filling the screen
  // (pinch / double-tap to zoom, swipe down to close — see ZoomableImage). One Modal with swapped content rather than two
  // stacked Modals, which iOS doesn't present reliably.
  const [view, setView] = useState<"sheet" | "full" | null>(null)
  const close = () => setView(null)
  // The remote photo can take up to ~30s to fetch (no CDN in front of
  // Appwrite storage yet). Track load state so the banner shows progress
  // instead of sitting there as a flat, inert-looking box — otherwise it
  // reads as broken/empty rather than "still loading". Reset whenever the
  // uri changes (e.g. exercise swapped).
  const [imageLoading, setImageLoading] = useState(true)
  // Percent of bytes downloaded so far. Starts at 0/indeterminate — the
  // server doesn't report a content-length until the response headers
  // arrive, so we show a plain spinner until the first onProgress event
  // gives us something real to draw, then switch to an actual percentage.
  const [progress, setProgress] = useState(0)
  const [hasProgress, setHasProgress] = useState(false)
  useEffect(() => {
    setImageLoading(true)
    setProgress(0)
    setHasProgress(false)
  }, [photoUri])
  const { height: winHeight } = useWindowDimensions()
  if (!photoUri) return null

  // Compute explicit pixel caps instead of leaning on percentage-height +
  // flexShrink — ScrollView needs a real bounded height to know when to
  // start scrolling rather than growing to fit all of the notes text.
  const sheetMaxHeight = Math.round(winHeight * 0.75)
  const notesMaxHeight = Math.max(100, sheetMaxHeight - 220)
  // The hero: full width, 4:3, but never more than ~45% of the screen so
  // the inputs below stay in reach.
  const heroMaxHeight = Math.round(winHeight * 0.45)

  return (
    <>
      <Pressable
        // Nothing to read alongside the photo → skip the sheet and go straight
        // to fullscreen.
        onPress={() => setView(notes ? "sheet" : "full")}
        accessibilityRole="button"
        accessibilityLabel={notes ? "Show photo and notes" : "Show photo"}
        style={({ pressed }) => [
          height ? [styles.exercisePhotoCompact, { height }] : [styles.exercisePhotoBanner, { maxHeight: heroMaxHeight }],
          pressed && { opacity: 0.9 },
        ]}
      >
        <Image
          source={{ uri: photoUri }}
          style={styles.exercisePhotoBannerImage}
          contentFit="cover"
          onLoadEnd={() => setImageLoading(false)}
          onProgress={({ loaded, total }) => {
            if (total > 0) {
              setHasProgress(true)
              setProgress(Math.round((loaded / total) * 100))
            }
          }}
        />
        {imageLoading && (
          <View style={styles.exercisePhotoBannerLoading}>
            {hasProgress ? (
              <AnimatedCircularProgress
                size={48}
                width={4}
                fill={progress}
                tintColor={C.green}
                backgroundColor={C.border}
                rotation={0}
              >
                {() => <Text style={styles.exercisePhotoProgressText}>{progress}%</Text>}
              </AnimatedCircularProgress>
            ) : (
              <ActivityIndicator size="small" color={C.textSecondary} />
            )}
          </View>
        )}
        {height ? (
          <View style={styles.exercisePhotoExpand44}>
            <Ionicons name="expand" size={20} color={C.textPrimary} />
          </View>
        ) : (
          <>
            <LinearGradient colors={["transparent", C.bg]} style={styles.exercisePhotoFade} pointerEvents="none" />
            <View style={[styles.exercisePhotoExpandBadge, styles.exercisePhotoExpandBadgeHero]}>
              <Ionicons name="expand" size={13} color={C.onAccent} />
            </View>
          </>
        )}
      </Pressable>
      <Modal visible={view !== null} transparent animationType="fade" onRequestClose={close}>
        {view === "full" ? (
          <View style={styles.exercisePhotoFullBackdrop}>
            <ZoomableImage
              uri={photoUri}
              onTap={() => (notes ? setView("sheet") : close())}
              onDismiss={close}
            />
            <Pressable style={styles.exercisePhotoCloseBtn} onPress={close} hitSlop={10}>
              <Ionicons name="close" size={22} color={C.textPrimary} />
            </Pressable>
          </View>
        ) : (
          <Pressable style={styles.exercisePhotoModalBackdrop} onPress={close}>
            <Pressable style={[styles.exerciseInfoSheet, { maxHeight: sheetMaxHeight }]} onPress={() => {}}>
              {/* contain, not cover — this is the "see the whole photo" view, so
                  letterboxing beats cropping content out when the aspect ratio
                  doesn't match the sheet. Tap it for fullscreen. */}
              <Pressable onPress={() => setView("full")}>
                <Image source={{ uri: photoUri }} style={styles.exerciseInfoSheetImage} contentFit="contain" />
                <View style={styles.exercisePhotoExpandBadge}>
                  <Ionicons name="expand" size={13} color={C.onAccent} />
                </View>
              </Pressable>
              {notes && (
                <ScrollView style={{ maxHeight: notesMaxHeight }} contentContainerStyle={styles.exerciseInfoNotesContent}>
                  <Text style={styles.exerciseInfoNotesText}>{notes}</Text>
                </ScrollView>
              )}
            </Pressable>
            <Pressable style={styles.exercisePhotoCloseBtn} onPress={close} hitSlop={10}>
              <Ionicons name="close" size={22} color={C.textPrimary} />
            </Pressable>
          </Pressable>
        )}
      </Modal>
    </>
  )
}

// ─── Exercise Notes (text-only fallback, no photo to show by default) ────────

// When there's no photo, there's nothing to show inline — coach's notes stay
// behind a plain "i" trigger next to the exercise name, same as before.
function ExerciseNotesIcon({ notes }: { notes?: string }) {
  const C = useC()
  const styles = useSheet(sheet)
  const [expanded, setExpanded] = useState(false)
  const { height: winHeight } = useWindowDimensions()
  if (!notes) return null
  const sheetMaxHeight = Math.round(winHeight * 0.75)

  return (
    <>
      <Pressable
        onPress={() => setExpanded(true)}
        style={({ pressed }) => [styles.exerciseInfoIconWrap, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name="information-circle-outline" size={26} color={C.textSecondary} />
      </Pressable>
      <Modal visible={expanded} transparent animationType="fade" onRequestClose={() => setExpanded(false)}>
        <Pressable style={styles.exercisePhotoModalBackdrop} onPress={() => setExpanded(false)}>
          <Pressable style={[styles.exerciseInfoSheet, { maxHeight: sheetMaxHeight }]} onPress={() => {}}>
            <ScrollView style={{ maxHeight: sheetMaxHeight }} contentContainerStyle={styles.exerciseInfoNotesContent}>
              <Text style={styles.exerciseInfoNotesText}>{notes}</Text>
            </ScrollView>
          </Pressable>
          <Pressable style={styles.exercisePhotoCloseBtn} onPress={() => setExpanded(false)} hitSlop={10}>
            <Ionicons name="close" size={22} color={C.textPrimary} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}

// ─── Screen scaffolding (same look as Home / Plan) ───────────────────────────

// The screen's one action: the ink Start bar (Paper, docs/sc-block-ux.md
// Phase 8), the same as every other block. `variant` is from the old pill
// buttons ("secondary" was Skip rest); there's one bar style now.
function PillButton({ title, onPress, icon, disabled }: {
  title: string
  onPress: () => void
  icon?: React.ComponentProps<typeof Ionicons>["name"]
  variant?: "primary" | "secondary"
  disabled?: boolean
}) {
  return <StartBar label={title} icon={icon ?? "arrow-forward"} onPress={onPress} disabled={disabled} />
}

// Scrolling content with the action pinned below it, so Done is always in
// the same place no matter how long the exercise's content is.
// `background` sits behind everything (the both-sides glow — the footer goes
// transparent so it shows through); `overlay` covers the whole screen, button
// included (the switch card); changing `scrollKey` remounts the scroll so it
// starts at the top.
function ExerciseScreen({ children, footer, background, overlay, scrollKey }: {
  children: React.ReactNode; footer?: React.ReactNode; background?: React.ReactNode; overlay?: React.ReactNode; scrollKey?: string
}) {
  const styles = useSheet(sheet)
  return (
    <View style={{ flex: 1 }}>
      {background}
      <ScrollView
        key={scrollKey}
        contentContainerStyle={styles.screenContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {!!footer && <View style={[styles.screenFooter, !!background && { backgroundColor: "transparent" }]}>{footer}</View>}
      {overlay}
    </View>
  )
}

// A lavender (C.side) glow coming in from the edge of the side being worked — left to
// right on the left side, right to left on the right. A background: render
// it before the content it sits behind. Timed both-sides holds only.
// Doesn't take touches.
const GLOW_STOPS = [0, 0.4, 0.8]
const GLOW_ALPHA = { normal: [0.16, 0.04, 0], strong: [0.35, 0.08, 0] }
const SIDE_RGB = "167,139,250"   // C.side

function SideGlow({ side, strong }: { side: Side; strong?: boolean }) {
  const styles = useSheet(sheet)
  const from = { x: side === "left" ? 0 : 1, y: 0.5 }
  const to = { x: side === "left" ? 1 : 0, y: 0.5 }
  const alpha = strong ? GLOW_ALPHA.strong : GLOW_ALPHA.normal
  return (
    <LinearGradient
      colors={alpha.map((a) => `rgba(${SIDE_RGB},${a})`) as [string, string, string]}
      locations={GLOW_STOPS as [number, number, number]}
      start={from} end={to}
      style={styles.sideGlow}
      pointerEvents="none"
    />
  )
}

// Text on a both-sides screen sits on the side being worked: left on the
// left side, right on the right.
function sideAlign(side?: Side) {
  // Layout only, the same in every theme.
  return side === "right" ? sheet.get(null).alignRight : undefined
}

// What to do, in one glance: the target paired with the trained quality —
// "● Max force · 3–6 reps" — so the athlete knows why this rep range. The
// focus is a word, in the text colour (no red or yellow, docs/design-system.md).
function targetLine(ex: Exercise, C: Palette): { label?: string; color?: string; amount: string } {
  if (ex.type === "7/3s") return { amount: `7s hang · 3s rest × ${ex.series} · ${ex.edge}` }
  // A mobility hold typed as "30s" on a reps exercise reads as seconds.
  const timed = isTimedExercise(ex)
  const reps = timed && ex.unit !== "seconds" ? ex.reps.match(/\d+(\s*[-–]\s*\d+)?/)?.[0] ?? ex.reps : ex.reps
  const range = reps ? amountLabel(reps.replace(/\s*-\s*/, "–"), timed ? "seconds" : ex.unit) : ""
  const amount = ex.type === "both_sides" && range ? `${range} each side` : range
  if (ex.movementType === "mobility") return { label: "Mobility", color: C.textSecondary, amount }
  if (ex.focus) return { label: FOCUS_LABEL[ex.focus], color: C.textSecondary, amount }
  return { amount }
}

// The target as the running screens show it: the number big ("8–12", "30")
// and what it counts in words ("Reps · each side").
function targetParts(ex: RepExercise | BothSidesExercise): { big: string; unit: string } {
  const range = ex.reps.match(/\d+(\s*[-–]\s*\d+)?/)?.[0]
  const big = range ? range.replace(/\s*[-–]\s*/, "–") : ex.reps.trim() || "—"
  return { big, unit: `${isTimedExercise(ex) ? "Seconds" : "Reps"}${ex.type === "both_sides" ? " · each side" : ""}` }
}

// One exercise as a row (intro list, "Up next" on the rest screen): photo
// thumb (or an icon), name, and the same focus · target line as the header.
// With `onPress` it's the compact header on the Timer / Log steps: `name` is
// the level actually done, `load` the weight, and tapping goes to the brief.
// `side` "right" mirrors it (thumb and text on the right) to follow the side
// being worked.
function ExerciseRow({ exercise, name, load, onPress, side }: { exercise: Exercise; name?: string; load?: string; onPress?: () => void; side?: Side }) {
  const C = useC()
  const styles = useSheet(sheet)
  const { label, color, amount } = targetLine(exercise, C)
  const icon = exercise.type === "7/3s" ? "hand-left-outline"
    : exercise.movementType === "mobility" ? "body-outline" : "barbell-outline"
  const mirror = side === "right"
  const align = mirror ? styles.alignRight : undefined
  return (
    <Pressable style={({ pressed }) => [styles.exRow, mirror && styles.rowReverse, pressed && { opacity: 0.8 }]} onPress={onPress} disabled={!onPress}>
      {exercise.photoUri ? (
        <Image source={{ uri: exercise.photoUri }} style={styles.exRowThumb} contentFit="cover" />
      ) : (
        <View style={[styles.exRowThumb, styles.exRowIcon]}>
          <Ionicons name={icon} size={20} color={C.green} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={[styles.exRowName, align]} numberOfLines={2}>{name ?? exercise.name}</Text>
        <View style={[styles.exTargetRow, mirror && styles.rowReverse]}>
          {!!label && <View style={[styles.exFocusDot, { backgroundColor: color }]} />}
          <Text style={[styles.exRowDetail, align]} numberOfLines={1}>
            {!!label && <Text style={{ color }}>{label}</Text>}
            {!!label && !!amount ? " · " : ""}
            {amount}
          </Text>
        </View>
        {!!load && <Text style={[styles.exRowLoad, align]}>{load}</Text>}
      </View>
      {!!onPress && <Ionicons name={mirror ? "chevron-back" : "chevron-forward"} size={18} color={C.textSecondary} />}
    </Pressable>
  )
}

// 90 → "1:30", 60 → "1 min", 45 → "45 s".
function formatRest(secs: number): string {
  if (secs < 60) return `${secs} s`
  const m = Math.floor(secs / 60)
  const r = secs % 60
  return r ? `${m}:${String(r).padStart(2, "0")}` : `${m} min`
}

// ─── Reps / both-sides exercise: Brief → (Hold) → Set & log ──────────────────
// docs/sc-block-ux.md Phases 7–8. The athlete reads the exercise, puts the
// phone down, trains, comes back and reports:
// - Brief (round 1, or after a drop / swap): photo, the target big, the
//   focus as a word, and the load card (Change opens one sheet for weight,
//   band, level and setting).
// - Set & log (reps): the target and load stay big while the set is done,
//   then the reps (one "each side" row) and an optional effort. Round 2+
//   opens here.
// - Hold (timed): one tap, then get ready → hold → (switch → hold) by
//   itself (components/sc/ScHold.tsx), to Held: the seconds already filled
//   in, tap one to fix it.

type Side = "left" | "right"
// Edge Lifts with a max, round 1: brief → warmup ⇄ warmupRest (× 4) → timer.
type Step = "brief" | "pullupTest" | "bandTest" | "warmup" | "warmupRest" | "timer" | "log"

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
  onChangeExercise?: () => void // replace it with any library exercise (this session only)
  swapNote?: string        // set while swapped for another exercise
  onUndoSwap?: () => void
  setting?: ExerciseSetting  // adjustable setting: the coach's hints
  initialHardest?: boolean   // the "hardest setting" switch to start on
  startOnBrief: boolean    // false in round 2+ unless something changed
  warmup?: WarmupSet[]     // Edge Lifts, round 1: the warm-up holds before it
  noMax?: boolean          // Edge Lifts / Max Hangs, round 1, and the athlete has no max yet
  grip?: string            // Max Hangs: the edge size it's done on
  scaleOffered?: boolean   // Edge Lifts on a build with Bluetooth: the portable scale can be used
  initialLog?: Omit<ExerciseLog, "round">  // a set already logged (Undo / Back): reopens on its log screen with it
  nextLabel?: string       // the Done bar's "Next · …"
  onDone: (log: Omit<ExerciseLog, "round">) => void
}

function LoggedExerciseUI({
  exercise, levelChain, weightUnit, onWeightUnitChange, initialWeight, initialLevel, initialBand, suggestedBand, onBandFound, pullupTest, needsPullupTest, pullupRetest, onPullupTestDone, suggestionNote, suggestionDetail,
  roundDrop, onPickEasier, onChangeExercise, swapNote, onUndoSwap, setting, initialHardest, startOnBrief, warmup, noMax, grip, scaleOffered, initialLog, nextLabel, onDone,
}: LoggedExerciseUIProps) {
  const C = useC()
  const styles = useSheet(sheet)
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
  // A redo starts from what that set was logged at, not from the next
  // round's prefill (a drop may have moved it since).
  const num = (v?: string) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? n : null }
  const redo = initialLog
  const redoLevel = redo && levelChain
    ? levelChain.chain.find((l) => (redo.levelId ? l.exerciseId === redo.levelId : l.name === redo.exerciseName))
    : undefined
  const redoBand = redo?.band != null ? ladderIndexOf(redo.band) : -1

  const [step, setStep] = useState<Step>(redo ? "log" : startOnBrief ? "brief" : isTimed ? "timer" : "log")
  // One load for the exercise (both sides included) — it's set before lifting.
  const [weight, setWeight] = useState<number>(redo ? num(redo.weight ?? redo.weightLeft) ?? 0 : startWeight)
  const [level, setLevel] = useState<LevelStep | undefined>(redoLevel ?? startLevel)
  const [band, setBand] = useState<number>(redoBand >= 0 ? redoBand : initialBand)
  // Fresh result from this brief (a retest's starts empty: the old one is
  // what's being redone).
  const [testResult, setTestResult] = useState<PullupTestResult | undefined>(pullupRetest ? undefined : pullupTest)
  const [retestSkipped, setRetestSkipped] = useState(false)
  // Shown on the brief after the band finder couldn't reach the range even
  // with the most help (no negatives either).
  const [fallbackNote, setFallbackNote] = useState<string | null>(null)
  const askPullupTest = !!needsPullupTest && !testResult && !retestSkipped
  const [effort, setEffort] = useState<Effort | null>(redo?.effort ?? null)
  // Set on the brief, like the load: the app can't measure the setting, so
  // the athlete says when they're on the hardest one.
  const [hardest, setHardest] = useState(redo?.atHardestSetting ?? !!initialHardest)
  // Reps / seconds per side; one-sided exercises use `left` only. Nothing is
  // preselected — Done waits for a pick (see RepChips).
  const [amounts, setAmounts] = useState<Record<Side, number | null>>(
    !redo ? { left: null, right: null }
    : sides ? { left: num(redo.repsLeft), right: num(redo.repsRight) }
    : { left: num(redo.repsCompleted), right: null },
  )
  const setAmount = (s: Side) => (v: number) => setAmounts((prev) => ({ ...prev, [s]: v }))
  // Both sides by reps: one "each side" row until "Left and right differ".
  const [split, setSplit] = useState(!!redo && sides && redo.repsLeft !== redo.repsRight)
  // Timed: the hold starts by itself when it comes from the brief's bar
  // (one tap); otherwise (round 2+) it waits on its Start bar. Held shows
  // how each side's hold went.
  const [autoStart, setAutoStart] = useState(false)
  const [heldNotes, setHeldNotes] = useState<Partial<Record<Side, HeldNote>>>({})
  // The brief's load sheet (weight, band, level, setting).
  const [loadOpen, setLoadOpen] = useState(false)
  // Warm-up: which hold is up (or which one the rest leads to), and whether
  // it's all done (a note on the first set).
  const [warmIdx, setWarmIdx] = useState(0)
  const [warmSide, setWarmSide] = useState<Side>("left")   // both sides: left, then right
  const [warmedUp, setWarmedUp] = useState(!!initialLog)   // a redo was warmed up already
  const [warmupSkipped, setWarmupSkipped] = useState(false)
  const hasWarmup = !!warmup && warmup.length > 0
  const warmupDue = hasWarmup && !warmedUp && !warmupSkipped
  const firstSetStep: Step = isTimed ? "timer" : "log"
  // Edge Lifts on the portable scale (components/scale/ScaleViews.tsx): the
  // holds run on the scale's force instead of the plain timer, and what was
  // pulled is kept per side for the log.
  const scaleShown = !!scaleOffered && isTimed
  const scaleEnabled = useScaleEnabled()
  const onScale = scaleShown && scaleEnabled
  const toKg = (w: number) => (weightUnit === "kg" ? w : convertWeight(w, weightUnit, "kg"))
  const [forces, setForces] = useState<Partial<Record<Side, ScaleHoldResult>>>({})
  // The scale's holds go side by side (the pull starts each clock), not
  // through the timed hold's get ready / switch countdowns.
  const [scaleSide, setScaleSide] = useState<Side>("left")

  const [dropUndone, setDropUndone] = useState(false)
  const activeDrop = roundDrop && !dropUndone ? roundDrop : undefined
  function undoDrop() {
    if (roundDrop?.undo?.band != null) setBand(roundDrop.undo.band)
    if (roundDrop?.undo?.weight != null) setWeight(roundDrop.undo.weight)
    if (roundDrop?.undo?.level) setLevel(roundDrop.undo.level)
    setDropUndone(true)
  }
  // The suggestion note describes a specific proposed change — once the
  // athlete picks something else, showing it would misdescribe what's
  // actually selected, so it disappears (the suggested chip/value stays
  // marked separately so they can still see and return to it).
  const stillMatchesSuggestion = (isLevelMode ? level?.exerciseId === startLevel?.exerciseId && weight === startWeight : weight === startWeight)
    && band === initialBand
  const activeSuggestionNote = stillMatchesSuggestion ? suggestionNote : undefined

  // The displayed/logged identity — once in level mode, this exercise IS
  // whichever level is selected, not the container it was authored under.
  const displayName = isLevelMode && level ? level.name : exercise.name
  // A weighted ladder step (Weighted pull-ups) carries a weight too.
  const usesWeight = !isLevelMode || isWeightedStep(displayName)
  // Band-assisted (by the name actually done — a ladder can step on and off
  // the band level). Needs a focus: the test aims at its rep range.
  const bandFocus = exercise.focus && isBandAssisted(displayName) ? exercise.focus : undefined
  const needsBandTest = !!bandFocus && band < 0
  const loadLabel = bandFocus && band >= 0 ? comboLabel(BAND_LADDER[band])
    : usesWeight && weight > 0 ? `${weight} ${weightUnit}` : undefined
  const logSides: Side[] = sides ? ["left", "right"] : ["left"]
  const complete = logSides.every((s) => amounts[s] != null)

  // What the scale measured, for the log and its line on Held. A redo with
  // no new pull keeps what its first log said.
  const forceText = (r: ScaleHoldResult) =>
    `${r.avgKg != null ? `avg ${forceLabel(r.avgKg, weightUnit)}` : "no force on target"} · peak ${forceLabel(r.peakKg, weightUnit)}`
  const scaleNote = logSides.some((s) => forces[s])
    ? `Scale: ${logSides.filter((s) => forces[s]).map((s) => `${sides ? (s === "left" ? "left " : "right ") : ""}${forceText(forces[s]!)}`).join("; ")}`
    : redo?.notes
  // On the scale: needs a weight to pull to and a hold length.
  const scaleHold = onScale && weight > 0 && timerTarget > 0

  function handleSave() {
    if (!complete) return
    const rpe = effort ? String(effortToRpe(effort, exercise.focus)) : undefined
    const w = usesWeight && weight > 0 ? String(weight) : undefined
    const base = {
      exerciseIndex: 0,
      exerciseName: displayName,
      weightUnit,
      // "" = an id-less fallback step; log it as no id so name matching works.
      levelId: isLevelMode ? level?.exerciseId || undefined : undefined,
      effort: effort ?? undefined,
      ...(bandFocus && band >= 0 ? { band: comboId(BAND_LADDER[band]) } : {}),
      // A redo keeps the easier round its first log recorded.
      adjustedFrom: activeDrop ? adjustedFromFor(activeDrop, weight, level, band) : redo?.adjustedFrom,
      ...(setting ? { atHardestSetting: hardest } : {}),
      ...(grip ? { edge: grip } : {}),
      ...(scaleNote ? { notes: scaleNote } : {}),
    }
    onDone(sides
      // Both sides share the load and the effort (readRound takes the weaker
      // side's reps and the harder side's RPE, so this judges the same).
      ? { ...base, repsLeft: String(amounts.left), repsRight: String(amounts.right), weightLeft: w, weightRight: w, rpeLeft: rpe, rpeRight: rpe }
      : { ...base, repsCompleted: String(amounts.left), weight: w, rpe })
  }

  // Warm-up holds: the exercise as one tappable row (→ back to the brief).
  const header = (
    <View style={{ marginTop: 16 }}>
      <ExerciseRow
        exercise={exercise} name={displayName} load={loadLabel} onPress={() => setStep("brief")}
      />
    </View>
  )

  // ── Brief ──
  if (step === "brief") {
    const warmupFirst = warmupDue
    // The load card: the band, the weight (or bodyweight), or the ladder step.
    const stepIdx = levelChain && level ? levelChain.chain.findIndex((l) => l.exerciseId === level.exerciseId && l.name === level.name) : -1
    const load = bandFocus && band >= 0 ? { label: "Band", value: comboLabel(BAND_LADDER[band]) }
      : usesWeight ? { label: warmupFirst ? "Main sets" : "Load", value: weight > 0 ? `${weight} ${weightUnit}` : "Bodyweight" }
      : { label: "Level", value: levelChain && stepIdx >= 0 ? `Step ${stepIdx + 1} of ${levelChain.chain.length}` : displayName }
    return (
      <ExerciseScreen
        scrollKey="brief"
        footer={askPullupTest
          ? <PillButton title="Start pull-up test" icon="arrow-forward" onPress={() => setStep("pullupTest")} />
          : needsBandTest
          ? <PillButton title="Find your band" icon="arrow-forward" onPress={() => setStep("bandTest")} />
          : warmupDue
          ? <PillButton title="Start warm-up" icon="timer-outline" onPress={() => { setWarmIdx(0); setStep("warmup") }} />
          : isTimed
          // One tap: get ready, hold, switch sides and hold run by themselves
          // (on the scale, each pull starts its own clock).
          ? <StartBar
              label={`Start ${timerTarget} s hold`}
              sub={scaleHold ? "On the scale · your pull starts the clock" : sides ? "Left, then right · switches by itself" : "5 s to get ready"}
              onPress={() => { setAutoStart(!scaleHold); setStep("timer") }}
            />
          : <StartBar label="Start set" sub="Then log your reps" onPress={() => setStep("log")} />}
      >
        <ExercisePhotoBanner photoUri={exercise.photoUri} notes={exercise.notes} height={150} />
        <ScTargetHead
          name={displayName}
          big={parts.big}
          unit={parts.unit}
          focus={exercise.focus ? FOCUS_LABEL[exercise.focus] : undefined}
          cue={!warmupFirst && exercise.focus ? FOCUS_CUE[exercise.focus] : undefined}
          accessory={exercise.photoUri ? undefined : <ExerciseNotesIcon notes={exercise.notes} />}
        />
        {!!grip && <GripCard edge={grip} secs={timerTarget} />}
        {warmupFirst && <WarmupList sets={warmup!} unit={weightUnit} />}
        {!!noMax && (
          <View style={styles.noMaxCard}>
            <Text style={styles.noMaxTitle}>{grip ? `No max yet on ${grip}` : "No max yet"}</Text>
            <Text style={styles.noMaxText}>Warm up by feel today. Your coach will set up a test.</Text>
          </View>
        )}
        {!!swapNote && !!onUndoSwap && <SwapBanner note={swapNote} onUndo={onUndoSwap} />}
        {askPullupTest && (
          <View style={styles.noMaxCard}>
            <Text style={styles.noMaxTitle}>{pullupRetest ? "Pull-up retest" : "First pull-up session"}</Text>
            <Text style={styles.noMaxText}>
              {pullupRetest ? "Time to check your pull-ups again: the test updates your pull-up for each focus." : "A short test picks the right pull-up for each focus."} Scapulas retracted on every rep.
            </Text>
            {pullupRetest && <TextLink label="Not today" onPress={() => setRetestSkipped(true)} />}
          </View>
        )}
        {!!fallbackNote && (
          <View style={styles.noMaxCard}>
            <Text style={styles.noMaxText}>{fallbackNote}</Text>
          </View>
        )}
        {!askPullupTest && needsBandTest ? (
          <>
            <View style={styles.noMaxCard}>
              <Text style={styles.noMaxTitle}>No band yet</Text>
              <Text style={styles.noMaxText}>A short test finds the band for {target ? `${target.low}–${target.high}` : "your"} reps. Already know it? Pick it below.</Text>
            </View>
            <BandPicker value={band} onChange={(i) => { setBand(i); onBandFound(i) }} />
          </>
        ) : (
          <ScLoadCard
            label={load.label}
            value={load.value}
            // One reason line: the easier (or harder) round, or why the load moved since last time.
            reason={activeDrop?.note ?? activeSuggestionNote}
            onChange={() => setLoadOpen(true)}
            onUndo={activeDrop?.undo ? undoDrop : undefined}
          />
        )}
        {/* Edge Lifts: pull on the portable scale instead (components/scale/ScaleViews.tsx). */}
        {scaleShown && <ScaleCard unit={weightUnit} />}
        {!!activeDrop?.pickEasier && !!onPickEasier && (
          <View style={styles.ghostStart}>
            <Ghost label="Pick an easier exercise" icon="swap-horizontal" onPress={onPickEasier} />
          </View>
        )}
        {!!onChangeExercise && (
          <View style={styles.ghostStart}>
            <Ghost label="Change exercise" icon="swap-horizontal" onPress={onChangeExercise} />
          </View>
        )}
        <ScSheet visible={loadOpen} title={load.label === "Main sets" ? "Change load" : `Change ${load.label.toLowerCase()}`} onClose={() => setLoadOpen(false)}>
          <LoadControl
            open
            weight={weight} setWeight={setWeight} weightUnit={weightUnit} onWeightUnitChange={onWeightUnitChange} weightStep={weightStep}
            levelChain={levelChain} level={level} setLevel={setLevel}
            weightWithLevel={isLevelMode && usesWeight}
            suggestedLevelId={initialLevel?.exerciseId}
            suggestionNote={activeSuggestionNote}
            suggestionDetail={activeSuggestionNote ? suggestionDetail : undefined}
            prefix={warmupFirst ? "Then" : undefined}
          />
          {!!bandFocus && !needsBandTest && (
            <BandPicker value={band} suggested={suggestedBand} onChange={setBand} onRetest={() => { setLoadOpen(false); setStep("bandTest") }} />
          )}
          {!!setting && <SettingCard setting={setting} hardest={hardest} onChange={setHardest} />}
        </ScSheet>
      </ExerciseScreen>
    )
  }

  // ── Pull-up assessment ──
  if (step === "pullupTest") {
    return (
      <PullupTestUI
        exercise={exercise}
        name={displayName}
        onDone={(r) => {
          onPullupTestDone(r)
          setTestResult(r)
          const focus = exercise.focus
          const at = levelChain && focus ? stepForVariation(levelChain.chain, variationFor(focus, r)) : -1
          if (at >= 0) setLevel(levelChain!.chain[at])
          // Band-assisted today and no band yet → straight to the band finder.
          setStep(at >= 0 && isBandAssisted(levelChain!.chain[at].name) && band < 0 ? "bandTest" : "brief")
        }}
        onCancel={() => setStep("brief")}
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
              setFallbackNote(`Not in range yet even with ${comboLabel(BAND_LADDER[i])}: ${levelChain.chain[easier].name} today. Bands again once it gets easy.`)
            } else {
              setFallbackNote(`Not in range yet even with ${comboLabel(BAND_LADDER[i])}: use it and do as many clean reps as you can.`)
            }
          }
          setStep("brief")
        }}
        onCancel={() => setStep("brief")}
      />
    )
  }

  // ── Warm-up hold ──
  if (step === "warmup" && hasWarmup) {
    const set = warmup![warmIdx]
    // Both sides: the left hold, then the right one, then the rest.
    const toRight = sides && warmSide === "left"
    const holdDone = () => {
      if (toRight) {
        setWarmSide("right")
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
      } else {
        setWarmSide("left")
        setStep("warmupRest")
      }
    }
    // Straight to the main set (warmed up already, or the scale let them down).
    const skipWarmup = () => {
      setWarmSide("left")
      setWarmupSkipped(true)
      setStep(firstSetStep)
    }
    return (
      <ExerciseScreen
        background={sides ? <SideGlow side={warmSide} /> : undefined}
        scrollKey={`warmup-${warmIdx}-${warmSide}`}
        // The hold moves on by itself; this is the way past it when it can't
        // (a ghost, not the Start bar: it isn't what's expected next).
        footer={<Ghost label={toRight ? "Skip to right side" : "Skip to rest"} icon="play-skip-forward" onPress={holdDone} height={52} />}
      >
        {header}
        {onScale && set.weight > 0 ? (
          <>
            {sides && <Text style={[styles.timerSideTitle, sideAlign(warmSide)]}>{warmSide === "left" ? "Left side" : "Right side"}</Text>}
            <ScaleHold
              key={`${warmIdx}-${warmSide}`}
              mode={{ kind: "target", targetKg: toKg(set.weight), secs: set.secs }}
              unit={weightUnit}
              label={`Warm-up ${warmIdx + 1} of ${warmup!.length} · ${set.secs} s`}
              onDone={() => holdDone()}
            />
          </>
        ) : (
          <>
            <View style={[{ gap: 4 }, sideAlign(sides ? warmSide : undefined)]}>
              <Text style={[styles.sectionLabel, { color: C.yellow }, sideAlign(sides ? warmSide : undefined)]}>Warm-up {warmIdx + 1} of {warmup!.length}</Text>
              <Text style={[styles.timedBig, { color: C.textPrimary }, sideAlign(sides ? warmSide : undefined)]}>
                {set.weight > 0 ? <>{set.weight}<Text style={styles.timedBigUnit}> {weightUnit}</Text></> : "Bodyweight"}
              </Text>
            </View>
            {sides && <Text style={[styles.timerSideTitle, sideAlign(warmSide)]}>{warmSide === "left" ? "Left side" : "Right side"}</Text>}
            <TimedAmountControl key={`${warmIdx}-${warmSide}`} target={set.secs} fixed onChange={holdDone} />
          </>
        )}
        <TextLink label="Skip the warm-up" onPress={skipWarmup} />
      </ExerciseScreen>
    )
  }

  // ── Rest after a warm-up hold ──
  if (step === "warmupRest" && hasWarmup) {
    const last = warmIdx === warmup!.length - 1
    const next = last ? undefined : warmup![warmIdx + 1]
    const done = () => {
      if (last) {
        setWarmedUp(true)
        setStep(firstSetStep)
      } else {
        setWarmIdx((i) => i + 1)
        setStep("warmup")
      }
    }
    return (
      <WarmupRest
        key={warmIdx}
        secs={last ? EDGE_WARMUP.lastRestSecs : EDGE_WARMUP.restSecs}
        title={last ? "Main set next" : `Warm-up ${warmIdx + 2} of ${warmup!.length} next`}
        upNext={<ExerciseRow
          exercise={exercise}
          name={last ? displayName : `${displayName} · warm-up ${warmIdx + 2}`}
          load={last ? loadLabel : `${next!.weight > 0 ? `${next!.weight} ${weightUnit}` : "Bodyweight"} · ${next!.secs} s`}
        />}
        onDone={done}
      />
    )
  }

  // ── Hold (timed only) ──
  if (step === "timer") {
    // Skip the timer: Held with the seconds at the target's low end, to fix there.
    function enterManually() {
      const start = target?.low ?? timerTarget
      setAmounts((prev) => ({ left: prev.left ?? start, right: sides ? prev.right ?? start : null }))
      setHeldNotes(sides ? { left: "entered", right: "entered" } : { left: "entered" })
      setStep("log")
    }
    const how = (early: boolean): HeldNote => (early ? "early" : "full")

    // On the portable scale (Edge Lifts): side by side, each clock started
    // by the pull itself (components/scale/ScaleViews.tsx), then Held.
    if (scaleHold) {
      const side = scaleSide
      const sideDone = amounts[side] != null && !!forces[side]
      const toRight = sides && side === "left"
      return (
        <ExerciseScreen
          background={sides ? <SideGlow side={side} /> : undefined}
          scrollKey={`scale-${side}`}
          footer={<StartBar
            label={toRight ? "Switch to right side" : "Log it"}
            sub={sideDone ? undefined : "Finish the hold first"}
            icon="arrow-forward"
            onPress={toRight
              ? () => { setScaleSide("right"); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}) }
              : () => setStep("log")}
            disabled={!sideDone}
          />}
        >
          {header}
          {warmedUp && hasWarmup && <WarmedUpNote />}
          <View style={styles.inputSection}>
            {sides && <Text style={[styles.timerSideTitle, sideAlign(side)]}>{side === "left" ? "Left side" : "Right side"}</Text>}
            {sideDone
              ? <ScaleHoldDone result={forces[side]!} unit={weightUnit} onRedo={() => {
                  setAmounts((prev) => ({ ...prev, [side]: null }))
                  setForces((prev) => { const n = { ...prev }; delete n[side]; return n })
                }} />
              : <ScaleHold
                  key={side}
                  mode={{ kind: "target", targetKg: toKg(weight), secs: timerTarget }}
                  unit={weightUnit}
                  label={`Hold ${timerTarget} s on the scale`}
                  onDone={(r) => {
                    setForces((prev) => ({ ...prev, [side]: r }))
                    setAmount(side)(r.secs)
                    setHeldNotes((prev) => ({ ...prev, [side]: how(r.endedEarly) }))
                  }}
                />}
            <TextLink label="Enter seconds instead" onPress={enterManually} />
          </View>
        </ExerciseScreen>
      )
    }

    return (
      <ScHold
        name={displayName}
        target={timerTarget}
        sides={sides}
        autoStart={autoStart}
        onManual={enterManually}
        onNamePress={() => setStep("brief")}
        onDone={(r: HoldResult) => {
          setAmounts({ left: r.left, right: sides ? r.right ?? 0 : null })
          setHeldNotes(sides ? { left: how(r.leftEarly), right: how(r.rightEarly) } : { left: how(r.leftEarly) })
          setAutoStart(false)
          setStep("log")
        }}
      />
    )
  }

  // ── Set & log (reps) / Held (timed) ──
  const doneBar = (
    <StartBar
      label="Done"
      sub={complete ? nextLabel : sides && split ? "Pick both sides first" : "Pick your reps first"}
      icon="checkmark"
      onPress={handleSave}
      disabled={!complete}
    />
  )
  if (isTimed) {
    return (
      <ExerciseScreen scrollKey="held" footer={doneBar}>
        <ScHeld
          name={displayName}
          target={timerTarget}
          sides={sides}
          amounts={amounts}
          notes={heldNotes}
          onChange={(s, v) => setAmount(s)(v)}
          effort={usesWeight ? { value: effort, onChange: setEffort } : undefined}
          onNamePress={() => setStep("brief")}
        />
        {/* What the portable scale measured (saved with the log). */}
        {!!scaleNote && <Text style={styles.warmupRowNote}>{scaleNote}</Text>}
      </ExerciseScreen>
    )
  }
  return (
    <ExerciseScreen scrollKey="log" footer={doneBar}>
      {warmedUp && hasWarmup && !redo && <WarmedUpNote />}
      {/* Readable from the floor while the set is done; tap for the brief. */}
      <ScSetLogHero name={displayName} big={parts.big} unit={parts.unit} load={loadLabel} onPress={() => setStep("brief")} />
      <View style={styles.hairline} />
      <View style={styles.logRows}>
        {sides && !split ? (
          <View>
            <Label right={<TextLink label="Left and right differ" onPress={() => setSplit(true)} />}>How many? · each side</Label>
            <RepChips target={target} value={amounts.left} onChange={(v) => setAmounts({ left: v, right: v })} label="Reps each side" />
          </View>
        ) : logSides.map((s) => (
          <View key={s}>
            <Label align={s === "right" ? "right" : undefined}>{sides ? (s === "left" ? "Left side" : "Right side") : "How many?"}</Label>
            <RepChips target={target} value={amounts[s]} onChange={setAmount(s)} label={sides ? `${s === "left" ? "Left" : "Right"} side reps` : "Reps"} />
          </View>
        ))}
        {usesWeight && (
          <View>
            <Label>Effort · optional</Label>
            <EffortRow value={effort} onChange={setEffort} />
          </View>
        )}
      </View>
    </ExerciseScreen>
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

// Max Hangs' brief: the grip (edge size) and the hang.
function GripCard({ edge, secs }: { edge: string; secs: number }) {
  const styles = useSheet(sheet)
  return (
    <View style={styles.inputSection}>
      <Text style={styles.sectionLabel}>Grip</Text>
      <View style={styles.warmupRow}>
        <Text style={styles.warmupRowWeight}>{edge} edge</Text>
        <Text style={styles.warmupRowSecs}>{secs || MAX_HANGS.holdSecs} s hangs</Text>
      </View>
      <Text style={styles.warmupRowNote}>Weight is added to your bodyweight.</Text>
      <ScapulaCue />
    </View>
  )
}

// Max Hangs: shoulder blades retracted on every hang (coach 2026-11-11).
function ScapulaCue() {
  const styles = useSheet(sheet)
  return (
    <View style={styles.noMaxCard}>
      <Text style={styles.noMaxTitle}>Shoulder blades back</Text>
      <Text style={styles.noMaxText}>{SCAPULA_CUE}</Text>
    </View>
  )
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
  const C = useC()
  const styles = useSheet(sheet)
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

  const header = (
    <View style={{ marginTop: 16 }}>
      <ExerciseRow exercise={exercise} name={`${exercise.name} · ${edge} · max test`} load={hangLoadLabel(weight, weightUnit)} />
    </View>
  )
  const triesList = tries.length > 0 && (
    <View style={styles.inputSection}>
      <Text style={styles.sectionLabel}>Tries</Text>
      <View style={{ gap: 6 }}>
        {tries.map((t, i) => (
          <View key={i} style={styles.warmupRow}>
            <Text style={styles.warmupRowNum}>{i + 1}</Text>
            <Text style={styles.warmupRowWeight}>{hangLoadLabel(t.weight, weightUnit)}</Text>
            <Text style={styles.warmupRowSecs}>
              {t.held ? `Held · ${t.effort ? EFFORT_LABEL[t.effort] : ""}` : `${t.secs ?? 0} s · ${t.reason === "mistake" ? "Mistake" : "Too hard"}`}
            </Text>
          </View>
        ))}
      </View>
    </View>
  )

  // ── Set the load ──
  if (step === "set") {
    return (
      <ExerciseScreen
        scrollKey="hang-test-set"
        footer={<PillButton title={`Hang ${hold} s`} icon="timer-outline" onPress={() => setStep("hang")} />}
      >
        {header}
        <Text style={styles.warmupRowNote}>
          Warm up by feel first. Each try is a {hold} s hang on the {edge} edge, {formatRest(MAX_HANGS.testRestSecs)} rest between tries. The app picks the next load from how it went.
        </Text>
        <ScapulaCue />
        <View style={styles.inputSection}>
          <Text style={styles.sectionLabel}>Weight added (0 = bodyweight)</Text>
          <Stepper value={weight} onChange={setWeight} step={DEFAULT_LOAD_STEP[weightUnit]} suffix={` ${weightUnit}`} />
          <Text style={styles.warmupRowNote}>
            {hangLoadLabel(weight, weightUnit)}{lastMaxKg != null ? ` · last max on ${edge}: ${hangLoadLabel(convertWeight(lastMaxKg, "kg", weightUnit), weightUnit)}` : ""}
          </Text>
        </View>
        {triesList}
        {tries.length > 0 && (
          <Pressable onPress={() => { setResult(best != null ? { kind: "done", weight: best } : { kind: "bigger_edge", edge: biggerEdge(edge) }); setStep("summary") }} hitSlop={6}>
            <Text style={styles.linkText}>End the test here</Text>
          </Pressable>
        )}
      </ExerciseScreen>
    )
  }

  // ── The hang ──
  if (step === "hang") {
    return (
      <ExerciseScreen
        scrollKey={`hang-test-${tries.length}`}
        footer={<PillButton title="Hang first" icon="arrow-forward" onPress={() => {}} disabled />}
      >
        {header}
        <View style={styles.inputSection}>
          <Text style={styles.sectionLabel}>Try {tries.length + 1} · {hangLoadLabel(weight, weightUnit)}</Text>
          <TimedAmountControl
            target={hold}
            fixed
            onChange={(s) => { setSecs(s); setStep(s >= hold ? "held" : "failed") }}
          />
          <Text style={styles.warmupRowNote}>Tap Stop if you come off early.</Text>
        </View>
        <ScapulaCue />
      </ExerciseScreen>
    )
  }

  // ── Held: how hard? ──
  if (step === "held") {
    return (
      <ExerciseScreen scrollKey="hang-test-held" footer={<PillButton title="Pick how it felt" icon="checkmark" onPress={() => {}} disabled />}>
        {header}
        <View style={styles.inputSection}>
          <Text style={styles.sectionLabel}>Held {hold} s · how hard was it?</Text>
          <View style={styles.chipGrid}>
            {EFFORTS.map((e) => (
              <Pressable key={e} style={[styles.repChip, styles.effortChip]} onPress={() => record({ weight, held: true, secs, effort: e })}>
                <Text style={styles.repChipText}>{EFFORT_LABEL[e]}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.warmupRowNote}>{"Max = nothing left in the tank: that's your max."}</Text>
        </View>
      </ExerciseScreen>
    )
  }

  // ── Let go early: mistake or too hard? ──
  if (step === "failed") {
    return (
      <ExerciseScreen scrollKey="hang-test-failed" footer={<PillButton title="Pick one" icon="checkmark" onPress={() => {}} disabled />}>
        {header}
        <View style={styles.inputSection}>
          <Text style={styles.sectionLabel}>Came off at {secs} s · what happened?</Text>
          <View style={styles.chipGrid}>
            <Pressable style={[styles.repChip, styles.effortChip]} onPress={() => record({ weight, held: false, secs, reason: "mistake" })}>
              <Text style={styles.repChipText}>A mistake</Text>
            </Pressable>
            <Pressable style={[styles.repChip, styles.effortChip]} onPress={() => record({ weight, held: false, secs, reason: "too_hard" })}>
              <Text style={styles.repChipText}>Too hard</Text>
            </Pressable>
          </View>
          <Text style={styles.warmupRowNote}>A mistake: bad grip, slipped, shoulders let go — you get the same load again.</Text>
        </View>
      </ExerciseScreen>
    )
  }

  // ── Rest before the next try ──
  if (step === "rest" && result?.kind === "try") {
    const why = result.why === "retry" ? "Same load again" : result.why === "down" ? "Lighter" : "Heavier"
    return (
      <WarmupRest
        key={tries.length}
        secs={MAX_HANGS.testRestSecs}
        title={`Try ${tries.length + 1} next · ${why}`}
        upNext={<ExerciseRow exercise={exercise} name={`${exercise.name} · ${edge}`} load={`${hangLoadLabel(result.weight, weightUnit)} · ${hold} s`} />}
        onDone={() => setStep("set")}
      />
    )
  }

  // ── Summary ──
  const max = result?.kind === "done" ? result.weight : best
  const bigger = result?.kind === "bigger_edge" ? result.edge : null
  return (
    <ExerciseScreen
      scrollKey="hang-test-summary"
      footer={max != null
        ? <PillButton title={saving ? "Saving…" : `Save max · ${hangLoadLabel(max, weightUnit)}`} icon="checkmark" onPress={() => { void save(max) }} disabled={saving} />
        : bigger
          ? <PillButton title={`Try the ${bigger} edge`} icon="arrow-forward" onPress={() => switchEdge(bigger)} />
          : <PillButton title="Finish without a max" icon="checkmark" onPress={() => finish(null)} />}
    >
      {header}
      {max != null ? (
        <View style={styles.inputSection}>
          <Text style={styles.sectionLabel}>Your max on {edge}</Text>
          <Text style={[styles.timedBig, { color: C.textPrimary }]}>{max > 0 ? <>+{max}<Text style={styles.timedBigUnit}> {weightUnit}</Text></> : "Bodyweight"}</Text>
          <Text style={styles.warmupRowNote}>The heaviest load you held {hold} s.</Text>
        </View>
      ) : (
        <View style={styles.noMaxCard}>
          <Text style={styles.noMaxTitle}>No hang on {edge} yet</Text>
          <Text style={styles.noMaxText}>
            {bigger ? `Bodyweight was too hard on this edge. Rest ${formatRest(MAX_HANGS.testRestSecs)} and test the ${bigger} edge instead.` : "Tell your coach how it went."}
          </Text>
        </View>
      )}
      {triesList}
      {max == null && bigger && (
        <Pressable onPress={() => finish(null)} hitSlop={6}>
          <Text style={styles.linkText}>Finish without a max</Text>
        </Pressable>
      )}
    </ExerciseScreen>
  )
}

// The brief's warm-up: one line per hold, weight and seconds only.
function WarmupList({ sets, unit }: { sets: WarmupSet[]; unit: WeightUnit }) {
  const styles = useSheet(sheet)
  return (
    <View style={styles.inputSection}>
      <Text style={styles.sectionLabel}>Warm-up first</Text>
      <View style={{ gap: 6 }}>
        {sets.map((s, i) => (
          <View key={i} style={styles.warmupRow}>
            <Text style={styles.warmupRowNum}>{i + 1}</Text>
            <Text style={styles.warmupRowWeight}>{s.weight > 0 ? `${s.weight} ${unit}` : "Bodyweight"}</Text>
            <Text style={styles.warmupRowSecs}>{s.secs} s</Text>
          </View>
        ))}
      </View>
      <Text style={styles.warmupRowNote}>{formatRest(EDGE_WARMUP.restSecs)} rest between sets</Text>
    </View>
  )
}

// Rest after a warm-up hold: the same ring as the rest between rounds. Goes
// on by itself when it runs out.
function WarmupRest({ secs, title, upNext, onDone }: { secs: number; title: string; upNext: React.ReactNode; onDone: () => void }) {
  const C = useC()
  const styles = useSheet(sheet)
  const [remaining, setRemaining] = useState(secs)
  const doneRef = useRef(onDone)
  doneRef.current = onDone
  const clock = usePauseClock()
  const { now } = clock
  useEffect(() => {
    const end = now() + secs * 1000
    const id = setInterval(() => {
      const r = Math.max(0, Math.ceil((end - now()) / 1000))
      setRemaining(r)
      if (r <= 0) {
        clearInterval(id)
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        doneRef.current()
      }
    }, 200)
    return () => clearInterval(id)
  }, [secs, now])
  return (
    <ExerciseScreen
      scrollKey="warmup-rest"
      footer={<PillButton title="Skip rest" icon="play-skip-forward" variant="secondary" onPress={onDone} />}
    >
      <View style={{ gap: 4, marginTop: 16 }}>
        <Text style={styles.exKicker}>Rest</Text>
        <Text style={styles.introTitle}>{title}</Text>
      </View>
      <View style={styles.restCircle}>
        <TimerRing
          size={220}
          fill={ringFill(secs, remaining)}
          color={timerColor(C, "rest")}
          title="Rest"
          seconds={remaining}
          text={`${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`}
          paused={clock.paused}
          onTogglePause={remaining > 0 ? clock.toggle : undefined}
        />
      </View>
      <Text style={styles.sectionLabel}>Up next</Text>
      {upNext}
    </ExerciseScreen>
  )
}

function WarmedUpNote() {
  const styles = useSheet(sheet)
  return (
    <View style={styles.suggestionBanner}>
      <Text style={styles.suggestionBannerText}>Warm-up done</Text>
    </View>
  )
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
  const styles = useSheet(sheet)
  const start = currentMaxKg ? convertWeight(currentMaxKg, "kg", weightUnit) : 0
  const [weight, setWeight] = useState(start)
  const [saving, setSaving] = useState(false)
  const secs = EDGE_WARMUP.testHoldSecs
  // On the portable scale: max pulls of the test's length; the best
  // average force becomes the max (utils/scale/hold.ts).
  const scaleEnabled = useScaleEnabled()
  const onScale = !!scaleOffered && scaleEnabled
  const [tries, setTries] = useState<MaxTry[]>([])
  const [pulling, setPulling] = useState(true)
  const [tryKey, setTryKey] = useState(0)
  const [letGo, setLetGo] = useState(false)
  const valid = weight > 0 && (!onScale || tries.length > 0)
  const triesNote = tries.map((t, i) => `try ${i + 1} avg ${forceLabel(t.avg, weightUnit)}, peak ${forceLabel(t.peak, weightUnit)}`).join("; ")
  function finish() {
    onDone({
      exerciseIndex: 0, exerciseName: exercise.name, repsCompleted: String(secs), weight: String(weight), weightUnit,
      ...(onScale && tries.length ? { notes: `Max test on the scale: ${triesNote}` } : {}),
    })
  }
  function pulled(r: ScaleHoldResult) {
    if (r.endedEarly || r.avgKg == null) {
      setLetGo(true)
    } else {
      const all = [...tries, { avg: r.avgKg, peak: r.peakKg }]
      setTries(all)
      setWeight(roundForce(convertWeight(bestTry(all)!.avg, "kg", weightUnit), DEFAULT_LOAD_STEP[weightUnit]))
      setLetGo(false)
    }
    setPulling(false)
  }
  async function save() {
    if (!valid || !userId) return
    const kg = weightUnit === "kg" ? weight : convertWeight(weight, "lb", "kg")
    setSaving(true)
    try {
      await setEdgeLiftMax(userId, kg, "test")
      onSaved(kg)
      finish()
    } catch (e: any) {
      setSaving(false)
      Alert.alert("Max not saved", `${e?.message ?? "Couldn't reach the server."} Tell your coach: ${weight} ${weightUnit}.`, [
        { text: "Try again", onPress: () => { void save() } },
        { text: "Continue", style: "cancel", onPress: finish },
      ])
    }
  }
  return (
    <ExerciseScreen
      scrollKey="max-test"
      footer={<PillButton title={saving ? "Saving…" : valid ? "Save max" : onScale ? "Pull first" : "Enter the weight first"} icon="checkmark" onPress={save} disabled={saving || !valid} />}
    >
      <View style={{ marginTop: 16 }}>
        <ExerciseRow exercise={exercise} name={`${exercise.name} · max test`} />
      </View>
      {!!scaleOffered && <ScaleCard unit={weightUnit} />}
      {onScale ? (
        <View style={styles.inputSection}>
          {pulling ? (
            <ScaleHold
              key={tryKey}
              mode={{ kind: "max", secs }}
              unit={weightUnit}
              label={`Try ${tries.length + 1} · pull ${secs} s`}
              onDone={pulled}
              wayOut={false}
            />
          ) : (
            <>
              {letGo && <Text style={styles.warmupRowNote}>{`You let go before ${secs} s: that try doesn't count.`}</Text>}
              {tries.length > 0 && (
                <View style={{ gap: 6 }}>
                  {tries.map((t, i) => (
                    <View key={i} style={styles.warmupRow}>
                      <Text style={styles.warmupRowNum}>{i + 1}</Text>
                      <Text style={styles.warmupRowWeight}>{forceLabel(t.avg, weightUnit)}</Text>
                      <Text style={styles.warmupRowSecs}>peak {forceLabel(t.peak, weightUnit)}</Text>
                    </View>
                  ))}
                </View>
              )}
              <Pressable onPress={() => { setTryKey((k) => k + 1); setPulling(true) }} hitSlop={6}>
                <Text style={styles.linkText}>{tries.length > 0 ? "Pull again (rest 3 min first)" : "Pull again"}</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : (
        <View style={styles.inputSection}>
          <Text style={styles.sectionLabel}>Hold timer</Text>
          <TimedAmountControl target={secs} fixed onChange={() => {}} />
        </View>
      )}
      {(!onScale || tries.length > 0) && (
        <View style={styles.inputSection}>
          <Text style={styles.sectionLabel}>{onScale ? `Your max · best ${secs} s average` : `Heaviest weight held ${secs} s`}</Text>
          <Stepper value={weight} onChange={setWeight} step={DEFAULT_LOAD_STEP[weightUnit]} suffix={` ${weightUnit}`} />
          {!!currentMaxKg && <Text style={styles.warmupRowNote}>Last max: {start} {weightUnit}</Text>}
        </View>
      )}
    </ExerciseScreen>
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
function MobilityExerciseUI({ exercise, initialLog, nextLabel, onChangeExercise, swapNote, onUndoSwap, onDone }: {
  exercise: RepExercise | BothSidesExercise
  initialLog?: Omit<ExerciseLog, "round">  // a set already logged (Undo / Back)
  nextLabel?: string
  onChangeExercise?: () => void
  swapNote?: string
  onUndoSwap?: () => void
  onDone: (log: Omit<ExerciseLog, "round">) => void
}) {
  const styles = useSheet(sheet)
  const isTimed = isTimedExercise(exercise)
  const sides = exercise.type === "both_sides"
  const target = targetNumber(exercise.reps)
  const parts = targetParts(exercise)
  const num = (v?: string) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? n : null }
  const [step, setStep] = useState<"brief" | "hold" | "held">(initialLog && isTimed ? "held" : "brief")
  const [held, setHeld] = useState<Record<Side, number | null>>(
    !initialLog ? { left: null, right: null }
    : sides ? { left: num(initialLog.repsLeft), right: num(initialLog.repsRight) }
    : { left: num(initialLog.repsCompleted), right: null },
  )
  const [notes, setNotes] = useState<Partial<Record<Side, HeldNote>>>({})

  function save(secs?: Record<Side, number | null>) {
    const base = { exerciseIndex: 0, exerciseName: exercise.name }
    if (!isTimed) return onDone({ ...base, repsCompleted: exercise.reps || undefined })
    const v = (s: Side) => String(secs?.[s] ?? target)
    onDone(sides ? { ...base, repsLeft: v("left"), repsRight: v("right") } : { ...base, repsCompleted: v("left") })
  }

  if (step === "hold") {
    const how = (early: boolean): HeldNote => (early ? "early" : "full")
    return (
      <ScHold
        name={exercise.name}
        target={target}
        sides={sides}
        autoStart
        onDone={(r: HoldResult) => {
          setHeld({ left: r.left, right: sides ? r.right ?? 0 : null })
          setNotes(sides ? { left: how(r.leftEarly), right: how(r.rightEarly) } : { left: how(r.leftEarly) })
          setStep("held")
        }}
      />
    )
  }
  if (step === "held") {
    return (
      <ExerciseScreen scrollKey="mobility-held" footer={<StartBar label="Done" sub={nextLabel} icon="checkmark" onPress={() => save(held)} />}>
        <ScHeld
          name={exercise.name}
          target={target}
          sides={sides}
          amounts={held}
          notes={notes}
          onChange={(s, v) => setHeld((prev) => ({ ...prev, [s]: v }))}
          onNamePress={() => setStep("brief")}
        />
      </ExerciseScreen>
    )
  }
  return (
    <ExerciseScreen
      scrollKey="mobility"
      footer={isTimed
        ? <StartBar label={`Start ${target} s hold`} sub={sides ? "Left, then right · switches by itself" : "5 s to get ready"} onPress={() => setStep("hold")} />
        : <StartBar label="Done" sub={nextLabel} icon="checkmark" onPress={() => save()} />}
    >
      <ExercisePhotoBanner photoUri={exercise.photoUri} notes={exercise.notes} height={150} />
      <ScTargetHead
        name={exercise.name}
        big={parts.big}
        unit={parts.unit}
        focus="Mobility"
        accessory={exercise.photoUri ? undefined : <ExerciseNotesIcon notes={exercise.notes} />}
      />
      {!!swapNote && !!onUndoSwap && <SwapBanner note={swapNote} onUndo={onUndoSwap} />}
      {isTimed && <TextLink label="Log it without the timer" onPress={() => save()} />}
      {!!onChangeExercise && (
        <View style={styles.ghostStart}>
          <Ghost label="Change exercise" icon="swap-horizontal" onPress={onChangeExercise} />
        </View>
      )}
    </ExerciseScreen>
  )
}

// ─── 7/3s Exercise UI ─────────────────────────────────────────────────────────

interface SevenThreesUIProps {
  exercise: SevenThreesExercise
  initialLog?: Omit<ExerciseLog, "round">  // a set already logged (Undo / Back): opens on Done
  nextLabel?: string
  onDone: (log: Omit<ExerciseLog, "round">) => void
}

type SevenThreesPhase = "ready" | "hanging" | "prepare" | "resting" | "done"

// 7 s hang / 3 s rest repeaters on the hold screen (components/sc/ScHold.tsx
// HoldFrame): HANG and REST as words, "Series 3 of 6", the big dial (tap to
// pause). Go cue when a hang starts, stop cue when it ends; no ticks (the
// rests are 3 s).
function SevenThreesUI({ exercise, initialLog, nextLabel, onDone }: SevenThreesUIProps) {
  const C = useC()
  const [seriesDone, setSeriesDone] = useState(initialLog?.seriesDone ?? 0)
  const [innerPhase, setInnerPhase] = useState<SevenThreesPhase>(initialLog ? "done" : "ready")
  const [timeRemaining, setTimeRemaining] = useState<number | null>(null)
  const [effort, setEffort] = useState<Effort | null>(initialLog?.effort ?? null)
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
    timerRef.current = setInterval(() => {
      const remaining = Math.ceil((endRef.current - Date.now()) / 1000)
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

  function startTimer(duration: number, onDone: () => void) {
    endRef.current = Date.now() + duration * 1000
    stepDoneRef.current = onDone
    setTimeRemaining(duration)
    tick()
  }

  function pause() {
    if (timerRef.current !== null) clearInterval(timerRef.current)
    timerRef.current = null
    pausedMsRef.current = Math.max(0, endRef.current - Date.now())
    setPaused(true)
  }

  function resume() {
    endRef.current = Date.now() + pausedMsRef.current
    setPaused(false)
    tick()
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
        setInnerPhase("done")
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

  function handleFinish() {
    onDone({
      exerciseIndex: 0,
      exerciseName: exercise.name,
      edge: exercise.edge,
      seriesDone,
      rpe: effort ? String(effortToRpe(effort)) : undefined,
      effort: effort ?? undefined,
    })
  }

  const name = exercise.name || "7/3s"
  // The dial for a step `total` s long; paused, it turns ink with "Paused".
  const ring = (phase: "work" | "rest" | "prepare", total: number, title: string) => ({
    fill: ringFill(total, timeRemaining ?? 0), color: timerColor(C, phase), title, seconds: timeRemaining ?? 0,
    glow: phase === "work", paused, onTogglePause: paused ? resume : pause,
  })

  if (innerPhase === "ready") {
    return (
      <ExerciseScreen scrollKey="sevenThrees-ready" footer={<StartBar label="Start 7/3s" sub={`${exercise.series} × 7 s hang · 3 s rest`} onPress={handleStart} />}>
        <ExercisePhotoBanner photoUri={exercise.photoUri} notes={exercise.notes} height={150} />
        <ScTargetHead
          name={name}
          big="7/3"
          unit={`${exercise.series} series · ${exercise.edge}`}
          accessory={exercise.photoUri ? undefined : <ExerciseNotesIcon notes={exercise.notes} />}
        />
      </ExerciseScreen>
    )
  }

  if (innerPhase === "prepare") {
    return (
      <HoldFrame
        name={name}
        phase="Get ready"
        sub={exercise.edge}
        ring={ring("prepare", 5, "Get ready")}
        next={`Next · hang 7 s · series 1 of ${exercise.series}`}
      />
    )
  }

  if (innerPhase === "hanging" || innerPhase === "resting") {
    const hanging = innerPhase === "hanging"
    const n = seriesDone + 1
    return (
      <HoldFrame
        name={name}
        phase={hanging ? "Hang" : "Rest"}
        sub={`Series ${n} of ${exercise.series} · ${exercise.edge}`}
        ring={hanging ? ring("work", 7, "Hang") : ring("rest", 3, "Rest")}
        next={hanging ? (n < exercise.series ? "Next · rest 3 s" : "Next · log it") : `Next · hang · series ${n + 1} of ${exercise.series}`}
      />
    )
  }

  if (innerPhase === "done") {
    return (
      <ExerciseScreen scrollKey="sevenThrees-done" footer={<StartBar label="Done" sub={nextLabel} icon="checkmark" onPress={handleFinish} />}>
        <View style={{ gap: 6, marginTop: 8 }}>
          <CardTitle size={24} numberOfLines={1}>{name}</CardTitle>
          <PosterHeadline size={76} wordPerLine={false} numberOfLines={1}>Done</PosterHeadline>
          <Mono size={11}>{`${seriesDone} of ${exercise.series} series · ${exercise.edge}`}</Mono>
        </View>
        <View>
          <Label>Effort · optional</Label>
          <EffortRow value={effort} onChange={setEffort} />
        </View>
      </ExerciseScreen>
    )
  }

  return null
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
  nextTimeCard: { width: "100%", backgroundColor: C.surface, borderRadius: 22, borderWidth: 1, borderColor: C.border, padding: 20, gap: 12 },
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
  reviewRound: { backgroundColor: C.surface, borderRadius: 22, borderWidth: 1, borderColor: C.border, padding: 20, gap: 12 },
  reviewRoundTitle: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.8, color: C.textMuted },
  reviewRow: { gap: 2 },
  reviewExerciseName: { fontSize: 15, fontWeight: "600", color: C.textPrimary },
  reviewDetail: { fontSize: 14, color: C.textSecondary },
  reviewNotes: { fontSize: 13, color: C.textMuted, fontStyle: "italic", marginTop: 2 },
}))
