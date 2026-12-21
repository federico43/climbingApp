import { setHomePageIntent } from "@/utils/homePageIntent"
import { freshReads } from "@/utils/readCache"
import * as Notifications from "expo-notifications"
import { useRouter } from "expo-router"
import { useEffect, useRef } from "react"
import { Platform } from "react-native"

// A tapped "Coach feedback" push (type video_feedback, sent by the coach's
// app through the aiProtocol action feedbackSent) → the athlete's Home, on
// its Coach feedback page. useLastNotificationResponse also covers a cold
// start from the notification.
const isFeedback = (data: unknown) => (data as { type?: unknown } | undefined)?.type === "video_feedback"

export function FeedbackNotificationRouter({ hasPlan }: { hasPlan: boolean }) {
  if (Platform.OS === "web") return null
  return <Router hasPlan={hasPlan} />
}

function Router({ hasPlan }: { hasPlan: boolean }) {
  const response = Notifications.useLastNotificationResponse()
  const router = useRouter()
  const handled = useRef<string | null>(null)

  useEffect(() => {
    if (!response || !isFeedback(response.notification.request.content.data)) return
    const key = `${response.notification.request.identifier}|${response.notification.date}`
    if (handled.current === key) return
    handled.current = key
    // The feedback is brand new: past the read cache, so Home finds it.
    freshReads()
    setHomePageIntent("feedback")
    router.navigate((hasPlan ? "/(tabs)/(buttonTabs)/plan" : "/(tabs)/(buttonTabs)") as any)
  }, [response, hasPlan, router])

  return null
}
