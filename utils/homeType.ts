// Which Home an athlete sees, picked by the coach on the athlete's page
// ("Their home" tab) and saved in users.homeType (TEXT; Federico 2026-12-21:
// "online focused or normal; online focus adds a third tab with the videos").
// Pure: no React Native imports. Tested in scripts/progression-tests/homeType.test.ts.
//
//   "normal"  Today · Upcoming workouts, and Coach feedback third only while
//             there is feedback to watch (utils/feedbackHome.ts)
//   "online"  Videos · Today · Upcoming workouts (opens on Today): the Videos screen
//             (their clips and the coach's feedback) on the far left, only
//             while there is feedback to watch, like Normal's Coach feedback
// Unset or unknown → "normal".

export type HomeType = "normal" | "online"

export const HOME_TYPES: { key: HomeType; label: string; sub: string }[] = [
  { key: "normal", label: "Normal", sub: "TODAY · UPCOMING" },
  { key: "online", label: "Online focused", sub: "VIDEOS PAGE FIRST" },
]

export function parseHomeType(v: unknown): HomeType {
  return v === "online" ? "online" : "normal"
}
