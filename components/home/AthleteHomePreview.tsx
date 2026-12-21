import { Mono, usePaper } from "@/components/paper"
import { parseBlocks, pickLatestWorkout } from "@/components/LatestWorkoutCard"
import { listAthleteTemplates, type AppUser, type ProtocolRow, type SessionRow, type TrainingPlanRow } from "@/services/BoulderGraphService"
import { cardioPlanOf, listCardioSessions, type CardioUserFields } from "@/services/cardio"
import { sessionToday, todaySession } from "@/utils/cardio"
import { athleteWeeksOf, useClassSchedule } from "@/utils/classScheduleStore"
import { columnParts, todayModel, todayWithCardio, type WorkoutInfo } from "@/utils/dayHome"
import { classesOfWeek, dayItems, followsDays, todayView, type PlanWorkout } from "@/utils/dayPlan"
import { dayStatusFor, parseDayStatus } from "@/utils/dayStatus"
import { addDays, localDateStr } from "@/utils/planRotation"
import {
  CARDIO_NAME, CARDIO_PLACE, CARDIO_REF, cardioDates, cardioMinutes, cardioParts, homeworkToPick, planLine, upcomingGroups, UPCOMING_DAYS,
} from "@/utils/upcoming"
import { buildDurationHistory, summarizeBlocks, summarizeColumn } from "@/utils/workoutSummary"
import { useEffect, useMemo, useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"
import { SafeAreaInsetsContext } from "react-native-safe-area-context"
import { font } from "@/theme/paper/tokens"
import { useComingUpPage } from "./day/ComingUpPage"
import { useCoachFeedback, useFeedbackPage } from "./day/FeedbackPage"
import type { HomeType } from "@/utils/homeType"
import { FOOTER_BOTTOM, type DayPage } from "./day/DayPager"
import { PageFrameContext } from "./day/pageSize"
import { InitialButton } from "./day/parts"
import { planPause, shortDate } from "./day/PlanSection"
import { useTodayPage } from "./day/TodayPage"
import { cardStatus, TodayActions, todayAlso } from "./day/todayShared"

// The coach's "Their home" tab (restyle board 3a, CoachTheirHome; Federico
// 2026-12-12): the athlete's Home pages, Today and Upcoming workouts (plus
// Videos first on an "Online focused" Home, or Coach feedback third),
// side by side at phone size, built from their own rows the way their Home
// builds them (components/home/day/DayHome.tsx). Read-only: nothing on them
// can be pressed. What lives only on their phone (a workout running now, the
// next-session tasks they haven't synced) can't be known from here.

const PHONE = { width: 393, height: 852 }
const INSETS = { top: 54, bottom: 34, left: 0, right: 0 }
const GAP = 14
// The page's bottom edge sits above the home indicator (dots 36 up, as on the board).
const HOME_BAR = 18
const NOOP = () => {}
const JUMP_ROPE = { $id: CARDIO_REF, name: CARDIO_NAME }

export function AthleteHomePreview({
  athlete,
  plan,
  sessions,
  homeType = "normal",
}: {
  athlete: AppUser
  plan: TrainingPlanRow | null
  sessions: SessionRow[]
  // "online": a Videos page first, left of Today (utils/homeType.ts).
  homeType?: HomeType
}) {
  const t = usePaper()
  const [templates, setTemplates] = useState<ProtocolRow[] | null>(null)
  const [ropeDates, setRopeDates] = useState<string[]>([])
  const [width, setWidth] = useState(0)
  const schedule = useClassSchedule()
  const cardioOn = athlete.cardioEnabled === true

  useEffect(() => {
    let cancelled = false
    setTemplates(null)
    listAthleteTemplates(athlete.$id, { migrate: false })
      .then((rows) => { if (!cancelled) setTemplates(rows) })
      .catch(() => { if (!cancelled) setTemplates([]) })
    return () => { cancelled = true }
  }, [athlete.$id])

  // Their jump rope sessions, only when the coach has it on for them.
  useEffect(() => {
    let cancelled = false
    setRopeDates([])
    if (!cardioOn) return
    listCardioSessions(athlete.$id)
      .then((rows) => { if (!cancelled) setRopeDates(rows.map((r) => r.date)) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [athlete.$id, cardioOn])

  // Their clips' feedback: the Videos page (Online focused) or the Coach
  // feedback page (Normal, while there is some).
  const feedback = useCoachFeedback(athlete.$id)
  const loadFeedback = feedback.load
  useEffect(() => { loadFeedback() }, [loadFeedback])
  const online = homeType === "online"
  const phones = feedback.items.length > 0 ? 3 : 2

  const name = athlete.username || "the athlete"
  // Two phones side by side across the pane: the board's 0.42 on a phone, bigger on a wide screen.
  const scale = width > 0 ? Math.min(0.7, Math.max(phones === 3 ? 0.26 : 0.36, (width - GAP * (phones - 1)) / phones / PHONE.width)) : 0

  return (
    <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      <Mono>{`How ${name} sees Home · read-only`}</Mono>
      {!templates || scale === 0 ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={t.mintDeep} />
      ) : (
        <SafeAreaInsetsContext.Provider value={INSETS}>
          <PageFrameContext.Provider value={PHONE}>
            <Pages
              athlete={athlete}
              plan={plan}
              sessions={sessions}
              templates={templates}
              ropeDates={ropeDates}
              weeks={athleteWeeksOf(schedule, athlete.$id)}
              scale={scale}
              online={online}
              feedbackItems={feedback.items}
            />
          </PageFrameContext.Provider>
        </SafeAreaInsetsContext.Provider>
      )}
      <Text style={{ marginTop: 16, fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.muted }}>
        {online && phones === 3
          ? "Online focused: Videos first (left of Today, where Home opens) while there's feedback from the last 14 days or not watched yet."
          : online
            ? "Online focused: a Videos page shows up left of Today once you send them feedback."
            : phones === 3
            ? "The pages they swipe between. Coach feedback stays while there's feedback from the last 14 days or not watched yet."
              : "The same two pages they swipe between, with their real next workout and days."}
      </Text>
    </View>
  )
}

// Inside the phone frame, so the pages lay out at phone size.
function Pages({ athlete, plan, sessions, templates, ropeDates, weeks, scale, online, feedbackItems }: {
  athlete: AppUser
  plan: TrainingPlanRow | null
  sessions: SessionRow[]
  templates: ProtocolRow[]
  ropeDates: string[]
  weeks: ReturnType<typeof athleteWeeksOf>
  scale: number
  online: boolean
  feedbackItems: Parameters<typeof useFeedbackPage>[0]["items"]
}) {
  const today = localDateStr(new Date())
  const history = useMemo(() => buildDurationHistory(sessions), [sessions])
  const info = (w: PlanWorkout): WorkoutInfo => {
    const blocks = parseBlocks(w as ProtocolRow)
    return { blocks: blocks.length, minutes: summarizeBlocks(blocks, history).minutes }
  }
  const entries = parseDayStatus(athlete.dayStatus)

  // Today, as their Home works it out.
  const classes = weeks ? [...classesOfWeek(weeks.thisWeek), ...(weeks.nextWeek ? classesOfWeek(weeks.nextWeek) : [])] : []
  const doneIds = new Set(sessions.map((s) => s.protocolId).filter((id): id is string => !!id))
  const items = dayItems({ workouts: templates, classes, doneIds, localDay: (iso) => localDateStr(new Date(iso)) })
  const legacy = followsDays(templates) ? null : pickLatestWorkout(templates, athlete.homeWorkoutId)
  const view = todayView(items, today, legacy?.workout ?? null, legacy?.scPart ?? null)
  const paused = planPause(plan, today)

  const ropePlan = athlete.cardioEnabled === true ? cardioPlanOf(athlete as CardioUserFields) : null
  const live = ropePlan?.committedAt ? ropePlan : null
  const { todo, extra } = sessionToday(live, today, ropeDates)
  const ropeEntry = dayStatusFor(entries, today, CARDIO_REF)
  const rope = live && todo && ropeEntry?.status === "short" ? todaySession(live, today, false, { short: true }) : todo
  const { model, also: ropeRow } = todayWithCardio(
    todayModel(view, info, paused?.now ? { back: shortDate(addDays(paused.pause.end, 1)), reason: paused.pause.reason ?? null } : null),
    rope ? { minutes: cardioMinutes(rope), place: CARDIO_PLACE, status: ropeEntry?.status ?? null } : null,
    !!live && ropeDates.includes(today),
  )
  const ropeToday = model.kind === "cardio"
  const main = view.state === "planned" ? (view.main?.workout as ProtocolRow | null) ?? null : null
  const mainBlocks = main ? parseBlocks(main) : []
  const parts = ropeToday && rope ? cardioParts(rope, "now") : columnParts(summarizeColumn(mainBlocks, history))
  const mainHomework = main?.planPart === "homework" ? main : null

  const todayPage = useTodayPage({
    model,
    parts,
    also: todayAlso({ view, info, entries, today, history, ropeRow, extra }),
    featureBlocks: null,
    inProgress: false,
    actions: main ? (
      <TodayActions
        workout={main}
        blocks={mainBlocks}
        history={history}
        today={today}
        entries={entries}
        onEntries={NOOP}
        onCant={mainHomework ? NOOP : undefined}
        onPickDay={mainHomework ? NOOP : undefined}
      />
    ) : ropeToday ? (
      <TodayActions workout={JUMP_ROPE} blocks={[]} history={history} today={today} entries={entries} onEntries={NOOP} />
    ) : undefined,
    today,
    onStart: NOOP,
    onStartAlso: NOOP,
    onResume: NOOP,
    onComingUp: NOOP,
    onLibrary: !templates.some((w) => w.source !== "library") ? NOOP : undefined,
  })

  // Upcoming workouts.
  const groups = upcomingGroups(items, live ? cardioDates(live.days, today, UPCOMING_DAYS) : [], today)
  const homework = templates.filter((w) => w.planPart === "homework")
  const upcomingPage = useComingUpPage({
    groups,
    statusOf: (card) => cardStatus(card, card.item ? card.item.workout ?? null : JUMP_ROPE, entries, history),
    pick: homeworkToPick(homework, sessions, today),
    invite: false,
    plan: plan ? planLine(plan, today) : null,
    onOpen: NOOP,
    onUndo: async () => {},
    onPick: NOOP,
    onOpenPick: NOOP,
    onPlan: NOOP,
    onInvite: NOOP,
    onHideInvite: NOOP,
  })

  const third = useFeedbackPage({
    items: feedbackItems,
    onWatched: NOOP,
    ...(online ? { title: "Videos" } : {}),
  }).page

  const initial = (athlete.username || "?").trim().charAt(0).toUpperCase() || "?"
  const pages: { page: DayPage; label: string }[] = [
    { page: todayPage, label: "Today" },
    { page: upcomingPage, label: "Upcoming workouts" },
  ]
  if (third) {
    if (online) pages.unshift({ page: third, label: "Videos" })
    else pages.push({ page: third, label: "Coach feedback" })
  }
  return (
    <View style={{ flexDirection: "row", gap: GAP, marginTop: 14 }}>
      {pages.map((p, i) => (
        <Peek key={p.page.key} page={p.page} index={i} count={pages.length} label={p.label} initial={initial} scale={scale} />
      ))}
    </View>
  )
}

// One page in a phone frame, scaled down, laid out as the pager lays it out
// (components/home/day/DayPager.tsx) without the scrolling. Nothing takes touches.
function Peek({ page, index, count, label, initial, scale }: { page: DayPage; index: number; count: number; label: string; initial: string; scale: number }) {
  const t = usePaper()
  const bottom = page.footer ? FOOTER_BOTTOM + (page.footerHeight ?? 64) + 24 : FOOTER_BOTTOM + 24
  const viewport = PHONE.height - INSETS.top - HOME_BAR
  const w = Math.round(PHONE.width * scale)
  const h = Math.round(PHONE.height * scale)
  return (
    <View style={{ width: w }}>
      <View
        pointerEvents="none"
        accessibilityLabel={`${label}, as the athlete sees it`}
        style={{ width: w, height: h, borderRadius: 22, borderWidth: 1.5, borderColor: t.outline, overflow: "hidden", backgroundColor: t.paper }}
      >
        <View style={{ position: "absolute", left: 0, top: 0, width: PHONE.width, height: PHONE.height, transform: [{ scale }], transformOrigin: "top left" }}>
          {page.melt && <View style={{ position: "absolute", left: 0, right: 0, top: 0 }}>{page.melt}</View>}
          <View style={{ marginTop: INSETS.top }}>
            {typeof page.content === "function" ? page.content(Math.max(0, viewport - bottom)) : page.content}
          </View>
          {page.footer && (
            <View style={{ position: "absolute", left: 16, right: 16, bottom: HOME_BAR + FOOTER_BOTTOM }}>{page.footer}</View>
          )}
          <View style={{ position: "absolute", left: 0, right: 0, bottom: HOME_BAR + 18, flexDirection: "row", justifyContent: "center", gap: 10 }}>
            {Array.from({ length: count }, (_, i) => (
              <View key={i} style={{ height: 11, width: i === index ? 38 : 11, borderRadius: 6, backgroundColor: t.ink, opacity: i === index ? 1 : 0.28 }} />
            ))}
          </View>
          <InitialButton initial={initial} style={{ position: "absolute", right: 22, top: INSETS.top + 8 }} />
        </View>
      </View>
      <Mono size={9} style={{ marginTop: 8, textAlign: "center" }}>{label}</Mono>
    </View>
  )
}
