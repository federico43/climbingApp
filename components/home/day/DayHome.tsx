import { VideosScreen } from "@/components/VideosScreen"
import { dueFeatureIntros, GYM_SETUP_BLOCK, showFeatureIntros } from "@/components/FeatureIntros"
import { GymSetup } from "@/components/gym/GymSetup"
import { ConsumeAuth } from "@/components/auth-context"
import { ConditioningBasics } from "@/components/ConditioningBasics"
import { LaunchExtras } from "@/components/LaunchExtras"
import { parseBlocks, pickLatestWorkout, startWorkout } from "@/components/LatestWorkoutCard"
import { PaperBackground, usePaper } from "@/components/paper"
import { useActivePlan } from "@/contexts/ActivePlanContext"
import { tasksAllowedFor } from "@/utils/sessionTasks"
import { useSessionTasks } from "@/contexts/SessionTasksContext"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import { cardioPlanOf, listCardioSessions } from "@/services/cardio"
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
import { takeServerProjects } from "@/services/projects"
import { dayStatusFor, parseDayStatus, shortVersion, type DayStatusEntry } from "@/utils/dayStatus"
import { refreshClassSchedule, useClassSchedule } from "@/utils/classScheduleStore"
import { columnParts, todayModel, todayWithCardio, type AlsoRow, type TodayModel, type WorkoutInfo } from "@/utils/dayHome"
import type { ColumnPart } from "@/utils/timeColumn"
import { classesOfWeek, dayItems, followsDays, todayView, type DayItem, type PlanWorkout } from "@/utils/dayPlan"
import { trainingDays } from "@/utils/extraSession"
import { addDays, localDateStr } from "@/utils/planRotation"
import { parseHomeType, type HomeType } from "@/utils/homeType"
import { subscribeHomePageIntent, takeHomePageIntent } from "@/utils/homePageIntent"
import { freshReads } from "@/utils/readCache"
import { applyGymFromRow, useGym } from "@/utils/gymStore"
import { CARDIO_NAME, CARDIO_PLACE, CARDIO_REF, cardioMinutes, cardioParts, planLine } from "@/utils/upcoming"
import { buildDurationHistory, summarizeBlocks, summarizeColumn } from "@/utils/workoutSummary"
import { useFocusEffect } from "@react-navigation/native"
import { useRouter } from "expo-router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ActivityIndicator } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { DayPager, FOOTER_BOTTOM, type DayPage } from "./DayPager"
import { useCoachFeedback, useFeedbackPage } from "./FeedbackPage"
import { InitialButton } from "./parts"
import { planPause, PlanSection, shortDate } from "./PlanSection"
import { useTodayPage } from "./TodayPage"
import { TodayActions, todayAlso } from "./todayShared"
import { cardioShortChoices, useCardioDay, type CardioData } from "./useCardioDay"
import { useUpcoming } from "./useUpcoming"

// The athlete Home (canvas "Athlete Plan Screen", Federico 2026-12-10;
// docs/day-plan.md): two pages, Today · Upcoming workouts, and one more:
// for a "Normal" Home, Coach feedback while there is feedback to watch
// (FeedbackPage.tsx); for an "Online focused" one (the coach picks, users.homeType),
// the Videos screen on the far left; both only while there is feedback. (Stats, once a page, moved
// to the coach's athlete page, Stats tab, Federico 2026-12-12:
// components/coach/ClimbingStatsCard.tsx.) What Today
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
  // "online": the Videos screen is a page, always, left of Today (utils/homeType.ts).
  homeType: HomeType
  defaultClasses: string[]
  // Their flash level, kept by position when they set up their own gym.
  flashLevel: string | null
  // Jump rope (on the same users row) and its sessions, read only when it's on.
  // Null until both have been read once.
  cardio: CardioData | null
}

const NO_SESSIONS: SessionRow[] = []
// The "Set up your gym" task (docs/own-gym.md, canvas board 2): like a
// workout on Today, three parts, no session saved.
const GYM_SETUP_MODEL: TodayModel = {
  kind: "workout",
  hero: "Set up your gym",
  line2: "3 steps · 10 min · once",
  note: null,
  start: { label: "Start setup", sub: "3 steps · Your gym" },
  next: null,
}
const GYM_SETUP_PARTS: ColumnPart[] = [
  { title: "Colours", detail: "Pick or build your gym's grades", minutes: 4, color: "#9D7CD6" },
  { title: "Spray wall", detail: "Optional · a photo", minutes: 3, color: "#4FA3E0" },
  { title: "First sequence", detail: "Optional", minutes: 3, color: "#62C99A" },
]
const GYM_SETUP_BLOCKS = [{ type: GYM_SETUP_BLOCK }]
// Room for the page dots under the Videos screen's list.
const VIDEOS_PAGE: DayPage = { key: "videos", name: "Videos", raw: true, content: <VideosScreen embedded bottomPad={FOOTER_BOTTOM} /> }
const JUMP_ROPE = { $id: CARDIO_REF, name: CARDIO_NAME }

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
  const goTo = useRef<((page: number) => void) | null>(null)

  // Read through a ref so load() doesn't change (and re-fire) whenever the context re-renders.
  const planRef = useRef(activePlan)
  useEffect(() => {
    planRef.current = activePlan
  }, [activePlan])

  const userId = User?.$id ?? null
  // The coach's video feedback: Home's third page while there is some.
  const coachFeedback = useCoachFeedback(role === "coach" ? null : userId)
  const loadFeedback = coachFeedback.load
  const load = useCallback(async () => {
    if (!userId) return
    loadFeedback()
    const [plan, sessions, templates, userRow] = await Promise.all([
      getActiveTrainingPlan(userId).catch(() => null),
      getSessions().catch(() => NO_SESSIONS),
      listAthleteTemplates(userId, { migrate: false }).catch(() => [] as ProtocolRow[]),
      // The coach's Home pick (the old rule), the fixed classes, tasks and projects.
      getUsers(userId).catch(() => null),
    ])
    // Keep the tab layout (Home or Plan route) in step with what we found.
    if (!!plan !== !!planRef.current.plan) planRef.current.refresh()
    const row = userRow as any
    const cardioOn = row?.cardioEnabled === true
    const [planWorkouts, cardioSessions] = await Promise.all([
      plan ? listPlanWorkouts(plan.$id).catch(() => [] as ProtocolRow[]) : [],
      cardioOn ? listCardioSessions(userId).catch(() => null) : [],
    ])
    // A users row that couldn't be read (offline) changes nothing it holds.
    if (row) setDayEntries(parseDayStatus(row.dayStatus))
    // The coach may have switched "Own gym" on (or the athlete set it up on another phone).
    if (row) applyGymFromRow(row)
    takeServerTasks(row?.nextTasks)
    if (row) takeServerProjects(userId, row.project)
    // Jump rope only from a fresh read: otherwise the last one stays, so a
    // lost connection doesn't look like "jump rope off" (that cancels its reminders).
    const cardio = row && cardioSessions ? { enabled: cardioOn, plan: cardioPlanOf(row), sessions: cardioSessions } : null
    setData((prev) => ({
      plan,
      planWorkouts,
      sessions,
      templates,
      homeWorkoutId: row?.homeWorkoutId ?? null,
      // An unread row (offline) keeps the Home it had.
      homeType: row ? parseHomeType(row.homeType) : prev?.homeType ?? "normal",
      defaultClasses: row?.defaultClasses ?? [],
      flashLevel: row ? row.flashLevel ?? null : prev?.flashLevel ?? null,
      cardio: cardio ?? prev?.cardio ?? null,
    }))
  }, [userId, takeServerTasks, loadFeedback])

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

  const plan = data?.plan ?? null
  const paused = planPause(plan, today)

  // Jump rope: its days are cards on Upcoming Workouts; today's is Today
  // when nothing else is left, else a row under Also today.
  const cantDays = useMemo(
    () => dayEntries.filter((e) => e.ref === CARDIO_REF && e.status === "cant").map((e) => e.day),
    [dayEntries],
  )
  const cardio = useCardioDay({
    userId,
    data: data?.cardio ?? null,
    today,
    cantDays,
    onPlan: (p) => setData((d) => (d?.cardio ? { ...d, cardio: { ...d.cardio, plan: p } } : d)),
    onDone: load,
  })
  const ropeEntry = dayStatusFor(dayEntries, today, CARDIO_REF)
  const rope = cardio.todo && ropeEntry?.status === "short" ? cardio.sessionOn(today, true) : cardio.todo
  const { model: dayModel, also: ropeRow } = todayWithCardio(
    todayModel(
      view,
      info,
      paused?.now ? { back: shortDate(addDays(paused.pause.end, 1)), reason: paused.pause.reason ?? null } : null,
    ),
    rope ? { minutes: cardioMinutes(rope), place: CARDIO_PLACE, status: ropeEntry?.status ?? null } : null,
    cardio.doneToday,
  )
  // "Own gym" switched on and not set up yet (docs/own-gym.md): the setup is
  // Today's main thing, like a workout; today's workout moves under "Also today".
  const gym = useGym()
  const [gymSetupOpen, setGymSetupOpen] = useState(false)
  const gymSetup = gym.pending
  const model: TodayModel = gymSetup ? GYM_SETUP_MODEL : dayModel
  const ropeToday = !gymSetup && model.kind === "cardio"
  const plannedMain = view.state === "planned" ? (view.main?.workout as ProtocolRow | null) ?? null : null
  const main = gymSetup ? null : plannedMain
  const mainBlocks = useMemo(() => (main ? parseBlocks(main) : []), [main])
  const parts = useMemo(
    () => (gymSetup ? GYM_SETUP_PARTS : ropeToday && rope ? cardioParts(rope, "now") : columnParts(summarizeColumn(mainBlocks, history))),
    [gymSetup, ropeToday, rope, mainBlocks, history],
  )
  const scPart = view.state === "planned" ? (view.main?.scPart as ProtocolRow | null) ?? null : null
  const featureBlocks = useMemo(
    () => (gymSetup ? GYM_SETUP_BLOCKS : role === "athlete" && main ? [...mainBlocks, ...(scPart ? parseBlocks(scPart) : [])] : null),
    [gymSetup, role, main, mainBlocks, scPart],
  )
  // The setup opens after its intro the first time (FeatureIntros, in the preview).
  const startGymSetup = () => {
    const due = dueFeatureIntros(GYM_SETUP_BLOCKS)
    if (due.length) showFeatureIntros(due, { finishLabel: "Start setup", onDone: () => setGymSetupOpen(true) })
    else setGymSetupOpen(true)
  }
  const inProgress = workoutCtx.workoutActive && workoutCtx.workoutMinimized
  const noWorkouts = !templates.some((w) => w.source !== "library")

  // Upcoming Workouts: what's planned for the next 7 days as cards (homework
  // and jump rope days too), and what they open. Today's rows open the same day cards.
  const homework = useMemo(() => templates.filter((w) => w.planPart === "homework"), [templates])
  // The conditioning slides wait while "You've got homework" may want the screen.
  const homeworkPrompt = homework.some((h) => !h.scheduledFor)
  const gymDays = useMemo(() => trainingDays(data?.defaultClasses ?? [], sessions, today), [data?.defaultClasses, sessions, today])
  const upcoming = useUpcoming({
    today,
    items,
    history,
    entries: dayEntries,
    onEntries: setDayEntries,
    sessions,
    homework,
    planLine: plan ? planLine(plan, today) : null,
    planDetail: plan ? <PlanSection bare plan={plan} workouts={data?.planWorkouts ?? []} sessions={sessions} homework={homework} today={today} /> : null,
    cardio,
    onStart: (w) => startWorkout(workoutCtx, w),
    onChanged: load,
  })

  // A workout planned today. "Short on time" runs only the kept blocks.
  const startDay = (w: ProtocolRow) => {
    const entry = dayStatusFor(dayEntries, today, w.$id)
    if (entry?.status === "short") {
      const kept = shortVersion(parseBlocks(w), history, entry.minutes ?? 0).blocks
      workoutCtx.openWorkout(kept, w.name, sessionLinkFor(w), { tasks: tasksAllowedFor(w) })
    } else startWorkout(workoutCtx, w)
  }

  // Homework today: its own "I can't" (the coach is told, then another day
  // before the deadline), and it can move to another day.
  const mainHomework = main?.planPart === "homework" ? main : null
  const todayActions = main ? (
    <TodayActions
      workout={main}
      blocks={mainBlocks}
      history={history}
      today={today}
      entries={dayEntries}
      onEntries={setDayEntries}
      onCant={mainHomework ? () => upcoming.cantAttend(mainHomework) : undefined}
      onPickDay={mainHomework ? () => upcoming.pickDay(mainHomework) : undefined}
    />
  ) : ropeToday ? (
    <TodayActions
      workout={JUMP_ROPE}
      blocks={[]}
      history={history}
      today={today}
      entries={dayEntries}
      onEntries={setDayEntries}
      short={cardioShortChoices(cardio.todo)}
    />
  ) : undefined

  const dayAlso = todayAlso({ view, info, entries: dayEntries, today, history, ropeRow, extra: cardio.extra })
  const also: AlsoRow[] = gymSetup && plannedMain
    ? [{ key: `main:${plannedMain.$id}`, workout: plannedMain, name: plannedMain.name, line: "Today's workout" }, ...dayAlso]
    : dayAlso

  // Videos sits left of Today on an "Online focused" Home.
  const todayIndex = data?.homeType === "online" && coachFeedback.items.length > 0 ? 1 : 0
  const todayPage = useTodayPage({
    model,
    parts,
    also,
    featureBlocks,
    inProgress,
    actions: todayActions,
    today,
    onStart: () => {
      if (gymSetup) return startGymSetup()
      if (ropeToday) return cardio.start(ropeEntry?.status === "short")
      if (main) startDay(main)
    },
    onStartAlso: (row) => (row.workout ? startDay(row.workout as ProtocolRow) : cardio.start(ropeEntry?.status === "short")),
    openAlso: (row) => {
      const item = row.item as DayItem<ProtocolRow> | undefined
      if (item) return () => upcoming.openItem(item)
      return row.key === "cardio" && ropeRow ? () => upcoming.openCardio(today) : null
    },
    onResume: workoutCtx.expand,
    onComingUp: () => goTo.current?.(todayIndex + 1),
    onLibrary: noWorkouts ? () => router.push("/(tabs)/(buttonTabs)/workout-library" as any) : undefined,
  })

  const comingUp = upcoming.page
  const feedback = useFeedbackPage({ items: coachFeedback.items, onWatched: coachFeedback.markViewed })
  // Both only while there is feedback to watch (not watched yet, or from the
  // last 14 days; Federico 2026-12-21). "Online focused": the Videos screen,
  // on the far left; Home still opens on Today. "Normal": Coach feedback,
  // the third page.
  const online = data?.homeType === "online"
  const pages: DayPage[] = online
    ? coachFeedback.items.length > 0 ? [VIDEOS_PAGE, todayPage, comingUp] : [todayPage, comingUp]
    : feedback.page ? [todayPage, comingUp, feedback.page] : [todayPage, comingUp]

  // A tapped "Coach feedback" push: reload the feedback, then turn to its page.
  const [wantFeedback, setWantFeedback] = useState(false)
  useEffect(() => subscribeHomePageIntent((p) => {
    if (p !== "feedback") return
    setWantFeedback(true)
    loadFeedback()
  }), [loadFeedback])
  const feedbackIndex = online ? (coachFeedback.items.length > 0 ? 0 : -1) : feedback.page ? 2 : -1
  useEffect(() => {
    if (!wantFeedback || !data || feedbackIndex < 0) return
    // The pager fills goTo once its scroll view is laid out.
    const timer = setTimeout(() => {
      goTo.current?.(feedbackIndex)
      takeHomePageIntent()
      setWantFeedback(false)
    }, 250)
    return () => clearTimeout(timer)
  }, [wantFeedback, data, feedbackIndex])

  const initial = (userName || User?.email || "?").trim().charAt(0).toUpperCase() || "?"

  return (
    <PaperBackground>
      {data ? (
        <DayPager key={pages.map((p) => p.key).join("|")} pages={pages} start={todayIndex} refreshing={refreshing} onRefresh={refresh} goTo={goTo} />
      ) : (
        <ActivityIndicator style={{ marginTop: insets.top + 120 }} color={t.mintDeep} />
      )}
      <InitialButton initial={initial} style={{ position: "absolute", right: 22, top: insets.top + 8 }} />
      {upcoming.overlays}
      {feedback.overlay}
      {cardio.host}
      {userId && (
        <GymSetup visible={gymSetupOpen} userId={userId} flash={data?.flashLevel ?? null} onClose={() => { setGymSetupOpen(false); load() }} />
      )}
      {plan?.hasSc && <ConditioningBasics gymDays={gymDays} ready={!homeworkPrompt} />}
      <LaunchExtras />
    </PaperBackground>
  )
}
