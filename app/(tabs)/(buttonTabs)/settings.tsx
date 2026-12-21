import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { ScreenEntry } from "@/components/ScreenEntry"
import { ScreenGradient } from "@/components/ScreenGradient"
import { useAuth } from "@/components/auth-context"
import { DailyCheckInModal } from "@/components/DailyCheckInModal"
import { VersionFooter } from "@/components/VersionFooter"
import { CheckinRow, getCheckinForToday } from "@/services/BoulderGraphService"
import { usePaperPreference, type PaperPreference } from "@/theme/paper/PaperThemeProvider"
import { useRouter } from "expo-router"
import { useEffect, useState } from "react"
import { ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"
import { Ionicons } from "@expo/vector-icons"
import { OutlineButton } from "@/components/home/day/parts"
import { usePaper } from "@/components/paper"
import { Options } from "@/components/paper/Options"
import { PaperRow, PlusCircle, SectionLabel, SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { useProjects } from "@/services/projects"
import { homeProjects } from "@/utils/projects"
import { font } from "@/theme/paper/tokens"
import { NewSequenceButton } from "@/components/NewSequenceButton"
import { ConditioningBasicsOpener } from "@/components/ConditioningBasics"
import { useActivePlan } from "@/contexts/ActivePlanContext"
import { useGym } from "@/utils/gymStore"
import { SOUL_GYM_NAME } from "@/utils/gymScale"

// Paper Mint screens: follow the phone, or always light / dark.
const APPEARANCE: { value: PaperPreference; label: string }[] = [
  { value: "system", label: "Phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
]

const TRAINING_ROWS = [
  { label: "My week", route: "/(tabs)/(buttonTabs)/schedule" },
  { label: "My workouts", route: "/(tabs)/(buttonTabs)/my-workouts" },
  { label: "My sequences", route: "/(tabs)/(buttonTabs)/my-sequences" },
  { label: "Past workouts", route: "/(tabs)/(buttonTabs)/past-workouts" },
  { label: "Projects", route: "/(tabs)/(buttonTabs)/past-projects" },
]

// Settings (tap the F), canvas "App screens in the Home style" board Main
// (2026-12-12): level 1 is the athlete's name, level 2 their role; the rows
// sit straight on the paper under mono labels, split by hairlines; Theme is
// a setting with its line of help and three equal options; Sign Out is an
// outlined pill.
const THEME_HELP: Record<PaperPreference, string> = {
  system: "Phone: follows your phone's light or dark mode.",
  light: "Light: always the light paper.",
  dark: "Dark: always the dark paper.",
}

export default function SettingsScreen() {
  const styles = useSheet(stylesSheet)
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const { User, signOut, role, userName } = useAuth()
  const router = useRouter()
  const { preference, setPreference } = usePaperPreference()
  // "How to train S&C" left the Home (Upcoming Workouts, 2026-12-12): it's here, for a plan with S&C.
  const { plan } = useActivePlan()
  const showSc = role !== "coach" && !!plan?.hasSc
  // The project they're on (no new read: the Home loads the list).
  const projects = useProjects(role === "coach" ? null : User?.$id ?? null)
  const current = homeProjects(projects.list)[0] ?? null
  // "Own gym" (docs/own-gym.md): My gym shows once the coach switched it on;
  // classes are Soul's, so My week hides for an athlete at another gym.
  const gym = useGym()
  const atOwnGym = !!gym.gymId

  const [todayCheckin, setTodayCheckin] = useState<CheckinRow | null>(null)
  const [checkinVisible, setCheckinVisible] = useState(false)

  useEffect(() => {
    if (!User) return
    getCheckinForToday(User.$id).then(setTodayCheckin)
  }, [User])

  const name = (userName || User?.name || User?.email?.split("@")[0] || "Settings").trim()
  const roleLabel = role === "coach" ? "Coach" : "Athlete"

  return (
    <ScreenGradient>
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenEntry>
      <SubScreenHeader title="Settings" name="Settings" hero={name} l2={roleLabel} />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        <SectionLabel>Training</SectionLabel>
        {/* Home has no "+ Sequence" any more (2026-12-10): build one from here. */}
        <NewSequenceButton>
          {(open) => <PaperRow first name="New sequence" onPress={open} chevron={false} right={<PlusCircle />} />}
        </NewSequenceButton>
        {TRAINING_ROWS.filter((r) => !(atOwnGym && r.label === "My week")).map((r) => (
          <PaperRow
            key={r.route}
            name={r.label}
            value={r.label === "Projects" ? current?.name ?? null : null}
            onPress={() => router.push(r.route as any)}
          />
        ))}
        {gym.access && (
          <PaperRow
            name="My gym"
            value={gym.pending ? "Set it up" : gym.gym?.name ?? SOUL_GYM_NAME}
            onPress={() => router.push("/(tabs)/(buttonTabs)/my-gym" as any)}
          />
        )}
        {showSc && (
          <ConditioningBasicsOpener userId={User?.$id ?? null}>
            {(open) => <PaperRow name={"How to train S&C"} onPress={open} />}
          </ConditioningBasicsOpener>
        )}

        <SectionLabel style={styles.group}>Media</SectionLabel>
        <PaperRow first name="Videos" onPress={() => router.push("/(tabs)/(buttonTabs)/library" as any)} />

        <SectionLabel style={styles.group}>Today</SectionLabel>
        <PaperRow
          first
          name="Daily check-in"
          onPress={() => setCheckinVisible(true)}
          chevron={false}
          right={todayCheckin ? (
            <View style={styles.done}>
              <View style={[styles.doneDot, { backgroundColor: t.mint }]}>
                <Ionicons name="checkmark" size={12} color={t.onMint} />
              </View>
              <Text style={[styles.doneText, { color: t.ink }]}>Done</Text>
            </View>
          ) : (
            <Text style={[styles.doneText, { color: t.muted }]}>Not done yet</Text>
          )}
        />

        <SectionLabel style={styles.group}>Appearance</SectionLabel>
        <SettingName style={{ marginTop: 14 }}>Theme</SettingName>
        <SettingHelp>{THEME_HELP[preference]}</SettingHelp>
        <Options
          label="Theme"
          options={APPEARANCE.map((o) => ({ key: o.value, label: o.label }))}
          value={preference}
          onChange={setPreference}
          style={{ marginTop: 12 }}
        />

        <SectionLabel style={[styles.group, { marginTop: 40 }]}>Account</SectionLabel>
        <PaperRow first name="Email" value={User?.email ?? "—"} />
        <PaperRow name="Role" value={roleLabel} />

        {/* Coach: notification log, to spot push bugs */}
        {role === "coach" ? (
          <>
            <SectionLabel style={styles.group}>Coach</SectionLabel>
            <PaperRow first name="Notifications sent" onPress={() => router.push("/(tabs)/(buttonTabs)/push-log" as any)} />
            {/* Every gym athletes built: edit or delete (docs/own-gym.md). */}
            <PaperRow name="Gyms" onPress={() => router.push("/(tabs)/(buttonTabs)/gyms" as any)} />
          </>
        ) : null}

        <SectionLabel style={styles.group}>About</SectionLabel>
        <PaperRow first name="Version" right={<VersionFooter />} />
        <PaperRow name="Welcome page" onPress={() => router.push("/OnBoarding")} />

        <OutlineButton
          label="Sign Out"
          icon="log-out-outline"
          onPress={async () => {
            await signOut()
            router.replace("/auth")
          }}
          style={styles.signOut}
        />
      </ScrollView>
      </ScreenEntry>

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

const stylesSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  scroll: { paddingHorizontal: 24, paddingTop: 30 },
  group: { marginTop: 34 },
  done: { flexDirection: "row", alignItems: "center", gap: 6 },
  doneDot: { width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  doneText: { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase" },
  signOut: { marginTop: 34, height: 48, borderRadius: 24, justifyContent: "center" },
}))
