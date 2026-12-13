import { DayActions, DayResult } from "@/components/home/DayActions"
import { HomeworkSection, type HomeworkControl } from "@/components/HomeworkSection"
import { parseBlocks } from "@/components/LatestWorkoutCard"
import type { ProtocolRow, SessionRow } from "@/services/BoulderGraphService"
import { saveDayStatus } from "@/services/dayStatus"
import { itemName, sheetLine } from "@/utils/dayHome"
import { relativeDay, type DayItem } from "@/utils/dayPlan"
import { dayStatusFor, shortVersion, type DayStatusEntry } from "@/utils/dayStatus"
import { dueByOf, shortDay } from "@/utils/homework"
import { isNetworkError } from "@/utils/network"
import { tasksAllowedFor } from "@/utils/sessionTasks"
import {
  CARDIO_NAME, CARDIO_PLACE, CARDIO_REF, cardioMinutes, cardioParts, homeworkToPick, sheetParts, sheetTotal, upcomingGroups,
  type PickCard, type UpcomingCard,
} from "@/utils/upcoming"
import { summarizeColumn, type DurationHistory } from "@/utils/workoutSummary"
import { openTasksIntro } from "@/components/SessionTasksIntro"
import { useRouter } from "expo-router"
import { useMemo, useRef, useState, type ReactNode } from "react"
import { Alert, View } from "react-native"
import { useComingUpPage, type CardStatus } from "./ComingUpPage"
import type { DayPage } from "./DayPager"
import { DaySheet, type SheetModel } from "./DaySheet"
import { DayTasks } from "./DayTasks"
import { cardioShortChoices, type CardioDay } from "./useCardioDay"

// Upcoming Workouts (Federico 2026-12-12, canvas JhbdXNLdUFyjF2xpwZAtKG):
// the page (ComingUpPage.tsx) and what its cards open. A card opens its day
// card (DaySheet): the blocks with what's in each and its minutes, a link
// (change this class / change the day / change days and reminder), "I can't
// that day" and "Short on time", and the next-session tasks on a climbing
// workout. Homework with no day opens its own card, with Pick a day. The
// line under the title opens the plan.

// iOS shows one pop-up at a time: a pop-up that lives outside the day card
// opens once the card's fade is over.
const AFTER_CLOSE_MS = 450

type Open =
  | { kind: "item"; item: DayItem<ProtocolRow> }
  | { kind: "cardio"; date: string }
  | { kind: "pick"; card: PickCard<ProtocolRow> }
  | { kind: "plan" }

const JUMP_ROPE = { $id: CARDIO_REF, name: CARDIO_NAME }

export function useUpcoming({
  today, items, history, entries, onEntries, sessions, homework, planLine, planDetail, cardio, onStart, onChanged,
}: {
  today: string
  items: DayItem<ProtocolRow>[]
  history: DurationHistory
  entries: DayStatusEntry[]
  onEntries: (entries: DayStatusEntry[]) => void
  sessions: SessionRow[]
  homework: ProtocolRow[]
  planLine: string | null     // "Week 4 of 6 · 19 days left"
  planDetail: ReactNode       // what that line opens (PlanSection)
  cardio: CardioDay
  onStart: (w: ProtocolRow) => void  // homework past its day: Start
  onChanged: () => void              // homework got a day: read again
}): {
  page: DayPage
  overlays: ReactNode
  // For Today: a row under Also today opens its day card; today's homework
  // can move to another day, or "I can't attend".
  openItem: (item: DayItem<ProtocolRow>) => void
  openCardio: (date: string) => void
  pickDay: (hw: ProtocolRow) => void
  cantAttend: (hw: ProtocolRow) => void
} {
  const router = useRouter()
  const [open, setOpen] = useState<Open | null>(null)
  const control = useRef<HomeworkControl | null>(null)

  const groups = useMemo(() => upcomingGroups(items, cardio.dates, today), [items, cardio.dates, today])
  const pick = useMemo(() => homeworkToPick(homework, sessions, today), [homework, sessions, today])
  // The next-session tasks ride on the day card of each climbing workout in
  // the list. With none there (no dated workouts, or none in the next 7
  // days) they sit under the list, so they can always be changed on the
  // Home (rule 2026-12-08).
  const tasksOnCards = useMemo(
    () => groups.some((g) => g.cards.some((c) => !!c.item?.workout && tasksAllowedFor(c.item.workout)))
      || pick.some((p) => tasksAllowedFor(p.workout)),
    [groups, pick],
  )

  const close = () => setOpen(null)
  const closeThen = (then: () => void) => {
    setOpen(null)
    setTimeout(then, AFTER_CLOSE_MS)
  }

  // What a card's "I can't" / "Short on time" was saved under (a class with no workout has none).
  const refOf = (card: UpcomingCard): { $id: string; name: string } | null =>
    card.item ? card.item.workout ?? null : JUMP_ROPE

  const statusOf = (card: UpcomingCard): CardStatus | null => {
    const ref = refOf(card)
    const entry = ref ? dayStatusFor(entries, card.date, ref.$id) : null
    if (!entry) return null
    if (entry.status === "cant") return { kind: "cant" }
    const w = card.item?.workout as ProtocolRow | null | undefined
    const minutes = w ? shortVersion(parseBlocks(w), history, entry.minutes ?? 0).minutes : entry.minutes ?? 0
    return { kind: "short", minutes }
  }

  async function undo(card: UpcomingCard) {
    const ref = refOf(card)
    if (!ref) return
    try {
      onEntries(await saveDayStatus({ day: card.date, today, ref: ref.$id, name: ref.name, status: "clear" }))
    } catch (e) {
      Alert.alert("Couldn't undo", isNetworkError(e) ? "No connection. Try again when you're online." : (e as Error).message)
    }
  }

  const page = useComingUpPage({
    groups,
    statusOf,
    pick,
    invite: cardio.invite,
    plan: planLine,
    onOpen: (card) => setOpen(card.item ? { kind: "item", item: card.item as DayItem<ProtocolRow> } : { kind: "cardio", date: card.date }),
    onUndo: undo,
    onPick: (card) => (card.action === "pick" ? control.current?.pick(card.workout as ProtocolRow) : onStart(card.workout as ProtocolRow)),
    onOpenPick: (card) => setOpen({ kind: "pick", card: card as PickCard<ProtocolRow> }),
    onPlan: () => setOpen({ kind: "plan" }),
    onInvite: cardio.openIntro,
    onHideInvite: cardio.hideInvite,
    footer: tasksOnCards ? null : <DayTasks />,
  })

  // The day card for what's open.
  let sheet: SheetModel | null = null
  let actions: ReactNode
  let extra: ReactNode
  const tasks = <DayTasks onHowItWorks={() => closeThen(openTasksIntro)} />

  if (open?.kind === "item") {
    const { item } = open
    const w = item.workout
    const blocks = w ? parseBlocks(w) : []
    const summary = summarizeColumn(blocks, history)
    const hw = w?.planPart === "homework" ? w : null
    sheet = {
      key: item.key,
      name: itemName(item),
      line: sheetLine(item, today),
      total: sheetTotal(blocks.length, summary.minutes),
      parts: sheetParts(summary),
      empty: w ? null : "Your coach will add the workout for this class.",
      link: item.atClass
        ? { label: "Change this class", onPress: () => { close(); router.push("/(tabs)/(buttonTabs)/schedule" as any) } }
        : hw
          ? { label: "Change the day", onPress: () => closeThen(() => control.current?.pick(hw)) }
          : null,
    }
    if (w) {
      const entry = dayStatusFor(entries, item.date, w.$id)
      actions = (
        <>
          {entry && (
            <View style={{ marginBottom: 12 }}>
              <DayResult workout={w} blocks={blocks} history={history} day={item.date} today={today} entry={entry} onEntries={onEntries} />
            </View>
          )}
          <DayActions
            workout={w}
            blocks={blocks}
            history={history}
            day={item.date}
            today={today}
            entries={entries}
            onEntries={onEntries}
            // Homework has its own "can't": tell the coach, then pick another day.
            onCant={hw ? () => closeThen(() => control.current?.decline(hw)) : undefined}
          />
        </>
      )
      if (tasksAllowedFor(w)) extra = tasks
    }
  } else if (open?.kind === "cardio") {
    const { date } = open
    const entry = dayStatusFor(entries, date, CARDIO_REF)
    const full = cardio.sessionOn(date)
    const shown = entry?.status === "short" ? cardio.sessionOn(date, true) : full
    sheet = {
      key: `cardio@${date}`,
      name: CARDIO_NAME,
      line: `${relativeDay(date, today)} · ${CARDIO_PLACE}`,
      total: shown ? `About ${cardioMinutes(shown)} min` : null,
      parts: shown ? cardioParts(shown) : [],
      link: { label: "Change days and reminder", onPress: () => closeThen(cardio.openDays) },
    }
    actions = (
      <>
        {entry && (
          <View style={{ marginBottom: 12 }}>
            <DayResult workout={JUMP_ROPE} blocks={[]} history={history} day={date} today={today} entry={entry} onEntries={onEntries} />
          </View>
        )}
        <DayActions
          workout={JUMP_ROPE}
          blocks={[]}
          history={history}
          day={date}
          today={today}
          entries={entries}
          onEntries={onEntries}
          short={cardioShortChoices(full)}
        />
      </>
    )
  } else if (open?.kind === "pick") {
    const { card } = open
    const w = card.workout
    const blocks = parseBlocks(w)
    const summary = summarizeColumn(blocks, history)
    sheet = {
      key: card.key,
      name: card.name,
      line: card.action === "pick" ? `${card.line} · due ${shortDay(dueByOf(w))}` : card.line,
      total: sheetTotal(blocks.length, summary.minutes),
      parts: sheetParts(summary),
      link: card.action === "pick"
        ? { label: "Pick a day", onPress: () => closeThen(() => control.current?.pick(w)) }
        : { label: "Start it now", onPress: () => closeThen(() => onStart(w)) },
    }
    if (tasksAllowedFor(w)) extra = tasks
  } else if (open?.kind === "plan") {
    sheet = { key: "plan", name: "Training plan", line: planLine ?? "", parts: [] }
    extra = planDetail
  }

  const overlays = (
    <>
      <DaySheet sheet={sheet} actions={actions} extra={extra} onClose={close} />
      {homework.length > 0 && (
        <HomeworkSection headless homework={homework} sessions={sessions} onStart={onStart} onChanged={onChanged} controlRef={control} />
      )}
    </>
  )
  return {
    page,
    overlays,
    openItem: (item) => setOpen({ kind: "item", item }),
    openCardio: (date) => setOpen({ kind: "cardio", date }),
    pickDay: (hw) => control.current?.pick(hw),
    cantAttend: (hw) => control.current?.decline(hw),
  }
}
