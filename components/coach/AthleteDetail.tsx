import { paperSheet, useC, usePaperScope, useSheet } from "@/theme/paper/legacy"
import { ScreenTop } from "@/components/paper/ScreenTop"
import { PillTabs } from "@/components/paper/PillTabs"
import { HoldDot } from "@/components/paper/PaperRows"
import { MonoText, OutlineButton } from "@/components/home/day/parts"
import { BoulderLevelOptions } from "@/utils/boulderColours"
import { AthleteWorkoutBuilder } from "@/components/AthleteWorkoutBuilder"
import { AthleteVideos } from "@/components/AthleteVideos"
import { AthleteHomePreview } from "@/components/home/AthleteHomePreview"
import { HomeTypeCard } from "@/components/coach/HomeTypeCard"
import { OwnGymCard } from "@/components/coach/OwnGymCard"
import { parseHomeType, type HomeType } from "@/utils/homeType"
import { PlanTimelineCard } from "@/components/PlanTimelineCard"
import { SessionDetailModal } from "@/components/SessionDetailModal"
import { AthleteCard, useFlashLevel } from "@/components/coach/AthleteCard"
import { HomeworkCard } from "@/components/coach/HomeworkCard"
import { AthleteTasksCard } from "@/components/coach/AthleteTasksCard"
import { PlanCard } from "@/components/coach/PlanCard"
import { RecentActivityCard } from "@/components/coach/RecentActivityCard"
import { ActivePill } from "@/components/coach/ActivePill"
import { RolePill } from "@/components/coach/RolePill"
import { StatsCard } from "@/components/coach/StatsCard"
import { ClimbingStatsCard } from "@/components/coach/ClimbingStatsCard"
import { useAthleteStats } from "@/hooks/useAthleteStats"
import { TemplatesCard } from "@/components/coach/TemplatesCard"
import { CardioCard } from "./CardioCard"
import { cardSheet } from "@/components/coach/styles"
import {
  AppUser,
  getActiveTrainingPlan,
  getSessionsByUserId,
  listAthleteHomework,
  listPlanWorkouts,
  ProtocolRow,
  SessionRow,
  TrainingPlanRow,
} from "@/services/BoulderGraphService"
import { addDays, localDateStr, PLAN_WEEKS, planWeek } from "@/utils/planRotation"
import { pauseOn } from "@/utils/planPauses"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect } from "@react-navigation/native"
import { useRouter } from "expo-router"
import { setStatusBarStyle } from "expo-status-bar"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Animated, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

export type AthleteTab = "overview" | "stats" | "templates" | "videos" | "home"
type Tab = AthleteTab
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "stats", label: "Stats" },
  { key: "templates", label: "Templates" },
  { key: "videos", label: "Videos" },
  { key: "home", label: "Their home" },
]

const shortDate = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })
// The tabs' room above them in the page (the canvas: 22 under the pills).
const TABS_TOP = 22
const todayLabel = () => new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })
function daysBetween(from: string, to: string): number {
  let n = 0
  for (let d = from; d < to && n < 400; d = addDays(d, 1)) n++
  return n
}

// One athlete on the coach dashboard (docs/coach-dashboard.md §4.4–4.10).
// `split`: two columns (main + side) on the widest layout, else one.
export function AthleteDetail({
  athlete,
  roster,
  split,
  wide,
  onBack,
  onChanged,
  onRefresh,
  toolbar,
  underStatusBar,
  initialTab = "overview",
  onTab,
}: {
  athlete: AppUser
  roster: AppUser[]
  split: boolean
  wide: boolean
  onBack?: () => void
  // Homework / plan / sessions changed — the roster's summary is stale.
  onChanged: () => void
  // Pull-to-refresh: the parent reloads this page from the server.
  onRefresh?: () => void
  // Paper: the coach's tool buttons, in the header's top row.
  toolbar?: React.ReactNode
  // Paper, phone: the page runs under the status bar (its melt starts at
  // the top edge) and keeps the inset itself.
  underStatusBar?: boolean
  // The section to open on, and which one the coach opens (kept by the
  // parent when the page mounts again for the athlete's new colours).
  initialTab?: AthleteTab
  onTab?: (tab: AthleteTab) => void
}) {
  const C = useC()
  const P = usePaperScope()
  const card = useSheet(cardSheet)
  const styles = useSheet(stylesSheet)
  const router = useRouter()
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [loadingSessions, setLoadingSessions] = useState(true)
  const [homework, setHomework] = useState<ProtocolRow[]>([])
  const [plan, setPlan] = useState<TrainingPlanRow | null>(null)
  const [loadingPlan, setLoadingPlan] = useState(true)
  const [planWorkouts, setPlanWorkouts] = useState<ProtocolRow[]>([])
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [flashLevel, pickFlashLevel] = useFlashLevel(athlete)
  // Header's "New workout": the same builder as Templates' + Add. Bumping
  // the key reloads the Templates card so the new one shows up.
  const [building, setBuilding] = useState(false)
  const [templatesKey, setTemplatesKey] = useState(0)
  // Paper: the page's sections (design chat 2026-11-22). A section mounts
  // the first time it's opened, so Templates and Videos only read Appwrite
  // when the coach looks at them, then stay mounted.
  const [tab, setTab] = useState<Tab>(initialTab)
  const [seen, setSeen] = useState<Set<Tab>>(() => new Set<Tab>(["overview", initialTab]))
  function openTab(t: Tab) {
    setTab(t)
    onTab?.(t)
    setSeen((prev) => (prev.has(t) ? prev : new Set(prev).add(t)))
  }

  useEffect(() => {
    let cancelled = false
    setLoadingSessions(true)
    setSessions([])
    setOpenDay(null)
    getSessionsByUserId(athlete.$id)
      .then((rows) => { if (!cancelled) setSessions(rows) })
      .catch(console.error)
      .finally(() => { if (!cancelled) setLoadingSessions(false) })
    return () => { cancelled = true }
  }, [athlete.$id])

  // Homework is read through its planPart column — fine to fail quietly.
  const reloadHomework = useCallback(() => {
    listAthleteHomework(athlete.$id).then(setHomework).catch(console.error)
  }, [athlete.$id])
  useEffect(() => {
    let cancelled = false
    setHomework([])
    listAthleteHomework(athlete.$id).then((rows) => { if (!cancelled) setHomework(rows) }).catch(console.error)
    return () => { cancelled = true }
  }, [athlete.$id])

  useEffect(() => {
    let cancelled = false
    setLoadingPlan(true)
    setPlan(null)
    getActiveTrainingPlan(athlete.$id)
      .then((p) => { if (!cancelled) setPlan(p) })
      .catch(console.error)
      .finally(() => { if (!cancelled) setLoadingPlan(false) })
    return () => { cancelled = true }
  }, [athlete.$id])

  // Workouts already built from the active plan (incl. split-off S&C ones).
  const planId = plan?.$id
  useEffect(() => {
    let cancelled = false
    setPlanWorkouts([])
    if (!planId) return
    listPlanWorkouts(planId)
      .then((rows) => { if (!cancelled) setPlanWorkouts(rows) })
      .catch(console.error)
    return () => { cancelled = true }
  }, [planId])

  const stats = useAthleteStats({ athlete, plan, sessions, planWorkouts })

  // Paper: the page scrolls under the status bar on a phone, the section
  // tabs stick there once it scrolls past them, and the status bar's text
  // turns ink once the melt has scrolled away.
  const insets = useSafeAreaInsets()
  const top = underStatusBar ? insets.top : 0
  const [paneWidth, setPaneWidth] = useState(0)
  const [tabsY, setTabsY] = useState(0)
  const [scrollY] = useState(() => new Animated.Value(0))
  const [stuck, setStuck] = useState(false)
  const [pastTop, setPastTop] = useState(false)
  const stickAt = tabsY > 0 ? tabsY + TABS_TOP - top - 6 : 1e7
  const stuckOpacity = scrollY.interpolate({ inputRange: [stickAt - 1, stickAt], outputRange: [0, 1], extrapolate: "clamp" })
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
    useNativeDriver: true,
    listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y
      setStuck(y >= stickAt)
      setPastTop(y > 24)
    },
  })
  const inkBar = !!P && P.mode !== "dark" && pastTop
  // In a pane (iPad / Mac wide) the page doesn't reach the status bar: it
  // sits over the paper, so its text follows the paper.
  useFocusEffect(useCallback(() => {
    if (!P) return
    if (!underStatusBar) setStatusBarStyle(P.mode === "dark" ? "light" : "dark", true)
    else setStatusBarStyle(inkBar ? "dark" : "light", true)
  }, [P, inkBar, underStatusBar]))

  const today = localDateStr(new Date())
  const subtitle = loadingPlan ? " " : !plan ? "No training plan"
    : today < plan.windowStart ? `${plan.name} · starts soon`
      : today > plan.windowEnd ? `${plan.name} · ended`
        : pauseOn(plan.pauses, today) ? `${plan.name} · paused`
          : `${plan.name} · week ${Math.min(Math.max(planWeek(plan.windowStart, today, plan.pauses), 1), PLAN_WEEKS)} of ${PLAN_WEEKS}`

  const homeworkCard = (
    <HomeworkCard
      homework={homework}
      sessions={sessions}
      onChanged={() => { reloadHomework(); onChanged() }}
    />
  )
  // Right under homework: both are what the athlete does next.
  const tasksCard = <AthleteTasksCard key={`tasks-${athlete.$id}`} athlete={athlete} />
  const planCard = (
    <PlanCard
      athlete={athlete}
      plan={plan}
      loading={loadingPlan}
      planWorkouts={planWorkouts}
      sessions={sessions}
      homework={homework}
      flashLevel={flashLevel}
      onPlanChanged={(p) => { setPlan(p); onChanged() }}
      onSessions={setSessions}
      onPlanWorkouts={setPlanWorkouts}
      // A created workout also takes Home over: Templates shows it there.
      onHomeworkChanged={() => { reloadHomework(); onChanged(); setTemplatesKey((k) => k + 1) }}
    />
  )
  const timelineCard = plan && (
    <PlanTimelineCard plan={plan} sessions={sessions} homework={homework} squares={!!P} bare={!!P} />
  )
  const activityCard = loadingSessions
    ? <View style={card.card}><ActivityIndicator color={C.green} /></View>
    : <RecentActivityCard sessions={sessions} onOpenDay={setOpenDay} />
  const athleteCard = <AthleteCard athlete={athlete} flashLevel={flashLevel} onPickFlashLevel={pickFlashLevel} onHomeworkChanged={() => { reloadHomework(); onChanged() }} />
  const templatesCard = <TemplatesCard key={templatesKey} athlete={athlete} roster={roster} wide={wide} onHomeworkChanged={() => { reloadHomework(); onChanged() }} />
  const statsCard = <StatsCard key={athlete.$id} columns={wide ? 3 : 2} data={stats} />
  // Their route exploration and project bouldering (moved from the athlete's
  // Home, Federico 2026-12-12): first on the Stats tab.
  const climbingCard = <ClimbingStatsCard key={`climbing-${athlete.$id}`} athlete={athlete} sessions={sessions} loading={loadingSessions} wide={wide} />
  const videos = <AthleteVideos athlete={athlete} />
  const cardioCard = <CardioCard key={`cardio-${athlete.$id}`} athlete={athlete} />

  const modals = (
    <>
        <Modal visible={building} transparent animationType="fade" onRequestClose={() => setBuilding(false)}>
          <AthleteWorkoutBuilder
            athlete={athlete}
            roster={roster}
            focusLabel={null}
            onClose={() => setBuilding(false)}
            onSaved={() => setTemplatesKey((k) => k + 1)}
          />
        </Modal>

        <SessionDetailModal
          date={openDay}
          sessions={sessions}
          onClose={() => setOpenDay(null)}
          onDeleted={(id) => { setSessions((prev) => prev.filter((s) => s.$id !== id)); onChanged() }}
          onUpdated={(updated) => setSessions((prev) => prev.map((s) => (s.$id === updated.$id ? updated : s)))}
          canGiveFeedback
          onOpenPlan={() => { setOpenDay(null); openTab("overview") }}
          onOpenExercise={(name) => {
            setOpenDay(null)
            router.push({ pathname: "/(tabs)/(buttonTabs)/exerciseProgress", params: { name, athleteId: athlete.$id } })
          }}
        />
    </>
  )

  const refreshControl = onRefresh ? <RefreshControl refreshing={false} onRefresh={onRefresh} tintColor={C.green} colors={[C.green]} /> : undefined

  // Paper (canvas "App screens in the Home style", batch 3a, Federico
  // 2026-12-12): the Home-style top (Back, COACH · date, the athlete's name
  // as level 1 with the side melt, the plan's week as level 2), one mono
  // line, the Role / Active pills and New workout, then the sections as pill
  // tabs that scroll sideways and stick under the status bar. The sections
  // sit straight on the paper (cardSheet), Overview in two columns on the
  // widest layout.
  if (P) {
    const name = (athlete.username || athlete.$id).trim()
    const daysLeft = plan && today >= plan.windowStart && today <= plan.windowEnd ? daysBetween(today, plan.windowEnd) : null
    const flash = BoulderLevelOptions.find((g) => g.value === flashLevel)
    const weekLine = loadingPlan ? "" : !plan ? "No training plan"
      : today < plan.windowStart ? `Starts ${shortDate(plan.windowStart)}`
        : today > plan.windowEnd ? "Plan ended"
          : `${pauseOn(plan.pauses, today) ? "Paused · " : ""}Week ${Math.min(Math.max(planWeek(plan.windowStart, today, plan.pauses), 1), PLAN_WEEKS)} of ${PLAN_WEEKS}`
    const meta = [
      plan ? `${shortDate(plan.windowStart)} – ${shortDate(plan.windowEnd)}` : null,
      daysLeft !== null ? `${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : null,
    ].filter(Boolean).join(" · ")
    const gutter = wide ? 32 : 24
    const pane = (t: Tab, node: React.ReactNode) => seen.has(t) && (
      <View key={t} style={tab === t ? styles.paneOn : styles.paneOff}>{node}</View>
    )
    const tabs = <PillTabs tabs={TABS} value={tab} onChange={openTab} />
    return (
      <View style={{ flex: 1 }} onLayout={(e) => setPaneWidth(Math.round(e.nativeEvent.layout.width))}>
        <Animated.ScrollView
          contentContainerStyle={styles.pScroll}
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControl}
          onScroll={onScroll}
          scrollEventThrottle={16}
        >
          {top > 0 && <View style={{ height: top }} />}
          <ScreenTop
            back={onBack ? "back" : "none"}
            onBack={onBack}
            name={`Coach · ${todayLabel()}`}
            hero={name}
            l2={weekLine}
            max={wide ? 120 : 80}
            maxWidth={wide ? 560 : undefined}
            width={paneWidth || undefined}
            right={toolbar}
          />
          <View style={[styles.pMeta, { paddingHorizontal: gutter }]}>
            {(!!meta || !!flash) && (
              <View style={styles.pMetaLine}>
                {!!meta && <MonoText color={P.ink} lines={1} style={{ flexShrink: 1 }}>{`${meta}${flash ? " · " : ""}`}</MonoText>}
                {flash && (
                  <>
                    <MonoText color={P.ink}>Flash</MonoText>
                    <HoldDot color={flash.color} size={9} />
                    <MonoText color={P.ink}>{flash.label}</MonoText>
                  </>
                )}
              </View>
            )}
            <View style={styles.pActions}>
              <RolePill athlete={athlete} onChanged={onChanged} />
              <ActivePill athlete={athlete} onChanged={onChanged} />
              <View style={{ flex: 1 }} />
              <OutlineButton label="New workout" icon="add" compact onPress={() => setBuilding(true)} />
            </View>
          </View>

          <View
            style={[styles.pTabsWrap, { paddingLeft: gutter }]}
            onLayout={(e) => setTabsY(Math.round(e.nativeEvent.layout.y))}
          >
            {tabs}
          </View>

          <View style={[styles.pBody, { paddingHorizontal: gutter }]}>
            {pane("overview", split ? (
              <View style={styles.columns}>
                <View style={styles.mainCol}>
                  {planCard}
                  {timelineCard}
                  {activityCard}
                </View>
                <View style={styles.sideCol}>
                  {homeworkCard}
                  {tasksCard}
                  {athleteCard}
                  {cardioCard}
                </View>
              </View>
            ) : (
              // One column: homework first — it's the reason to open the screen.
              <View style={styles.stack}>
                {homeworkCard}
                {tasksCard}
                {planCard}
                {timelineCard}
                {athleteCard}
                {cardioCard}
                {activityCard}
              </View>
            ))}
            {pane("stats", <View style={styles.stack}>{climbingCard}{statsCard}</View>)}
            {pane("templates", templatesCard)}
            {pane("videos", videos)}
            {pane("home", (
              <TheirHome key={athlete.$id} athlete={athlete} plan={plan} sessions={sessions} onChanged={onChanged} />
            ))}
          </View>
          <View style={{ height: 40 }} />
        </Animated.ScrollView>

        {/* The tabs again, stuck under the status bar once the page scrolls past them. */}
        <Animated.View
          pointerEvents={stuck ? "box-none" : "none"}
          style={[styles.pStuck, { paddingTop: top + 6, paddingLeft: gutter, opacity: stuckOpacity }]}
        >
          <PillTabs tabs={TABS} value={tab} onChange={openTab} />
        </Animated.View>
        {modals}
      </View>
    )
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.header}>
        {onBack && (
          <Pressable onPress={onBack} hitSlop={10} style={styles.back} accessibilityLabel="Back to athletes">
            <Ionicons name="chevron-back" size={24} color={C.textPrimary} />
          </Pressable>
        )}
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(athlete.username || "?")[0].toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>{athlete.username || athlete.$id}</Text>
            <RolePill athlete={athlete} onChanged={onChanged} />
            <ActivePill athlete={athlete} onChanged={onChanged} />
          </View>
          <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>
        </View>
        <Pressable style={[card.primaryBtn, { alignSelf: "center" }]} accessibilityLabel="New workout" onPress={() => setBuilding(true)}>
          <Ionicons name="add" size={wide ? 15 : 18} color={C.bg} />
          <Text style={card.primaryBtnText}>{wide ? "New workout" : "New"}</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      >
        {split ? (
          <View style={styles.columns}>
            <View style={styles.mainCol}>
              {planCard}
              {timelineCard}
              {climbingCard}
              {statsCard}
              {templatesCard}
              {videos}
            </View>
            <View style={styles.sideCol}>
              {homeworkCard}
              {tasksCard}
              {activityCard}
              {cardioCard}
              {athleteCard}
            </View>
          </View>
        ) : (
          // One column: homework first — it's the reason to open the screen.
          <>
            {homeworkCard}
            {tasksCard}
            {planCard}
            {timelineCard}
            {climbingCard}
            {statsCard}
            {activityCard}
            {cardioCard}
            {athleteCard}
            {templatesCard}
            {videos}
          </>
        )}
        <View style={{ height: 32 }} />
      </ScrollView>


      {modals}
    </View>
  )
}

const stylesSheet = paperSheet((C, P) => StyleSheet.create({
  // Paper page.
  pScroll: { paddingBottom: 24 },
  pMeta: { paddingTop: 12 },
  pMetaLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  pActions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 16 },
  pTabsWrap: { paddingTop: TABS_TOP },
  pStuck: {
    position: "absolute", left: 0, right: 0, top: 0, paddingBottom: 10,
    backgroundColor: P?.mode === "dark" ? "rgba(14,12,18,0.96)" : "rgba(242,241,240,0.96)",
    borderBottomWidth: 1, borderBottomColor: P?.hairline ?? C.border,
  },
  pBody: { paddingTop: 32 },
  paneOn: {},
  paneOff: { display: "none" },
  stack: { gap: P ? 44 : 14 },
  header: {
    flexDirection: "row", alignItems: "center", gap: 12,
    paddingHorizontal: 16, paddingVertical: 12,
  },
  back: { marginRight: -4 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.green, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 18, fontWeight: "800", color: C.bg },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flexShrink: 1, fontSize: 22, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.3 },
  subtitle: { fontSize: 13, color: C.textSecondary },
  scroll: { paddingHorizontal: 16, paddingTop: 4, gap: 14 },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: P ? 40 : 14 },
  mainCol: { flex: 1, gap: P ? 44 : 14, minWidth: 0 },
  sideCol: { width: 360, gap: P ? 40 : 14 },
}))

// "Their home" tab: the Home type switch, and the preview drawn with the type picked.
function TheirHome({ athlete, plan, sessions, onChanged }: {
  athlete: AppUser
  plan: TrainingPlanRow | null
  sessions: SessionRow[]
  onChanged: () => void
}) {
  const [type, setType] = useState<HomeType>(() => parseHomeType(athlete.homeType))
  return (
    <View>
      <HomeTypeCard athlete={athlete} onChanged={(next) => { setType(next); onChanged() }} />
      <OwnGymCard athlete={athlete} onChanged={onChanged} />
      <AthleteHomePreview athlete={athlete} plan={plan} sessions={sessions} homeType={type} />
    </View>
  )
}
