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
// "Athlete Plan Screen", Home2 + the swipe-up card), and "I can't that day" /
// "Short on time" on the card of any day coming up (Upcoming Workouts,
// 2026-12-12). "I can't" tells the coach (a push) and shows "Can't go" with
// Undo; "Short on time" asks how long the athlete has, then shows the shorter
// version with Undo. Both save through services/dayStatus.ts, which also
// pushes the coach.

const blockName = (b: any) => b?.blockName || BLOCK_LABELS[b?.type as keyof typeof BLOCK_LABELS] || "Block"

// One way to make it shorter: a workout offers a few (how long do you have),
// jump rope one (6 of its 10 rounds).
export interface ShortChoice {
  label: string       // the option: "45 min"
  minutes: number     // what's saved: the time they have, or jump rope's short minutes
  about: string       // "About 34 min · 3 of 5 blocks"
  kept: string[]      // what's left (bold)
  dropped: string[]   // what goes (struck)
  keptCount?: number
  total?: number
}

export function workoutShortChoices(blocks: any[], history: DurationHistory): ShortChoice[] {
  return shortOptions(blocks, history).map((o) => ({
    label: `${o.minutes} min`,
    minutes: o.minutes,
    about: `About ${o.version.minutes} min · ${o.version.blocks.length} of ${blocks.length} blocks`,
    kept: o.version.blocks.map(blockName),
    dropped: o.version.dropped.map(blockName),
    keptCount: o.version.blocks.length,
    total: blocks.length,
  }))
}

interface Props {
  workout: { $id: string; name: string }
  blocks: any[]
  history: DurationHistory | null
  day: string       // the day this workout is for ("YYYY-MM-DD")
  today: string     // the athlete's local today
  entries: DayStatusEntry[]
  onEntries: (entries: DayStatusEntry[]) => void
  // Jump rope: its short version (it has no blocks).
  short?: ShortChoice[]
  // Homework: "I can't" opens its own flow (tell the coach, pick another day).
  onCant?: () => void
}

// The two buttons. Hidden once the athlete has said something for this day:
// the result card (DayResult) takes over.
export function DayActions({ workout, blocks, history, day, today, entries, onEntries, short, onCant }: Props) {
  const t = usePaper()
  const [sheet, setSheet] = useState<"cant" | "short" | null>(null)
  const entry = dayStatusFor(entries, day, workout.$id)
  const choices = useMemo(() => short ?? workoutShortChoices(blocks, history ?? new Map()), [short, blocks, history])
  if (entry) return null
  const isToday = day === today
  const button = (label: string, kind: "cant" | "short") => (
    <Pressable
      key={kind}
      onPress={() => (kind === "cant" && onCant ? onCant() : setSheet(kind))}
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
      {button(isToday ? "I can't today" : "I can't that day", "cant")}
      {choices.length > 0 && button("Short on time", "short")}
      <CantSheet
        visible={sheet === "cant"}
        title={isToday ? "You can't today?" : "You can't that day?"}
        workout={workout}
        day={day}
        today={today}
        onClose={() => setSheet(null)}
        onSaved={(list) => { setSheet(null); onEntries(list) }}
      />
      <ShortSheet
        visible={sheet === "short"}
        workout={workout}
        choices={choices}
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
  // Jump rope has no blocks: its result is the minutes it was cut to.
  const short = entry.status === "short" && blocks.length > 0 ? shortVersion(blocks, history ?? new Map(), entry.minutes ?? 0) : null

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

function CantSheet({ visible, title, workout, day, today, onClose, onSaved }: {
  visible: boolean; title: string; workout: { $id: string; name: string }; day: string; today: string; onClose: () => void; onSaved: (e: DayStatusEntry[]) => void
}) {
  const t = usePaper()
  const [note, setNote] = useState("")
  const save = useSave(onSaved)
  useEffect(() => { if (visible) { setNote(""); save.reset() } }, [visible]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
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
        accessibilityLabel="Why you can't"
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

function ShortSheet({ visible, workout, choices, day, today, onClose, onSaved }: {
  visible: boolean; workout: { $id: string; name: string }; choices: ShortChoice[]; day: string; today: string
  onClose: () => void; onSaved: (e: DayStatusEntry[]) => void
}) {
  const t = usePaper()
  const [pick, setPick] = useState(0)
  const save = useSave(onSaved)
  useEffect(() => { if (visible) { setPick(choices.length - 1 >= 0 ? choices.length - 1 : 0); save.reset() } }, [visible]) // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = choices[Math.min(pick, choices.length - 1)]
  if (!chosen) return null
  return (
    <Sheet visible={visible} onClose={onClose} title={choices.length > 1 ? "How long do you have?" : "The short version"}>
      {/* One choice, equal widths, one row (docs/design-system.md §5). */}
      {choices.length > 1 && (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
          {choices.map((o, i) => {
            const on = i === pick
            return (
              <Pressable
                key={o.label}
                onPress={() => setPick(i)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={o.label}
                style={{
                  flex: 1, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center",
                  borderWidth: 1.5, borderColor: on ? t.mint : t.ghostBorder, backgroundColor: on ? t.mint : "transparent",
                }}
              >
                <Text style={{ fontFamily: font.bold, fontSize: 16, color: on ? t.onMint : t.ink }}>{o.label}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
      <Mono size={11} style={{ marginTop: 16 }}>{chosen.about}</Mono>
      {(chosen.kept.length > 0 || chosen.dropped.length > 0) && (
        <View style={{ marginTop: 8, gap: 4 }}>
          {chosen.kept.map((name, i) => (
            <Text key={i} style={{ fontFamily: font.bold, fontSize: 17, color: t.ink }} numberOfLines={1}>{name}</Text>
          ))}
          {chosen.dropped.map((name, i) => (
            <Text key={`d${i}`} style={{ fontFamily: font.body, fontSize: 15, color: t.label, textDecorationLine: "line-through" }} numberOfLines={1}>{name}</Text>
          ))}
        </View>
      )}
      <ActionRow
        primary="Use the short version"
        secondary="Never mind"
        busy={save.busy}
        error={save.error}
        onPrimary={() => save.run({
          day, today, ref: workout.$id, name: workout.name, status: "short",
          minutes: chosen.minutes, kept: chosen.keptCount, total: chosen.total,
        })}
        onSecondary={onClose}
      />
    </Sheet>
  )
}
