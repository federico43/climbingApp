import { CardioIntro } from "@/components/cardio/CardioIntro"
import { CardioSessionModal } from "@/components/cardio/CardioSessionModal"
import type { ShortChoice } from "@/components/home/DayActions"
import { saveCardioPlan, type CardioSessionRow } from "@/services/cardio"
import { syncCardioReminders } from "@/services/cardioReminders"
import { canTrainToday, commitPlan, todaySession, weekdayOf, type CardioPlan, type TodaySession, type Weekday } from "@/utils/cardio"
import { cardioDates, cardioShort, UPCOMING_DAYS } from "@/utils/upcoming"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Alert } from "react-native"

// Jump rope on the Home (docs/cardio-rope.md). Since Upcoming Workouts
// (Federico 2026-12-12) its days are cards like any workout's, and Today on
// one of them is jump rope; the old cardio card is gone. This keeps what
// that card did: the invite until the athlete starts ("Now you can train
// cardio", hidden for a week with ×), the intro and the days-and-reminder
// page, the session itself, and the reminders kept in step.

const DISMISS_KEY = "cardio-invite-dismissed-at"
const DISMISS_DAYS = 7

// From the athlete's users row (cardioEnabled, cardioPlan) and their cardio_sessions.
export interface CardioData {
  enabled: boolean
  plan: CardioPlan | null
  sessions: CardioSessionRow[]
}

export interface CardioDay {
  invite: boolean
  // Jump rope days in the list: tomorrow to 7 days out.
  dates: string[]
  // Today's session while it's still to do (a jump rope day, and allowed: not
  // done, not right after yesterday's, the week not full).
  todo: TodaySession | null
  // Not a jump rope day, but allowed all the same: they can still go (the old
  // card's "Not a cardio day, but you can go"). An optional row on Today.
  extra: TodaySession | null
  doneToday: boolean
  // The session on a day; `short` = the fewer rounds of "Short on time".
  sessionOn: (day: string, short?: boolean) => TodaySession | null
  start: (short: boolean) => void
  openIntro: () => void
  openDays: () => void
  hideInvite: () => void
  // The intro and the session (full-screen pop-ups): render once, outside any other pop-up.
  host: ReactNode
}

// Jump rope's one way to make it shorter: the light week's share of the rounds.
export function cardioShortChoices(session: TodaySession | null): ShortChoice[] {
  const cut = session ? cardioShort(session) : null
  if (!cut) return []
  return [{
    label: `${cut.minutes} min`,
    minutes: cut.minutes,
    about: `About ${cut.minutes} min · ${cut.rounds} of ${cut.of} rounds`,
    kept: [],
    dropped: [],
  }]
}

export function useCardioDay({ userId, data, today, cantDays, onPlan, onDone }: {
  userId: string | null
  // Null until the users row has been read (offline: nothing read yet).
  data: CardioData | null
  today: string
  cantDays: string[]                 // jump rope days they said "I can't" to: no reminder
  onPlan: (plan: CardioPlan) => void // saved: show it at once
  onDone: () => void                 // a session closed: read again
}): CardioDay {
  const [dismissed, setDismissed] = useState(true)
  const [intro, setIntro] = useState<"off" | "full" | "days">("off")
  const [running, setRunning] = useState<{ short: boolean } | null>(null)

  useEffect(() => {
    AsyncStorage.getItem(DISMISS_KEY)
      .then((v) => setDismissed(!!v && Date.now() - Number(v) < DISMISS_DAYS * 86400000))
      .catch(() => setDismissed(false))
  }, [])

  const enabled = data?.enabled === true
  const plan = enabled ? data?.plan ?? null : null
  const committed = !!plan?.committedAt
  const sessionDates = useMemo(() => (data?.sessions ?? []).map((r) => r.date), [data?.sessions])

  // Every time the Home reads them: reminders only on days still to do, none
  // once it's off. Only on what was read: a failed read (offline) gives no
  // data, and the reminders already set stay.
  useEffect(() => {
    if (!data) return
    syncCardioReminders(enabled ? plan : null, today, sessionDates, cantDays)
  }, [data, enabled, plan, today, sessionDates, cantDays])

  const live = committed ? plan : null
  const dates = useMemo(() => (live ? cardioDates(live.days, today, UPCOMING_DAYS) : []), [live, today])
  const allowed = useMemo(() => {
    if (!live || !canTrainToday(today, sessionDates, !!live.state?.painCap).ok) return null
    return todaySession(live, today, false)
  }, [live, today, sessionDates])
  const ropeDay = !!live && live.days.includes(weekdayOf(today))
  const todo = ropeDay ? allowed : null
  const extra = ropeDay ? null : allowed

  async function commit(days: Weekday[], time: string) {
    if (!userId) return
    const next = commitPlan(plan, days, time, new Date().toISOString())
    try {
      await saveCardioPlan(userId, next)
      onPlan(next) // the reminders follow (the effect above)
      setIntro("off")
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again.")
    }
  }

  const host = enabled && userId ? (
    <>
      <CardioIntro
        visible={intro !== "off"}
        daysOnly={intro === "days"}
        initialDays={plan?.days}
        initialTime={plan?.reminderTime}
        hasTest={plan?.state == null && plan?.coachStartStep == null}
        onClose={() => setIntro("off")}
        onCommit={commit}
      />
      {plan && (
        <CardioSessionModal
          visible={!!running}
          userId={userId}
          plan={plan}
          short={running?.short}
          onClose={() => { setRunning(null); onDone() }}
          onSaved={onPlan}
        />
      )}
    </>
  ) : null

  return {
    invite: enabled && !committed && !dismissed,
    dates,
    todo,
    extra,
    doneToday: !!live && sessionDates.includes(today),
    sessionOn: (day, short = false) => (live ? todaySession(live, day, false, { short }) : null),
    start: (short) => setRunning({ short }),
    openIntro: () => setIntro("full"),
    openDays: () => setIntro("days"),
    hideInvite: () => {
      setDismissed(true)
      AsyncStorage.setItem(DISMISS_KEY, String(Date.now())).catch(() => {})
    },
    host,
  }
}
