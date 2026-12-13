import { paperSheet, usePaperScope, useSheet } from "@/theme/paper/legacy"
import { Options, PaperSwitch, StartBar } from "@/components/paper"
import { PaperSheet } from "@/components/paper/PaperSheet"
import { SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { MonoLink, MonoText } from "@/components/home/day/parts"
import { font } from "@/theme/paper/tokens"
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
  const P = usePaperScope()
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

  // Paper (canvas "App screens in the Home style", batch 3b): a sheet on the
  // paper. Each day a row: its name in mono, its classes and On their own
  // as boxes (picked = ink); Where, the others in the class, the sentence of
  // what they'll see; Cancel and the ink bar at the bottom.
  if (P) {
    const box = (key: string, label: string, subs: string[], on: boolean, onPress: () => void, a11y: string) => (
      <Pressable
        key={key}
        onPress={onPress}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        accessibilityLabel={a11y}
        style={({ pressed }) => [s.pBox, { borderColor: on ? P.ink : P.outline, backgroundColor: on ? P.ink : "transparent", opacity: pressed && !on ? 0.6 : 1 }]}
      >
        <Text numberOfLines={1} style={[s.pBoxText, { color: on ? P.paper : P.ink }]}>{label}</Text>
        {subs.map((sub) => (
          <Text key={sub} numberOfLines={1} style={[s.pBoxSub, { color: on ? P.paper : P.muted, opacity: on ? 0.75 : 1 }]}>{sub}</Text>
        ))}
      </Pressable>
    )
    const barSub = !chosen ? undefined
      : chosen.plannedClassStart != null ? `The ${clockLabel(chosen.plannedClassStart)} class`
        : place === "home" ? "On their own · home" : `On their own · ${GYM_NAME}`
    return (
      <PaperSheet
        visible={visible}
        onClose={onClose}
        title="Add to a class"
        sub={`${workoutName} · ${first}'s days`}
        footer={
          <View style={s.pFooter}>
            <Pressable onPress={onClose} accessibilityRole="button" style={({ pressed }) => [s.pCancel, { borderColor: P.outline, opacity: pressed ? 0.6 : 1 }]}>
              <Text style={[s.pCancelText, { color: P.ink }]}>Cancel</Text>
            </Pressable>
            <StartBar
              style={{ flex: 1 }}
              label={confirmLabel}
              sub={barSub}
              icon="checkmark"
              disabled={!chosen || busy}
              onPress={() => chosen && onConfirm({ planned: chosen, replaceId: conflict?.$id ?? null, alsoIds: also ? others : [] })}
            />
          </View>
        }
      >
        <View style={{ marginTop: 14 }}>
          {loading && <ActivityIndicator style={{ marginVertical: 18 }} color={P.ink} />}
          {!!error && <Text style={s.error}>{error}</Text>}
          {!loading && days.map((d, i) => (
            <View key={d.date} style={[s.pDay, i > 0 && { borderTopWidth: 1, borderTopColor: P.hairline }]}>
              <MonoText color={P.ink} style={{ width: 54 }}>{d.date === today ? "Today" : `${weekdayShort(d.date)} ${Number(d.date.slice(8))}`}</MonoText>
              <View style={s.pDayItems}>
                {d.classes.map((c) => box(
                  `c${c.start}`,
                  `${clockLabel(c.start)} · ${GYM_NAME}`,
                  c.workout && c.workout.$id !== movingId ? [`+ ${c.workout.name}`] : [],
                  isPicked(d.date, c),
                  () => setPick(plannedOf(d.date, c)),
                  `${clockLabel(c.start)} class on ${d.date}`,
                ))}
                {d.classes.length === 0 && <MonoText style={s.pFree}>Free</MonoText>}
                {box(
                  "own",
                  "On their own",
                  d.own.filter((w) => w.$id !== movingId).map((w) => `+ ${w.name}`),
                  isPicked(d.date, null),
                  () => setPick(plannedOf(d.date, null, place)),
                  `On their own on ${d.date}`,
                )}
              </View>
            </View>
          ))}
          {!loading && <MonoLink label="Show next week" onPress={() => setPages((p) => p + 1)} style={{ marginTop: 12 }} />}
        </View>

        {chosen?.plannedClassStart == null && !!chosen && (
          <View style={s.pSetting}>
            <SettingName>Where</SettingName>
            <Options
              label="Where"
              options={(["home", "gym"] as Place[]).map((p) => ({ key: p, label: p === "home" ? "Home" : GYM_NAME }))}
              value={place}
              onChange={setPlace}
              style={{ marginTop: 10 }}
            />
          </View>
        )}
        {others.length > 0 && (
          <View style={[s.pSetting, s.pSettingRow]}>
            <View style={{ flex: 1 }}>
              <SettingName>{`Also for the ${others.length} other${others.length !== 1 ? "s" : ""} in this class`}</SettingName>
              <SettingHelp>{`They get their own copy of ${workoutName}.`}</SettingHelp>
            </View>
            <PaperSwitch value={also} onValueChange={setAlso} label="Also for the others in this class" />
          </View>
        )}
        {!!chosen && (
          <Text style={[s.pSentence, { color: P.ink, borderTopColor: P.hairline }]}>
            {first} sees {workoutName} on <Text style={{ fontFamily: font.black }}>{relativeDay(chosen.plannedDate, today).toLowerCase()}, {plannedLabel(chosen)}</Text>.
          </Text>
        )}
        {/* Not while a move is saving: the two writes would race. */}
        {!!onRemove && !!current && <MonoLink label="Remove the date" onPress={() => { if (!busy) onRemove() }} style={{ marginTop: 14, opacity: busy ? 0.4 : 1 }} />}
      </PaperSheet>
    )
  }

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
  // Paper sheet (canvas batch 3b).
  pDay: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  pDayItems: { flex: 1, flexDirection: "row", gap: 8 },
  pBox: { flex: 1, minWidth: 0, minHeight: 46, borderRadius: 14, borderWidth: 1.5, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 6, gap: 1 },
  pBoxText: { fontFamily: font.bold, fontSize: 13 },
  pBoxSub: { fontFamily: font.mono, fontSize: 8.5, letterSpacing: 0.8, textTransform: "uppercase" },
  pFree: { flex: 1, paddingLeft: 12 },
  pSetting: { marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.border },
  pSettingRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  pSentence: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, fontFamily: font.body, fontSize: 15, lineHeight: 21 },
  pFooter: { flexDirection: "row", alignItems: "center", gap: 10 },
  pCancel: { width: 110, height: 64, borderRadius: 32, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  pCancelText: { fontFamily: font.bold, fontSize: 17 },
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
