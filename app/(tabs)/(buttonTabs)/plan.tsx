import { DayHome } from "@/components/home/day/DayHome"

// Home for athletes with a training plan (the index route redirects here).
// The same day-based Home as without a plan: Today · Upcoming workouts, with
// the plan on Upcoming workouts (components/home/day/DayHome.tsx).
export default function PlanScreen() {
  return <DayHome />
}
