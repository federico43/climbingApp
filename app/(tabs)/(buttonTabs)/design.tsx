import { paperSheet, useC, usePaperScope, useSheet } from "@/theme/paper/legacy"
import { useAuth } from "@/components/auth-context"
import { InitialButton, MonoText, OutlineButton } from "@/components/home/day/parts"
import { RoundButton, ScreenTop } from "@/components/paper/ScreenTop"
import { font } from "@/theme/paper/tokens"
import { ScalePressable } from "@/components/ScalePressable"
import { ScreenEntry } from "@/components/ScreenEntry"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SettingsButton } from "@/components/SettingsButton"
import { AthleteDetail, type AthleteTab } from "@/components/coach/AthleteDetail"
import { RosterList } from "@/components/coach/RosterList"
import { useAthleteScale } from "@/hooks/useAthleteScale"
import { useCoachRoster } from "@/hooks/useCoachRoster"
import { filterRoster, INACTIVE_STEPS, type RosterFilter } from "@/utils/coachRoster"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { freshReads } from "@/utils/readCache"

// Coach dashboard (docs/coach-dashboard.md): roster + athlete detail.
// ≥1200: roster · detail main · detail side; 900–1199: roster · detail;
// <900: roster screen → detail screen.

const LAST_ATHLETE_KEY = "coach.lastAthleteId"
const todayLabel = () => new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })
const WIDE = 900
const SPLIT = 1200

// Top-bar coach tools.
type Tool = { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; route: string }
const TOOLS: Tool[] = [
  { key: "exercises", label: "Exercises", icon: "barbell-outline", route: "/(tabs)/(buttonTabs)/exercises" },
  { key: "spraywall", label: "Spray Wall", icon: "grid-outline", route: "/(tabs)/(buttonTabs)/sprayWall" },
]

export default function DesignScreen() {
  const C = useC()
  const P = usePaperScope()
  const styles = useSheet(stylesSheet)
  const router = useRouter()
  const { User, userName } = useAuth()
  const initial = (userName || User?.email || "?").trim().charAt(0).toUpperCase() || "?"
  const { width } = useWindowDimensions()
  const isWide = width >= WIDE
  const split = width >= SPLIT
  const roster = useCoachRoster()
  const { refresh } = roster
  const [refreshing, setRefreshing] = useState(false)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<RosterFilter | null>(null)
  const [inactiveDays, setInactiveDays] = useState<number>(INACTIVE_STEPS[0])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Phone only: the detail screen is showing.
  const [detailOpen, setDetailOpen] = useState(false)

  useFocusEffect(useCallback(() => { refresh() }, [refresh]))

  // Remember the last athlete (per device). Wide layouts re-open it; on a
  // phone it's just highlighted in the list.
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || roster.athletes.length === 0) return
    restored.current = true
    AsyncStorage.getItem(LAST_ATHLETE_KEY)
      .then((id) => { if (id && roster.athletes.some((a) => a.$id === id)) setSelectedId((cur) => cur ?? id) })
      .catch(() => {})
  }, [roster.athletes])

  function select(id: string) {
    setSelectedId(id)
    setDetailOpen(true)
    setOpenTab(null)
    AsyncStorage.setItem(LAST_ATHLETE_KEY, id).catch(() => {})
  }

  // "Open their plan" from a workout's review: straight to that athlete.
  // `at` makes each tap count, also for the same athlete.
  const asked = useLocalSearchParams<{ athleteId?: string; at?: string }>()
  useEffect(() => {
    if (!asked.athleteId) return
    restored.current = true
    select(asked.athleteId)
  }, [asked.athleteId, asked.at])

  // Android back closes the phone's detail screen first.
  const phoneDetail = !isWide && detailOpen && !!selectedId
  useEffect(() => {
    if (!phoneDetail) return
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setDetailOpen(false); setOpenTab(null); return true })
    return () => sub.remove()
  }, [phoneDetail])

  // Same chip again: Inactive steps 7 → 14 → 30 → off; the others toggle off.
  function toggleFilter(f: RosterFilter) {
    if (f !== filter) {
      setFilter(f)
      if (f === "inactive") setInactiveDays(INACTIVE_STEPS[0])
      return
    }
    const next = f === "inactive" ? INACTIVE_STEPS.find((d) => d > inactiveDays) : undefined
    if (next) setInactiveDays(next)
    else { setFilter(null); setInactiveDays(INACTIVE_STEPS[0]) }
  }

  const counts = useMemo(() => ({
    homework: filterRoster(roster.summaries, "", "homework", inactiveDays).length,
    no_plan: filterRoster(roster.summaries, "", "no_plan", inactiveDays).length,
    inactive: filterRoster(roster.summaries, "", "inactive", inactiveDays).length,
    deactivated: filterRoster(roster.summaries, "", "deactivated", inactiveDays).length,
  }), [roster.summaries, inactiveDays])
  const list = useMemo(
    () => filterRoster(roster.summaries, query, filter, inactiveDays),
    [roster.summaries, query, filter, inactiveDays],
  )
  const selected = roster.athletes.find((a) => a.$id === selectedId) ?? null
  // Their page shows their gym's colours, not the coach's (docs/own-gym.md).
  // It mounts again when those change, so nothing keeps the old names.
  const scaleKey = useAthleteScale(isWide || phoneDetail ? selected : null)
  // The section they were on, kept through that.
  const [openTab, setOpenTab] = useState<{ id: string; tab: AthleteTab } | null>(null)

  // Pull-to-refresh on an athlete: their page loads again from the server.
  const [detailReloads, setDetailReloads] = useState(0)

  async function pullRefresh() {
    setRefreshing(true)
    freshReads()
    try { await refresh() } finally { setRefreshing(false) }
  }

  const rosterList = (
    <RosterList
      list={list}
      counts={counts}
      query={query}
      onQuery={setQuery}
      filter={filter}
      onFilter={toggleFilter}
      inactiveDays={inactiveDays}
      selectedId={selectedId}
      onSelect={select}
      showChevron={!isWide}
      refreshing={refreshing}
      onRefresh={pullRefresh}
    />
  )
  // The coach's tools: the top bar on a phone, the athlete header's top row
  // on wide layouts. Paper (canvas batch 3a): round outlined buttons on a
  // phone, labelled pills on wide, and the coach's initial (Settings).
  const toolButtons = P ? (
    <View style={styles.tools}>
      {TOOLS.map((t) => isWide ? (
        <OutlineButton key={t.key} label={t.label} icon={t.icon} compact onPress={() => router.push(t.route as any)} />
      ) : (
        <RoundButton key={t.key} icon={t.icon} label={t.label} onPress={() => router.push(t.route as any)} />
      ))}
      {isWide && (refreshing
        ? <View style={styles.toolBtn}><ActivityIndicator size="small" color={P.ink} /></View>
        : <RoundButton icon="refresh" label="Refresh" onPress={pullRefresh} />)}
      <InitialButton initial={initial} style={{ width: 40, height: 40, borderRadius: 20 }} />
    </View>
  ) : (
    <View style={styles.tools}>
      {TOOLS.map((t) => (
        <ScalePressable
          key={t.key}
          style={styles.toolBtn}
          onPress={() => router.push(t.route as any)}
          accessibilityRole="button"
          accessibilityLabel={t.label}
        >
          <Ionicons name={t.icon} size={18} color={C.green} />
          {isWide && <Text style={styles.toolLabel}>{t.label}</Text>}
        </ScalePressable>
      ))}
      {isWide && (
        <Pressable style={styles.toolBtn} onPress={pullRefresh} accessibilityLabel="Refresh">
          {refreshing ? <ActivityIndicator size="small" color={C.green} /> : <Ionicons name="refresh" size={18} color={C.green} />}
        </Pressable>
      )}
      <SettingsButton />
    </View>
  )
  // Wide Paper: no screen header — the roster has its own, the athlete's
  // poster is the page headline.
  const paperWide = !!P && isWide

  const detail = selected && (scaleKey === null ? (
    <View style={styles.center}><ActivityIndicator color={C.green} /></View>
  ) : (
    <AthleteDetail
      key={`${selected.$id}:${detailReloads}:${scaleKey}`}
      initialTab={openTab?.id === selected.$id ? openTab.tab : undefined}
      onTab={(tab) => setOpenTab({ id: selected.$id, tab })}
      athlete={selected}
      roster={roster.athletes}
      split={split}
      wide={isWide}
      onBack={isWide ? undefined : () => { setDetailOpen(false); setOpenTab(null) }}
      onChanged={refresh}
      onRefresh={() => { freshReads(); setOpenTab(null); setDetailReloads((n) => n + 1); refresh() }}
      toolbar={paperWide ? toolButtons : undefined}
      underStatusBar={!!P && !isWide}
    />
  ))

  const activeCount = roster.summaries.filter((a) => a.active).length
  return (
    <ScreenGradient>
      {/* Paper phone: the athlete's page runs under the status bar itself. */}
      <SafeAreaView style={styles.safe} edges={P && phoneDetail ? [] : ["top"]}>
        <ScreenEntry>
          {!phoneDetail && !paperWide && (P ? (
            // The Home-style top (canvas batch 3a): COACH · date, ATHLETES
            // with the side melt, how many are active; the tools on the right.
            <ScreenTop
              back="none"
              name={`Coach · ${todayLabel()}`}
              hero="Athletes"
              l2={roster.loading ? "" : `${activeCount} active`}
              right={toolButtons}
            />
          ) : (
            <View style={styles.topWrap}>
              <View style={styles.topBar}>
                <Text style={styles.title}>Coach</Text>
                {toolButtons}
              </View>
            </View>
          ))}

          {roster.loading ? (
            <ActivityIndicator style={{ marginTop: 60 }} color={C.green} />
          ) : roster.error ? (
            <Pressable style={styles.center} onPress={pullRefresh}>
              <Ionicons name="cloud-offline-outline" size={32} color={C.textMuted} />
              <Text style={styles.centerText}>Couldn&apos;t load your athletes. Tap to retry.</Text>
            </Pressable>
          ) : isWide ? (
            <View style={styles.wide}>
              <View style={[styles.rosterPane, { width: split ? 300 : 280 }]}>
                {paperWide && (
                  <View style={styles.rosterHead}>
                    <Text style={styles.rosterTitle}>Athletes</Text>
                    <MonoText>{`${activeCount} active`}</MonoText>
                  </View>
                )}
                {rosterList}
              </View>
              <View style={styles.detailPane}>
                {detail ?? (
                  <View style={styles.center}>
                    {paperWide && <View style={styles.emptyTools}>{toolButtons}</View>}
                    <Ionicons name="people-outline" size={32} color={C.textMuted} />
                    <Text style={styles.centerText}>Pick an athlete to see their homework, plan and activity.</Text>
                  </View>
                )}
              </View>
            </View>
          ) : phoneDetail ? (
            detail
          ) : (
            rosterList
          )}
        </ScreenEntry>
      </SafeAreaView>
    </ScreenGradient>
  )
}

const stylesSheet = paperSheet((C, P) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  topWrap: {
    paddingBottom: P ? 16 : 0,
    borderBottomWidth: P ? 0 : 1, borderBottomColor: C.border,
  },
  topBar: {
    flexDirection: "row", alignItems: "center", gap: 12,
    paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10,
  },
  title: { flex: 1, fontSize: 26, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.5 },
  tools: { flexDirection: "row", alignItems: "center", gap: 8 },
  toolBtn: {
    flexDirection: "row", alignItems: "center", gap: 6, minWidth: 38, height: 38, justifyContent: "center",
    backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 10,
    // Paper: the 40px outlined icon button.
    ...(P && { minWidth: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: P.ink, backgroundColor: "transparent" }),
  },
  toolLabel: { fontSize: 13, fontWeight: "700", color: C.textPrimary },
  wide: { flex: 1, flexDirection: "row" },
  rosterPane: { borderRightWidth: 1, borderRightColor: P?.hairline ?? C.border, paddingTop: 10 },
  rosterHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 },
  rosterTitle: P
    ? { fontFamily: font.black, fontSize: 30, textTransform: "uppercase", color: P.heroInk }
    : { fontSize: 30, fontWeight: "800", color: C.textPrimary },
  emptyTools: { position: "absolute", top: 8, right: 16 },
  detailPane: { flex: 1, minWidth: 0 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 32 },
  centerText: { fontSize: 14, color: C.textMuted, textAlign: "center" },
}))
