import { ConsumeAuth } from "@/components/auth-context"
import { tasksAllowedFor } from "@/utils/sessionTasks"
import { TasksCardWithEditor } from "@/components/SessionTasks"
import { useSessionTasks } from "@/contexts/SessionTasksContext"
import {
  Body, Card, CardTitle, Mono, PaperScreen,
  SectionHeader, SpecsRow, usePaper, usePaperStyles,
} from "@/components/paper"
import { HomeHeader } from "@/components/home/HomeHeader"
import { HomePager } from "@/components/home/HomePager"
import { StatusCard } from "@/components/home/StatusCard"
import { HomeFocusSection } from "@/components/home/HomeFocusSection"
import { ClassesCard } from "@/components/home/ClassesCard"
import { HomeWorkoutCard } from "@/components/home/HomeWorkoutCard"
import { DayActions, DayResult } from "@/components/home/DayActions"
import { dayStatusFor, parseDayStatus, shortVersion, type DayStatusEntry } from "@/utils/dayStatus"
import { buildStatusMessages, dayName } from "@/utils/homeStatus"
import { takeServerProjects, useProjects } from "@/services/projects"
import { projectMessages } from "@/utils/projects"
import { font, type PaperTheme } from "@/theme/paper/tokens"
import { pickLatestWorkout } from "@/components/LatestWorkoutCard"
import { LaunchExtras } from "@/components/LaunchExtras"
import { HomeworkSection } from "@/components/HomeworkSection"
import { ConditioningBasics, ConditioningBasicsCard } from "@/components/ConditioningBasics"
import { trainingDays } from "@/utils/extraSession"
import { PlanTimelineCard } from "@/components/PlanTimelineCard"
import { currentOrNextPause, pauseOn, type PlanPause } from "@/utils/planPauses"
import { ThisWeekCard } from "@/components/schedule/ThisWeekCard"
import { CardioSection } from "@/components/cardio/CardioSection"
import { NewSequenceButton } from "@/components/NewSequenceButton"
import { useActivePlan } from "@/contexts/ActivePlanContext"
import { refreshClassSchedule } from "@/utils/classScheduleStore"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import {
  getActiveTrainingPlan,
  getSessions,
  getUsers,
  listAthleteTemplates,
  listPlanWorkouts,
  ProtocolRow,
  SessionRow,
  sessionLinkFor,
  TrainingPlanRow,
} from "@/services/BoulderGraphService"
import { MOVEMENT_TYPE_LABEL } from "@/utils/movementTypes"
import {
  daysLeft as planDaysLeft,
  donePlanWorkouts,
  doneThisWeek,
} from "@/utils/planProgress"
import {
  addDays,
  localDateStr,
  PLAN_WEEKS,
  planWeek,
  WORKOUTS_PER_WEEK,
} from "@/utils/planRotation"
import {
  buildDurationHistory,
} from "@/utils/workoutSummary"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect } from "@react-navigation/native"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native"
import { freshReads } from "@/utils/readCache"

function shortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

function parseBlocks(p: ProtocolRow): any[] {
  try { return JSON.parse(p.blocks) } catch { return [] }
}

// Athlete's training plan: focus, days left, workouts left.
export default function PlanScreen() {
  const { User, userName } = ConsumeAuth()
  const { takeServerTasks } = useSessionTasks()
  const workoutCtx = useWorkoutContext()
  const [plan, setPlan] = useState<TrainingPlanRow | null>(null)
  const [workouts, setWorkouts] = useState<ProtocolRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [templates, setTemplates] = useState<ProtocolRow[]>([])
  const [homeWorkoutId, setHomeWorkoutId] = useState<string | null>(null)
  // The athlete's fixed classes ("day@start"), for the conditioning slides.
  const [defaultClasses, setDefaultClasses] = useState<string[]>([])
  // What the athlete told their coach: "I can't today" / "Short on time" (users.dayStatus).
  const [dayEntries, setDayEntries] = useState<DayStatusEntry[]>([])
  const activePlan = useActivePlan()
  // Read through a ref so load() doesn't change (and re-fire) whenever the context re-renders.
  const activePlanRef = useRef(activePlan)
  activePlanRef.current = activePlan
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    try {
      const active = await getActiveTrainingPlan(User!.$id)
      setPlan(active)
      setError(false)
      // Keep the tab layout (Home shown or not) in step with what we found.
      if (!!active !== !!activePlanRef.current.plan) activePlanRef.current.refresh()
      if (!active) return
      const [planWorkouts, sessionRows, templateRows, userRow] = await Promise.all([
        listPlanWorkouts(active.$id),
        getSessions(),
        // For the latest-built-workout card (any coach workout, plan or not).
        listAthleteTemplates(User!.$id, { migrate: false }).catch(() => [] as ProtocolRow[]),
        // The workout the coach picked for Home, and the fixed classes.
        getUsers(User!.$id).catch(() => null),
      ])
      setTemplates(templateRows)
      setHomeWorkoutId((userRow as any)?.homeWorkoutId ?? null)
      setDefaultClasses((userRow as any)?.defaultClasses ?? [])
      setDayEntries(parseDayStatus((userRow as any)?.dayStatus))
      // The coach may have changed the next-session tasks.
      takeServerTasks((userRow as any)?.nextTasks)
      // The projects (Project bouldering) ride on the same row: no read of their own.
      if (userRow) takeServerProjects(User!.$id, (userRow as any).project)
      setWorkouts(planWorkouts)
      setSessions(sessionRows)
    } catch (e) {
      // Most likely the athlete can't read training_plans (permissions).
      console.error(e)
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [User, takeServerTasks])

  useFocusEffect(
    useCallback(() => {
      if (!User) return
      load()
      refreshClassSchedule()
    }, [User, load])
  )

  // Reload after a workout ends (refreshKey bumps from the provider)
  useEffect(() => {
    if (User && workoutCtx.refreshKey > 0) load()
  }, [User, load, workoutCtx.refreshKey])


  const t = usePaper()
  const refresh = async () => {
    setRefreshing(true)
    freshReads()
    // The This week card reads the class store, not this screen's state.
    try { await Promise.all([load(), refreshClassSchedule()]) }
    finally { setRefreshing(false) }
  }

  // Fixed top row: the weekday, the plan week and the athlete's initial.
  const today = localDateStr(new Date())
  const running = !!plan && today >= plan.windowStart && today <= plan.windowEnd
  const weekLabel = running && plan
    ? `Week ${Math.min(Math.max(planWeek(plan.windowStart, today, plan.pauses), 1), PLAN_WEEKS)}/${PLAN_WEEKS}`
    : null
  const initial = (userName || User?.email || "?").trim().charAt(0).toUpperCase() || "?"
  // With a plan the screen is the two-slide pager (each slide scrolls itself).
  const pager = !loading && !error && !!plan

  return (
    <>
      <PaperScreen
        fullMelt
        scroll={!pager}
        bottomPad={48}
        header={<HomeHeader day={dayName(today)} weekLabel={weekLabel} initial={initial} />}
        scrollProps={{
          contentContainerStyle: { paddingTop: 4 },
          refreshControl: <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.mintDeep} colors={[t.mintDeep]} />,
        }}
      >
        {loading ? (
          <ActivityIndicator style={{ marginTop: 60 }} color={t.mintDeep} />
        ) : error || !plan ? (
          <View style={{ gap: 12, marginTop: 12 }}>
            <ThisWeekCard />
            <CardioSection />
            {error ? (
              <Empty icon="cloud-offline-outline" title="Couldn't load your plan" text="Pull down to try again." />
            ) : (
              <Empty icon="calendar-outline" title="No training plan yet" text="Your coach will set one up. It'll show here." />
            )}
          </View>
        ) : (
          <PlanBody
            userId={User?.$id ?? null}
            plan={plan}
            templates={templates}
            homeWorkoutId={homeWorkoutId}
            workouts={workouts}
            sessions={sessions}
            defaultClasses={defaultClasses}
            dayEntries={dayEntries}
            onDayEntries={setDayEntries}
            refreshing={refreshing}
            onRefresh={refresh}
            onStart={(w, blocks) => workoutCtx.openWorkout(blocks ?? parseBlocks(w), w.name, sessionLinkFor(w), { tasks: tasksAllowedFor(w) })}
            onChanged={load}
          />
        )}
      </PaperScreen>
      {/* With a plan this tab is the app's home — Home's launch extras run here. */}
      {activePlan.plan && <LaunchExtras />}
    </>
  )
}

// ─── Body ─────────────────────────────────────────────────────────────────────

function PlanBody({
  userId,
  plan,
  templates,
  homeWorkoutId,
  workouts,
  sessions,
  defaultClasses,
  dayEntries,
  onDayEntries,
  refreshing,
  onRefresh,
  onStart,
  onChanged,
}: {
  userId: string | null
  plan: TrainingPlanRow
  templates: ProtocolRow[]
  homeWorkoutId: string | null
  workouts: ProtocolRow[]
  sessions: SessionRow[]
  defaultClasses: string[]
  dayEntries: DayStatusEntry[]
  onDayEntries: (e: DayStatusEntry[]) => void
  refreshing: boolean
  onRefresh: () => void
  onStart: (w: ProtocolRow, blocks?: any[]) => void
  onChanged: () => void
}) {
  const t = usePaper()
  const today = localDateStr(new Date())
  const workoutCtx = useWorkoutContext()
  const { windowStart, windowEnd } = plan
  const notStarted = today < windowStart
  const over = today > windowEnd
  const week = Math.min(Math.max(planWeek(windowStart, today, plan.pauses), 1), PLAN_WEEKS)
  const left = planDaysLeft(windowStart, windowEnd, today, plan.pauses)

  const done = donePlanWorkouts(plan.$id, workouts, sessions)
  const thisWeek = doneThisWeek(windowStart, done, today, plan.pauses)
  // A pause running now replaces "Up next"; one coming up soon gets a heads-up.
  const pause = over ? null : currentOrNextPause(plan.pauses, today)
  const pausedNow = !!pause && !!pauseOn([pause], today)
  const pauseSoon = !!pause && !pausedNow && pause.start <= addDays(today, 7)

  const history = useMemo(() => buildDurationHistory(sessions), [sessions])

  const { workout: latest, scPart } = pickLatestWorkout(templates, homeWorkoutId)
  const latestBlocks = useMemo(() => (latest ? parseBlocks(latest) : []), [latest])
  const dayEntry = latest ? dayStatusFor(dayEntries, today, latest.$id) : null
  const dayCant = dayEntry?.status === "cant"
  const dayShort = dayEntry?.status === "short"
  // Homework rides on the athlete's templates (planPart "homework"); its
  // picked days show on the timeline like events.
  const homework = templates.filter((t) => t.planPart === "homework")
  // The conditioning slides wait while "You've got homework" may want the
  // screen (a homework without a day yet).
  const homeworkPrompt = homework.some((h) => !h.scheduledFor)
  const gymDays = useMemo(() => trainingDays(defaultClasses, sessions, today), [defaultClasses, sessions, today])

  const specsRight = notStarted
    ? [`Starts *${shortDate(windowStart)}*`]
    : over
      ? ["Plan finished"]
      : pausedNow
        ? ["Paused", `Back *${shortDate(addDays(pause!.end, 1))}*`]
        : [`*${left}* day${left !== 1 ? "s" : ""} left`, `*${thisWeek}* of ${WORKOUTS_PER_WEEK} this week`]

  // Slide 1: how training is going (Federico's mock-up 2026-12-05), with
  // the coach's notes and the projects from Project bouldering (2026-12-08).
  const projects = useProjects(userId)
  const coachNotes = useMemo(() => projectMessages(projects.list, Date.now()), [projects.list])
  const messages = buildStatusMessages({
    today,
    sessions,
    workoutInProgress: workoutCtx.workoutActive && workoutCtx.workoutMinimized,
    workoutsDoneThisWeek: !over && !notStarted && !pausedNow ? thisWeek : null,
    workoutsPerWeek: WORKOUTS_PER_WEEK,
    coachNotes,
  })
  const slide1 = (
    <View style={{ gap: 12, paddingTop: 4 }}>
      <StatusCard messages={messages} onPress={workoutCtx.workoutActive && workoutCtx.workoutMinimized ? workoutCtx.expand : undefined} />
      <HomeFocusSection sessions={sessions} list={projects.list} />
      <ClassesCard />
    </View>
  )

  // Slide 2: homework and the workout, then the rest of the plan.
  const slide2 = (
    <View style={{ gap: 14, paddingTop: 4 }}>
      {homework.length > 0 && (
        <HomeworkSection compact homework={homework} sessions={sessions} onStart={onStart} onChanged={onChanged} />
      )}
      {pause && (pausedNow || pauseSoon) ? (
        <PauseCard pause={pause} now={pausedNow} />
      ) : latest && (
        <View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10, minHeight: 34 }}>
            <Mono color={t.ink} size={12}>Active workout</Mono>
            <NewSequenceButton paper />
          </View>
          {dayCant ? (
            <DayResult workout={latest} blocks={latestBlocks} history={history} day={today} today={today} entry={dayEntry!} onEntries={onDayEntries} />
          ) : (
            <>
              <HomeWorkoutCard
                workout={latest}
                scPart={scPart}
                history={history}
                onStart={() => onStart(latest, dayShort ? shortVersion(latestBlocks, history, dayEntry!.minutes ?? 0).blocks : undefined)}
                onStartSc={() => scPart && onStart(scPart)}
              />
              {dayShort ? (
                <View style={{ marginTop: 12 }}>
                  <DayResult workout={latest} blocks={latestBlocks} history={history} day={today} today={today} entry={dayEntry!} onEntries={onDayEntries} />
                </View>
              ) : (
                <DayActions workout={latest} blocks={latestBlocks} history={history} day={today} today={today} entries={dayEntries} onEntries={onDayEntries} />
              )}
            </>
          )}
        </View>
      )}
      <TasksCardWithEditor />
      <ThisWeekCard />
      <CardioSection />
      {plan.hasSc && <ConditioningBasicsCard />}
      {plan.hasSc && <ConditioningBasics gymDays={gymDays} ready={!homeworkPrompt} />}
    </View>
  )

  // Slide 3: the plan's timeline.
  const slide3 = (
    <View style={{ gap: 14, paddingTop: 4 }}>
      <SectionHeader style={{ marginTop: 4, marginBottom: 0 }}>Your training plan</SectionHeader>
      <SpecsRow
        style={{ marginTop: 0 }}
        left={[`Week *${week}* of ${PLAN_WEEKS}`, `${shortDate(windowStart)} – ${shortDate(windowEnd)}`]}
        right={specsRight}
      />
      {plan.hasSc && (plan.scPatterns.length > 0 || plan.hasMobility) && (
        <ScSummary patterns={plan.scPatterns.map((p) => p.movementType)} hasMobility={plan.hasMobility} />
      )}
      <PlanTimelineCard plan={plan} sessions={sessions} homework={homework} squares />
    </View>
  )

  return <HomePager slides={[slide1, slide2, slide3]} refreshing={refreshing} onRefresh={onRefresh} />
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

// The plan's S&C movement patterns, under the specs. Specific exercises
// are left to the workout.
function ScSummary({ patterns, hasMobility }: { patterns: string[]; hasMobility: boolean }) {
  const s = usePaperStyles(makeStyles)
  return (
    <View style={s.scBox}>
      <Mono size={10}>S&C focus</Mono>
      <View style={s.chips}>
        {patterns.map((p) => (
          <View key={p} style={s.chip}>
            <Text style={s.chipText}>{MOVEMENT_TYPE_LABEL[p as keyof typeof MOVEMENT_TYPE_LABEL] ?? p}</Text>
          </View>
        ))}
        {hasMobility && (
          <View style={[s.chip, s.chipMuted]}>
            <Text style={s.chipText}>+ Mobility</Text>
          </View>
        )}
      </View>
    </View>
  )
}

// The coach paused the plan (holidays, an injury): until when, and why.
function PauseCard({ pause, now }: { pause: PlanPause; now: boolean }) {
  return (
    <Card eyebrow={pause.reason ?? (now ? "Plan paused" : "Pause coming up")}>
      <CardTitle size={30}>
        {now ? `Back on ${shortDate(addDays(pause.end, 1))}` : `${shortDate(pause.start)} – ${shortDate(pause.end)}`}
      </CardTitle>
      <Body muted size={14} style={{ marginTop: 8, lineHeight: 20 }}>
        {now
          ? "Your plan is on hold and its end date moved back. No classes until then, and your package and homework deadlines moved too."
          : "Your coach set a pause. Your plan and package will wait for you."}
      </Body>
    </Card>
  )
}

function Empty({ icon, title, text }: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string }) {
  const t = usePaper()
  return (
    <Card style={{ alignItems: "center", paddingVertical: 36, gap: 10 }}>
      <Ionicons name={icon} size={34} color={t.label} />
      <CardTitle size={26} style={{ textAlign: "center" }}>{title}</CardTitle>
      <Body muted size={14} style={{ textAlign: "center" }}>{text}</Body>
    </Card>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const makeStyles = (t: PaperTheme) => StyleSheet.create({
  // S&C patterns under the specs
  scBox: { marginTop: 14, gap: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderRadius: 999, borderWidth: 1.5, borderColor: t.ink, paddingHorizontal: 10, paddingVertical: 4 },
  chipMuted: { borderColor: t.ghostBorder },
  chipText: { fontFamily: font.bodyBold, fontSize: 12.5, color: t.ink },

  // Type columns
  columns: { flexDirection: "row", gap: 10, marginTop: 18 },
  column: { flex: 1, borderTopWidth: 1.5, borderTopColor: t.ink, paddingTop: 10, gap: 4 },
  catDot: { width: 8, height: 8, borderRadius: 4, marginTop: 2 },
  dots: { flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 10 },
  dot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dotDone: { backgroundColor: t.mint, borderWidth: 1.5, borderColor: t.mode === "dark" ? t.mint : t.ink },
  dotReady: { borderWidth: 2.5, borderColor: t.mintDeep },
  dotUpcoming: { borderWidth: 1.5, borderColor: t.ringIdle },
  dotSelected: { transform: [{ scale: 1.25 }] },

  // Workout detail
  detailHeadRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  detailTitleRow: { flexDirection: "row", alignItems: "flex-end", gap: 12, marginTop: 10 },
  timeBar: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden", gap: 2, marginTop: 16 },
  phaseList: { gap: 12, paddingTop: 14 },
  phaseRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  phaseRail: { width: 3, alignSelf: "stretch", borderRadius: 2 },
})
