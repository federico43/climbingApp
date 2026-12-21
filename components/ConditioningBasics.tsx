import { Slides, type Slide } from "@/components/paper"
import { getSessions, getUsers } from "@/services/BoulderGraphService"
import { spreadSlideText, trainingDays, type Weekday } from "@/utils/extraSession"
import { localDateStr } from "@/utils/planRotation"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useEffect, useState, type ReactNode } from "react"

// Conditioning basics (coach 2026-11-11): full-screen Paper Mint slides that
// teach the athlete what matters in S&C — close to failure, full range, no
// pain, consistency, and spreading it over the week (with their own gym days
// and the extra session's days, utils/extraSession.ts). Shown once on the
// Home of a plan with S&C; "How to train S&C" in Settings opens it again
// (Upcoming Workouts, 2026-12-12, took the card off the Home).

export type BasicsSlide = Slide

// Same key FeatureIntro used, so whoever saw the first version isn't shown it again.
const SEEN_KEY = "feature-intro-seen:conditioning-basics"

export function conditioningSlides(gymDays: Weekday[]): BasicsSlide[] {
  return [
    {
      poster: "The rules",
      icon: "barbell",
      title: "Conditioning, done right",
      text: "Strength and conditioning make you a stronger climber and keep injuries away. A few rules make every session count.",
    },
    {
      poster: "Failure",
      icon: "flame",
      title: "Get close to failure",
      text: "End each set with only 1 or 2 good reps left. If the last reps feel easy, it's time for more weight or reps. That's what makes you stronger.",
    },
    {
      poster: "Full range",
      icon: "resize",
      title: "Use the full range",
      text: "All the way down and all the way up, on every rep. If you can't, lower the weight before you cut the movement short.",
    },
    {
      poster: "No pain",
      icon: "medkit",
      title: "It shouldn't hurt",
      text: "Burning muscles and being tired are normal. Sharp pain or pain in a joint is not: stop that exercise and tell your coach.",
    },
    {
      poster: "Every week",
      icon: "repeat",
      title: "Be consistent",
      text: "Strength builds slowly, session after session. Doing every workout beats a perfect one now and then.",
    },
    {
      poster: "Spread it",
      icon: "calendar",
      title: "Spread it over the week",
      text: spreadSlideText(gymDays),
    },
  ]
}

// The slides. Shows itself once; `ready` holds the first showing back while
// another pop-up on the page needs the screen (two modals can't show at
// once on iOS; Slides also waits its turn behind other pop-ups).
export function ConditioningBasics({ gymDays, ready = true }: { gymDays: Weekday[]; ready?: boolean }) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    AsyncStorage.getItem(SEEN_KEY).then((v) => { if (!cancelled && v !== "1") setShow(true) }).catch(() => {})
    return () => { cancelled = true }
  }, [ready])

  const close = () => {
    setShow(false)
    AsyncStorage.setItem(SEEN_KEY, "1").catch(() => {})
  }

  return (
    <Slides visible={show} label="Conditioning basics" slides={conditioningSlides(gymDays)} finishLabel="Let's train" onClose={close} />
  )
}

// The way back in, from Settings: the row is the caller's (`children`), the
// slides are here. They open at once; the athlete's gym days (fixed
// classes, else recent sessions) fill the last slide as soon as they're read.
export function ConditioningBasicsOpener({ userId, children }: { userId: string | null; children: (open: () => void) => ReactNode }) {
  const [show, setShow] = useState(false)
  const [gymDays, setGymDays] = useState<Weekday[]>([])

  function open() {
    setShow(true)
    if (!userId) return
    Promise.all([getUsers(userId).catch(() => null), getSessions().catch(() => [])])
      .then(([row, sessions]) => setGymDays(trainingDays((row as any)?.defaultClasses ?? [], sessions, localDateStr(new Date()))))
      .catch(() => {})
  }

  return (
    <>
      {children(open)}
      <Slides visible={show} label="Conditioning basics" slides={conditioningSlides(gymDays)} finishLabel="Let's train" onClose={() => setShow(false)} />
    </>
  )
}
