import { Mono, SectionHeader, SpecsRow, usePaper } from "@/components/paper"
import { FullMelt } from "@/components/paper/Surface"
import { HomeHeader } from "@/components/home/HomeHeader"
import { StatusCard } from "@/components/home/StatusCard"
import { HomeFocusSection } from "@/components/home/HomeFocusSection"
import { ClassesCard } from "@/components/home/ClassesCard"
import { HomeWorkoutCard } from "@/components/home/HomeWorkoutCard"
import { HomeworkPreview } from "@/components/HomeworkSection"
import { PlanTimelineCard } from "@/components/PlanTimelineCard"
import { pickLatestWorkout } from "@/components/LatestWorkoutCard"
import { listAthleteTemplates, type AppUser, type ProtocolRow, type SessionRow, type TrainingPlanRow } from "@/services/BoulderGraphService"
import { useClassSchedule } from "@/utils/classScheduleStore"
import { buildStatusMessages, dayName } from "@/utils/homeStatus"
import { parseProjectList, projectMessages } from "@/utils/projects"
import { currentOrNextPause, pauseOn } from "@/utils/planPauses"
import { daysLeft as planDaysLeft, donePlanWorkouts, doneThisWeek } from "@/utils/planProgress"
import { addDays, localDateStr, PLAN_WEEKS, planWeek, WORKOUTS_PER_WEEK } from "@/utils/planRotation"
import { buildDurationHistory } from "@/utils/workoutSummary"
import { useEffect, useMemo, useState } from "react"
import { ActivityIndicator, View } from "react-native"

// The coach's view of an athlete's home (Federico 2026-12-05): the athlete's
// three slides, stacked one under the other in phone-wide frames, built from
// the athlete's own data so the coach can spot what looks wrong. Read-only:
// no Start, no reminders, no writes (the Project bouldering / Route
// exploration toggle only changes what this preview shows). What lives on the signed-in phone (this
// week's classes, cardio, session tasks) isn't shown, and "training right
// now" can't be known from here.

const FRAME_W = 390
const FRAME_H = 720

export function AthleteHomePreview({
  athlete,
  plan,
  sessions,
  planWorkouts,
}: {
  athlete: AppUser
  plan: TrainingPlanRow | null
  sessions: SessionRow[]
  planWorkouts: ProtocolRow[]
}) {
  const t = usePaper()
  const [templates, setTemplates] = useState<ProtocolRow[] | null>(null)
  const classes = useClassSchedule()

  useEffect(() => {
    let cancelled = false
    setTemplates(null)
    listAthleteTemplates(athlete.$id, { migrate: false })
      .then((rows) => { if (!cancelled) setTemplates(rows) })
      .catch(() => { if (!cancelled) setTemplates([]) })
    return () => { cancelled = true }
  }, [athlete.$id])

  const today = localDateStr(new Date())
  const history = useMemo(() => buildDurationHistory(sessions), [sessions])
  // Their projects ride on their row (users.project), already read.
  const projects = useMemo(() => parseProjectList(athlete.project), [athlete.project])
  const coachNotes = useMemo(() => projectMessages(projects, Date.now()), [projects])
  if (!templates) return <ActivityIndicator style={{ marginTop: 40 }} color={t.mintDeep} />
  if (!plan) {
    return <Mono style={{ marginTop: 20 }}>No training plan: the athlete sees the plain home without slides.</Mono>
  }

  const running = today >= plan.windowStart && today <= plan.windowEnd
  const over = today > plan.windowEnd
  const notStarted = today < plan.windowStart
  const week = Math.min(Math.max(planWeek(plan.windowStart, today, plan.pauses), 1), PLAN_WEEKS)
  const done = donePlanWorkouts(plan.$id, planWorkouts, sessions)
  const thisWeek = doneThisWeek(plan.windowStart, done, today, plan.pauses)
  const pause = over ? null : currentOrNextPause(plan.pauses, today)
  const pausedNow = !!pause && !!pauseOn([pause], today)
  const left = planDaysLeft(plan.windowStart, plan.windowEnd, today, plan.pauses)
  const shortDate = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })
  const specsRight = notStarted ? [`Starts *${shortDate(plan.windowStart)}*`]
    : over ? ["Plan finished"]
      : pausedNow ? ["Paused", `Back *${shortDate(addDays(pause!.end, 1))}*`]
        : [`*${left}* day${left !== 1 ? "s" : ""} left`, `*${thisWeek}* of ${WORKOUTS_PER_WEEK} this week`]

  const messages = buildStatusMessages({
    today,
    sessions,
    workoutInProgress: false,
    workoutsDoneThisWeek: !over && !notStarted && !pausedNow ? thisWeek : null,
    workoutsPerWeek: WORKOUTS_PER_WEEK,
    coachNotes,
  })
  const { workout, scPart } = pickLatestWorkout(templates, athlete.homeWorkoutId)
  const homework = templates.filter((x) => x.planPart === "homework")
  const initial = (athlete.username || "?").trim().charAt(0).toUpperCase() || "?"
  const header = <HomeHeader day={dayName(today)} weekLabel={running ? `Week ${week}/${PLAN_WEEKS}` : null} initial={initial} inert />
  const noop = () => {}

  return (
    <View style={{ gap: 18, alignItems: "center" }}>
      <Mono style={{ alignSelf: "flex-start" }}>{`How ${athlete.username || "the athlete"} sees Home · read-only`}</Mono>
      <Frame label="Slide 1" header={header}>
        <StatusCard messages={messages} />
        <HomeFocusSection sessions={sessions} list={projects} />
        <ClassesCard pkg={classes.left[athlete.$id] ?? null} />
      </Frame>
      <Frame label="Slide 2" header={header}>
        <HomeworkPreview homework={homework} sessions={sessions} />
        {workout ? (
          <HomeWorkoutCard workout={workout} scPart={scPart} history={history} onStart={noop} onStartSc={noop} />
        ) : (
          <Mono italic>No workout on their home yet</Mono>
        )}
      </Frame>
      <Frame label="Slide 3" header={header}>
        <SectionHeader style={{ marginTop: 4, marginBottom: 0 }}>Your training plan</SectionHeader>
        <SpecsRow
          style={{ marginTop: 0 }}
          left={[`Week *${week}* of ${PLAN_WEEKS}`, `${shortDate(plan.windowStart)} – ${shortDate(plan.windowEnd)}`]}
          right={specsRight}
        />
        <PlanTimelineCard plan={plan} sessions={sessions} homework={homework} squares />
      </Frame>
    </View>
  )
}

// One slide in a phone-wide frame with the full-height melt behind it.
function Frame({ label, header, children }: { label: string; header: React.ReactNode; children: React.ReactNode }) {
  const t = usePaper()
  return (
    <View style={{ width: "100%", maxWidth: FRAME_W, gap: 6 }}>
      <Mono size={10}>{label}</Mono>
      <View style={{ minHeight: FRAME_H, borderRadius: 28, overflow: "hidden", backgroundColor: t.paper, borderWidth: 1.5, borderColor: t.hairline }}>
        <FullMelt />
        {header}
        <View style={{ paddingHorizontal: 16, paddingBottom: 28, gap: 12 }}>{children}</View>
      </View>
    </View>
  )
}
