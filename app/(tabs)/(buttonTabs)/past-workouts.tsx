import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { ConsumeAuth } from "@/components/auth-context"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SessionDetailModal } from "@/components/SessionDetailModal"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import { getSessions, listAthleteTemplates, SessionRow } from "@/services/BoulderGraphService"
import { useSessionSyncState } from "@/services/sessionSyncQueue"
import {
  countSessionsInMonth,
  countUniqueDaysInRange,
  getMondayOfWeek,
  sessionDateStr,
  toDateStr,
} from "@/utils/sessionDates"
import { MonoText } from "@/components/home/day/parts"
import { usePaper } from "@/components/paper"
import { MonthGrid } from "@/components/paper/MonthGrid"
import { Facts } from "@/components/paper/PaperRows"
import { MONTH_NAMES, shiftMonth } from "@/utils/monthGrid"
import { useFocusEffect } from "@react-navigation/native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text } from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"
import { freshReads } from "@/utils/readCache"

// Settings › Past workouts — training-consistency calendar (tap a trained
// day for its sessions) and weekly / monthly counts. Moved here from Home.
// Home style (restyle canvas, board "Past workouts"): the month's sessions
// are the big name, the calendar sits on the paper (trained days in ink),
// the weeks as two facts.
export default function PastWorkoutsScreen() {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const styles = useSheet(stylesSheet)
  const { User } = ConsumeAuth()
  const workoutCtx = useWorkoutContext()
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  // Finished without a connection — not on the server (or this calendar) yet.
  const { pending } = useSessionSyncState()

  const load = useCallback(async () => {
    try {
      const [rows, workouts] = await Promise.all([
        getSessions(),
        User ? listAthleteTemplates(User.$id, { migrate: false }).catch(() => []) : [],
      ])
      setSessions(rows)
      setNames(new Map(workouts.map((w) => [w.$id, w.name])))
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }, [User])

  useFocusEffect(
    useCallback(() => {
      if (!User) return
      load()
    }, [User, load])
  )

  // Reload after a workout ends (refreshKey bumps from the provider)
  useEffect(() => {
    if (User && workoutCtx.refreshKey > 0) load()
  }, [User, load, workoutCtx.refreshKey])


  const trained = new Set(sessions.map(sessionDateStr))

  const today = new Date()
  const todayKey = toDateStr(today)
  const [shown, setShown] = useState({ year: today.getFullYear(), month: today.getMonth() })
  const thisMonth = shown.year === today.getFullYear() && shown.month === today.getMonth()
  const sessionsShown = countSessionsInMonth(sessions, shown.year, shown.month)
  const weekStart = getMondayOfWeek(today, 0)
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 6)
  const lastWeekStart = getMondayOfWeek(today, -1)
  const lastWeekEnd = new Date(lastWeekStart); lastWeekEnd.setDate(lastWeekEnd.getDate() + 6)
  const daysThisWeek = countUniqueDaysInRange(sessions, weekStart, weekEnd)
  const daysLastWeek = countUniqueDaysInRange(sessions, lastWeekStart, lastWeekEnd)

  // The workouts' names for a tapped day (the same cached read as Home).
  const nameOf = (session: SessionRow) => (session.protocolId ? names.get(session.protocolId) ?? null : null)

  return (
    <ScreenGradient>
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <SubScreenHeader
          title="Past workouts"
          name="Past workouts"
          hero={loading ? "Past workouts" : `${sessionsShown} session${sessionsShown === 1 ? "" : "s"}`}
          l2={thisMonth ? `This month · ${MONTH_NAMES[shown.month]}` : `${MONTH_NAMES[shown.month]} ${shown.year}`}
        />

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={t.ink} />
        ) : (
          <ScrollView
            contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={async () => {
                  setRefreshing(true)
                  freshReads()
                  try { await load() }
                  finally { setRefreshing(false) }
                }}
                tintColor={t.ink}
                colors={[t.mint]}
              />
            }
          >
            <MonthGrid
              year={shown.year}
              month={shown.month}
              marked={trained}
              today={todayKey}
              onDay={setSelectedDate}
              onPrev={() => setShown((m) => shiftMonth(m.year, m.month, -1))}
              onNext={() => setShown((m) => shiftMonth(m.year, m.month, 1))}
              canNext={!thisMonth}
            />
            <MonoText size={9.5} style={styles.hint}>Tap a marked day to see its sessions</MonoText>
            {pending > 0 && (
              <Text style={[styles.pending, { color: t.muted }]}>
                {pending} workout{pending !== 1 ? "s" : ""} saved on this phone. {pending !== 1 ? "They show" : "It shows"} up here once you&apos;re online.
              </Text>
            )}
            <Facts
              style={styles.facts}
              items={[
                { value: String(daysThisWeek), label: "Days trained this week" },
                { value: String(daysLastWeek), label: "Days trained last week" },
              ]}
            />
          </ScrollView>
        )}
      </SafeAreaView>

      <SessionDetailModal
        date={selectedDate}
        sessions={sessions}
        workoutName={nameOf}
        onClose={() => setSelectedDate(null)}
        onDeleted={(id) => setSessions((prev) => prev.filter((s) => s.$id !== id))}
        onUpdated={(updated) => setSessions((prev) => prev.map((s) => (s.$id === updated.$id ? updated : s)))}
      />
    </ScreenGradient>
  )
}

const stylesSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  scroll: { paddingHorizontal: 24, paddingTop: 30 },
  hint: { marginTop: 12 },
  pending: { fontFamily: font.body, fontSize: 13, lineHeight: 18, marginTop: 10 },
  facts: { marginTop: 24 },
}))
