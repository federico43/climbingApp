import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { listDatedWorkouts, type AppUser, type ProtocolRow } from "@/services/BoulderGraphService"
import { loadWeek } from "@/services/classSchedule"
import {
  conflictOf, dayOptions, othersOnClass, plannedLabel, plannedOf, slotsOfWeek, weekStartsFor,
  type DatedWorkout, type Planned,
} from "@/utils/assignWorkout"
import { GYM_NAME, clockLabel, relativeDay, weekdayShort, type Place } from "@/utils/dayPlan"
import { localDateStr } from "@/utils/planRotation"
import { useEffect, useMemo, useState } from "react"
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// "Add to a class": the athlete's next days with their classes (the coach's
// weekly calendar), or any day on their own at Home / the gym. Version B of
// the canvas "Athlete Plan Screen" (Desk3b). The workout is saved by the
// caller; this only picks the day (docs/assign-workout.md).

export interface AssignResult {
  planned: Planned
  // A workout already on that slot, to take off its day (the coach said replace).
  replaceId: string | null
  // Other athletes signed up to the same class, when "Also for the others" is on.
  alsoIds: string[]
}

const DAYS_PER_PAGE = 7

export function AssignPanel({
  visible, athlete, workoutName, current, movingId, busy, onClose, onConfirm, onRemove,
}: {
  visible: boolean
  athlete: AppUser
  workoutName: string
  // Where the workout is now (change it), if it already has a day.
  current?: Planned | null
  // That workout's id, so moving it isn't a conflict with itself.
  movingId?: string
  busy?: boolean
  onClose: () => void
  onConfirm: (r: AssignResult) => void
  onRemove?: () => void
}) {
  const s = useSheet(sheet)
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const today = localDateStr(new Date())
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [slots, setSlots] = useState<{ id: string; date: string; start: number }[]>([])
  const [rosters, setRosters] = useState<Record<string, string[]>>({})   // class id → everyone on the class
  const [dated, setDated] = useState<DatedWorkout[]>([])
  const [pick, setPick] = useState<Planned | null>(current ?? null)
  const [place, setPlace] = useState<Place>(current?.plannedClassStart == null && current?.place === "gym" ? "gym" : "home")
  const [also, setAlso] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    setPick(current ?? null)
    setAlso(false)
    setPages(1)
  }, [visible, current])

  useEffect(() => {
    if (!visible) return
    let alive = true
    setLoading(true)
    setError(null)
    const weeks = weekStartsFor(today, DAYS_PER_PAGE * pages)
    Promise.all([
      Promise.all(weeks.map((w) => loadWeek(w))),
      listDatedWorkouts(athlete.$id, today),
    ]).then(([ws, rows]) => {
      if (!alive) return
      const mine: { id: string; date: string; start: number }[] = []
      const rost: Record<string, string[]> = {}
      ws.forEach((w) => {
        mine.push(...slotsOfWeek(w.weekStart, w.classes, athlete.$id))
        w.classes.forEach((c) => { rost[c.id] = c.roster })
      })
      setSlots(mine)
      setRosters(rost)
      setDated(rows.map((r: ProtocolRow) => ({ $id: r.$id, name: r.name, plannedDate: r.plannedDate, plannedClassStart: r.plannedClassStart, place: r.place, classId: r.classId })))
    }).catch((e) => alive && setError(e?.message ?? "Couldn't load their classes."))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [visible, athlete.$id, pages, today])

  const days = useMemo(() => dayOptions(today, DAYS_PER_PAGE * pages, slots, dated), [today, pages, slots, dated])

  const chosen: Planned | null = pick ? (pick.plannedClassStart == null ? plannedOf(pick.plannedDate, null, place) : pick) : null
  const conflict = chosen ? conflictOf(chosen, dated, movingId) : null
  const others = chosen?.plannedClassStart != null
    ? othersOnClass(chosen.classId ? rosters[chosen.classId] ?? [] : [], athlete.$id)
    : []
  const first = athlete.username?.trim().split(/\s+/)[0] ?? "the athlete"

  const confirmLabel = busy ? "Saving…"
    : !chosen ? "Pick a day"
    : conflict ? `Replace ${conflict.name}`
    : chosen.plannedClassStart != null ? `Add to ${weekdayShort(chosen.plannedDate)} ${Number(chosen.plannedDate.slice(8))} class`
    : `Add to ${weekdayShort(chosen.plannedDate)} ${Number(chosen.plannedDate.slice(8))}`

  // A class by its id (an older pick without one: by its time); own time by date.
  const isPicked = (date: string, cls: { id: string; start: number } | null) =>
    !!pick && pick.plannedDate === date && (cls
      ? (pick.classId ? pick.classId === cls.id : pick.plannedClassStart === cls.start)
      : pick.plannedClassStart == null)

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[s.backdrop, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]} onPress={onClose}>
        <Pressable style={[s.card, { maxHeight: height - insets.top - insets.bottom - 24 }]} onPress={() => {}}>
          <Text style={s.title}>Add to a class</Text>
          <Text style={s.sub}>{workoutName} · {first}&apos;s days</Text>

          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingBottom: 4 }}>
            {loading && <ActivityIndicator style={{ marginVertical: 18 }} />}
            {!!error && <Text style={s.error}>{error}</Text>}
            {!loading && days.map((d) => (
              <View key={d.date} style={s.dayRow}>
                <Text style={s.dayName}>{d.date === today ? "Today" : `${weekdayShort(d.date)} ${Number(d.date.slice(8))}`}</Text>
                <View style={s.dayItems}>
                  {d.classes.map((c) => (
                    <Pressable
                      key={c.start}
                      style={[s.pill, isPicked(d.date, c) && s.pillSel]}
                      onPress={() => setPick(plannedOf(d.date, c))}
                      accessibilityRole="button"
                      accessibilityLabel={`${clockLabel(c.start)} class on ${d.date}`}
                    >
                      <Text style={[s.pillText, isPicked(d.date, c) && s.pillTextSel]}>
                        {clockLabel(c.start)} · Class at {GYM_NAME}
                      </Text>
                      {!!c.workout && c.workout.$id !== movingId && (
                        <Text style={[s.pillSub, isPicked(d.date, c) && s.pillTextSel]}>+ {c.workout.name}</Text>
                      )}
                    </Pressable>
                  ))}
                  {d.classes.length === 0 && <Text style={s.free}>Free</Text>}
                  <Pressable
                    style={[s.pill, s.pillOwn, isPicked(d.date, null) && s.pillSel]}
                    onPress={() => setPick(plannedOf(d.date, null, place))}
                    accessibilityRole="button"
                    accessibilityLabel={`On their own on ${d.date}`}
                  >
                    <Text style={[s.pillText, isPicked(d.date, null) && s.pillTextSel]}>On their own</Text>
                    {d.own.filter((w) => w.$id !== movingId).map((w) => (
                      <Text key={w.$id} style={[s.pillSub, isPicked(d.date, null) && s.pillTextSel]}>+ {w.name}</Text>
                    ))}
                  </Pressable>
                </View>
              </View>
            ))}
            {!loading && (
              <Pressable style={s.more} onPress={() => setPages((p) => p + 1)} accessibilityRole="button">
                <Text style={s.moreText}>Show next week</Text>
              </Pressable>
            )}
          </ScrollView>

          {chosen?.plannedClassStart == null && !!chosen && (
            <View style={s.placeRow}>
              <Text style={s.placeLabel}>Where</Text>
              {(["home", "gym"] as Place[]).map((p) => (
                <Pressable key={p} style={[s.pill, place === p && s.pillSel]} onPress={() => setPlace(p)} accessibilityRole="button">
                  <Text style={[s.pillText, place === p && s.pillTextSel]}>{p === "home" ? "Home" : GYM_NAME}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {others.length > 0 && (
            <View style={s.alsoRow}>
              <Text style={[s.sub, { flex: 1, marginBottom: 0 }]}>Also for the {others.length} other{others.length !== 1 ? "s" : ""} in this class</Text>
              <Switch value={also} onValueChange={setAlso} accessibilityLabel="Also for the others in this class" />
            </View>
          )}
          {!!chosen && (
            <Text style={s.sub}>
              {first} sees {workoutName} on {relativeDay(chosen.plannedDate, today).toLowerCase()}, {plannedLabel(chosen)}.
            </Text>
          )}

          <View style={s.actions}>
            <Pressable style={s.ghost} onPress={onClose} accessibilityRole="button"><Text style={s.ghostText}>Cancel</Text></Pressable>
            {!!onRemove && !!current && (
              <Pressable style={s.ghost} onPress={onRemove} disabled={busy} accessibilityRole="button"><Text style={s.ghostText}>Remove date</Text></Pressable>
            )}
            <Pressable
              style={[s.confirm, (!chosen || busy) && { opacity: 0.5 }]}
              disabled={!chosen || busy}
              onPress={() => chosen && onConfirm({ planned: chosen, replaceId: conflict?.$id ?? null, alsoIds: also ? others : [] })}
              accessibilityRole="button"
            >
              <Text style={s.confirmText}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const sheet = paperSheet((C) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  card: { width: "100%", maxWidth: 460, backgroundColor: C.surface, borderRadius: 18, padding: 20, gap: 8 },
  title: { fontSize: 18, fontWeight: "800", color: C.textPrimary },
  sub: { fontSize: 13, color: C.textSecondary, marginBottom: 4 },
  error: { fontSize: 13, color: C.textSecondary },
  dayRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dayName: { width: 52, paddingTop: 12, fontSize: 13, fontWeight: "800", color: C.textPrimary },
  dayItems: { flex: 1, gap: 6 },
  pill: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, justifyContent: "center", backgroundColor: C.surfaceHigh, borderWidth: 1, borderColor: C.border },
  pillOwn: { backgroundColor: "transparent" },
  pillSel: { backgroundColor: C.green, borderColor: C.green },
  pillText: { fontSize: 14, fontWeight: "700", color: C.textSecondary },
  pillTextSel: { color: C.bg },
  pillSub: { fontSize: 12, color: C.textSecondary, marginTop: 1 },
  free: { fontSize: 13, color: C.textSecondary, paddingVertical: 2 },
  more: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  moreText: { fontSize: 14, fontWeight: "700", color: C.textPrimary, textDecorationLine: "underline" },
  placeRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  placeLabel: { fontSize: 13, fontWeight: "800", color: C.textPrimary, marginRight: 4 },
  alsoRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  ghost: { minHeight: 48, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  ghostText: { fontSize: 14, fontWeight: "700", color: C.textSecondary },
  confirm: { flex: 1, minHeight: 48, backgroundColor: C.green, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  confirmText: { fontSize: 15, fontWeight: "800", color: C.bg },
}))
