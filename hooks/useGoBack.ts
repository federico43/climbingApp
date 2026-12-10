import { useRouter } from "expo-router"

// Back to where the screen was opened from. There's no tab bar any more
// (Federico 2026-12-10), so screens like Classes and Design need their own
// way out; opened straight from a notification there's nothing to go back
// to, so it goes home (Plan with a plan, Home without one).
export function useGoBack() {
  const router = useRouter()
  return () => {
    if (router.canGoBack()) router.back()
    else router.navigate("/(tabs)/(buttonTabs)/" as any)
  }
}
