import { useWorkoutContext } from "@/contexts/WorkoutContext"
import { freshReads } from "@/utils/readCache"
import { workoutReviewParams } from "@/utils/workoutPush"
import * as Notifications from "expo-notifications"
import { useRouter } from "expo-router"
import { useEffect } from "react"
import { Platform } from "react-native"

// A tapped "Workout completed" push (type workout_completed, sent to the
// coach when an athlete finishes) → that workout's review
// (app/(tabs)/(buttonTabs)/workout-review.tsx). useLastNotificationResponse
// also covers a cold start from the notification.

// Outside the component: the last tap stays handled if the tabs mount again
// (signing out and in), so it never opens an old review by itself.
let handled: string | null = null

export function WorkoutNotificationRouter({ role }: { role?: string | null }) {
  // Only a coach can read an athlete's session.
  if (Platform.OS === "web" || role !== "coach") return null
  return <Router />
}

function Router() {
  const response = Notifications.useLastNotificationResponse()
  const router = useRouter()
  const { workoutActive, minimize } = useWorkoutContext()

  useEffect(() => {
    if (!response) return
    const { date, request } = response.notification
    const params = workoutReviewParams(request.content.data, date)
    if (!params) return
    const key = `${request.identifier}|${date}`
    if (handled === key) return
    handled = key
    // The session is brand new: past the read cache, so the athlete's page has it too.
    freshReads()
    // The coach's own workout covers every screen: down to its bar.
    if (workoutActive) minimize()
    router.navigate({ pathname: "/(tabs)/(buttonTabs)/workout-review", params } as any)
  }, [response, router, workoutActive, minimize])

  return null
}
