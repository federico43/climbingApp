import { useAuth } from "@/components/auth-context"
import { FeedbackNotificationRouter } from "@/components/FeedbackNotificationRouter"
import { WorkoutNotificationRouter } from "@/components/WorkoutNotificationRouter"
import { HomeworkNotificationRouter } from "@/components/HomeworkNotificationRouter"
import { ClassNotificationRouter } from "@/components/schedule/ClassNotificationRouter"
import { PackageLock } from "@/components/schedule/PackageLock"
import { SessionTasksIntro } from "@/components/SessionTasksIntro"
import { FeatureIntroHost } from "@/components/FeatureIntros"
import { WorkOutState } from "@/components/workOutState"
import { PaperScope } from "@/theme/paper/legacy"
import { StatusBar } from "expo-status-bar"
import { ActivePlanProvider, useActivePlan } from "@/contexts/ActivePlanContext"
import { WorkoutProvider, useWorkoutContext } from "@/contexts/WorkoutContext"
import { SessionTasksProvider } from "@/contexts/SessionTasksContext"
import { WorkoutOverlayContext } from "@/contexts/workoutOverlay"
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs"
import { PaperBackground, PaperTabBar, PaperThemeOverride, usePaper as usePaperTheme } from "@/components/paper"
import { Ionicons } from "@expo/vector-icons"
import { font } from "@/theme/paper/tokens"
import { Tabs } from "expo-router"
import { useEffect } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated"

export default function TabsLayout() {
  const { isLoadingUser } = useAuth()
  if (isLoadingUser) return null
  return (
    <ActivePlanProvider>
      <TabsWithPlan />
    </ActivePlanProvider>
  )
}

function TabsWithPlan() {
  const { role } = useAuth()
  const { plan, loading: loadingPlan } = useActivePlan()
  // Inset folded into the bar's own height/padding so icons sit just above the
  // home indicator / nav bar — no dead space below them.
  const insets = useSafeAreaInsets()
  const paper = usePaperTheme()

  // Wait for the plan so Home doesn't flash before redirecting to Plan.
  if (loadingPlan) return null

  // With a plan, Plan is home: no Home tab. Athletes get no tab bar at all:
  // Home is the day-based Home, and the initial on it opens Settings
  // (canvas "Athlete Plan Screen", 2026-12-10).
  const hasPlan = !!plan
  const hideBar = role !== "coach"

  return (
    <SessionTasksProvider>
    <WorkoutProvider>
      {/* Paper Mint everywhere (theme/paper/legacy.tsx): every old screen,
          sheet and modal under the tabs follows the Paper light/dark theme. */}
      <PaperScope>
      <TabsStatusBar />
      <Tabs
        tabBar={(props) => <CustomTabBar tabBarProps={props} hideBar={hideBar} />}
        // Hidden screens (Settings, Videos, …) are pushed like a stack, so
        // back should return to where they were opened from, not to Home.
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: paper.paper },
          tabBarStyle: {
            backgroundColor: paper.paper,
            borderTopColor: paper.hairline,
            borderTopWidth: 1,
            height: 60 + insets.bottom,
            paddingBottom: insets.bottom,
            paddingTop: 8,
          },
          tabBarActiveTintColor: paper.mintText,
          tabBarInactiveTintColor: paper.label,
        }}
      >
        {/* ── Visible tabs ───────────────────────────────────────────── */}
        <Tabs.Screen
          name="index"
          options={{
            title: "Home",
            href: hasPlan ? null : undefined,
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? "home" : "home-outline"} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="plan"
          options={{
            // Plan and Home show the same day-based Home: one tab, never both
            // (index redirects here when there is a plan).
            title: "Home",
            href: hasPlan ? undefined : null,
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? "home" : "home-outline"} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="classes"
          options={{
            title: "Classes",
            href: role === "coach" ? undefined : null,
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? "people" : "people-outline"} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="design"
          options={{
            title: "Design",
            href: role === "coach" ? undefined : null,
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? "create" : "create-outline"} size={22} color={color} />
            ),
          }}
        />

        {/* ── Hidden screens (pushed via router.push) ────────────────── */}
        {/* Settings opens from the gear top-right (SettingsButton); Videos from Settings. */}
        <Tabs.Screen name="settings" options={{ href: null }} />
        <Tabs.Screen name="library" options={{ href: null }} />
        <Tabs.Screen name="my-workouts" options={{ href: null }} />
        <Tabs.Screen name="my-sequences" options={{ href: null }} />
        <Tabs.Screen name="my-gym" options={{ href: null }} />
        <Tabs.Screen name="gyms" options={{ href: null }} />
        <Tabs.Screen name="past-workouts" options={{ href: null }} />
        <Tabs.Screen name="exerciseProgress" options={{ href: null }} />
        <Tabs.Screen name="exercises" options={{ href: null }} />
        <Tabs.Screen name="sprayWall" options={{ href: null }} />
        <Tabs.Screen name="sprayWallBuilder" options={{ href: null }} />
        <Tabs.Screen name="past-projects" options={{ href: null }} />
        <Tabs.Screen name="workout-log" options={{ href: null }} />
        <Tabs.Screen name="workout-library" options={{ href: null }} />
        <Tabs.Screen name="schedule" options={{ href: null }} />
        <Tabs.Screen name="push-log" options={{ href: null }} />
        <Tabs.Screen name="workout-review" options={{ href: null }} />
        </Tabs>

      {/* Workout modal lives at the layout level so it overlays everything */}
      <WorkoutModalHost />
      {/* Next-session tasks intro: one instance for Plan, Home and the summary */}
      <SessionTasksIntro />
      {/* New-feature slides, opened from a workout preview or before a workout starts */}
      <FeatureIntroHost />
      {/* Tapped homework notifications → the homework card on home */}
      <HomeworkNotificationRouter hasPlan={hasPlan} />
      {/* Tapped "Coach feedback" pushes → the Coach feedback page on home */}
      <FeedbackNotificationRouter hasPlan={hasPlan} />
      {/* The coach's tapped "Workout completed" pushes → that workout's review */}
      <WorkoutNotificationRouter role={role} />
      {/* Class pushes: reload the calendar, and open it when tapped */}
      <ClassNotificationRouter role={role} />
      <PackageLock />
      </PaperScope>
    </WorkoutProvider>
    </SessionTasksProvider>
  )
}

// ─── Custom tab bar — adds MinimizedWorkoutBar above the default ──────────────

// The bar follows the Paper light/dark, except under the class calendar:
// it is drawn on the light paper only (calTheme K, restyle batch 4a), so its
// bar is light too, also in dark mode.
const LIGHT_ROUTES = new Set(["classes", "schedule"])

function CustomTabBar({ tabBarProps, hideBar }: { tabBarProps: BottomTabBarProps; hideBar: boolean }) {
  const route = tabBarProps.state.routes[tabBarProps.state.index]?.name
  if (!LIGHT_ROUTES.has(route)) return <TabBarBody tabBarProps={tabBarProps} hideBar={hideBar} />
  return (
    <PaperThemeOverride mode="light">
      <TabBarBody tabBarProps={tabBarProps} hideBar={hideBar} />
    </PaperThemeOverride>
  )
}

// Status bar text that reads on the paper (screens that need another style,
// like the dark class calendar or the workout, set their own on top).
function TabsStatusBar() {
  const t = usePaperTheme()
  return <StatusBar style={t.mode === "dark" ? "light" : "dark"} />
}

function TabBarBody({ tabBarProps, hideBar }: { tabBarProps: BottomTabBarProps; hideBar: boolean }) {
  const ctx = useWorkoutContext()
  const insets = useSafeAreaInsets()
  const t = usePaperTheme()
  const showMiniBar = ctx.workoutActive && ctx.workoutMinimized
  return (
    <View style={{ backgroundColor: t.paper }}>
      {showMiniBar && (
        <MinimizedWorkoutBar
          protocolName={ctx.protocolName}
          currentIndex={ctx.workout.currentBlockIndex}
          totalBlocks={ctx.workout.totalBlocks}
          onExpand={ctx.expand}
        />
      )}
      {hideBar ? (
        // No tabs to show — keep only the safe-area spacing (under the mini bar, if any).
        <View style={{ height: insets.bottom }} />
      ) : (
        <PaperTabBar {...tabBarProps} />
      )}
    </View>
  )
}

// ─── Workout overlay — stays mounted while a workout is active ────────────────
// We use an absolute overlay (not a Modal) so the WorkOutState component is
// never unmounted while the workout is running. That preserves all internal
// block state (current phase, notes, selected project, etc.) when the user
// minimizes the workout and comes back later.

function WorkoutModalHost() {
  const ctx = useWorkoutContext()
  if (!ctx.modalVisible) return null
  return (
    <View
      pointerEvents={ctx.workoutMinimized ? "none" : "auto"}
      style={[
        StyleSheet.absoluteFillObject,
        { zIndex: 1000, elevation: 1000 },
        ctx.workoutMinimized && { opacity: 0, transform: [{ translateX: 10000 }] },
      ]}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        {/* Inside the overlay nothing is under it: screen tops here set the status bar. */}
        <WorkoutOverlayContext.Provider value={false}>
        {/* Paper Mint for the whole workout flow (theme/paper/legacy.tsx). */}
        <PaperScope>
          <PaperBackground>
            {!ctx.workoutMinimized && <WorkoutStatusBar />}
            <WorkOutState
              workout={ctx.workout}
              protocol={ctx.protocol}
              protocolName={ctx.protocolName}
              autoStart
              onWorkoutStart={() => ctx.setWorkoutActive(true)}
              onWorkoutEnd={ctx.endWorkout}
              onClose={ctx.closeModal}
              onMinimize={ctx.minimize}
              onSwapMain={ctx.link?.planId ? ctx.swapMainBlock : undefined}
            />
          </PaperBackground>
        </PaperScope>
        </WorkoutOverlayContext.Provider>
      </GestureHandlerRootView>
    </View>
  )
}

// Status bar text that reads on the workout's paper while it's open.
function WorkoutStatusBar() {
  const t = usePaperTheme()
  return <StatusBar style={t.mode === "dark" ? "light" : "dark"} />
}

// ─── Mini bar ─────────────────────────────────────────────────────────────────

function MinimizedWorkoutBar({
  protocolName,
  currentIndex,
  totalBlocks,
  onExpand,
}: {
  protocolName: string
  currentIndex: number
  totalBlocks: number
  onExpand: () => void
}) {
  const t = usePaperTheme()
  const pulse = useSharedValue(1)

  useEffect(() => {
    // Live dot: ink, breathing while the workout runs in the background.
    pulse.value = withRepeat(
      withTiming(0.35, { duration: 900, easing: Easing.inOut(Easing.quad) }),
      -1,
      true
    )
  }, [pulse])

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }))

  // Restyle canvas (board "Workout minimised", Federico 2026-12-12: people
  // don't notice the workout is minimised): a tall mint bar with a glow,
  // "Workout in progress", "Back to workout" and an ink circle. Ending the
  // workout stays inside it (its ✕), not on this bar.
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 }}>
      <Pressable
        onPress={onExpand}
        accessibilityRole="button"
        accessibilityLabel={`${protocolName} in progress, block ${currentIndex + 1} of ${totalBlocks}. Back to workout`}
        style={({ pressed }) => ({
          height: 84, borderRadius: 42, backgroundColor: t.mint, flexDirection: "row", alignItems: "center", gap: 12,
          paddingLeft: 24, paddingRight: 10, transform: [{ scale: pressed ? 0.98 : 1 }],
          shadowColor: t.mint, shadowOpacity: 0.55, shadowRadius: 20, shadowOffset: { width: 0, height: 0 }, elevation: 6,
        })}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#1D1430" }, pulseStyle]} />
            <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.3, textTransform: "uppercase", color: "#1D1430" }}>
              {`Workout in progress · block ${currentIndex + 1} of ${totalBlocks}`}
            </Text>
          </View>
          <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 18, lineHeight: 22, color: "#1D1430" }}>Back to workout</Text>
        </View>
        <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: "#1D1430", alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="arrow-up" size={22} color="#F2F1F0" />
        </View>
      </Pressable>
    </View>
  )
}

