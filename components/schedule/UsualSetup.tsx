import { CLASS_STARTS, GymClass, WEEK_DAYS, formatTime, parseSlot, slotKey, usualDayOk } from "@/utils/classSchedule"
import { K as C, KF } from "@/components/schedule/calTheme"
import { Ionicons } from "@expo/vector-icons"
import { useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

// Shown instead of the week before the athlete has a usual schedule (and from
// "Change"): first "same days every week?", then the days and the time of each.
export function UsualSetup({
  initial,
  classes,
  busy,
  askFirst,
  onNo,
  onSave,
  onCancel,
}: {
  initial: string[]                 // usual classes already saved, "day@start"
  classes: GymClass[]               // the week's classes, to suggest their times
  busy: boolean
  askFirst: boolean                 // start on the yes / no question
  onNo: () => void
  onSave: (slots: string[]) => void
  onCancel?: () => void
}) {
  const [step, setStep] = useState<"ask" | "pick">(askFirst ? "ask" : "pick")
  // day → start (null until a time is picked)
  const [picked, setPicked] = useState<Record<number, number | null>>(() => {
    const out: Record<number, number | null> = {}
    for (const s of initial.map(parseSlot)) if (s) out[s.day] = s.start
    return out
  })
  const days = Object.keys(picked).map(Number).sort((a, b) => a - b)
  const timesOn = (day: number) => [...new Set(classes.filter((c) => c.day === day).map((c) => c.start))].sort((a, b) => a - b)

  const toggleDay = (day: number) => {
    if (day in picked) {
      const next = { ...picked }
      delete next[day]
      return setPicked(next)
    }
    if (!usualDayOk(days, day)) return
    setPicked({ ...picked, [day]: timesOn(day)[0] ?? null })
  }
  const ready = days.length > 0 && days.every((d) => picked[d] != null)

  if (step === "ask") {
    return (
      <ScrollView contentContainerStyle={s.wrap}>
        <View style={s.icon}><Ionicons name="calendar" size={36} color={C.ink} /></View>
        <Text style={s.title}>Your class schedule</Text>
        <Text style={s.lead}>Do you go to class on the same days and times every week?</Text>
        <Pressable style={({ pressed }) => [s.choice, s.choiceYes, pressed && { opacity: 0.85 }]} onPress={() => setStep("pick")}>
          <Text style={[s.choiceTitle, { color: C.onInk }]}>Yes, I have a fixed schedule</Text>
          <Text style={[s.choiceText, { color: "rgba(246,243,237,0.75)" }]}>Pick your days and times once. You&apos;re signed up every week.</Text>
        </Pressable>
        <Pressable style={({ pressed }) => [s.choice, pressed && { opacity: 0.85 }]} onPress={onNo}>
          <Text style={s.choiceTitle}>No, it changes every week</Text>
          <Text style={s.choiceText}>Pick your classes week by week in the calendar.</Text>
        </Pressable>
      </ScrollView>
    )
  }

  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Text style={s.title}>Your fixed schedule</Text>
      <Text style={s.lead}>1. Pick your days (1 to 3, with a rest day between them)</Text>
      <View style={s.days}>
        {WEEK_DAYS.map((label, day) => {
          const on = day in picked
          const off = !on && !usualDayOk(days, day)
          return (
            <Pressable key={day} disabled={off} onPress={() => toggleDay(day)} style={[s.day, on && s.dayOn, off && { opacity: 0.3 }]}>
              <Text style={[s.dayText, on && s.dayTextOn]}>{label}</Text>
            </Pressable>
          )
        })}
      </View>

      {days.length > 0 && <Text style={s.lead}>2. Pick the time of each day</Text>}
      {days.map((day) => {
        const coach = timesOn(day)
        const rest = CLASS_STARTS.filter((t) => !coach.includes(t))
        return (
          <View key={day} style={s.dayBox}>
            <Text style={s.dayName}>{DAY_NAMES[day]}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.times}>
              {[...coach, ...rest].map((t, i) => {
                const on = picked[day] === t
                const isClass = i < coach.length
                return (
                  <Pressable key={t} onPress={() => setPicked({ ...picked, [day]: t })} style={[s.time, isClass && s.timeClass, on && s.timeOn]}>
                    <Text style={[s.timeText, on && s.dayTextOn]}>{formatTime(t)}</Text>
                    {isClass && <Text style={[s.timeTag, on && s.dayTextOn]}>class</Text>}
                  </Pressable>
                )
              })}
            </ScrollView>
          </View>
        )
      })}
      {days.length > 0 && !!classes.length && (
        <Text style={s.note}>Times marked &quot;class&quot; are this week&apos;s classes. If your coach has no class at your time, we&apos;ll show you the ones there are.</Text>
      )}

      <Pressable
        disabled={!ready || busy}
        onPress={() => onSave(days.map((d) => slotKey({ day: d, start: picked[d]! })))}
        style={({ pressed }) => [s.save, (!ready || busy) && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
      >
        {busy ? <ActivityIndicator color={C.onInk} /> : <Text style={s.saveText}>Save my schedule</Text>}
      </Pressable>
      {askFirst ? (
        <Pressable style={s.back} onPress={() => setStep("ask")}><Text style={s.backText}>Back</Text></Pressable>
      ) : onCancel ? (
        <Pressable style={s.back} onPress={onCancel}><Text style={s.backText}>Cancel</Text></Pressable>
      ) : null}
    </ScrollView>
  )
}

// Paper (restyle 4a): §5 form looks. Picks are ink, the rest outlined.
const s = StyleSheet.create({
  wrap: { paddingHorizontal: 24, paddingTop: 12, paddingBottom: 32, gap: 14 },
  icon: {
    width: 72, height: 72, borderRadius: 36, alignSelf: "center", alignItems: "center", justifyContent: "center",
    borderWidth: 1.5, borderColor: C.outline, marginTop: 8,
  },
  title: { fontFamily: KF.bold, fontSize: 26, lineHeight: 30, color: C.ink },
  lead: { fontFamily: KF.bold, fontSize: 17, color: C.ink, lineHeight: 22 },
  choice: { borderWidth: 1.5, borderColor: C.outline, borderRadius: 16, padding: 18, gap: 4 },
  choiceYes: { backgroundColor: C.ink, borderColor: C.ink },
  choiceTitle: { fontFamily: KF.bold, fontSize: 17, color: C.ink },
  choiceText: { fontFamily: KF.body, fontSize: 14, color: C.textMuted, lineHeight: 19 },
  days: { flexDirection: "row", gap: 6 },
  day: {
    flex: 1, alignItems: "center", justifyContent: "center", height: 46, borderRadius: 14,
    borderWidth: 1.5, borderColor: C.outline,
  },
  dayOn: { backgroundColor: C.ink, borderColor: C.ink },
  dayText: { fontFamily: KF.bold, fontSize: 13, color: C.ink },
  dayTextOn: { color: C.onInk },
  dayBox: { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 12, gap: 10 },
  dayName: { fontFamily: KF.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: C.ink },
  times: { gap: 8 },
  time: {
    minWidth: 64, alignItems: "center", justifyContent: "center", minHeight: 46, paddingHorizontal: 10, borderRadius: 14,
    borderWidth: 1.5, borderColor: C.outline,
  },
  timeClass: { borderColor: C.ink },
  timeOn: { backgroundColor: C.ink, borderColor: C.ink },
  timeText: { fontFamily: KF.bold, fontSize: 15, color: C.ink, fontVariant: ["tabular-nums"] },
  timeTag: { fontFamily: KF.mono, fontSize: 8.5, letterSpacing: 0.8, textTransform: "uppercase", color: C.greenText, marginTop: 1 },
  note: { fontFamily: KF.body, fontSize: 13, color: C.textMuted, lineHeight: 18 },
  save: { backgroundColor: C.ink, borderRadius: 32, minHeight: 64, justifyContent: "center", alignItems: "center", marginTop: 6 },
  saveText: { fontFamily: KF.bold, fontSize: 17, color: C.onInk },
  back: { alignItems: "center", paddingVertical: 10 },
  backText: { fontFamily: KF.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: C.ink, textDecorationLine: "underline" },
})
