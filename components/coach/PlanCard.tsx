import { paperSheet, useC, usePaperScope, useSheet, type Palette } from "@/theme/paper/legacy"
import { font, type PaperTheme } from "@/theme/paper/tokens"
import { Mono, Options, StartBar } from "@/components/paper"
import { AthleteWorkoutBuilder } from "@/components/AthleteWorkoutBuilder"
import { TrainingPlanModal } from "@/components/TrainingPlanModal"
import { ExtraSessionRow } from "@/components/coach/ExtraSessionRow"
import { PlanPauses } from "@/components/coach/PlanPauses"
import { Block, injectLocalIds } from "@/components/workoutBlocks"
import { cardSheet } from "@/components/coach/styles"
import { ADAPTATION_COLOR } from "@/utils/adaptations"
import { MOVEMENT_TYPE_LABEL } from "@/utils/movementTypes"
import { donePlanWorkouts, doneThisWeek } from "@/utils/planProgress"
import { pauseOn } from "@/utils/planPauses"
import {
  alternateMainBlock, isConditioningOnly, localDateStr, MAIN_CYCLE, mainTypeLabel, nextPlanIndex, planIsOver, planWeek, sessionSteps,
  specWithType, specWithWarmup, structureFor, warmupKindsFor, workoutParts, workoutSpec,
  PLAN_WEEKS, PLAN_WORKOUTS, WORKOUTS_PER_WEEK,
  type BuiltPlanWorkout, type MainType, type PlanShape, type WarmupKind, type WorkoutSpec,
} from "@/utils/planRotation"
import { planTraits, SESSION_LABEL, traitsSummary } from "@/utils/planTraits"
import { PLAN_BLOCK_MINUTES, PLAN_BLOCK_TEXT } from "@/utils/planDrills"
import { WARMUP_PILLAR_LABEL } from "@/utils/progression/constraintWarmup"
import { defaultDueBy, homeworkName, shortDay } from "@/utils/homework"
import { benchmarkComparison, benchmarkTryLabel } from "@/utils/benchmark"
import { parsePullupTest, type SavedPullupTest } from "@/utils/pullupAssessment"
import { buildPlanWorkout, planPartOf, replacePlanParts, withUpcomingWorkouts, workoutPreview, type PlanPart, type PlanWorkout } from "@/utils/planWorkout"
import { FOCUS_LABEL, FOCUSES, type Focus } from "@/utils/scProgression"
import {
  AppUser,
  BlockRow,
  clearHomeWorkout,
  createProtocol,
  deleteProtocol,
  getSessionsByUserId,
  getUsers,
  listBlocks,
  listExercises,
  listPlanWorkouts,
  ExerciseRow,
  ProtocolRow,
  SessionRow,
  TrainingPlanRow,
} from "@/services/BoulderGraphService"
import { notifyHomeworkAssigned } from "@/services/homework"
import { AssignPanel } from "@/components/coach/AssignPanel"
import { assignError, finishAssign, type AssignChoice } from "@/services/assignWorkout"
import { plannedLabel, type Planned } from "@/utils/assignWorkout"
import { useEffect, useState } from "react"
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { freshReads } from "@/utils/readCache"

// What Edit details / Create generate from: fresh reads of both libraries,
// the athlete's sessions (with built, undone workouts) and pull-up test.
type GenerationData = { blocks: BlockRow[]; exercises: ExerciseRow[]; sessions: SessionRow[]; pullup: SavedPullupTest | null }
type GeneratedWorkout = PlanWorkout & { name: string; slot: { planId: string; planIndex: number }; data: GenerationData }

// What the coach can change on the next workout (its session type, and a ⇄
// Swap on each line), and which workout it's for.
type SpecChange = Partial<Pick<WorkoutSpec, "mainType" | "mainBlock" | "structure" | "warmup" | "scFocus" | "constraints" | "drill" | "fallPractice">>
type SpecSwaps = { index: number } & SpecChange
// A change from the card or from the builder; the parts of the workout it
// rebuilds there.
type OnChange = (change: SpecChange, parts: PlanPart[]) => void
// What the builder lets the plan's panel change (Edit details).
type BuilderEdit = { setBlocks: (f: (prev: Block[]) => Block[]) => void; setName: (f: (prev: string) => string) => void }
// One step of the next workout on the Paper card: what it is, one line
// about it, and the Swap that changes it.
type Step = { name: string; detail?: string; onSwap?: () => void }

// S&C focus swap: Max force → Hypertrophy → Explosiveness → Max force.
// The coach's manual swap only cycles through the focuses the plan has on.
function nextFocus(focus: Focus, enabled?: Focus[] | null): Focus {
  const on = enabled && enabled.length ? FOCUSES.filter((f) => enabled.includes(f)) : FOCUSES
  const i = on.indexOf(focus)
  return on[(i + 1) % on.length]
}

function formatPlanDate(dateStr: string): string {
  return new Date(dateStr + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

// The athlete's training plan: settings, progress, and the next workout
// with a ⇄ Swap on each line, Edit details (opens the builder) and Create
// (saves it as generated) (docs/coach-dashboard.md §4.5).
export function PlanCard({
  athlete,
  plan,
  loading,
  planWorkouts,
  sessions,
  homework,
  flashLevel,
  onPlanChanged,
  onSessions,
  onPlanWorkouts,
  onHomeworkChanged,
}: {
  athlete: AppUser
  plan: TrainingPlanRow | null
  loading: boolean
  planWorkouts: ProtocolRow[]
  sessions: SessionRow[]
  // The athlete's homework — for the extra session's "already sent" line.
  homework: ProtocolRow[]
  flashLevel: string | null
  onPlanChanged: (plan: TrainingPlanRow | null) => void
  onSessions: (rows: SessionRow[]) => void
  onPlanWorkouts: (rows: ProtocolRow[]) => void
  onHomeworkChanged: () => void
}) {
  const C = useC()
  const P = usePaperScope()
  const card = useSheet(cardSheet)
  const styles = useSheet(stylesSheet)
  const look: Look = { C, P, card, styles }
  // Phone width: the actions stack (Create full width, the other two halves).
  const narrow = useWindowDimensions().width < 600
  // Which of Edit details / Create is generating or saving the next workout.
  const [busy, setBusy] = useState<"edit" | "create" | null>(null)
  // The plan workout Create just saved, for the "sent" line.
  const [created, setCreated] = useState<number | null>(null)
  // "Add to a class": the panel, the choice being saved, and where it went.
  const [assignOpen, setAssignOpen] = useState(false)
  const [createdOn, setCreatedOn] = useState<Planned | null>(null)
  const [draftWorkout, setDraftWorkout] = useState<{
    name: string; blocks: Block[]; homeworkIds: string[]; plan: { planId: string; planIndex: number }; data: GenerationData
  } | null>(null)
  // The coach's ⇄ Swaps on the next workout (S&C focus, warm-up, main
  // block), for that workout only — dropped once the card moves on.
  const [swaps, setSwaps] = useState<SpecSwaps>({ index: 0 })
  const [planModal, setPlanModal] = useState<"edit" | "new" | null>(null)
  // Both libraries, for the next workout's exercise preview. Edit details /
  // Create re-read them, so this copy only has to be close.
  const [libraries, setLibraries] = useState<{ blocks: BlockRow[]; exercises: ExerciseRow[] } | null>(null)
  useEffect(() => {
    Promise.all([listBlocks(), listExercises()])
      .then(([blocks, exercises]) => setLibraries({ blocks, exercises }))
      .catch(console.error)
  }, [])

  // Where the plan is: built climbing workouts (split-off S&C doesn't move
  // the rotation), the next one's spec, and whether the plan is over.
  const today = localDateStr(new Date())
  const builtWorkouts: BuiltPlanWorkout[] = planWorkouts
    .filter((w) => !w.planPart && w.planIndex) // not split-off S&C / homework
    .map((w) => ({ planIndex: w.planIndex!, createdAt: w.$createdAt, blocks: w.blocks }))
  const nextIndex = nextPlanIndex(builtWorkouts)
  const planEnded = !!plan && planIsOver(plan, builtWorkouts, today)
  // Every plan rotates: plans made before traits (even before v2) are read
  // from their focus (utils/planTraits.ts).
  const planShape: PlanShape | null = plan
  const conditioning = !!plan && isConditioningOnly(plan)
  const rotationSpec: WorkoutSpec | null = planShape && !planEnded
    ? workoutSpec(planShape, nextIndex, builtWorkouts, today)
    : null
  const nextSpec: WorkoutSpec | null = rotationSpec && swaps.index === rotationSpec.index
    // The structure from the plan as it is now: it may have been edited since the swap.
    ? { ...rotationSpec, ...swaps, index: rotationSpec.index, structure: planShape ? structureFor(planShape, swaps.mainType ?? rotationSpec.mainType) : null }
    : rotationSpec
  // The main block's ⇄: Alternate plans only (Fixed order runs the
  // session's blocks, each once).
  const swapTo = nextSpec?.mainBlock && nextSpec.mainBlocks === "alternate" ? alternateMainBlock(nextSpec.mainType, nextSpec.mainBlock) : null
  // The exercises the next workout would get, from what this page has
  // loaded — the same generation Edit details / Create run on fresh data.
  const preview = planShape && nextSpec && libraries
    ? workoutPreview(buildPlanWorkout(
      planShape, nextSpec, libraries.blocks, libraries.exercises, withUpcomingWorkouts(sessions, planWorkouts), flashLevel, parsePullupTest((athlete as any).pullupTest),
    ).blocks)
    : null
  function swap(change: Omit<SpecSwaps, "index">) {
    if (!nextSpec) return
    setSwaps((prev) => ({ ...(prev.index === nextSpec.index ? prev : {}), ...change, index: nextSpec.index }))
  }
  // Same numbers the athlete sees on their Plan page.
  const done = plan ? donePlanWorkouts(plan.$id, planWorkouts, sessions) : new Map<number, string>()
  const thisWeek = plan ? doneThisWeek(plan.windowStart, done, today, plan.pauses) : 0
  const pausedNow = plan ? pauseOn(plan.pauses, today) : null
  // The plan's Benchmark sequence: first try and, once done, the retry.
  const benchmark = plan ? benchmarkComparison(sessions, plan.windowStart) : null
  const inWindow = !!plan && today >= plan.windowStart && today <= plan.windowEnd && !pausedNow

  // Re-reads sessions, the plan's workouts and both libraries first, so
  // anything done, built or edited since this page opened counts (e.g. an
  // exercise re-tagged with a different movement pattern).
  async function generateNext() {
    if (!plan || !planShape || !nextSpec) return null
    freshReads() // past the read cache: the athlete may have just trained
    const [fresh, built, exerciseRows, blockRows, me] = await Promise.all([
      getSessionsByUserId(athlete.$id), listPlanWorkouts(plan.$id), listExercises(), listBlocks(),
      // A pull-up test done since this page opened counts too.
      getUsers(athlete.$id).catch(() => null),
    ])
    onSessions(fresh)
    onPlanWorkouts(built)
    const data: GenerationData = {
      blocks: blockRows, exercises: exerciseRows, sessions: withUpcomingWorkouts(fresh, built), pullup: parsePullupTest(((me ?? athlete) as any).pullupTest),
    }
    return {
      name: workoutName(nextSpec),
      slot: { planId: plan.$id, planIndex: nextSpec.index },
      data,
      ...buildPlanWorkout(planShape, nextSpec, data.blocks, data.exercises, data.sessions, flashLevel, data.pullup),
    }
  }

  // Conditioning plans: named after the day's S&C focus (swaps included).
  function workoutName(spec: WorkoutSpec) {
    return `Workout ${spec.index} · ${conditioning && spec.scFocus ? FOCUS_LABEL[spec.scFocus] : mainTypeLabel(spec.mainType)}`
  }

  // A change on the card: the next workout's spec, for this workout only.
  const changeOnCard: OnChange = (change) => swap(change)

  // The same change inside Edit details: the card follows it, and the
  // builder's workout gets only the changed parts rebuilt (from the data it
  // was opened with) — the coach's edits to the rest stay. A name still as
  // generated follows a new focus.
  function changeInBuilder(edit: BuilderEdit): OnChange {
    return (change, parts) => {
      if (!planShape || !nextSpec || !draftWorkout) return
      const spec: WorkoutSpec = { ...nextSpec, ...change }
      swap(change)
      const { data } = draftWorkout
      const rebuilt = buildPlanWorkout(planShape, spec, data.blocks, data.exercises, data.sessions, flashLevel, data.pullup)
      const fresh = injectLocalIds(rebuilt.blocks)
      edit.setBlocks((prev) => replacePlanParts(prev, fresh, parts))
      const before = workoutName(nextSpec)
      const after = workoutName(spec)
      if (before !== after) edit.setName((prev) => (prev.trim() === before ? after : prev))
      // A part that couldn't be built (a library block missing): say why.
      if (rebuilt.warnings.length > 0 && parts.some((p) => !fresh.some((b) => planPartOf(b) === p))) {
        Alert.alert("Check this workout", rebuilt.warnings.join("\n\n"))
      }
    }
  }

  // Opens the generated workout in the builder, to review and adjust
  // before saving.
  function openInBuilder(next: GeneratedWorkout) {
    // The benchmark rides along pre-marked as homework (split off on save).
    const withIds = injectLocalIds([...next.homework, ...next.blocks])
    setDraftWorkout({
      name: next.name,
      blocks: withIds,
      homeworkIds: withIds.slice(0, next.homework.length).map((b) => b.id),
      plan: next.slot,
      data: next.data,
    })
  }

  async function handleEditDetails() {
    setBusy("edit")
    try {
      const next = await generateNext()
      if (!next) return
      if (next.warnings.length > 0) {
        Alert.alert("Check this workout", next.warnings.join("\n\n"), [{ text: "OK", onPress: () => openInBuilder(next) }])
      } else {
        openInBuilder(next)
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not build the workout.")
    } finally {
      setBusy(null)
    }
  }

  // Saves the generated workout as it is — the athlete sees it right away.
  // With warnings, the coach picks: create anyway, or review it first.
  async function handleCreate(choice?: AssignChoice) {
    setBusy("create")
    try {
      const next = await generateNext()
      if (!next) return
      if (next.blocks.length === 0) {
        Alert.alert("Nothing to create", [...next.warnings, "Use Edit details to build it by hand."].join("\n\n"))
        return
      }
      if (next.warnings.length > 0) {
        Alert.alert("Check this workout", next.warnings.join("\n\n"), [
          { text: "Cancel", style: "cancel" },
          { text: "Edit details", onPress: () => openInBuilder(next) },
          { text: "Create anyway", onPress: () => { void create(next, choice) } },
        ])
        return
      }
      await create(next, choice)
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not create the workout.")
    } finally {
      setBusy(null)
    }
  }

  // Same rows the builder's Save makes: the benchmark first as homework
  // (undone if the workout can't be saved), then the workout, then the
  // athlete hears about the homework.
  async function create(next: GeneratedWorkout, choice?: AssignChoice) {
    setBusy("create")
    let homeworkRow: ProtocolRow | null = null
    try {
      const dueBy = defaultDueBy(today)
      if (next.homework.length > 0) {
        homeworkRow = await createProtocol({
          name: homeworkName(next.name, next.homework), blocks: next.homework, athleteId: athlete.$id,
          ...next.slot, planPart: "homework", dueBy,
        })
      }
      const row = await createProtocol({ name: next.name, blocks: next.blocks, athleteId: athlete.$id, ...next.slot, ...(choice && { planned: choice.planned }) })
      if (choice) {
        try { await finishAssign(row, choice) } catch (e: any) {
          Alert.alert("Workout created", `It was saved, but not all of the day change went through: ${assignError(e)}`)
        }
      }
      await clearHomeWorkout(athlete.$id)
      if (homeworkRow) notifyHomeworkAssigned(homeworkRow.$id, shortDay(dueBy))
      setCreated(next.slot.planIndex)
      setCreatedOn(choice?.planned ?? null)
      if (plan) listPlanWorkouts(plan.$id).then(onPlanWorkouts).catch(console.error)
      onHomeworkChanged()
    } catch (e: any) {
      if (homeworkRow) await deleteProtocol(homeworkRow.$id).catch(() => {})
      Alert.alert("Error", choice ? assignError(e) : e?.message ?? "Could not create the workout.")
    } finally {
      setBusy(null)
    }
  }

  // Paper Mint (design chat 2026-11-22): the plan is an ink card and the
  // next workout a card of its own, outlined in ink. Legacy: one card.
  const weekNow = plan ? Math.min(Math.max(planWeek(plan.windowStart, today, plan.pauses), 1), PLAN_WEEKS) : 1

  const planInfo = (t: Look) => loading ? (
    <ActivityIndicator color={t.C.green} />
  ) : !plan ? (
    <>
      <Text style={t.card.sub}>No training plan yet — 6 weeks, 2 workouts a week.</Text>
      <Pressable style={t.card.primaryBtn} onPress={() => setPlanModal("new")}>
        <Text style={t.card.primaryBtnText}>Start a plan</Text>
      </Pressable>
    </>
  ) : (
    <>
      <View style={{ gap: 2 }}>
        {P && (
          <Text style={t.styles.planEyebrow}>
            {inWindow || pausedNow ? `Week ${weekNow} of ${PLAN_WEEKS} · ` : ""}{formatPlanDate(plan.windowStart)} – {formatPlanDate(plan.windowEnd)}
          </Text>
        )}
        <Text style={t.styles.planName}>{plan.name}</Text>
        <Text style={t.styles.planWindow}>
          {!P && `${formatPlanDate(plan.windowStart)} – ${formatPlanDate(plan.windowEnd)}`}
          {!P ? " · " : ""}
          {/* What the plan is (plan doc 2026-12-10): "Endurance · Feet use · Mental · Exploration". */}
          {conditioning
            ? <Text style={{ color: P ? undefined : ADAPTATION_COLOR.conditioning }}>Conditioning only</Text>
            : <Text style={{ color: P ? undefined : ADAPTATION_COLOR[planTraits(plan).cycle[0]] }}>{traitsSummary(planTraits(plan), plan.hasSc)}{planTraits(plan).cycle.some((x) => structureFor(plan, x)) ? " · Custom sessions" : ""}</Text>}
        </Text>
      </View>
      {plan.hasSc && (
        <View style={t.styles.chipWrap}>
          {plan.scPatterns.map((p) => (
            <View key={p.movementType} style={t.styles.chip}>
              <Text style={t.styles.chipText}>{P ? `S&C · ${MOVEMENT_TYPE_LABEL[p.movementType]}` : MOVEMENT_TYPE_LABEL[p.movementType]}</Text>
            </View>
          ))}
          {plan.hasMobility && (
            <View style={t.styles.chip}>
              <Text style={t.styles.chipText}>{P ? "Mobility" : "+ mobility"}{plan.mobilityIds.length > 0 ? ` · ${plan.mobilityIds.length} picked` : ""}</Text>
            </View>
          )}
        </View>
      )}
      {P ? (
        <View style={t.styles.bigStats}>
          <BigStat label="Workouts done" value={done.size} of={PLAN_WORKOUTS} />
          <BigStat label="Workouts built" value={Math.min(nextIndex - 1, PLAN_WORKOUTS)} of={PLAN_WORKOUTS} />
          {inWindow && <BigStat label="This week" value={thisWeek} of={WORKOUTS_PER_WEEK} />}
        </View>
      ) : (
        <View style={t.styles.statsRow}>
          <Stat value={`${done.size}/${PLAN_WORKOUTS}`} label="done" />
          <Stat value={`${Math.min(nextIndex - 1, PLAN_WORKOUTS)}/${PLAN_WORKOUTS}`} label="built" />
          {inWindow && <Stat value={`${thisWeek}/${WORKOUTS_PER_WEEK}`} label="this week" />}
        </View>
      )}
      {benchmark && (
        <View style={t.styles.benchRow}>
          <Text style={t.styles.benchLabel}>Benchmark</Text>
          <Text style={t.styles.benchText}>
            {formatPlanDate(benchmark.first.date)}: {benchmarkTryLabel(benchmark.first)}
            {benchmark.last ? `  →  ${formatPlanDate(benchmark.last.date)}: ${benchmarkTryLabel(benchmark.last)}` : "  ·  retry in the last week"}
          </Text>
        </View>
      )}
      {!planEnded && <PlanPauses plan={plan} onPlanChanged={onPlanChanged} onHomeworkChanged={onHomeworkChanged} />}
    </>
  )

  // Ended / pre-v2 plans: a line in the plan card instead of a next workout.
  const planNotice = (t: Look) => !plan || loading ? null : planEnded ? (
    <View style={t.styles.box}>
      <Text style={t.styles.boxText}>This plan has ended.</Text>
      <Pressable style={t.card.primaryBtn} onPress={() => setPlanModal("new")}>
        <Text style={t.card.primaryBtnText}>Start a new plan</Text>
      </Pressable>
    </View>
  ) : null

  const extraSession = plan && !loading && planShape && !planEnded && (
    <ExtraSessionRow
      athlete={athlete}
      plan={plan}
      sessions={sessions}
      homework={homework}
      flashLevel={flashLevel}
      onSent={onHomeworkChanged}
    />
  )

  // The warm-ups the ⇄ goes through on this plan, for that workout only.
  const warmupKinds = plan ? warmupKindsFor(plan) : []
  const warmupText = (spec: WorkoutSpec): string => {
    switch (spec.warmup) {
      case "exploration": return "First · Route exploration (new routes)"
      case "drill": return `Warm-up · Technique · ${spec.drill ? PLAN_BLOCK_TEXT[spec.drill].name : "drill"} · ${PLAN_BLOCK_MINUTES} min`
      case "constraints": return `Warm-up · 3 ${spec.constraints ? `${WARMUP_PILLAR_LABEL[spec.constraints].toLowerCase()} ` : ""}constraints`
      case "one_on_one_off": return "Warm-up · 1 on 1 off"
      default: return "Warm-up"
    }
  }
  // The session's blocks in order, S&C where it goes ("Project bouldering
  // → S&C → Max bouldering → Project bouldering").
  const sessionText = (spec: WorkoutSpec): string => {
    const { steps, scAfter } = sessionSteps(spec)
    const names = steps.map((st) => {
      const run = st.timeLimit ? `${st.copies > 1 ? `${st.copies} × ` : ""}${st.timeLimit} min` : st.copies > 1 ? `× ${st.copies}` : ""
      return run ? `${st.ref.name} ${run}` : st.ref.name
    })
    if (spec.scFocus && spec.scPosition === "after_first") names.splice(scAfter, 0, "S&C")
    return `${mainTypeLabel(spec.mainType)} · ${names.join(" → ")}`
  }

  // Paper card: the next workout as numbered steps in the order the athlete
  // does them (docs/design-system.md §5 "Forms and coach cards"), each Swap on the
  // step it changes.
  const mobilityOnly = !!plan && plan.scPatterns.length === 0 && plan.hasMobility
  const warmupStep = (spec: WorkoutSpec): Step => {
    switch (spec.warmup) {
      case "drill": return { name: spec.drill ? PLAN_BLOCK_TEXT[spec.drill].name : "Technique drill", detail: `Warm-up · technique drill · ${PLAN_BLOCK_MINUTES} min` }
      case "constraints": return {
        name: "3 constraints",
        detail: preview?.warmup.length
          ? `Warm-up · ${preview.warmup.join(" · ")}`
          : `Warm-up${spec.constraints ? ` · ${WARMUP_PILLAR_LABEL[spec.constraints]} list` : ""}`,
      }
      case "one_on_one_off": return { name: "1 on 1 off", detail: "Warm-up" }
      default: return { name: "Warm-up" }
    }
  }
  const stepsOf = (spec: WorkoutSpec, swapsFor: { warmup?: () => void; focus?: () => void; main?: () => void }): Step[] => {
    const parts = workoutParts(spec)
    const mainAt = parts.findIndex((x) => x.part === "block")
    return parts.map((x, i): Step => {
      switch (x.part) {
        case "exploration": return { name: "Route exploration", detail: "The warm-up today · new routes", onSwap: swapsFor.warmup }
        case "warmup": return { ...warmupStep(spec), onSwap: swapsFor.warmup }
        case "fall_practice": return { name: PLAN_BLOCK_TEXT.fall_practice.name, detail: `Mental · ${PLAN_BLOCK_MINUTES} min · they can skip it` }
        case "sc": return mobilityOnly || !spec.scFocus
          ? { name: "S&C · Mobility only" }
          : { name: `S&C · ${FOCUS_LABEL[spec.scFocus]}`, detail: preview?.sc.flat().join(" · "), onSwap: swapsFor.focus }
        case "block": return {
          name: `${x.ref.name}${x.copies > 1 ? ` × ${x.copies}` : ""}`,
          detail: x.timeLimit ? `${x.timeLimit} min${x.copies > 1 ? " each" : ""}` : undefined,
          onSwap: i === mainAt ? swapsFor.main : undefined,
        }
      }
    })
  }

  const nextRows = (t: Look, change: OnChange) => plan && nextSpec && rotationSpec && (() => {
    const scFirst = !!nextSpec.scFocus && (conditioning || nextSpec.scPosition === "start")
    const swapFocus = nextSpec.scFocus && !mobilityOnly
      ? () => change({ scFocus: nextFocus(nextSpec.scFocus!, plan.scFocuses) }, ["sc"])
      : undefined
    const scRows = nextSpec.scFocus && (
      <>
        {mobilityOnly
          ? <PickRow color={ADAPTATION_COLOR.conditioning} text="S&C · Mobility only" />
          : <PickRow color={ADAPTATION_COLOR.conditioning} text={`S&C · ${FOCUS_LABEL[nextSpec.scFocus]}`} onSwap={swapFocus} />}
        {preview?.sc.map((names, i) => <ExerciseChips key={i} names={names} />)}
      </>
    )
    // The ⇄ goes to the plan's next warm-up kind. To or from the
    // exploration, a Fixed order session changes too (it takes a Project
    // bouldering's place).
    const at = warmupKinds.indexOf(nextSpec.warmup)
    const nextWarmup: WarmupKind | undefined = warmupKinds.length > 1 || at < 0 ? warmupKinds[(at + 1) % warmupKinds.length] : undefined
    const swapWarmup = nextWarmup && nextWarmup !== nextSpec.warmup ? () => {
      const touchesSession = nextSpec.mainBlocks === "fixed" && (nextWarmup === "exploration" || nextSpec.warmup === "exploration")
      change(specWithWarmup(rotationSpec, nextWarmup, plan, builtWorkouts), touchesSession ? ["warmup", "main"] : ["warmup"])
    } : undefined
    // The session type (#139): changes this workout only; its blocks, S&C
    // focus and constraint list follow.
    const changeType = (type: MainType) => {
      const typed = specWithType(rotationSpec, type, plan, builtWorkouts)
      const listChanged = nextSpec.warmup === "constraints" && typed.constraints !== nextSpec.constraints
      change(typed, listChanged ? ["warmup", "main", "sc"] : ["main", "sc"])
    }
    const swapMain = swapTo ? () => change({ mainBlock: swapTo }, ["main"]) : undefined
    const testText = nextSpec.index === 1 || !benchmark ? "Density test + Benchmark (new sequence)" : "Density test + Benchmark (same sequence again)"
    if (t.P) {
      return (
        <>
          {!conditioning && nextSpec.mainBlock && <FocusRow value={nextSpec.mainType} planned={rotationSpec.mainType} onChange={changeType} />}
          <View style={t.styles.steps}>
            {stepsOf(nextSpec, { warmup: swapWarmup, focus: swapFocus, main: swapMain }).map((st, i) => (
              <StepRow key={i} index={String(i + 1).padStart(2, "0")} {...st} />
            ))}
            {nextSpec.withTest && <StepRow index="+" name="Tests as homework" detail={testText} />}
          </View>
        </>
      )
    }
    return (
      <>
        {scFirst && scRows}
        {!conditioning && (
          <>
            <PickRow color={t.C.textMuted} text={warmupText(nextSpec)} onSwap={swapWarmup} />
            {nextSpec.warmup === "constraints" && !!preview?.warmup.length && <ExerciseChips names={preview.warmup} />}
            {nextSpec.fallPractice && (
              <PickRow color={ADAPTATION_COLOR.fear_management} text={`Mental · ${PLAN_BLOCK_TEXT.fall_practice.name} · ${PLAN_BLOCK_MINUTES} min`} />
            )}
          </>
        )}
        {!conditioning && nextSpec.mainBlock && (
          <>
            <FocusRow value={nextSpec.mainType} planned={rotationSpec.mainType} onChange={changeType} />
            <PickRow color={ADAPTATION_COLOR[nextSpec.mainType]} text={sessionText(nextSpec)} onSwap={swapMain} />
          </>
        )}
        {!scFirst && scRows}
        {nextSpec.withTest && <PickRow color={ADAPTATION_COLOR.test} text={`+ Tests as homework: ${testText}`} />}
      </>
    )
  })()

  const showNext = !!plan && !loading && !planEnded && !!planShape && !!nextSpec
  const nextActions = (t: Look) => {
    // On a phone (Paper): Create on its own line at full width, Edit details
    // and Add to a class in equal halves under it. Wider: one row.
    const stacked = !!t.P && narrow
    const edit = (
      <Pressable style={[t.card.outlineBtn, stacked && t.styles.actionHalf]} onPress={handleEditDetails} disabled={busy !== null} accessibilityRole="button">
        <Text style={t.card.outlineBtnText}>{busy === "edit" ? "…" : "Edit details"}</Text>
      </Pressable>
    )
    const assign = (
      <Pressable style={[t.card.outlineBtn, stacked && t.styles.actionHalf]} onPress={() => setAssignOpen(true)} disabled={busy !== null} accessibilityRole="button">
        <Text style={t.card.outlineBtnText}>Add to a class</Text>
      </Pressable>
    )
    const create = t.P && nextSpec ? (
      // Paper: the ink Start bar, what it does under the label.
      <StartBar
        label={busy === "create" ? "Creating…" : `Create workout ${nextSpec.index}`}
        sub={`Sends it to ${athlete.username || "the athlete"}`}
        icon="checkmark"
        onPress={() => { if (busy === null) void handleCreate() }}
        style={stacked ? undefined : { width: 300 }}
      />
    ) : (
      <Pressable style={[t.card.primaryBtn, stacked ? t.styles.actionFull : { alignSelf: "auto" }]} onPress={() => handleCreate()} disabled={busy !== null} accessibilityRole="button">
        <Text style={t.card.primaryBtnText}>{busy === "create" ? "Creating…" : t.P && nextSpec ? `Create workout ${nextSpec.index}` : "Create"}</Text>
      </Pressable>
    )
    if (stacked) {
      return (
        <View style={t.styles.actionsStacked}>
          {create}
          <View style={t.styles.actionPair}>{edit}{assign}</View>
        </View>
      )
    }
    if (t.P) {
      return (
        <View style={[t.styles.actions, { alignItems: "center", justifyContent: "flex-start" }]}>
          {edit}{assign}<View style={{ flex: 1 }} />{create}
        </View>
      )
    }
    return <View style={t.styles.actions}>{edit}{assign}{create}</View>
  }
  const nextStatus = (t: Look) => nextSpec && (
    <>
      {created === nextSpec.index - 1 && (
        <Text style={t.styles.sent}>
          ✓ Workout {created} created — {athlete.username} {createdOn ? `sees it on ${plannedLabel(createdOn)}.` : "can see it now."}
        </Text>
      )}
      {pausedNow && (
        <Text style={t.styles.pausedLine}>Paused until {formatPlanDate(pausedNow.end)}. You can still build ahead.</Text>
      )}
    </>
  )

  const editLink = (t: Look) => plan && !planEnded && (
    <Pressable onPress={() => setPlanModal("edit")} hitSlop={8}>
      <Text style={t.styles.editLink}>Edit</Text>
    </Pressable>
  )

  const modals = (
    <>
      {assignOpen && !!nextSpec && (
        <AssignPanel
          visible
          athlete={athlete}
          workoutName={`Workout ${nextSpec.index}`}
          busy={busy !== null}
          onClose={() => setAssignOpen(false)}
          onConfirm={(r) => { setAssignOpen(false); void handleCreate(r) }}
        />
      )}
      {draftWorkout && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setDraftWorkout(null)}>
          <AthleteWorkoutBuilder
            athlete={athlete}
            roster={[athlete]}
            initialName={draftWorkout.name}
            initialBlocks={draftWorkout.blocks}
            initialHomeworkIds={draftWorkout.homeworkIds}
            plan={draftWorkout.plan}
            focusLabel={null}
            // The card's focus and ⇄ Swaps, while it's still the next workout.
            planPanel={nextSpec?.index === draftWorkout.plan.planIndex ? (edit) => (
              <BuilderPlanPanel>{nextRows(look, changeInBuilder(edit))}</BuilderPlanPanel>
            ) : undefined}
            onSaved={() => {
              if (plan) listPlanWorkouts(plan.$id).then(onPlanWorkouts).catch(console.error)
              onHomeworkChanged()
            }}
            onClose={() => setDraftWorkout(null)}
          />
        </Modal>
      )}

      <TrainingPlanModal
        visible={planModal !== null}
        athleteId={athlete.$id}
        mode={planModal ?? "new"}
        current={plan}
        onClose={() => setPlanModal(null)}
        onSaved={onPlanChanged}
        onDeleted={() => onPlanChanged(null)}
      />
    </>
  )

  // Paper (canvas batch 3a, Federico 2026-12-12): the plan and the next
  // workout are two sections straight on the paper, each under its mono
  // name and ink rule (not an ink card any more).
  if (P) {
    return (
      <>
        <View style={card.card}>
          <View style={card.headerRow}>
            <Text style={card.title}>Training plan</Text>
            {editLink(look)}
          </View>
          {planInfo(look)}
          {planNotice(look)}
          {extraSession}
        </View>

        {showNext && nextSpec && (
          <View style={[card.card, styles.nextSection]}>
            <View style={card.headerRow}>
              <Text style={card.title}>Next workout</Text>
              <Text style={styles.headRight}>Week {Math.max(1, planWeek(plan!.windowStart, today, plan!.pauses))} of {PLAN_WEEKS}</Text>
            </View>
            <Text style={styles.nextHeadline}>
              Workout {nextSpec.index} · {conditioning && nextSpec.scFocus ? FOCUS_LABEL[nextSpec.scFocus] : mainTypeLabel(nextSpec.mainType)}
            </Text>
            {!!nextSpec.structure && <Mono color={P.violet}>Custom structure</Mono>}
            {nextStatus(look)}
            <View>{nextRows(look, changeOnCard)}</View>
            <Text style={[styles.note, styles.noteRule]}>Session and Swap only change this workout. Create sends it to {athlete.username || "the athlete"} as it is; Add to a class puts it on a day.</Text>
            {nextActions(look)}
          </View>
        )}
        {modals}
      </>
    )
  }

  return (
    <View style={card.card}>
      <View style={card.headerRow}>
        <Text style={card.title}>Training plan</Text>
        {editLink(look)}
      </View>
      {planInfo(look)}
      {planNotice(look)}
      {showNext && nextSpec && (
        <View style={styles.box}>
          {nextStatus(look)}
          <Text style={styles.nextTitle}>
            Next: workout {nextSpec.index} · week {Math.max(1, planWeek(plan!.windowStart, today, plan!.pauses))}
          </Text>
          {nextRows(look, changeOnCard)}
          {nextActions(look)}
        </View>
      )}
      {extraSession}
      {modals}
    </View>
  )
}

// The styles a piece of the card is drawn with.
type Look = { C: Palette; P: PaperTheme | null; card: ReturnType<typeof cardSheet.get>; styles: ReturnType<typeof stylesSheet.get> }

// "Workouts done 5/12" with a bar under it (Paper plan card).
function BigStat({ label, value, of }: { label: string; value: number; of: number }) {
  const styles = useSheet(stylesSheet)
  return (
    <View style={styles.bigStat}>
      <Text style={styles.bigStatNum}>{value}/{of}</Text>
      <Text style={styles.bigStatLabel}>{label}</Text>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${Math.min(100, Math.round((value / Math.max(1, of)) * 100))}%` }]} />
      </View>
    </View>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useSheet(stylesSheet)
  return (
    <View style={styles.stat}>
      <Text style={styles.statNum}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  )
}

// A line of the next workout on the old (non-Paper) card.
function PickRow({ color, text, onSwap }: { color: string; text: string; onSwap?: () => void }) {
  const styles = useSheet(stylesSheet)
  const card = useSheet(cardSheet)
  return (
    <View style={styles.pickRow}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.pickText, { flex: 1 }]}>{text}</Text>
      {onSwap && (
        <Pressable onPress={onSwap} hitSlop={8}>
          <Text style={card.link}>⇄ Swap</Text>
        </Pressable>
      )}
    </View>
  )
}

// A step of the next workout (Paper): mono number, the name (17/800), one
// line about it (13 muted), the Swap pill on the right edge.
function StepRow({ index, name, detail, onSwap }: Step & { index: string }) {
  const styles = useSheet(stylesSheet)
  return (
    <View style={styles.step}>
      <Text style={styles.stepIndex}>{index}</Text>
      <View style={styles.stepText}>
        <Text style={styles.stepName}>{name}</Text>
        {!!detail && <Text style={styles.stepDetail}>{detail}</Text>}
      </View>
      {onSwap && (
        <Pressable onPress={onSwap} hitSlop={6} style={styles.swapBtn} accessibilityRole="button" accessibilityLabel={`Swap ${name}`}>
          <Text style={styles.swapText}>⇄ Swap</Text>
        </Pressable>
      )}
    </View>
  )
}

// The workout's session type: Strength / Power endurance / Power, the
// current one filled. Picking another changes this workout only (coach
// 2026-12-06).
function FocusRow({ value, planned, onChange }: { value: MainType; planned: MainType; onChange: (type: MainType) => void }) {
  const styles = useSheet(stylesSheet)
  const card = useSheet(cardSheet)
  const C = useC()
  const P = usePaperScope()
  if (P) {
    // Under the headline: three equal options in one row.
    return (
      <View style={styles.sessionRow}>
        <Mono>Session</Mono>
        <Options
          label="Session"
          options={MAIN_CYCLE.map((type) => ({ key: type, label: SESSION_LABEL[type] }))}
          value={value}
          onChange={(type) => { if (type !== value) onChange(type) }}
        />
        {value !== planned && <Text style={styles.stepDetail}>The plan had {SESSION_LABEL[planned]} here.</Text>}
      </View>
    )
  }
  // Same as the page's selected tab (text on an ink pill).
  const onText = C.bg
  return (
    <View style={styles.focusRowLegacy}>
      <View style={{ gap: 3 }}>
        <Text style={styles.pickText}>Session</Text>
        {value !== planned && <Text style={card.sub}>The plan had {SESSION_LABEL[planned]} here.</Text>}
      </View>
      <View style={styles.focusPills}>
        {MAIN_CYCLE.map((type) => {
          const on = type === value
          return (
            <Pressable
              key={type}
              onPress={on ? undefined : () => onChange(type)}
              hitSlop={4}
              style={[styles.focusPill, on && styles.focusPillOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Session: ${SESSION_LABEL[type]}`}
            >
              <Text style={[styles.focusPillText, on && { color: onText }]}>{SESSION_LABEL[type]}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

// The plan's lines inside Edit details: Session and ⇄ Swap rebuild only
// that part of the workout there, so the coach's other edits stay.
function BuilderPlanPanel({ children }: { children: React.ReactNode }) {
  const styles = useSheet(stylesSheet)
  const card = useSheet(cardSheet)
  const P = usePaperScope()
  return (
    <View style={styles.builderPanel}>
      <Text style={[card.title, P && { color: P.mintText }]}>From the plan</Text>
      <View style={P ? undefined : styles.nextRows}>{children}</View>
      <Text style={P ? styles.note : card.sub}>Session and Swap rebuild only that part. Your other changes stay.</Text>
    </View>
  )
}

// One block's exercises, together, under its line.
function ExerciseChips({ names }: { names: string[] }) {
  const styles = useSheet(stylesSheet)
  return (
    <View style={styles.exerciseWrap}>
      {names.map((name, i) => (
        <View key={i} style={styles.exerciseChip}>
          <Text style={styles.chipText}>{name}</Text>
        </View>
      ))}
    </View>
  )
}

const stylesSheet = paperSheet((C, P) => StyleSheet.create({
  // Paper: the ink plan card (dark scope inside) and the outlined next workout.
  // The plan card is drawn in the opposite scope: ink on light paper, a
  // light card on dark.
  inkCard: P?.mode === "dark"
    ? { backgroundColor: "#121014", borderColor: "rgba(255,255,255,0.08)" }
    : { backgroundColor: "#F6F3ED", borderColor: "rgba(18,16,20,0.12)" },
  nextCard: P ? { borderWidth: 2, borderColor: P.ink, backgroundColor: P.mode === "light" ? "#FBF9F5" : P.card } : {},
  planEyebrow: P
    ? { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: P.muted }
    : { fontSize: 11, fontWeight: "600", color: C.textSecondary, textTransform: "uppercase", letterSpacing: 1.2 },
  editLink: P
    ? { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: P.ink, textDecorationLine: "underline" }
    : { fontSize: 13, fontWeight: "700", color: C.green },
  nextHeadline: P ? { fontFamily: font.black, fontSize: 26, lineHeight: 30, color: P.ink } : {},
  nextSection: { marginTop: 30 },
  headRight: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: P?.muted ?? C.textMuted },
  noteRule: { paddingTop: 12, borderTopWidth: 1, borderTopColor: P?.hairline ?? C.border },
  nextRows: { borderTopWidth: 1, borderTopColor: C.border },
  // Paper next workout (docs/design-system.md §5 "Forms and coach cards"): mono
  // numbers 10.5, names 17/800, details and notes 13 muted.
  sessionRow: { gap: 8, marginBottom: 14 },
  steps: { borderTopWidth: 1, borderTopColor: C.border },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  stepIndex: { width: 22, marginTop: 5, fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.2, color: P?.label ?? C.textMuted },
  stepText: { flex: 1, gap: 2 },
  stepName: { fontFamily: font.bold, fontSize: 17, lineHeight: 22, color: P?.ink ?? C.textPrimary },
  stepDetail: { fontFamily: font.body, fontSize: 13, lineHeight: 18, color: P?.textMuted ?? C.textSecondary },
  note: { fontFamily: font.body, fontSize: 13, lineHeight: 18, color: P?.textMuted ?? C.textSecondary },
  swapBtn: P ? { alignSelf: "center", borderWidth: 1.5, borderColor: P.ink, borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: "center" } : {},
  swapText: { fontFamily: font.bold, fontSize: 13, color: P?.ink ?? C.textPrimary },
  focusRowLegacy: { gap: 6 },
  focusPills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  focusPill: P
    ? { borderWidth: 1.5, borderColor: P.ink, borderRadius: 999, paddingHorizontal: 12, minHeight: 34, justifyContent: "center" }
    : { backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  focusPillOn: P ? { backgroundColor: P.ink } : { backgroundColor: C.green },
  focusPillText: { fontSize: 13, fontWeight: "800", color: C.textPrimary },
  builderPanel: P
    ? { borderWidth: 2, borderColor: P.ink, borderRadius: 28, padding: 18, gap: 8, marginTop: 14, backgroundColor: P.mode === "light" ? "#FBF9F5" : P.card }
    : { backgroundColor: C.surfaceHigh, borderRadius: 12, padding: 12, gap: 8, marginBottom: 8 },
  bigStats: { flexDirection: "row", gap: 16, flexWrap: "wrap", marginTop: 6 },
  bigStat: { flex: 1, minWidth: 90, gap: 3 },
  bigStatLabel: P
    ? { fontFamily: font.mono, fontSize: 9, letterSpacing: 1.1, textTransform: "uppercase", color: P.muted }
    : { fontSize: 10.5, fontWeight: "600", color: C.textSecondary, textTransform: "uppercase", letterSpacing: 1.3 },
  bigStatNum: P ? { fontFamily: font.black, fontSize: 26, lineHeight: 30, color: P.ink, fontVariant: ["tabular-nums"] } : {},
  bar: P
    ? { height: 4, borderRadius: 2, backgroundColor: P.rail, overflow: "hidden", marginTop: 6 }
    : { height: 6, borderRadius: 3, backgroundColor: C.surfaceHigh, overflow: "hidden" },
  barFill: P ? { height: 4, borderRadius: 2, backgroundColor: P.ink } : { height: 6, borderRadius: 3, backgroundColor: C.green },
  planName: P ? { fontFamily: font.black, fontSize: 24, lineHeight: 28, color: P.ink } : { fontSize: 18, fontWeight: "800", color: C.textPrimary },
  planWindow: P
    ? { fontFamily: font.body, fontSize: 15, lineHeight: 21, color: P.textMuted }
    : { fontSize: 13, color: C.textSecondary, fontVariant: ["tabular-nums"] },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: P
    ? { borderWidth: 1.5, borderColor: P.outline, borderRadius: 11, paddingHorizontal: 9, paddingVertical: 3 }
    : { backgroundColor: C.surfaceHigh, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 11.5, fontWeight: "600", color: C.textSecondary },
  statsRow: { flexDirection: "row", gap: 8 },
  benchRow: { gap: 2 },
  benchLabel: { fontSize: 12, fontWeight: "700", color: C.textSecondary },
  benchText: { fontSize: 13, color: C.textPrimary },
  stat: { flex: 1, backgroundColor: C.surfaceHigh, borderRadius: 12, paddingVertical: 10, alignItems: "center" },
  statNum: { fontSize: 20, fontWeight: "800", color: C.green, fontVariant: ["tabular-nums"] },
  statLabel: { fontSize: 11, color: C.textSecondary },
  box: { backgroundColor: C.surfaceHigh, borderRadius: 12, padding: 12, gap: 8 },
  boxText: { fontSize: 13, fontWeight: "600", color: C.textPrimary },
  nextTitle: { fontSize: 13.5, fontWeight: "700", color: C.textPrimary },
  sent: { fontSize: P ? 13 : 12.5, fontWeight: "600", color: C.green },
  pausedLine: { fontSize: P ? 13 : 12.5, fontWeight: "600", color: C.textSecondary },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8, marginTop: 4 },
  actionsStacked: { gap: 8, marginTop: 4 },
  actionPair: { flexDirection: "row", gap: 8 },
  actionFull: { alignSelf: "stretch", minHeight: 48 },
  actionHalf: { flex: 1, minHeight: 44 },
  pickRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  // The plan's pattern chips, a shade darker than the box they sit in;
  // indented to line up with the line's text (dot 10 + gap 8).
  exerciseWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginLeft: 18, marginTop: -2 },
  exerciseChip: { backgroundColor: C.bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pickText: { fontSize: 13, fontWeight: "600", color: C.textPrimary },
}))
