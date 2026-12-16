import { paperSheet, useC, usePaperScope, useSheet, type Palette } from "@/theme/paper/legacy"
import { HomeworkCoachSheet } from "@/components/HomeworkCoachSheet"
import { cardSheet } from "@/components/coach/styles"
import { ProtocolRow, SessionRow } from "@/services/BoulderGraphService"
import { HOMEWORK_STATE_LABEL, dueByOf, homeworkStatus, leftByAthlete, shortDay, type HomeworkState } from "@/utils/homework"
import { extraSessionOf, weekdaysLabel } from "@/utils/extraSession"
import { addDays, localDateStr } from "@/utils/planRotation"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"

// "Left by athlete on Wed 5 Nov · 1 of 3 rounds done" — homework the
// athlete left mid-workout themselves (utils/homework.ts leftByAthlete).
function LeftByAthlete({ hw }: { hw: ProtocolRow }) {
  const styles = useSheet(stylesSheet)
  const left = leftByAthlete(hw)
  if (!left) return null
  return (
    <Text style={styles.left}>
      Left by athlete on {shortDay(left.on)}
      {left.roundsDone ? ` · ${left.roundsDone} round${left.roundsDone !== 1 ? "s" : ""} done that day` : ""}
    </Text>
  )
}

// "Extra session on their own · Sat or Sun" (utils/extraSession.ts).
function ExtraSessionLine({ hw }: { hw: ProtocolRow }) {
  const styles = useSheet(stylesSheet)
  const extra = extraSessionOf(hw)
  if (!extra) return null
  return <Text style={styles.left}>Extra session on their own · {weekdaysLabel(extra.days)}</Text>
}

const STATE_COLOR = (C: Palette): Record<HomeworkState, string> => ({
  not_scheduled: C.textMuted,
  scheduled: C.textPrimary,
  missed: C.yellow,
  cant_attend: C.red,
  overdue: C.red,
  done: C.green,
})

// The athlete's homework: pending first, then the last 3 weeks' done ones.
// Tap a pending one to move its deadline (HomeworkCoachSheet).
export function HomeworkCard({ homework, sessions, onChanged }: {
  homework: ProtocolRow[]
  sessions: SessionRow[]
  onChanged: () => void
}) {
  const C = useC()
  const P = usePaperScope()
  const card = useSheet(cardSheet)
  const styles = useSheet(stylesSheet)
  const [managing, setManaging] = useState<ProtocolRow | null>(null)
  const today = localDateStr(new Date())
  const cutoff = addDays(today, -21)
  const rows = homework.map((hw) => ({ hw, status: homeworkStatus(hw, sessions, today) }))
  const pending = rows.filter((r) => r.status.state !== "done")
    .sort((a, b) => dueByOf(a.hw).localeCompare(dueByOf(b.hw)))
  const done = rows.filter((r) => r.status.state === "done" && dueByOf(r.hw) >= cutoff)
  const urgent = pending.some((r) => r.status.state === "overdue" || r.status.state === "cant_attend")

  return (
    <View style={card.card}>
      <View style={card.headerRow}>
        <Text style={card.title}>Homework</Text>
        {pending.length > 0 && (
          P ? (
            // Paper Mint: pink = homework. Urgent = filled, otherwise outline.
            <View style={[styles.count, urgent ? { backgroundColor: C.homework } : { borderWidth: 1.5, borderColor: C.homework }]}>
              {urgent && <Ionicons name="alert" size={11} color={P.mode === "dark" ? P.onMint : "#FFFFFF"} />}
              <Text style={[styles.countText, { color: urgent ? (P.mode === "dark" ? P.onMint : "#FFFFFF") : C.homework }]}>
                {pending.length} pending
              </Text>
            </View>
          ) : (
            <View style={[styles.count, { backgroundColor: urgent ? C.red : C.yellow }]}>
              {urgent && <Ionicons name="alert" size={11} color={C.bg} />}
              <Text style={styles.countText}>{pending.length} pending</Text>
            </View>
          )
        )}
      </View>

      {pending.length === 0 && done.length === 0 && <Text style={card.empty}>No homework.</Text>}

      {pending.map(({ hw, status }, i) => (
        <Pressable key={hw.$id} style={[styles.row, P && i === 0 && { borderTopWidth: 0, paddingTop: 2 }]} onPress={() => setManaging(hw)}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{hw.name}</Text>
            <Text style={styles.due}>
              Due {shortDay(dueByOf(hw))}
              {hw.planIndex ? ` · workout ${hw.planIndex}` : ""}
            </Text>
            <LeftByAthlete hw={hw} />
            <ExtraSessionLine hw={hw} />
            {status.state === "cant_attend" && !!hw.homeworkNote && (
              <Text style={styles.note}>“{hw.homeworkNote}”</Text>
            )}
          </View>
          <Text style={[styles.state, { color: STATE_COLOR(C)[status.state] }]}>
            {HOMEWORK_STATE_LABEL[status.state]}{status.date ? ` ${shortDay(status.date)}` : ""}
          </Text>
          <Ionicons name="chevron-forward" size={P ? 18 : 16} color={C.textMuted} />
        </Pressable>
      ))}

      {done.length > 0 && (
        <>
          <Text style={styles.divider}>Done · last 3 weeks</Text>
          {done.map(({ hw, status }) => (
            <View key={hw.$id} style={styles.doneRow}>
              {P ? (
                <View style={styles.doneTick}><Ionicons name="checkmark" size={12} color={P.onMint} /></View>
              ) : (
                <Ionicons name="checkmark-circle" size={15} color={C.green} />
              )}
              <Text style={[styles.name, styles.doneName]} numberOfLines={1}>{hw.name}</Text>
              <Text style={styles.due}>{status.date ? shortDay(status.date) : ""}</Text>
            </View>
          ))}
        </>
      )}

      {managing && (
        <HomeworkCoachSheet hw={managing} onClose={() => setManaging(null)} onChanged={onChanged} />
      )}
    </View>
  )
}

// Paper (canvas batch 3a): rows on the paper split by hairlines, names
// 17/800, the state in mono, done ones with a mint tick.
const stylesSheet = paperSheet((C, P) => StyleSheet.create({
  count: P
    ? { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 11, height: 22, paddingHorizontal: 9 }
    : { flexDirection: "row", alignItems: "center", gap: 3, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  countText: P
    ? { fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.2, textTransform: "uppercase", color: C.bg }
    : { fontSize: 11, fontWeight: "800", color: C.bg },
  row: P
    ? { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderTopWidth: 1, borderTopColor: P.hairline }
    : { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.border },
  name: P ? { fontFamily: font.bold, fontSize: 17, color: P.ink } : { fontSize: 14, fontWeight: "600", color: C.textPrimary },
  left: { fontSize: 12, color: C.textSecondary, marginTop: 2, fontStyle: "italic" },
  due: P ? { fontFamily: font.body, fontSize: 13, color: P.textMuted, marginTop: 2 } : { fontSize: 12, color: C.textSecondary, marginTop: 2 },
  note: { fontSize: 12, color: C.textSecondary, fontStyle: "italic", marginTop: 4 },
  state: P
    ? { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", maxWidth: 130, textAlign: "right" }
    : { fontSize: 12, fontWeight: "700" },
  divider: P
    ? { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: P.muted, marginTop: 6 }
    : { fontSize: 11, fontWeight: "700", color: C.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginTop: 4 },
  doneRow: P
    ? { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }
    : { flexDirection: "row", alignItems: "center", gap: 8 },
  doneTick: { width: 20, height: 20, borderRadius: 10, backgroundColor: P?.mint ?? C.green, alignItems: "center", justifyContent: "center" },
  doneName: P ? { flex: 1, fontSize: 15 } : { flex: 1, color: C.textSecondary, fontWeight: "500" },
}))
