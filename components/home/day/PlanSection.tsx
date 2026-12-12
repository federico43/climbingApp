import { Body, Card, CardTitle, Mono, SpecsRow, usePaper } from "@/components/paper"
import { PlanTimelineCard } from "@/components/PlanTimelineCard"
import type { ProtocolRow, SessionRow, TrainingPlanRow } from "@/services/BoulderGraphService"
import { font } from "@/theme/paper/tokens"
import { MOVEMENT_TYPE_LABEL } from "@/utils/movementTypes"
import { currentOrNextPause, pauseOn, type PlanPause } from "@/utils/planPauses"
import { daysLeft, donePlanWorkouts, doneThisWeek } from "@/utils/planProgress"
import { addDays, PLAN_WEEKS, planWeek, WORKOUTS_PER_WEEK } from "@/utils/planRotation"
import { Text, View } from "react-native"
import { MonoText } from "./parts"

// The training plan (Federico 2026-12-10: the plan stays on the main
// screen): where the plan is, a pause, its S&C patterns and the day grid.
// Since Upcoming Workouts (2026-12-12) it's the card the line under the
// page's title opens; that card's name says what it is, so `bare` drops the
// label.

export function shortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

// The pause running today (or coming within a week): Today says so when
// nothing's planned.
export function planPause(plan: TrainingPlanRow | null, today: string): { pause: PlanPause; now: boolean } | null {
  if (!plan || today > plan.windowEnd) return null
  const pause = currentOrNextPause(plan.pauses, today)
  if (!pause) return null
  const now = !!pauseOn([pause], today)
  if (!now && pause.start > addDays(today, 7)) return null
  return { pause, now }
}

export function PlanSection({ plan, workouts, sessions, homework, today, bare }: {
  plan: TrainingPlanRow
  workouts: ProtocolRow[]
  sessions: SessionRow[]
  homework: ProtocolRow[]
  today: string
  bare?: boolean
}) {
  const { windowStart, windowEnd } = plan
  const notStarted = today < windowStart
  const over = today > windowEnd
  const week = Math.min(Math.max(planWeek(windowStart, today, plan.pauses), 1), PLAN_WEEKS)
  const left = daysLeft(windowStart, windowEnd, today, plan.pauses)
  const done = donePlanWorkouts(plan.$id, workouts, sessions)
  const thisWeek = doneThisWeek(windowStart, done, today, plan.pauses)
  const paused = planPause(plan, today)
  const right = notStarted
    ? [`Starts *${shortDate(windowStart)}*`]
    : over
      ? ["Plan finished"]
      : paused?.now
        ? ["Paused", `Back *${shortDate(addDays(paused.pause.end, 1))}*`]
        : [`*${left}* day${left !== 1 ? "s" : ""} left`, `*${thisWeek}* of ${WORKOUTS_PER_WEEK} this week`]
  return (
    <View style={{ gap: 14 }}>
      {!bare && <MonoText>Your training plan</MonoText>}
      <SpecsRow
        style={{ marginTop: 0 }}
        left={[`Week *${week}* of ${PLAN_WEEKS}`, `${shortDate(windowStart)} – ${shortDate(windowEnd)}`]}
        right={right}
      />
      {paused && <PauseCard pause={paused.pause} now={paused.now} />}
      {plan.hasSc && (plan.scPatterns.length > 0 || plan.hasMobility) && (
        <ScSummary patterns={plan.scPatterns.map((p) => p.movementType)} hasMobility={plan.hasMobility} />
      )}
      <PlanTimelineCard plan={plan} sessions={sessions} homework={homework} squares />
    </View>
  )
}

// The plan's S&C movement patterns. Specific exercises are left to the workout.
function ScSummary({ patterns, hasMobility }: { patterns: string[]; hasMobility: boolean }) {
  const t = usePaper()
  const chip = { borderRadius: 999, borderWidth: 1.5, borderColor: t.ink, paddingHorizontal: 10, paddingVertical: 4 }
  const text = { fontFamily: font.bodyBold, fontSize: 12.5, color: t.ink }
  return (
    <View style={{ gap: 6 }}>
      <Mono size={10}>S&C focus</Mono>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {patterns.map((p) => (
          <View key={p} style={chip}>
            <Text style={text}>{MOVEMENT_TYPE_LABEL[p as keyof typeof MOVEMENT_TYPE_LABEL] ?? p}</Text>
          </View>
        ))}
        {hasMobility && (
          <View style={[chip, { borderColor: t.ghostBorder }]}>
            <Text style={text}>+ Mobility</Text>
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
