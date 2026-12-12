import { PaperAppTheme, paperSheet, useC, useSheet, usePaperScope } from "@/theme/paper/legacy"
import { PaperRow, PlusCircle, SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { PaperSheet } from "@/components/paper/PaperSheet"
import { Options, StartBar } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { cardSheet } from "@/components/coach/styles"
import { getActiveTrainingPlan, TrainingPlanRow } from "@/services/BoulderGraphService"
import { savePlanPauses } from "@/services/classSchedule"
import {
  endPauseEarly, MAX_PAUSE_WEEKS, pauseFor, pauseOn, pauseProblem, type PlanPause,
} from "@/utils/planPauses"
import { addDays, localDateStr, planEndFor } from "@/utils/planRotation"
import DateTimePicker from "@react-native-community/datetimepicker"
import { useEffect, useState } from "react"
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native"

// Coach: the plan's pauses (holidays, an injury) on the Training plan card,
// and the form to add one (utils/planPauses.ts). Saved through the
// climbingApp function, which also moves the plan's end date, the package's
// use-by date, homework deadlines and the athlete's classes.

const REASONS = ["Holidays", "Injury", "Illness"]
const WEEKS = Array.from({ length: MAX_PAUSE_WEEKS }, (_, i) => i + 1)

function formatDay(dateStr: string): string {
  return new Date(dateStr + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

export function PlanPauses({ plan, onPlanChanged, onHomeworkChanged }: {
  plan: TrainingPlanRow
  onPlanChanged: (plan: TrainingPlanRow) => void
  onHomeworkChanged: () => void // homework deadlines may have moved
}) {
  const styles = useSheet(stylesSheet)
  const card = useSheet(cardSheet)
  const P = usePaperScope()
  const today = localDateStr(new Date())
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)

  async function save(pauses: PlanPause[]) {
    setSaving(true)
    try {
      await savePlanPauses(plan.$id, pauses)
      const fresh = await getActiveTrainingPlan(plan.athleteId)
      if (fresh) onPlanChanged(fresh)
      onHomeworkChanged()
      return true
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not save the pause.")
      return false
    } finally {
      setSaving(false)
    }
  }

  function change(p: PlanPause) {
    const running = !!pauseOn([p], today)
    const ended = running ? endPauseEarly(p, today) : null
    Alert.alert(
      running ? "End the pause today?" : "Remove this pause?",
      running ? "The plan picks up again today." : "The plan's end date moves back to where it was.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: running ? "End now" : "Remove", style: "destructive",
          onPress: () => save(plan.pauses.flatMap((x) => (x === p ? (ended ? [ended] : []) : [x]))),
        },
      ],
    )
  }

  return (
    <View style={styles.wrap}>
      {plan.pauses.map((p) => {
        const past = p.end < today
        return (
          <View key={p.start} style={[styles.row, past && { opacity: 0.5 }]}>
            <Text style={styles.icon}>⏸</Text>
            <Text style={styles.text}>
              {pauseOn([p], today) ? "Paused · " : ""}{formatDay(p.start)} – {formatDay(p.end)}
              {p.reason ? <Text style={styles.reason}> · {p.reason}</Text> : null}
            </Text>
            {!past && (
              <Pressable onPress={() => change(p)} hitSlop={8} disabled={saving}>
                <Text style={card.link}>{pauseOn([p], today) ? "End now" : "Remove"}</Text>
              </Pressable>
            )}
          </View>
        )
      })}
      {P ? (
        // Paper (canvas batch 3a): a row with a round + on the right edge.
        <PaperRow
          first
          name={saving ? "Saving…" : "Pause the plan"}
          line="Holidays, injury or illness: the end moves back."
          right={<PlusCircle />}
          chevron={false}
          onPress={saving ? undefined : () => setAdding(true)}
          accessibilityLabel="Pause the plan"
        />
      ) : (
        <Pressable onPress={() => setAdding(true)} hitSlop={8} style={{ alignSelf: "flex-start" }} disabled={saving}>
          <Text style={card.link}>{saving ? "Saving…" : "+ Add pause"}</Text>
        </Pressable>
      )}
      <PaperAppTheme>
        <AddPauseModal
          visible={adding}
          plan={plan}
          saving={saving}
          onClose={() => setAdding(false)}
          onSave={async (pause) => {
            const ok = await save([...plan.pauses, pause].sort((a, b) => (a.start < b.start ? -1 : 1)))
            if (ok) setAdding(false)
          }}
        />
      </PaperAppTheme>
    </View>
  )
}

function AddPauseModal({ visible, plan, saving, onClose, onSave }: {
  visible: boolean
  plan: TrainingPlanRow
  saving: boolean
  onClose: () => void
  onSave: (pause: PlanPause) => void
}) {
  const C = useC()
  const P = usePaperScope()
  const styles = useSheet(stylesSheet)
  const [start, setStart] = useState(localDateStr(new Date()))
  const [weeks, setWeeks] = useState(1)
  const [reason, setReason] = useState("")
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    if (!visible) return
    const today = localDateStr(new Date())
    setStart(today < plan.windowStart ? plan.windowStart : today)
    setWeeks(1)
    setReason("")
    setPickerOpen(false)
  }, [visible, plan.windowStart])

  const pause = pauseFor(start, weeks, reason)
  const problem = pauseProblem(pause, plan.pauses, plan)
  const newEnd = planEndFor(plan.windowStart, [...plan.pauses, pause])

  // Paper (canvas batch 3b): a sheet. From, For and Reason as §5 settings,
  // the ink bar says when they're back and when the plan now ends.
  if (P) {
    const fromField = (
      <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" style={[styles.pField, { backgroundColor: P.inputFill }]}>
        <Text style={[styles.pFieldText, { color: P.ink }]}>{formatDay(start)}</Text>
      </Pressable>
    )
    return (
      <PaperSheet
        visible={visible}
        onClose={onClose}
        title="Pause the plan"
        footer={
          <StartBar
            label={saving ? "Saving…" : "Pause plan"}
            sub={`Back on ${formatDay(addDays(pause.end, 1))} · ends ${formatDay(newEnd)}`}
            icon="pause"
            disabled={!!problem || saving}
            onPress={() => onSave(pause)}
          />
        }
      >
        <SettingHelp>The plan stops and its end date moves back. No classes on those days, and the package and pending homework last that much longer.</SettingHelp>
        <SettingName style={{ marginTop: 20 }}>From</SettingName>
        <View style={{ marginTop: 10 }}>{fromField}</View>
        {pickerOpen && (
          <DateTimePicker
            value={new Date(start + "T12:00:00")}
            mode="date"
            display="default"
            onChange={(_, selected) => {
              setPickerOpen(false)
              if (selected) setStart(localDateStr(selected))
            }}
          />
        )}
        <SettingName style={{ marginTop: 20 }}>For</SettingName>
        <Options
          label="For"
          options={WEEKS.map((n) => ({ key: String(n), label: `${n} week${n > 1 ? "s" : ""}` }))}
          value={String(weeks)}
          onChange={(k) => setWeeks(Number(k))}
          style={{ marginTop: 10 }}
        />
        <SettingName style={{ marginTop: 20 }}>Reason (optional)</SettingName>
        <Options
          label="Reason"
          options={REASONS.map((r) => ({ key: r, label: r }))}
          value={(REASONS as readonly string[]).includes(reason) ? reason : null}
          onChange={(r) => setReason(reason === r ? "" : r)}
          style={{ marginTop: 10 }}
        />
        <TextInput
          style={[styles.pField, styles.pFieldText, { marginTop: 10, backgroundColor: P.inputFill, color: P.ink }]}
          value={reason}
          onChangeText={setReason}
          placeholder="Or write one"
          placeholderTextColor={P.muted}
          maxLength={60}
        />
        {problem && <Text style={[styles.pProblem, { color: P.ink }]}>{problem}</Text>}
      </PaperSheet>
    )
  }

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.modal}>
          <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
            <Text style={styles.closeBtnText}>✕</Text>
          </Pressable>
          <Text style={styles.title}>Pause the plan</Text>
          <Text style={styles.sub}>The plan stops and its end date moves back. No classes on those days, and the package and pending homework last that much longer.</Text>

          <Text style={styles.label}>From</Text>
          <Pressable style={styles.input} onPress={() => setPickerOpen(true)}>
            <Text style={styles.inputText}>{formatDay(start)}</Text>
          </Pressable>
          {pickerOpen && (
            <DateTimePicker
              value={new Date(start + "T12:00:00")}
              mode="date"
              display="default"
              onChange={(_, selected) => {
                setPickerOpen(false)
                if (selected) setStart(localDateStr(selected))
              }}
            />
          )}

          <Text style={styles.label}>For</Text>
          <View style={styles.chipWrap}>
            {WEEKS.map((n) => (
              <Pressable key={n} style={[styles.chip, weeks === n && styles.chipSelected]} onPress={() => setWeeks(n)}>
                <Text style={[styles.chipText, weeks === n && styles.chipTextSelected]}>{n} week{n > 1 ? "s" : ""}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Reason (optional)</Text>
          <View style={styles.chipWrap}>
            {REASONS.map((r) => (
              <Pressable key={r} style={[styles.chip, reason === r && styles.chipSelected]} onPress={() => setReason(reason === r ? "" : r)}>
                <Text style={[styles.chipText, reason === r && styles.chipTextSelected]}>{r}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={[styles.input, styles.inputText, { marginTop: 8 }]}
            value={reason}
            onChangeText={setReason}
            placeholder="Or write one"
            placeholderTextColor={C.textMuted}
            maxLength={60}
          />

          <Text style={styles.summary}>
            {formatDay(pause.start)} – {formatDay(pause.end)} · plan now ends {formatDay(newEnd)}
          </Text>
          {problem && <Text style={styles.error}>{problem}</Text>}
          <Pressable
            style={[styles.submitBtn, (!!problem || saving) && { opacity: 0.5 }]}
            onPress={() => onSave(pause)}
            disabled={!!problem || saving}
          >
            {saving ? <ActivityIndicator color={C.bg} /> : <Text style={styles.submitBtnText}>Pause plan</Text>}
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

const stylesSheet = paperSheet((C) => StyleSheet.create({
  pField: { height: 48, borderRadius: 14, paddingHorizontal: 14, justifyContent: "center" },
  pFieldText: { fontFamily: font.body, fontSize: 15 },
  pProblem: { marginTop: 12, fontFamily: font.bodyBold, fontSize: 13 },
  wrap: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  icon: { fontSize: 13, color: C.textSecondary },
  text: { flex: 1, fontSize: 13, fontWeight: "600", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  reason: { fontWeight: "500", color: C.textSecondary },

  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", alignItems: "center", padding: 24 },
  modal: { backgroundColor: C.surface, borderRadius: 18, padding: 20, width: "100%", maxWidth: 420, gap: 4 },
  closeBtn: {
    position: "absolute", top: 14, right: 14, zIndex: 1, width: 28, height: 28, borderRadius: 14,
    backgroundColor: C.surfaceHigh, alignItems: "center", justifyContent: "center",
  },
  closeBtnText: { fontSize: 13, fontWeight: "700", color: C.textSecondary },
  title: { fontSize: 18, fontWeight: "800", color: C.textPrimary, textAlign: "center", paddingHorizontal: 30 },
  sub: { fontSize: 13, color: C.textSecondary, lineHeight: 18, textAlign: "center", marginBottom: 4 },
  label: { fontSize: 13, fontWeight: "600", color: C.textSecondary, marginTop: 14, marginBottom: 8 },
  input: { backgroundColor: C.bg, borderRadius: 12, borderWidth: 1, borderColor: C.border, paddingHorizontal: 14, paddingVertical: 12 },
  inputText: { fontSize: 14, color: C.textPrimary },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border },
  chipSelected: { backgroundColor: C.green, borderColor: C.green },
  chipText: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
  chipTextSelected: { color: C.bg },
  summary: { fontSize: 12.5, color: C.textSecondary, textAlign: "center", marginTop: 16 },
  error: { fontSize: 12, color: C.red, marginTop: 6, textAlign: "center" },
  submitBtn: { marginTop: 14, backgroundColor: C.green, borderRadius: 16, padding: 16, alignItems: "center" },
  submitBtnText: { fontSize: 16, fontWeight: "700", color: C.bg },
}))
