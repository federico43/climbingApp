import { DayHome } from "@/components/home/day/DayHome"

// Home for athletes with a training plan (the index route redirects here).
// The same day-based Home as without a plan: Today · Coming up · Stats, with
// the plan on Coming up (components/home/day/DayHome.tsx).
export default function PlanScreen() {
  return <DayHome />
}
