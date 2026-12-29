import { ScreenTop } from "@/components/paper/ScreenTop"
import { OutlineButton } from "@/components/home/day/parts"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SessionDetail, sessionDateKey } from "@/components/SessionDetailModal"
import { useAuth } from "@/components/auth-context"
import { getSessionById, getSessionBefore, getUsers, type AppUser, type SessionRow } from "@/services/BoulderGraphService"
import { useAthleteScale } from "@/hooks/useAthleteScale"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { Redirect, useLocalSearchParams, useRouter } from "expo-router"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Text, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

// One workout's review, on its own screen: what the coach's "Workout
// completed" push opens (components/WorkoutNotificationRouter.tsx). The same
// content as a day opened from the athlete's Recent activity, for that
// session only. A screen and not a Modal, so it can't clash with a sheet the
// coach had open. The colours are the athlete's gym's, as on their page.

type Params = { athleteId?: string; at?: string; sessionId?: string; athleteName?: string; workoutName?: string }

export default function WorkoutReviewScreen() {
  const { role } = useAuth()
  const params = useLocalSearchParams<Params>()
  if (role !== "coach") return <Redirect href="/" />
  // Another push tapped while this one is open: start again with that one.
  return <Review key={`${params.sessionId ?? ""}|${params.athleteId ?? ""}|${params.at ?? ""}`} params={params} />
}

function Review({ params }: { params: Params }) {
  const { athleteId, sessionId, at, athleteName, workoutName } = params
  const t = usePaper()
  const router = useRouter()
  const [session, setSession] = useState<SessionRow | null>(null)
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading")
  // Opened from a closed app there may be nothing behind it.
  const back = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.navigate("/(tabs)/(buttonTabs)/design" as any)
  }, [router])

  const [tries, setTries] = useState(0)
  const [athlete, setAthlete] = useState<AppUser | null>(null)
  const scaleKey = useAthleteScale(athlete)
  useEffect(() => {
    let cancelled = false
    const load = sessionId ? getSessionById(sessionId)
      : athleteId ? getSessionBefore(athleteId, Number(at) || Date.now())
        : Promise.resolve(null)
    load
      .then(async (row) => {
        // Their row picks the colours; without it the page still opens.
        const user = row ? await getUsers(row.userId) : null
        if (cancelled) return
        setAthlete((user as unknown as AppUser) ?? null)
        setSession(row)
        setState(row ? "ready" : "missing")
      })
      .catch((e) => {
        console.error("Workout review", e)
        if (!cancelled) setState("error")
      })
    return () => { cancelled = true }
  }, [sessionId, athleteId, at, tries])

  if (session && (!athlete || scaleKey)) {
    return (
      <ScreenGradient>
        <SessionDetail
          key={scaleKey ?? "default"}
          date={sessionDateKey(session)}
          sessions={[session]}
          who={athleteName}
          onClose={back}
          onDeleted={back}
          onUpdated={setSession}
          canGiveFeedback
          workoutName={() => workoutName ?? null}
          onOpenPlan={() => router.navigate({ pathname: "/(tabs)/(buttonTabs)/design", params: { athleteId: session.userId, at: String(Date.now()) } } as any)}
          onOpenExercise={athleteId ? (name) => router.push({ pathname: "/(tabs)/(buttonTabs)/exerciseProgress", params: { name, athleteId } }) : undefined}
        />
      </ScreenGradient>
    )
  }

  return (
    <ScreenGradient>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScreenTop name={athleteName ?? "Review"} hero={workoutName ?? "Workout"} onBack={back} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 }}>
          {state === "loading" || state === "ready" ? <ActivityIndicator color={t.ink} /> : (
            <>
              <Text style={{ fontFamily: font.body, fontSize: 15, color: t.muted, textAlign: "center" }}>
                {state === "missing" ? "This workout isn't there any more." : "Couldn't load this workout. Check your connection."}
              </Text>
              {state === "error" && (
                <OutlineButton label="Try again" onPress={() => { setState("loading"); setTries((n) => n + 1) }} />
              )}
            </>
          )}
        </View>
      </SafeAreaView>
    </ScreenGradient>
  )
}
