import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { ScreenEntry } from "@/components/ScreenEntry"
import { ScreenGradient } from "@/components/ScreenGradient"
import { useAuth } from "@/components/auth-context"
import { DailyCheckInModal } from "@/components/DailyCheckInModal"
import { NewSequenceSheet } from "@/components/NewSequenceSheet"
import { VersionFooter } from "@/components/VersionFooter"
import { CheckinRow, getCheckinForToday } from "@/services/BoulderGraphService"
import { usePaperPreference, type PaperPreference } from "@/theme/paper/PaperThemeProvider"
import { useRouter } from "expo-router"
import { useEffect, useState } from "react"
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

// Paper Mint screens: follow the phone, or always light / dark.
const APPEARANCE: { value: PaperPreference; label: string }[] = [
  { value: "system", label: "Phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
]

// The bottom bar's screens (Federico 2026-12-10: no tab bar, they live in the
// F now), first in Settings. An athlete's Classes is their week of classes.
const COACH_GO = [
  { label: "Classes", route: "/(tabs)/(buttonTabs)/classes" },
  { label: "Design", route: "/(tabs)/(buttonTabs)/design" },
]
const ATHLETE_GO = [{ label: "Classes", route: "/(tabs)/(buttonTabs)/schedule" }]

const TRAINING_ROWS = [
  // A coach's own week of classes; athletes have it as Classes at the top.
  { label: "My week", route: "/(tabs)/(buttonTabs)/schedule", coachOnly: true },
  { label: "My workouts", route: "/(tabs)/(buttonTabs)/my-workouts" },
  { label: "My sequences", route: "/(tabs)/(buttonTabs)/my-sequences" },
  { label: "Past workouts", route: "/(tabs)/(buttonTabs)/past-workouts" },
  { label: "Projects", route: "/(tabs)/(buttonTabs)/past-projects" },
]

export default function SettingsScreen() {
  const styles = useSheet(stylesSheet)
  const { User, signOut, role } = useAuth()
  const router = useRouter()
  const { preference, setPreference } = usePaperPreference()

  const [todayCheckin, setTodayCheckin] = useState<CheckinRow | null>(null)
  const [checkinVisible, setCheckinVisible] = useState(false)
  // "+ Sequence" moved here from the home screen (Federico 2026-12-10).
  const [sequenceOpen, setSequenceOpen] = useState(false)
  const goRows = role === "coach" ? COACH_GO : ATHLETE_GO
  const trainingRows = TRAINING_ROWS.filter((r) => !r.coachOnly || role === "coach")

  useEffect(() => {
    if (!User) return
    getCheckinForToday(User.$id).then(setTodayCheckin)
  }, [User])

  return (
    <ScreenGradient>
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenEntry>
      <SubScreenHeader title="Settings" subtitle="Account & preferences" />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* First: Classes (+ Design for coaches) and New sequence. The tab
            bar and the home's "+ Sequence" are gone (Federico 2026-12-10). */}
        <View style={styles.section}>
          <View style={styles.card}>
            {goRows.map((r) => (
              <Pressable
                key={r.route}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
                onPress={() => router.push(r.route as any)}
                accessibilityRole="button"
              >
                <Text style={styles.rowLabel}>{r.label}</Text>
                <Text style={styles.rowValue}>›</Text>
              </Pressable>
            ))}
            <Pressable
              style={({ pressed }) => [styles.row, styles.rowLast, pressed && { opacity: 0.6 }]}
              onPress={() => setSequenceOpen(true)}
              accessibilityRole="button"
            >
              <Text style={styles.rowLabel}>New sequence</Text>
              <Text style={styles.rowValue}>＋</Text>
            </Pressable>
          </View>
        </View>

        {/* Profile section */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Account</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Email</Text>
              <Text style={styles.rowValue} numberOfLines={1}>{User?.email ?? "—"}</Text>
            </View>
            <View style={[styles.row, styles.rowLast]}>
              <Text style={styles.rowLabel}>Role</Text>
              <View style={styles.roleBadge}>
                <Text style={styles.roleBadgeText}>{role ?? "athlete"}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Today */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Today</Text>
          <View style={styles.card}>
            <Pressable
              style={({ pressed }) => [styles.row, styles.rowLast, pressed && { opacity: 0.6 }]}
              onPress={() => setCheckinVisible(true)}
            >
              <Text style={styles.rowLabel}>Daily check-in</Text>
              <Text style={styles.rowValue}>{todayCheckin ? "Done ✓" : "Not done yet"}</Text>
            </Pressable>
          </View>
        </View>

        {/* Appearance (redesigned screens) */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Appearance</Text>
          <View style={styles.card}>
            <View style={[styles.row, styles.rowLast]}>
              <Text style={styles.rowLabel}>Theme</Text>
              <View style={styles.segments}>
                {APPEARANCE.map((o) => (
                  <Pressable
                    key={o.value}
                    onPress={() => setPreference(o.value)}
                    style={[styles.segment, preference === o.value && styles.segmentOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: preference === o.value }}
                  >
                    <Text style={[styles.segmentText, preference === o.value && styles.segmentTextOn]}>{o.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </View>

        {/* Training */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Training</Text>
          <View style={styles.card}>
            {trainingRows.map((r, i) => (
              <Pressable
                key={r.route}
                style={({ pressed }) => [
                  styles.row,
                  i === trainingRows.length - 1 && styles.rowLast,
                  pressed && { opacity: 0.6 },
                ]}
                onPress={() => router.push(r.route as any)}
              >
                <Text style={styles.rowLabel}>{r.label}</Text>
                <Text style={styles.rowValue}>›</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Media */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Media</Text>
          <View style={styles.card}>
            <Pressable
              style={({ pressed }) => [styles.row, styles.rowLast, pressed && { opacity: 0.6 }]}
              onPress={() => router.push("/(tabs)/(buttonTabs)/library" as any)}
            >
              <Text style={styles.rowLabel}>Videos</Text>
              <Text style={styles.rowValue}>›</Text>
            </Pressable>
          </View>
        </View>

        {/* Coach: notification log, to spot push bugs */}
        {role === "coach" ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Coach</Text>
            <View style={styles.card}>
              <Pressable
                style={({ pressed }) => [styles.row, styles.rowLast, pressed && { opacity: 0.6 }]}
                onPress={() => router.push("/(tabs)/(buttonTabs)/push-log" as any)}
              >
                <Text style={styles.rowLabel}>Notifications sent</Text>
                <Text style={styles.rowValue}>›</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* About / debug */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>About</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Version</Text>
              <VersionFooter />
            </View>
            <Pressable
              style={({ pressed }) => [styles.row, styles.rowLast, pressed && { opacity: 0.6 }]}
              onPress={() => router.push("/OnBoarding")}
            >
              <Text style={styles.rowLabel}>Welcome page</Text>
              <Text style={styles.rowValue}>›</Text>
            </Pressable>
          </View>
        </View>

        {/* Sign out */}
        <View style={styles.section}>
          <Pressable
            style={({ pressed }) => [styles.signOutButton, pressed && { opacity: 0.7 }]}
            onPress={async () => {
              await signOut()
              router.replace("/auth")
            }}
          >
            <Text style={styles.signOutText}>Sign Out</Text>
          </Pressable>
        </View>
      </ScrollView>
      </ScreenEntry>

      <NewSequenceSheet visible={sequenceOpen} onClose={() => setSequenceOpen(false)} />

      <DailyCheckInModal
        visible={checkinVisible}
        initial={todayCheckin}
        onClose={() => setCheckinVisible(false)}
        onDone={() => {
          setCheckinVisible(false)
          if (User) getCheckinForToday(User.$id).then(setTodayCheckin)
        }}
      />
    </SafeAreaView>
    </ScreenGradient>
  )
}

const stylesSheet = paperSheet((C) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  segments: { flexDirection: "row", gap: 6 },
  segment: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: C.surfaceHigh },
  segmentOn: { backgroundColor: C.green },
  segmentText: { fontSize: 13, fontWeight: "700", color: C.textSecondary },
  segmentTextOn: { color: C.bg },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    gap: 12,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: C.surfaceHigh, alignItems: "center", justifyContent: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: C.textPrimary,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    color: C.textSecondary,
    fontWeight: "500",
  },

  scroll: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    gap: 24,
  },

  section: { gap: 8 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: C.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    paddingHorizontal: 4,
  },

  card: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  rowLast: { borderBottomWidth: 0 },
  rowLabel: { fontSize: 15, color: C.textPrimary, fontWeight: "500" },
  rowValue: { fontSize: 15, color: C.textSecondary, maxWidth: "60%" },

  roleBadge: {
    backgroundColor: C.surfaceHigh,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  roleBadgeText: {
    fontSize: 13,
    fontWeight: "600",
    color: C.green,
    textTransform: "capitalize",
  },

  signOutButton: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.red,
    paddingVertical: 16,
    alignItems: "center",
  },
  signOutText: {
    fontSize: 16,
    fontWeight: "600",
    color: C.red,
  },
}))
