import { CardTitle, Mono, usePaper } from "@/components/paper"
import { saveDayStatus } from "@/services/dayStatus"
import { dayStatusFor, shortOptions, shortVersion, type DayStatusEntry } from "@/utils/dayStatus"
import type { DurationHistory } from "@/utils/workoutSummary"
import { usePopupTurn } from "@/utils/popupTurn"
import { isNetworkError } from "@/utils/network"
import { font, radius } from "@/theme/paper/tokens"
import { BLOCK_LABELS } from "@/components/workoutBlocks"
import { useEffect, useMemo, useState } from "react"
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// "I can't today" and "Short on time" under today's workout (Federico's canvas
// "Athlete Plan Screen", Home2 + the swipe-up card). "I can't" tells the coach
// (a push) and shows "Can't go" with Undo; "Short on time" asks how long the
// athlete has, then shows the shorter version with Undo. Both save through
// services/dayStatus.ts, which also pushes the coach.

const blockName = (b: any) => b?.blockName || BLOCK_LABELS[b?.type as keyof typeof BLOCK_LABELS] || "Block"

interface Props {
  workout: { $id: string; name: string }
  blocks: any[]
  history: DurationHistory | null
  day: string       // the day this workout is for ("YYYY-MM-DD")
  today: string     // the athlete's local today
  entries: DayStatusEntry[]
  onEntries: (entries: DayStatusEntry[]) => void
}

// The two buttons. Hidden once the athlete has said something for this day:
// the result card (DayResult) takes over.
export function DayActions({ workout, blocks, history, day, today, entries, onEntries }: Props) {
  const t = usePaper()
  const [sheet, setSheet] = useState<"cant" | "short" | null>(null)
  const entry = dayStatusFor(entries, day, workout.$id)
  const options = useMemo(() => shortOptions(blocks, history ?? new Map()), [blocks, history])
  if (entry) return null
  const button = (label: string, kind: "cant" | "short") => (
    <Pressable
      key={kind}
      onPress={() => setSheet(kind)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: t.ghostBorder,
        alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>{label}</Text>
    </Pressable>
  )
  return (
    <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
      {button("I can't today", "cant")}
      {options.length > 0 && button("Short on time", "short")}
      <CantSheet
        visible={sheet === "cant"}
        workout={workout}
        day={day}
        today={today}
        onClose={() => setSheet(null)}
        onSaved={(list) => { setSheet(null); onEntries(list) }}
      />
      <ShortSheet
        visible={sheet === "short"}
        workout={workout}
        blocks={blocks}
        history={history}
        day={day}
        today={today}
        onClose={() => setSheet(null)}
        onSaved={(list) => { setSheet(null); onEntries(list) }}
      />
    </View>
  )
}

// The result: replaces the workout card ("Can't go") or sits above it ("Short").
export function DayResult({ workout, blocks, history, day, today, entry, onEntries }: Omit<Props, "entries"> & { entry: DayStatusEntry }) {
  const t = usePaper()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const short = entry.status === "short" ? shortVersion(blocks, history ?? new Map(), entry.minutes ?? 0) : null

  async function undo() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      onEntries(await saveDayStatus({ day, today, ref: workout.$id, name: workout.name, status: "clear" }))
    } catch (e) {
      setError(isNetworkError(e) ? "No connection. Try again when you're online." : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ borderRadius: radius.card, borderWidth: 2, borderColor: t.ink, padding: 18, backgroundColor: t.card }}>
      {entry.status === "cant" ? (
        <>
          <Mono size={11}>Can&apos;t go</Mono>
          <CardTitle size={32} style={{ marginTop: 6 }} numberOfLines={2}>{workout.name}</CardTitle>
          <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 22, color: t.textMuted, marginTop: 8 }}>
            Your coach knows.{entry.note ? ` You wrote: "${entry.note}"` : ""}
          </Text>
        </>
      ) : (
        <>
          <Mono size={11}>{`Short version · ${short?.minutes ?? entry.minutes} min`}</Mono>
          <CardTitle size={32} style={{ marginTop: 6 }} numberOfLines={2}>{workout.name}</CardTitle>
          <View style={{ marginTop: 10, gap: 4 }}>
            {short?.blocks.map((b, i) => (
              <Text key={i} style={{ fontFamily: font.bold, fontSize: 17, color: t.ink }} numberOfLines={1}>{blockName(b)}</Text>
            ))}
            {short?.dropped.map((b, i) => (
              <Text key={`d${i}`} style={{ fontFamily: font.body, fontSize: 15, color: t.label, textDecorationLine: "line-through" }} numberOfLines={1}>{blockName(b)}</Text>
            ))}
          </View>
          <Text style={{ fontFamily: font.body, fontSize: 15, lineHeight: 21, color: t.textMuted, marginTop: 8 }}>Your coach knows you&apos;re short on time.</Text>
        </>
      )}
      {error && <Text style={{ fontFamily: font.body, fontSize: 14, color: t.pink, marginTop: 8 }}>{error}</Text>}
      <Pressable
        onPress={undo}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={entry.status === "cant" ? "Undo, I can go" : "Undo, back to the full workout"}
        style={{ height: 48, marginTop: 12, borderRadius: 24, borderWidth: 1.5, borderColor: t.ghostBorder, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }}
      >
        {busy ? <ActivityIndicator color={t.ink} /> : (
          <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>{entry.status === "cant" ? "Undo, I can go" : "Back to the full workout"}</Text>
        )}
      </Pressable>
    </View>
  )
}

// ─── Sheets ──────────────────────────────────────────────────────────────────

function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  // One pop-up at a time on iOS (docs: popups-una-a-la-vez).
  const shown = usePopupTurn(visible)
  return (
    <Modal visible={shown} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)" }} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={{
            backgroundColor: t.paper, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card,
            paddingHorizontal: 20, paddingTop: 20, paddingBottom: Math.max(insets.bottom, 12) + 12, maxHeight: "80%",
          }}
        >
          <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
            <CardTitle size={30}>{title}</CardTitle>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function ActionRow({ primary, secondary, busy, onPrimary, onSecondary, error }: {
  primary: string; secondary: string; busy: boolean; onPrimary: () => void; onSecondary: () => void; error: string | null
}) {
  const t = usePaper()
  return (
    <View style={{ marginTop: 16, gap: 10 }}>
      {error && <Text style={{ fontFamily: font.body, fontSize: 14, color: t.pink }}>{error}</Text>}
      <Pressable
        onPress={onPrimary}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={primary}
        style={{ height: 56, borderRadius: 28, backgroundColor: t.ink, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : 1 }}
      >
        {busy ? <ActivityIndicator color={t.paper} /> : <Text style={{ fontFamily: font.bold, fontSize: 17, color: t.paper }}>{primary}</Text>}
      </Pressable>
      <Pressable onPress={onSecondary} accessibilityRole="button" accessibilityLabel={secondary} style={{ height: 48, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.textMuted }}>{secondary}</Text>
      </Pressable>
    </View>
  )
}

function useSave(onSaved: (e: DayStatusEntry[]) => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run(change: Parameters<typeof saveDayStatus>[0]) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      onSaved(await saveDayStatus(change))
    } catch (e) {
      setError(isNetworkError(e) ? "No connection. Try again when you're online." : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run, reset: () => setError(null) }
}

function CantSheet({ visible, workout, day, today, onClose, onSaved }: {
  visible: boolean; workout: { $id: string; name: string }; day: string; today: string; onClose: () => void; onSaved: (e: DayStatusEntry[]) => void
}) {
  const t = usePaper()
  const [note, setNote] = useState("")
  const save = useSave(onSaved)
  useEffect(() => { if (visible) { setNote(""); save.reset() } }, [visible]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet visible={visible} onClose={onClose} title="You can't today?">
      <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 22, color: t.textMuted, marginTop: 8 }}>
        Your coach gets a message. You can undo it from Home.
      </Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Why? (optional)"
        placeholderTextColor={t.label}
        maxLength={300}
        multiline
        accessibilityLabel="Why can't you today"
        style={{
          marginTop: 14, minHeight: 56, borderRadius: radius.input, borderWidth: 1, borderColor: t.inputBorder, backgroundColor: t.inputFill,
          paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontFamily: font.body, fontSize: 16, color: t.ink,
        }}
      />
      <ActionRow
        primary="Tell my coach"
        secondary="Never mind"
        busy={save.busy}
        error={save.error}
        onPrimary={() => save.run({ day, today, ref: workout.$id, name: workout.name, status: "cant", note: note.trim() || undefined })}
        onSecondary={onClose}
      />
    </Sheet>
  )
}

function ShortSheet({ visible, workout, blocks, history, day, today, onClose, onSaved }: {
  visible: boolean; workout: { $id: string; name: string }; blocks: any[]; history: DurationHistory | null; day: string; today: string
  onClose: () => void; onSaved: (e: DayStatusEntry[]) => void
}) {
  const t = usePaper()
  const options = useMemo(() => shortOptions(blocks, history ?? new Map()), [blocks, history])
  const [pick, setPick] = useState(0)
  const save = useSave(onSaved)
  useEffect(() => { if (visible) { setPick(options.length - 1 >= 0 ? options.length - 1 : 0); save.reset() } }, [visible]) // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = options[Math.min(pick, options.length - 1)]
  if (!chosen) return null
  return (
    <Sheet visible={visible} onClose={onClose} title="How long do you have?">
      <View style={{ flexDirection: "row", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
        {options.map((o, i) => {
          const on = i === pick
          return (
            <Pressable
              key={o.minutes}
              onPress={() => setPick(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${o.minutes} minutes`}
              style={{
                minWidth: 88, height: 48, paddingHorizontal: 16, borderRadius: 24, alignItems: "center", justifyContent: "center",
                borderWidth: 1.5, borderColor: on ? t.mint : t.ghostBorder, backgroundColor: on ? t.mint : "transparent",
              }}
            >
              <Text style={{ fontFamily: font.bold, fontSize: 16, color: on ? t.onMint : t.ink }}>{`${o.minutes} min`}</Text>
            </Pressable>
          )
        })}
      </View>
      <Mono size={11} style={{ marginTop: 16 }}>{`About ${chosen.version.minutes} min · ${chosen.version.blocks.length} of ${blocks.length} blocks`}</Mono>
      <View style={{ marginTop: 8, gap: 4 }}>
        {chosen.version.blocks.map((b, i) => (
          <Text key={i} style={{ fontFamily: font.bold, fontSize: 17, color: t.ink }} numberOfLines={1}>{blockName(b)}</Text>
        ))}
        {chosen.version.dropped.map((b, i) => (
          <Text key={`d${i}`} style={{ fontFamily: font.body, fontSize: 15, color: t.label, textDecorationLine: "line-through" }} numberOfLines={1}>{blockName(b)}</Text>
        ))}
      </View>
      <ActionRow
        primary="Use the short version"
        secondary="Never mind"
        busy={save.busy}
        error={save.error}
        onPrimary={() => save.run({
          day, today, ref: workout.$id, name: workout.name, status: "short",
          minutes: chosen.minutes, kept: chosen.version.blocks.length, total: blocks.length,
        })}
        onSecondary={onClose}
      />
    </Sheet>
  )
}
