import { ConsumeAuth } from "@/components/auth-context"
import { CardioSection } from "@/components/cardio/CardioSection"
import { ConditioningBasics, ConditioningBasicsCard } from "@/components/ConditioningBasics"
import { DayActions, DayResult } from "@/components/home/DayActions"
import { HomeworkSection } from "@/components/HomeworkSection"
import { LaunchExtras } from "@/components/LaunchExtras"
import { parseBlocks, pickLatestWorkout, startWorkout } from "@/components/LatestWorkoutCard"
import { PaperBackground, usePaper } from "@/components/paper"
import { useActivePlan } from "@/contexts/ActivePlanContext"
import { tasksAllowedFor } from "@/utils/sessionTasks"
import { useSessionTasks } from "@/contexts/SessionTasksContext"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import {
  getActiveTrainingPlan,
  getSessions,
  getUsers,
  listAthleteTemplates,
  listPlanWorkouts,
  sessionLinkFor,
  type ProtocolRow,
  type SessionRow,
  type TrainingPlanRow,
} from "@/services/BoulderGraphService"
import { takeServerProjects, useProjects } from "@/services/projects"
import { dayStatusFor, parseDayStatus, shortVersion, type DayStatusEntry } from "@/utils/dayStatus"
import { refreshClassSchedule, useClassSchedule } from "@/utils/classScheduleStore"
import { alsoRows, columnParts, comingUpModel, todayModel, type WorkoutInfo } from "@/utils/dayHome"
import { classesOfWeek, dayItems, followsDays, todayView, weekView, type DayItem, type PlanWorkout } from "@/utils/dayPlan"
import { trainingDays } from "@/utils/extraSession"
import { addDays, localDateStr } from "@/utils/planRotation"
import { freshReads } from "@/utils/readCache"
import { buildDurationHistory, summarizeBlocks, summarizeColumn } from "@/utils/workoutSummary"
import { useFocusEffect } from "@react-navigation/native"
import { useRouter } from "expo-router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ActivityIndicator, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useComingUpPage } from "./ComingUpPage"
import { DayPager } from "./DayPager"
import { DaySheet } from "./DaySheet"
import { DayTasks } from "./DayTasks"
import { InitialButton } from "./parts"
import { planPause, PlanSection, shortDate } from "./PlanSection"
import { useStatsPage } from "./StatsPage"
import { useTodayPage } from "./TodayPage"

// The athlete Home (canvas "Athlete Plan Screen", Federico 2026-12-10;
// docs/day-plan.md): three pages, Today · Coming up · Stats. What Today
// shows depends on the day: the workout planned for today's class, or for
// today on their own time; nothing planned is a rest day. Until the coach
// dates a workout, Today keeps the old rule (utils/dayPlan.ts).
// No tab bar for athletes: the initial (top right) opens Settings.

interface HomeData {
  plan: TrainingPlanRow | null
  planWorkouts: ProtocolRow[]
  sessions: SessionRow[]
  templates: ProtocolRow[]
  homeWorkoutId: string | null
  defaultClasses: string[]
}

const NO_SESSIONS: SessionRow[] = []

export function DayHome() {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { User, userName, role } = ConsumeAuth()
  const { takeServerTasks } = useSessionTasks()
  const workoutCtx = useWorkoutContext()
  const activePlan = useActivePlan()
  const schedule = useClassSchedule()
  const [data, setData] = useState<HomeData | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  // What the athlete told their coach: "I can't today" / "Short on time" (users.dayStatus, docs/day-status.md).
  const [dayEntries, setDayEntries] = useState<DayStatusEntry[]>([])
  const [sheet, setSheet] = useState<DayItem<ProtocolRow> | null>(null)
  const goTo = useRef<((page: number) => void) | null>(null)

  // Read through a ref so load() doesn't change (and re-fire) whenever the context re-renders.
  const planRef = useRef(activePlan)
  useEffect(() => {
    planRef.current = activePlan
  }, [activePlan])

  const userId = User?.$id ?? null
  const load = useCallback(async () => {
    if (!userId) return
    const [plan, sessions, templates, userRow] = await Promise.all([
      getActiveTrainingPlan(userId).catch(() => null),
      getSessions().catch(() => NO_SESSIONS),
      listAthleteTemplates(userId, { migrate: false }).catch(() => [] as ProtocolRow[]),
      // The coach's Home pick (the old rule), the fixed classes, tasks and projects.
      getUsers(userId).catch(() => null),
    ])
    // Keep the tab layout (Home or Plan route) in step with what we found.
    if (!!plan !== !!planRef.current.plan) planRef.current.refresh()
    const planWorkouts = plan ? await listPlanWorkouts(plan.$id).catch(() => [] as ProtocolRow[]) : []
    const row = userRow as any
    setDayEntries(parseDayStatus(row?.dayStatus))
    takeServerTasks(row?.nextTasks)
    if (row) takeServerProjects(userId, row.project)
    setData({
      plan,
      planWorkouts,
      sessions,
      templates,
      homeWorkoutId: row?.homeWorkoutId ?? null,
      defaultClasses: row?.defaultClasses ?? [],
    })
  }, [userId, takeServerTasks])

  useFocusEffect(
    useCallback(() => {
      load()
      refreshClassSchedule()
    }, [load])
  )

  // Reload after a workout ends (refreshKey bumps from the provider).
  useEffect(() => {
    if (workoutCtx.refreshKey > 0) load()
  }, [load, workoutCtx.refreshKey])

  const refresh = async () => {
    setRefreshing(true)
    freshReads()
    try { await Promise.all([load(), refreshClassSchedule()]) }
    finally { setRefreshing(false) }
  }

  const today = localDateStr(new Date())
  const sessions = data?.sessions ?? NO_SESSIONS
  const templates = useMemo(() => data?.templates ?? [], [data])
  const history = useMemo(() => buildDurationHistory(sessions), [sessions])

  // Minutes and blocks per workout, for the words ("3 blocks", "20 min").
  const infoMap = useMemo(() => {
    const m = new Map<string, WorkoutInfo>()
    for (const w of templates) {
      const blocks = parseBlocks(w)
      m.set(w.$id, { blocks: blocks.length, minutes: summarizeBlocks(blocks, history).minutes })
    }
    return m
  }, [templates, history])
  const info = useCallback(
    (w: PlanWorkout) => infoMap.get(w.$id) ?? { blocks: parseBlocks(w as ProtocolRow).length, minutes: 0 },
    [infoMap],
  )

  // The day plan: their classes (this week, and next once it's out) and the dated workouts.
  const items = useMemo(() => {
    const classes = [
      ...classesOfWeek(schedule.thisWeek),
      ...(schedule.nextWeek ? classesOfWeek(schedule.nextWeek) : []),
    ]
    const doneIds = new Set(sessions.map((s) => s.protocolId).filter((id): id is string => !!id))
    return dayItems({ workouts: templates, classes, doneIds, localDay: (iso) => localDateStr(new Date(iso)) })
  }, [schedule.thisWeek, schedule.nextWeek, sessions, templates])

  const legacy = useMemo(
    () => (followsDays(templates) ? null : pickLatestWorkout(templates, data?.homeWorkoutId)),
    [templates, data?.homeWorkoutId],
  )
  const view = useMemo(
    () => todayView(items, today, legacy?.workout ?? null, legacy?.scPart ?? null),
    [items, today, legacy],
  )
  const week = useMemo(() => weekView(items, today), [items, today])

  const plan = data?.plan ?? null
  const paused = planPause(plan, today)
  const model = todayModel(
    view,
    info,
    paused?.now ? { back: shortDate(addDays(paused.pause.end, 1)), reason: paused.pause.reason ?? null } : null,
  )
  const main = view.state === "planned" ? (view.main?.workout as ProtocolRow | null) ?? null : null
  const mainBlocks = useMemo(() => (main ? parseBlocks(main) : []), [main])
  const parts = useMemo(() => columnParts(summarizeColumn(mainBlocks, history)), [mainBlocks, history])
  const scPart = view.state === "planned" ? (view.main?.scPart as ProtocolRow | null) ?? null : null
  const featureBlocks = useMemo(
    () => (role === "athlete" && main ? [...mainBlocks, ...(scPart ? parseBlocks(scPart) : [])] : null),
    [role, main, mainBlocks, scPart],
  )
  const inProgress = workoutCtx.workoutActive && workoutCtx.workoutMinimized
  const noWorkouts = !templates.some((w) => w.source !== "library")

  const mainEntry = main ? dayStatusFor(dayEntries, today, main.$id) : null
  const todayActions = main ? (
    <>
      {mainEntry && (
        <View style={{ marginBottom: 12 }}>
          <DayResult workout={main} blocks={mainBlocks} history={history} day={today} today={today} entry={mainEntry} onEntries={setDayEntries} />
        </View>
      )}
      <DayActions workout={main} blocks={mainBlocks} history={history} day={today} today={today} entries={dayEntries} onEntries={setDayEntries} />
    </>
  ) : undefined

  const todayPage = useTodayPage({
    model,
    parts,
    also: alsoRows(view, info),
    featureBlocks,
    inProgress,
    actions: todayActions,
    today,
    // "Short on time" runs only the kept blocks.
    onStart: () => {
      if (!main) return
      if (mainEntry?.status === "short") {
        const kept = shortVersion(mainBlocks, history, mainEntry.minutes ?? 0).blocks
        workoutCtx.openWorkout(kept, main.name, sessionLinkFor(main), { tasks: tasksAllowedFor(main) })
      } else startWorkout(workoutCtx, main)
    },
    onStartAlso: (w) => startWorkout(workoutCtx, w as ProtocolRow),
    onResume: workoutCtx.expand,
    onComingUp: () => goTo.current?.(1),
    onLibrary: noWorkouts ? () => router.push("/(tabs)/(buttonTabs)/workout-library" as any) : undefined,
  })

  // Coming up, then below its rail: tasks, homework, the plan, cardio.
  const homework = useMemo(() => templates.filter((w) => w.planPart === "homework"), [templates])
  // The conditioning slides wait while "You've got homework" may want the screen.
  const homeworkPrompt = homework.some((h) => !h.scheduledFor)
  const gymDays = useMemo(() => trainingDays(data?.defaultClasses ?? [], sessions, today), [data?.defaultClasses, sessions, today])
  const below = (
    <>
      <View style={{ marginHorizontal: 24 }}>
        <DayTasks />
      </View>
      {homework.length > 0 && (
        <View style={{ marginHorizontal: 16 }}>
          <HomeworkSection compact homework={homework} sessions={sessions} onStart={(hw) => startWorkout(workoutCtx, hw)} onChanged={load} />
        </View>
      )}
      {plan && (
        <View style={{ marginHorizontal: 16 }}>
          <PlanSection plan={plan} workouts={data?.planWorkouts ?? []} sessions={sessions} homework={homework} today={today} />
        </View>
      )}
      <View style={{ marginHorizontal: 16, gap: 12 }}>
        <CardioSection />
        {plan?.hasSc && <ConditioningBasicsCard />}
      </View>
    </>
  )
  const comingUp = useComingUpPage({
    model: comingUpModel(week, today, info),
    below,
    onOpen: (item) => setSheet(item as DayItem<ProtocolRow>),
    onToday: () => goTo.current?.(0),
  })

  const projects = useProjects(userId)
  const stats = useStatsPage({ sessions, projects: projects.list, today })

  const sheetParts = useMemo(
    () => (sheet?.workout ? columnParts(summarizeColumn(parseBlocks(sheet.workout), history)) : []),
    [sheet, history],
  )

  const sheetWorkout = sheet?.workout as ProtocolRow | null | undefined
  const sheetBlocks = useMemo(() => (sheetWorkout ? parseBlocks(sheetWorkout) : []), [sheetWorkout])
  const sheetEntry = sheetWorkout && sheet ? dayStatusFor(dayEntries, sheet.date, sheetWorkout.$id) : null
  const sheetActions = sheetWorkout && sheet && sheet.date >= today ? (
    <>
      {sheetEntry && (
        <View style={{ marginBottom: 12 }}>
          <DayResult workout={sheetWorkout} blocks={sheetBlocks} history={history} day={sheet.date} today={today} entry={sheetEntry} onEntries={setDayEntries} />
        </View>
      )}
      <DayActions workout={sheetWorkout} blocks={sheetBlocks} history={history} day={sheet.date} today={today} entries={dayEntries} onEntries={setDayEntries} />
    </>
  ) : undefined

  const initial = (userName || User?.email || "?").trim().charAt(0).toUpperCase() || "?"

  return (
    <PaperBackground>
      {data ? (
        <DayPager pages={[todayPage, comingUp, stats]} refreshing={refreshing} onRefresh={refresh} goTo={goTo} />
      ) : (
        <ActivityIndicator style={{ marginTop: insets.top + 120 }} color={t.mintDeep} />
      )}
      <InitialButton initial={initial} style={{ position: "absolute", right: 22, top: insets.top + 8 }} />
      <DaySheet item={sheet} parts={sheetParts} today={today} actions={sheetActions} onClose={() => setSheet(null)} />
      {plan?.hasSc && <ConditioningBasics gymDays={gymDays} ready={!homeworkPrompt} />}
      <LaunchExtras />
    </PaperBackground>
  )
}
