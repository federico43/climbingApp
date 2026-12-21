import { K as C, KF } from "@/components/schedule/calTheme"
import {
  createProtocol, listAthleteTemplates, listClassWorkouts, listLibraryWorkouts, setProtocolPlanned, type ProtocolRow,
} from "@/services/BoulderGraphService"
import { plannedOf } from "@/utils/assignWorkout"
import { classWorkoutRows, libraryCopyPlan, pickableOwnWorkouts } from "@/utils/classWorkouts"
import { Ionicons } from "@expo/vector-icons"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native"

// The workout on a class, in the coach's weekly calendar (Federico,
// 2026-12-10: "link by class, from both sides"). Each athlete in the class
// with the workout they do there; add one from their own workouts or the
// library, or the same library workout for everyone. The link is
// protocol.classId (utils/dayPlan.ts), so it follows the class if it moves.

type Picking = { athleteId: string | null } | null   // null athleteId = everyone

export function ClassWorkouts({
  classId, date, start, names, ids, editable,
}: {
  classId: string
  date: string            // the class's day, "YYYY-MM-DD"
  start: number
  names: string[]         // roster names, same order as ids
  ids: string[]
  editable: boolean
}) {
  const [rows, setRows] = useState<ProtocolRow[] | null>(null)
  const [picking, setPicking] = useState<Picking>(null)
  const [options, setOptions] = useState<{ own: ProtocolRow[]; library: ProtocolRow[] } | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(() => {
    listClassWorkouts(classId).then(setRows).catch(() => setRows([]))
  }, [classId])
  useEffect(() => { setRows(null); setPicking(null); reload() }, [reload])

  // Load what can be picked when the picker opens.
  useEffect(() => {
    if (!picking) return
    let alive = true
    setOptions(null)
    Promise.all([
      picking.athleteId ? listAthleteTemplates(picking.athleteId, { migrate: false }) : Promise.resolve([]),
      listLibraryWorkouts().catch(() => [] as ProtocolRow[]),
    ]).then(([own, library]) => {
      if (alive) setOptions({ own: pickableOwnWorkouts(own, classId), library })
    }).catch(() => alive && setOptions({ own: [], library: [] }))
    return () => { alive = false }
  }, [picking, classId])

  const planned = plannedOf(date, { id: classId, start })
  const lines = classWorkoutRows(ids, names, rows ?? [])

  async function run(job: () => Promise<void>) {
    setBusy(true)
    try { await job() } catch (e: any) {
      const m = String(e?.message ?? "")
      Alert.alert("Couldn't save", /attribute|column|unknown/i.test(m)
        ? "The class columns don't exist yet. Run scripts/day-plan/create-columns.mjs --apply first."
        : m || "Try again.")
    } finally {
      setBusy(false)
      setPicking(null)
      reload()
    }
  }

  // One athlete: one of their own workouts moves onto this class (off any
  // other day), or a library workout is copied to them. What they had here
  // loses the class (it isn't deleted).
  const pickFor = (athleteId: string, w: ProtocolRow, fromLibrary: boolean) => run(async () => {
    for (const old of (rows ?? []).filter((r) => r.athleteId === athleteId && r.$id !== w.$id)) await setProtocolPlanned(old.$id, null)
    if (fromLibrary) {
      await createProtocol({ name: w.name, blocks: JSON.parse(w.blocks ?? "[]"), athleteId, source: "coach", planned })
    } else {
      await setProtocolPlanned(w.$id, planned)
    }
  })

  // Everyone: a copy of the library workout each; what they had here loses the class.
  const pickForAll = (w: ProtocolRow) => {
    const { replace, to } = libraryCopyPlan(ids, rows ?? [])
    const go = () => run(async () => {
      for (const id of replace) await setProtocolPlanned(id, null)
      const blocks = JSON.parse(w.blocks ?? "[]")
      for (const athleteId of to) await createProtocol({ name: w.name, blocks, athleteId, source: "coach", planned })
    })
    if (replace.length === 0) return go()
    Alert.alert(`Replace ${replace.length} workout${replace.length === 1 ? "" : "s"}?`, "They come off this class but aren't deleted.", [
      { text: "Cancel", style: "cancel" },
      { text: "Replace", onPress: () => { void go() } },
    ])
  }

  const remove = (r: ProtocolRow, name: string) => Alert.alert(`Take ${r.name} off this class?`, `${name} keeps the workout, with no day.`, [
    { text: "Cancel", style: "cancel" },
    { text: "Take off", style: "destructive", onPress: () => { void run(() => setProtocolPlanned(r.$id, null).then(() => {})) } },
  ])

  return (
    <View style={{ gap: 6 }}>
      <Text style={s.title}>Workout</Text>
      {rows === null && <ActivityIndicator color={C.textSecondary} />}
      {rows !== null && lines.length === 0 && <Text style={s.muted}>No athletes in this class yet.</Text>}
      {rows !== null && lines.map((l) => (
        <View key={l.athleteId} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>{l.name}</Text>
            <Text style={[s.sub, !l.workout && s.muted]} numberOfLines={1}>{l.workout ? l.workout.name : "No workout"}</Text>
          </View>
          {editable && (l.workout ? (
            <Pressable hitSlop={10} disabled={busy} onPress={() => remove(l.workout!, l.name)} accessibilityLabel={`Take ${l.workout.name} off this class`} style={s.icon}>
              <Ionicons name="close-circle" size={22} color={C.textMuted} />
            </Pressable>
          ) : (
            <Pressable disabled={busy} onPress={() => setPicking({ athleteId: l.athleteId })} style={s.add} accessibilityRole="button" accessibilityLabel={`Add a workout for ${l.name}`}>
              <Text style={s.addText}>Add</Text>
            </Pressable>
          ))}
        </View>
      ))}
      {editable && lines.length > 1 && !picking && (
        <Pressable disabled={busy} onPress={() => setPicking({ athleteId: null })} style={s.all} accessibilityRole="button">
          <Ionicons name="people-outline" size={18} color={C.ink} />
          <Text style={s.allText}>Same workout for everyone</Text>
        </Pressable>
      )}

      {picking && (
        <View style={s.picker}>
          <View style={s.pickerHead}>
            <Text style={[s.name, { flex: 1 }]}>
              {picking.athleteId ? `For ${lines.find((l) => l.athleteId === picking.athleteId)?.name ?? "them"}` : "For everyone (a copy each)"}
            </Text>
            <Pressable onPress={() => setPicking(null)} hitSlop={10} accessibilityLabel="Close"><Ionicons name="close" size={20} color={C.textSecondary} /></Pressable>
          </View>
          {(!options || busy) && <ActivityIndicator color={C.textSecondary} />}
          {options && !busy && (
            <>
              {!!picking.athleteId && options.own.length > 0 && <Text style={s.group}>Their workouts</Text>}
              {!!picking.athleteId && options.own.map((w) => (
                <Pressable key={w.$id} style={s.opt} onPress={() => pickFor(picking.athleteId!, w, false)} accessibilityRole="button">
                  <Text style={s.optText} numberOfLines={1}>{w.name}</Text>
                  {!!w.plannedDate && <Text style={s.muted}>Moves it from {w.plannedDate}</Text>}
                </Pressable>
              ))}
              {options.library.length > 0 && <Text style={s.group}>Library</Text>}
              {options.library.map((w) => (
                <Pressable
                  key={w.$id}
                  style={s.opt}
                  onPress={() => (picking.athleteId ? pickFor(picking.athleteId, w, true) : pickForAll(w))}
                  accessibilityRole="button"
                >
                  <Text style={s.optText} numberOfLines={1}>{w.name}</Text>
                </Pressable>
              ))}
              {options.own.length === 0 && options.library.length === 0 && <Text style={s.muted}>No workouts to pick. Build one from the athlete&apos;s page.</Text>}
            </>
          )}
        </View>
      )}
    </View>
  )
}

const s = StyleSheet.create({
  title: { fontFamily: KF.mono, fontSize: 10.5, color: C.ink, textTransform: "uppercase", letterSpacing: 1.4, paddingBottom: 6, borderBottomWidth: 1.5, borderBottomColor: C.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, borderTopWidth: 1, borderTopColor: C.border },
  name: { fontFamily: KF.bold, fontSize: 15, color: C.ink },
  sub: { fontFamily: KF.body, fontSize: 13, color: C.textMuted },
  muted: { fontFamily: KF.body, fontSize: 13, color: C.textMuted },
  icon: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  add: { height: 34, paddingHorizontal: 13, borderRadius: 17, borderWidth: 1.5, borderColor: C.outline, alignItems: "center", justifyContent: "center" },
  addText: { fontFamily: KF.bold, fontSize: 13, color: C.ink },
  all: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  allText: { fontFamily: KF.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: C.ink, textDecorationLine: "underline" },
  picker: { gap: 6, paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.border },
  pickerHead: { flexDirection: "row", alignItems: "center" },
  group: { fontFamily: KF.mono, fontSize: 10, color: C.textMuted, textTransform: "uppercase", letterSpacing: 1.2, marginTop: 6 },
  opt: { minHeight: 46, justifyContent: "center", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1.5, borderColor: C.outline },
  optText: { fontFamily: KF.bold, fontSize: 15, color: C.ink },
})
