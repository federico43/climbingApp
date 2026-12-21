// The coach push for "an athlete sent a video" (action `videoUploaded` in
// main.js). Pure, so it's testable without Appwrite.

const BLOCK_LABELS = {
  project_bouldering: "Project bouldering",
  sequence: "Max bouldering",
  route_exploration: "Route exploration",
  constraint_warmup: "Warm-up",
  exploration_session: "Exploration",
  free_session: "Free session",
  four_by_four: "4x4",
  intervals: "Intervals",
  strength_conditioning: "S&C",
}

const clean = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "")

// row: the `videos` row (projectName, grade, blockType, imported).
export function videoPushMessage(row, athleteName) {
  const name = clean(athleteName, 60) || "An athlete"
  const route = clean(row?.projectName, 80)
  const grade = clean(row?.grade, 20)
  const block = BLOCK_LABELS[row?.blockType] ?? ""
  const what = [route ? `"${route}"` : "", grade].filter(Boolean).join(" ")
  const context = what || block
  return {
    sound: "default",
    title: "New video",
    body: context ? `${name} sent a video: ${context}.` : `${name} sent a video.`,
    data: { type: "video_uploaded", athleteId: row?.userId ?? null, videoId: row?.$id ?? null },
  }
}

// The athlete's push for "your coach sent feedback on your clip" (action
// `feedbackSent` in main.js). Tapping it opens the Feedback page of their
// Home (components/FeedbackNotificationRouter.tsx).
// video: the `videos` row the feedback is on (may be null if it was deleted).
export function feedbackPushMessage(feedback, video) {
  const coach = "Your coach"
  const route = clean(video?.projectName, 80)
  const grade = clean(video?.grade, 20)
  const block = BLOCK_LABELS[video?.blockType] ?? ""
  const what = [route ? `"${route}"` : "", grade].filter(Boolean).join(" ")
  const context = what || block
  return {
    sound: "default",
    title: "Coach feedback",
    body: context ? `${coach} sent feedback on your video: ${context}. Tap to watch.` : `${coach} sent feedback on your video. Tap to watch.`,
    data: { type: "video_feedback", feedbackId: feedback?.$id ?? null, videoId: feedback?.videoId ?? null },
  }
}

// The coach switched "Own gym" on (docs/own-gym.md). Federico's words: "you
// can set up your new gym you are going to". Tap → Home, where the setup waits.
export function gymSetupPushMessage(athlete) {
  const set = athlete?.gymId ? "You can change the gym you climb at" : "You can set up your new gym"
  return {
    sound: "default",
    title: "Your gym",
    body: `${set}: colours first, then your spray wall. Tap to start.`,
    data: { type: "gym_setup" },
  }
}
