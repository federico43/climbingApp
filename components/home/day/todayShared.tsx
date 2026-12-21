import { DayActions, DayResult, type ShortChoice } from "@/components/home/DayActions"
import { parseBlocks } from "@/components/LatestWorkoutCard"
import type { ProtocolRow } from "@/services/BoulderGraphService"
import type { TodaySession } from "@/utils/cardio"
import { alsoRows, alsoWithStatus, optionalCardioRow, type AlsoRow, type InfoOf } from "@/utils/dayHome"
import type { PlanWorkout, TodayView } from "@/utils/dayPlan"
import { dayStatusFor, shortVersion, type DayStatusEntry } from "@/utils/dayStatus"
import { CARDIO_PLACE, cardioMinutes, type UpcomingCard } from "@/utils/upcoming"
import type { DurationHistory } from "@/utils/workoutSummary"
import { View } from "react-native"
import type { CardStatus } from "./ComingUpPage"
import { MonoLink } from "./parts"

// What the athlete's Today and Upcoming workouts (DayHome.tsx) and the
// coach's read-only copy of them ("Their home", AthleteHomePreview.tsx) both
// draw from the athlete's rows.

// Under today's workout (or jump rope): what they told their coach, then "I
// can't today" / "Short on time"; homework also "Change the day".
export function TodayActions({ workout, blocks, history, today, entries, onEntries, short, onCant, onPickDay }: {
  workout: { $id: string; name: string }
  blocks: any[]
  history: DurationHistory
  today: string
  entries: DayStatusEntry[]
  onEntries: (entries: DayStatusEntry[]) => void
  short?: ShortChoice[]          // jump rope's
  onCant?: () => void            // homework: its own "I can't attend"
  onPickDay?: () => void         // homework: move it to another day
}) {
  const entry = dayStatusFor(entries, today, workout.$id)
  return (
    <>
      {entry && (
        <View style={{ marginBottom: 12 }}>
          <DayResult workout={workout} blocks={blocks} history={history} day={today} today={today} entry={entry} onEntries={onEntries} />
        </View>
      )}
      <DayActions
        workout={workout}
        blocks={blocks}
        history={history}
        day={today}
        today={today}
        entries={entries}
        onEntries={onEntries}
        short={short}
        onCant={onCant}
      />
      {onPickDay && !entry && (
        <MonoLink label="Change the day" onPress={onPickDay} style={{ marginTop: 16, alignSelf: "center" }} />
      )}
    </>
  )
}

// Also today: the rows with what they told their coach (Can't go hides
// Start), then jump rope: its row on one of its days, or the optional one
// on another day the plan allows.
export function todayAlso({ view, info, entries, today, history, ropeRow, extra }: {
  view: TodayView<PlanWorkout>
  info: InfoOf
  entries: DayStatusEntry[]
  today: string
  history: DurationHistory
  ropeRow: AlsoRow | null
  extra: TodaySession | null
}): AlsoRow[] {
  return [
    ...alsoRows(view, info).map((row) => {
      const w = row.item ? (row.workout as ProtocolRow | null) : null
      const e = w ? dayStatusFor(entries, today, w.$id) : null
      if (!w || !e) return row
      return alsoWithStatus(row, e.status === "cant"
        ? { kind: "cant" }
        : { kind: "short", minutes: shortVersion(parseBlocks(w), history, e.minutes ?? 0).minutes })
    }),
    ...(ropeRow ? [ropeRow] : extra ? [optionalCardioRow(cardioMinutes(extra), CARDIO_PLACE)] : []),
  ]
}

// What an Upcoming card shows of what they told their coach: struck through
// ("cant"), or the short version's minutes. `ref`: what it was saved under
// (a class with no workout has nothing).
export function cardStatus(card: UpcomingCard, ref: { $id: string } | null, entries: DayStatusEntry[], history: DurationHistory): CardStatus | null {
  const entry = ref ? dayStatusFor(entries, card.date, ref.$id) : null
  if (!entry) return null
  if (entry.status === "cant") return { kind: "cant" }
  const w = card.item?.workout as ProtocolRow | null | undefined
  const minutes = w ? shortVersion(parseBlocks(w), history, entry.minutes ?? 0).minutes : entry.minutes ?? 0
  return { kind: "short", minutes }
}
