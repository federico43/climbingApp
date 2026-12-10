import { DayHome } from "@/components/home/day/DayHome"
import { useActivePlan } from "@/contexts/ActivePlanContext"
import { Redirect } from "expo-router"

// Home: the day-based Home (components/home/day/DayHome.tsx). With a
// training plan the Plan route is home (it shows the same Home, plus the
// plan), so this redirects there.
export default function HomeScreen() {
  const { plan } = useActivePlan()
  if (plan) return <Redirect href={"/(tabs)/(buttonTabs)/plan" as any} />
  return <DayHome />
}
