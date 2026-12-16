import { onInk, paperSheet, useC, useSheet, type Palette } from "@/theme/paper/legacy"
import { useAuth } from "@/components/auth-context"
import { ScreenGradient } from "@/components/ScreenGradient"
import { ScreenTop } from "@/components/paper/ScreenTop"
import { font, type PaperTheme } from "@/theme/paper/tokens"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { loadPushLog, PushLogEntry, PushStatus } from "@/services/pushLog"
import { groupByDay, humanize, timeLabel } from "@/utils/pushLog"
import { useFocusEffect } from "@react-navigation/native"
import { useCallback, useMemo, useState } from "react"
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

// Settings › Notifications sent (coach only): every push the server sent, to
// whom, when, and whether it went out — to spot notification bugs.
const STATUS = (C: Palette): Record<PushStatus, { label: string; color: string }> => ({
  sent: { label: "Sent", color: C.green },
  failed: { label: "Failed", color: C.red },
  no_token: { label: "No device", color: C.textMuted },
})

export default function PushLogScreen() {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const { role } = useAuth()
  const [entries, setEntries] = useState<PushLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const [problemsOnly, setProblemsOnly] = useState(false)
  const [person, setPerson] = useState<{ id: string; name: string } | null>(null)

  const load = useCallback(async () => {
    try {
      setEntries(await loadPushLog({ userId: person?.id, problemsOnly }))
      setErrorText(null)
    } catch (e: any) {
      setErrorText(e?.message ?? "Couldn't load the log.")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [person, problemsOnly])

  useFocusEffect(
    useCallback(() => {
      if (role !== "coach") return
      setLoading(true)
      load()
    }, [role, load]),
  )

  const groups = useMemo(() => groupByDay(entries), [entries])
  const problems = problemsOnly ? entries.length : entries.filter((e) => e.status !== "sent").length

  return (
    <ScreenGradient>
      <SafeAreaView style={styles.safe} edges={["top"]}>
        {/* Paper (restyle 4b): level 1 = how many didn't go out. */}
        <ScreenTop
          name="Settings · Notifications sent"
          // A log that didn't load says nothing about what was sent.
          hero={loading || errorText ? "Notifications" : problems ? `${problems} problem${problems === 1 ? "" : "s"}` : "All sent"}
          l2={person ? `Only ${person.name}` : "Every push, newest first"}
          heroLines={1}
        />

        <View style={styles.filters}>
          <View style={styles.toggle} accessibilityRole="tablist">
            {([false, true] as const).map((on) => {
              const picked = problemsOnly === on
              return (
                <Pressable
                  key={String(on)}
                  onPress={() => setProblemsOnly(on)}
                  style={[styles.toggleItem, picked && styles.toggleOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: picked }}
                >
                  <Text style={[styles.toggleText, picked && styles.toggleTextOn]}>{on ? `Problems${loading || errorText ? "" : ` · ${problems}`}` : "All"}</Text>
                </Pressable>
              )
            })}
          </View>
          {person ? (
            <Chip label={`${person.name} ✕`} active onPress={() => setPerson(null)} />
          ) : (
            <Text style={styles.hint}>Tap a name to see only theirs.</Text>
          )}
        </View>

        {role !== "coach" ? (
          <Text style={styles.empty}>Only coaches can see this.</Text>
        ) : loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={C.textPrimary} />
        ) : (
          <ScrollView
            contentContainerStyle={styles.scroll}
            refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.textPrimary} onRefresh={() => { setRefreshing(true); load() }} />}
          >
            {errorText ? <Text style={[styles.empty, { color: C.red }]}>{errorText}</Text> : null}
            {!errorText && groups.length === 0 ? (
              <Text style={styles.empty}>
                {problemsOnly ? "No failed notifications." : "Nothing logged yet. Pushes show up here once they're sent."}
              </Text>
            ) : null}
            {groups.map((g) => (
              <View key={g.label} style={styles.section}>
                <Text style={styles.sectionLabel}>{g.label}</Text>
                <View style={styles.card}>
                  {g.entries.map((e, i) => (
                    <Row
                      key={e.id}
                      entry={e}
                      last={i === g.entries.length - 1}
                      onPerson={() => setPerson({ id: e.userId, name: e.userName || "athlete" })}
                    />
                  ))}
                </View>
              </View>
            ))}
            {entries.length >= 300 ? <Text style={styles.empty}>Showing the latest 300.</Text> : null}
          </ScrollView>
        )}
      </SafeAreaView>
    </ScreenGradient>
  )
}

function Row({ entry: e, last, onPerson }: { entry: PushLogEntry; last: boolean; onPerson: () => void }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const st = STATUS(C)[e.status] ?? STATUS(C).failed
  const t = usePaper()
  const badge = badgeFor(e.status, t)
  const meta = [humanize(e.type), humanize(e.source)].filter(Boolean).join(" · ")
  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <View style={styles.rowTop}>
        <Text style={styles.time}>{timeLabel(e.at)}</Text>
        <Pressable onPress={onPerson} hitSlop={6} style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>{e.userName || "athlete"}</Text>
        </Pressable>
        <View style={[styles.badge, badge.box]}>
          <Text style={[styles.badgeText, { color: badge.text }]}>{st.label}</Text>
        </View>
      </View>
      {e.title ? <Text style={styles.title}>{e.title}</Text> : null}
      {e.body ? <Text style={styles.body} numberOfLines={3}>{e.body}</Text> : null}
      {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      {e.error ? <Text style={styles.error}>{e.error}</Text> : null}
    </View>
  )
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const styles = useSheet(stylesSheet)
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  )
}

// Sent = mint outline, Failed = the neutral alert chip (no red), No device
// = grey outline (restyle 4b). From the theme, so they read in dark mode too.
function badgeFor(status: PushStatus, t: PaperTheme): { box: object; text: string } {
  if (status === "sent") return { box: { borderWidth: 1.5, borderColor: t.mintDeep }, text: t.mintText }
  if (status === "no_token") return { box: { borderWidth: 1.5, borderColor: t.outline }, text: t.muted }
  // The alert chip is a fixed light fill: ink on it in both modes.
  return { box: { borderWidth: 1.5, borderColor: "#1D1430", backgroundColor: "#CFC7DA" }, text: "#1D1430" }
}

const stylesSheet = paperSheet((C, PT) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  filters: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 6, gap: 8, alignItems: "flex-start" },
  toggle: { alignSelf: "stretch", flexDirection: "row", gap: 4, padding: 4, borderRadius: 26, borderWidth: 1.5, borderColor: "rgba(29,20,48,0.14)" },
  toggleItem: { flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  toggleOn: { backgroundColor: C.textPrimary },
  toggleText: { fontFamily: font.bold, fontSize: 13, color: C.textPrimary },
  toggleTextOn: { color: PT ? onInk(PT) : C.bg },
  hint: { fontFamily: font.body, fontSize: 13, lineHeight: 18, color: C.textSecondary },
  chip: {
    height: 34, justifyContent: "center", paddingHorizontal: 12, borderRadius: 17,
    borderWidth: 1.5, borderColor: "rgba(29,20,48,0.25)",
  },
  chipActive: { backgroundColor: C.textPrimary, borderColor: C.textPrimary },
  chipText: { fontFamily: font.bold, fontSize: 13, color: C.textPrimary },
  chipTextActive: { color: PT ? onInk(PT) : C.bg },
  scroll: { paddingHorizontal: 24, paddingBottom: 40, gap: 22 },
  empty: { fontFamily: font.body, color: C.textSecondary, fontSize: 14, textAlign: "center", marginTop: 32, paddingHorizontal: 24 },
  section: { gap: 2, marginTop: 4 },
  sectionLabel: {
    fontFamily: font.mono, fontSize: 10.5, color: C.textSecondary,
    textTransform: "uppercase", letterSpacing: 1.4,
  },
  card: {},
  row: { paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: C.border, gap: 3 },
  rowLast: { borderBottomWidth: 0 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  time: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1, color: C.textSecondary, fontVariant: ["tabular-nums"] },
  name: { fontFamily: font.bold, fontSize: 14, color: C.textPrimary, textDecorationLine: "underline", textDecorationColor: "rgba(29,20,48,0.25)" },
  badge: { height: 22, borderRadius: 11, paddingHorizontal: 9, justifyContent: "center" },
  badgeText: { fontFamily: font.mono, fontSize: 9, letterSpacing: 1, textTransform: "uppercase" },
  title: { fontFamily: font.bold, fontSize: 16, color: C.textPrimary, marginTop: 4 },
  body: { fontFamily: font.body, fontSize: 13, lineHeight: 18, color: C.textSecondary },
  meta: { fontFamily: font.mono, fontSize: 9, letterSpacing: 1, textTransform: "uppercase", color: C.textSecondary, marginTop: 3 },
  error: { fontFamily: font.mono, fontSize: 9, letterSpacing: 1, color: C.textPrimary },
}))
