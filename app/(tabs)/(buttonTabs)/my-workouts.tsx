import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { AthleteCustomizeWorkout } from "@/components/AthleteCustomizeWorkout"
import { ConsumeAuth } from "@/components/auth-context"
import { MonoLink, MonoText } from "@/components/home/day/parts"
import { TimeColumn } from "@/components/home/day/TimeColumn"
import { parseBlocks, startWorkout } from "@/components/LatestWorkoutCard"
import { StartBar, usePaper } from "@/components/paper"
import { MoreButton, PaperRow, SectionLabel } from "@/components/paper/PaperRows"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import { deleteProtocol, getSessions, listAthleteTemplates, type ProtocolRow, type SessionRow } from "@/services/BoulderGraphService"
import { font } from "@/theme/paper/tokens"
import { blocksLine, columnParts, plannedLine } from "@/utils/dayHome"
import { localDateStr } from "@/utils/planRotation"
import { freshReads } from "@/utils/readCache"
import { buildDurationHistory, summarizeBlocks, summarizeColumn } from "@/utils/workoutSummary"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect } from "@react-navigation/native"
import { useRouter } from "expo-router"
import { useCallback, useMemo, useState } from "react"
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

const NO_SESSIONS: SessionRow[] = []
const COLUMN_H = 176

const countLabel = (n: number) => `${n} block${n === 1 ? "" : "s"}`

// Settings › My workouts (restyle canvas, board "My workouts", picked A,
// 2026-12-12): the newest workout from the coach is the big name, with when
// and where under it, its parts as the time column and the Start bar; the
// coach's other workouts and the athlete's library picks are rows on the
// paper. The sessions only give the minutes (the same cached read as Home).
export default function MyWorkoutsScreen() {
  const t = usePaper()
  const styles = useSheet(stylesSheet)
  const insets = useSafeAreaInsets()
  const { User } = ConsumeAuth()
  const router = useRouter()
  const workoutCtx = useWorkoutContext()
  const [templates, setTemplates] = useState<ProtocolRow[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>(NO_SESSIONS)
  const [sortAsc, setSortAsc] = useState(false)
  const [customizing, setCustomizing] = useState<ProtocolRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const [rows, done] = await Promise.all([
        listAthleteTemplates(User!.$id, { migrate: false }),
        getSessions().catch(() => NO_SESSIONS),
      ])
      setTemplates(rows)
      setSessions(done)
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

  const history = useMemo(() => buildDurationHistory(sessions), [sessions])
  const today = localDateStr(new Date())

  // The coach's newest workout leads; the rest follow the athlete's sort.
  const byNewest = [...templates].sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
  const featured = byNewest.find((w) => w.source !== "library") ?? null
  const sorted = sortAsc ? [...byNewest].reverse() : byNewest
  const coachWorkouts = sorted.filter((w) => w.source !== "library" && w.$id !== featured?.$id)
  const libraryWorkouts = sorted.filter((w) => w.source === "library")

  const lead = useMemo(() => {
    if (!featured) return null
    const blocks = parseBlocks(featured)
    return {
      parts: columnParts(summarizeColumn(blocks, history)),
      sub: blocksLine({ blocks: blocks.length, minutes: summarizeBlocks(blocks, history).minutes }),
    }
  }, [featured, history])

  function confirmDelete(p: ProtocolRow) {
    Alert.alert("Delete workout", `Delete "${p.name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try {
            await deleteProtocol(p.$id)
            setTemplates((prev) => prev.filter((x) => x.$id !== p.$id))
          } catch (e: any) { Alert.alert("Error", e?.message ?? "Could not delete the workout.") }
        },
      },
    ])
  }

  function openMenu(p: ProtocolRow) {
    Alert.alert(p.name, undefined, [
      { text: "Edit", onPress: () => setCustomizing(p) },
      { text: "Delete", style: "destructive", onPress: () => confirmDelete(p) },
      { text: "Cancel", style: "cancel" },
    ])
  }

  const sortToggle = (
    <Pressable
      onPress={() => setSortAsc((prev) => !prev)}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={sortAsc ? "Oldest first. Tap for newest first" : "Newest first. Tap for oldest first"}
      style={({ pressed }) => [styles.sort, { opacity: pressed ? 0.6 : 1 }]}
    >
      <MonoText size={10.5} color={t.ink}>{sortAsc ? "Oldest first" : "Newest first"}</MonoText>
      <Ionicons name="swap-vertical" size={14} color={t.ink} />
    </Pressable>
  )

  return (
    <ScreenGradient>
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <SubScreenHeader
          title="My workouts"
          name="My workouts"
          hero={featured?.name ?? "My workouts"}
          l2={featured ? plannedLine(featured, today) ?? "From your coach" : loading ? "" : "Nothing from your coach yet"}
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
            {featured && lead && (
              <>
                <TimeColumn parts={lead.parts} height={COLUMN_H} />
                <StartBar
                  label="Start workout"
                  sub={lead.sub}
                  onPress={() => startWorkout(workoutCtx, featured)}
                  style={styles.start}
                />
              </>
            )}

            {/* ── The coach's other workouts ─────────────────────────────── */}
            {coachWorkouts.length > 0 && (
              <View style={featured ? styles.groupAfterStart : undefined}>
                <SectionLabel right={coachWorkouts.length > 1 ? sortToggle : undefined}>From your coach</SectionLabel>
                {coachWorkouts.map((w, i) => (
                  <PaperRow
                    key={w.$id}
                    first={i === 0}
                    name={w.name}
                    monoLine={`${countLabel(parseBlocks(w).length)} · Tap to start`}
                    onPress={() => startWorkout(workoutCtx, w)}
                  />
                ))}
              </View>
            )}

            {/* ── The athlete's picks from the library ───────────────────── */}
            <View style={featured || coachWorkouts.length ? styles.group : undefined}>
              <SectionLabel right={<MonoLink label="Browse library" onPress={() => router.push("/(tabs)/(buttonTabs)/workout-library" as any)} />}>
                From the library
              </SectionLabel>
              {libraryWorkouts.length > 0 ? (
                libraryWorkouts.map((w, i) => (
                  <PaperRow
                    key={w.$id}
                    first={i === 0}
                    name={w.name}
                    monoLine={`${countLabel(parseBlocks(w).length)} · Tap to start`}
                    onPress={() => startWorkout(workoutCtx, w)}
                    chevron={false}
                    right={<MoreButton onPress={() => openMenu(w)} label={`${w.name}: edit or delete`} />}
                  />
                ))
              ) : (
                <Text style={[styles.empty, { color: t.muted }]}>Nothing picked from the library yet</Text>
              )}
            </View>
          </ScrollView>
        )}
      </SafeAreaView>

      {customizing && User && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setCustomizing(null)}>
          <AthleteCustomizeWorkout
            athleteId={User.$id}
            protocol={customizing}
            onClose={() => setCustomizing(null)}
            onSaved={load}
          />
        </Modal>
      )}
    </ScreenGradient>
  )
}

const stylesSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  scroll: { paddingHorizontal: 24, paddingTop: 28 },
  start: { marginTop: 24, marginHorizontal: -8 },
  groupAfterStart: { marginTop: 44 },
  group: { marginTop: 34 },
  sort: { flexDirection: "row", alignItems: "center", gap: 6 },
  empty: { fontFamily: font.body, fontSize: 13, marginTop: 10 },
}))
