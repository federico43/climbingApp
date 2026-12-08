import { PosterHeadline } from "@/components/paper"
import { useTourTarget } from "@/components/sc/ScTour"
import { Kicker, Link, ScFooter, ScPhoto, ScTitle, SwipeSheet, useSheetColor } from "@/components/sc/ui"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { convertWeight, type WeightUnit } from "@/utils/scProgression"
import { Ionicons } from "@expo/vector-icons"
import React, { useState } from "react"
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native"

type IconName = React.ComponentProps<typeof Ionicons>["name"]

// The set screen (Federico's canvas "SetRoomC", 2026-12-08): the photo big
// on top, a paper card over its bottom edge with the name and two columns,
// what to do (REPS 8–12, HOLD 10s) | the load (12 kg, Change), and one word
// on the bar. The ⓘ on the photo opens the details (bigger photo, the
// numbers as chips, the coach's notes); it closes with a swipe down.

export interface SetNote {
  text: string
  /** "Undo", "Start it", "Pick another"… */
  action?: { label: string; onPress: () => void }
}

export interface SetDetails {
  chips: string[]
  notes?: string
}

/** A photo on top, a paper card over its bottom edge, a one-word bar. */
export function PhotoCardScreen({ photoUri, position = "35% 40%", onInfo, infoLabel, footer, children, icon }: {
  photoUri?: string
  /** Shown when there's no photo. */
  icon?: IconName
  position?: string
  /** The ⓘ on the photo. */
  onInfo?: () => void
  infoLabel?: string
  footer: { label: string; icon?: IconName; onPress: () => void; disabled?: boolean; link?: { label: string; onPress: () => void } }
  children: React.ReactNode
}) {
  const t = usePaper()
  const { height } = useWindowDimensions()
  const small = height < 700
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.photoArea, { minHeight: small ? 110 : 160 }]}>
        <ScPhoto uri={photoUri} style={StyleSheet.absoluteFill} position={position} icon={icon} />
        {!!onInfo && (
          <Pressable
            onPress={onInfo}
            accessibilityRole="button"
            accessibilityLabel={infoLabel ?? "Exercise details"}
            style={({ pressed }) => [styles.info, pressed && { opacity: 0.8 }]}
            hitSlop={6}
          >
            <Ionicons name="information" size={24} color="#121014" />
          </Pressable>
        )}
      </View>
      <View style={[styles.card, { backgroundColor: t.paper, paddingTop: small ? 22 : 30 }]}>{children}</View>
      <ScFooter label={footer.label} icon={footer.icon} onPress={footer.onPress} disabled={footer.disabled}>
        {!!footer.link && <Link label={footer.link.label} onPress={footer.link.onPress} align="center" />}
      </ScFooter>
    </View>
  )
}

/** Two columns: what to do | the load (with Change). */
export function SetColumns({ amountLabel, amount, loadLabel, load, onChangeLoad, small }: {
  amountLabel: string; amount: string; loadLabel?: string; load?: string; onChangeLoad?: () => void; small?: boolean
}) {
  const t = usePaper()
  // The first-time tour points at the load's Change (components/sc/ScTour.tsx).
  const tourRef = useTourTarget(onChangeLoad ? "load" : "load-fixed")
  const max = small ? 80 : 96
  const amountSize = Math.min(max, Math.round((max * 5) / Math.max(5, amount.length)))
  // The load fits its column: a long word ("Bodyweight", "Orange") gets
  // smaller instead of breaking in the middle.
  const [loadW, setLoadW] = useState(150)
  const longest = Math.max(4, ...(load ?? "").split(/\s+/).map((w) => w.length))
  const loadSize = Math.max(22, Math.min(44, Math.floor(loadW / (0.66 * longest))))
  return (
    <View style={[styles.cols, { marginTop: small ? 18 : 26 }]}>
      <View style={styles.amountCol} accessible accessibilityLabel={`${amountLabel}: ${amount}`}>
        <Kicker>{amountLabel}</Kicker>
        <PosterHeadline size={amountSize} wordPerLine={false} numberOfLines={1}>{amount}</PosterHeadline>
      </View>
      {load != null && (
        <>
          <View style={[styles.rule, { backgroundColor: t.hairline }]} />
          <View style={styles.loadCol} ref={tourRef} collapsable={false} onLayout={(e) => setLoadW(Math.round(e.nativeEvent.layout.width))}>
            <Kicker>{loadLabel ?? "Load"}</Kicker>
            <Text
              style={[styles.load, { color: t.ink, fontSize: loadSize, lineHeight: loadSize + 2 }]}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.5}
            >
              {load}
            </Text>
            {!!onChangeLoad && <Link label="Change" icon="pencil" onPress={onChangeLoad} />}
          </View>
        </>
      )}
    </View>
  )
}

export function ScSetScreen({
  name, photoUri, icon, kicker, amountLabel, amount, loadLabel, load, onChangeLoad, notes = [], details, footer, below,
}: {
  name: string
  photoUri?: string
  icon?: IconName
  kicker?: string
  amountLabel: string
  amount: string
  loadLabel?: string
  load?: string
  onChangeLoad?: () => void
  /** One line each: an easier round, a swap, no max yet. */
  notes?: SetNote[]
  details: SetDetails
  footer: { label: string; icon?: IconName; onPress: () => void; disabled?: boolean; link?: { label: string; onPress: () => void } }
  /** Under the columns (a band picker when there's no band yet). */
  below?: React.ReactNode
}) {
  const { height } = useWindowDimensions()
  const [open, setOpen] = useState(false)
  const small = height < 700
  return (
    <>
      <PhotoCardScreen photoUri={photoUri} icon={icon} onInfo={() => setOpen(true)} infoLabel={`${name}, exercise details`} footer={footer}>
        {!!kicker && <Kicker style={{ marginBottom: 4 }}>{kicker}</Kicker>}
        <ScTitle size={small ? 26 : 30}>{name}</ScTitle>
        <SetColumns amountLabel={amountLabel} amount={amount} loadLabel={loadLabel} load={load} onChangeLoad={onChangeLoad} small={small} />
        {notes.map((n) => <NoteRow key={n.text} note={n} />)}
        {below}
      </PhotoCardScreen>
      <DetailsSheet visible={open} onClose={() => setOpen(false)} name={name} photoUri={photoUri} details={details} />
    </>
  )
}

export function NoteRow({ note }: { note: SetNote }) {
  const t = usePaper()
  return (
    <View style={[styles.note, { backgroundColor: t.inputFill }]}>
      <Text style={[styles.noteText, { color: t.ink }]}>{note.text}</Text>
      {!!note.action && (
        <Pressable onPress={note.action.onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${note.action.label}: ${note.text}`}>
          <Text style={[styles.undo, { color: t.ink }]}>{note.action.label}</Text>
        </Pressable>
      )}
    </View>
  )
}

export function DetailsSheet({ visible, onClose, name, photoUri, details }: {
  visible: boolean; onClose: () => void; name: string; photoUri?: string; details: SetDetails
}) {
  const t = usePaper()
  const seg = t.mode === "dark" ? "rgba(241,236,228,0.16)" : "rgba(18,16,20,0.14)"
  const { height } = useWindowDimensions()
  return (
    <SwipeSheet visible={visible} onClose={onClose} scroll label={`${name}, details`}>
      <View style={{ paddingHorizontal: 16 }}>
        <ScPhoto uri={photoUri} style={[styles.sheetPhoto, { height: Math.min(280, height * 0.33) }]} contain />
        <ScTitle size={34} style={{ marginTop: 20 }} numberOfLines={3}>{name}</ScTitle>
        {details.chips.length > 0 && (
          <View style={styles.chips}>
            {details.chips.map((c) => (
              <View key={c} style={[styles.chip, { backgroundColor: seg }]}>
                <Text style={[styles.chipText, { color: t.ink }]}>{c}</Text>
              </View>
            ))}
          </View>
        )}
        {!!details.notes?.trim() && (
          <>
            <Kicker style={{ marginTop: 22 }}>From your coach</Kicker>
            <Text style={[styles.notes, { color: t.ink }]}>{details.notes.trim()}</Text>
          </>
        )}
      </View>
    </SwipeSheet>
  )
}

// ─── The load sheet's weight (canvas "LoadSheet") ──────────────────────────

export function WeightStepper({ weight, unit, step, onChange, onUnit }: {
  weight: number; unit: WeightUnit; step: number; onChange: (v: number) => void; onUnit: (u: WeightUnit) => void
}) {
  const t = usePaper()
  const sheet = useSheetColor()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState("")
  const set = (v: number) => onChange(Math.max(0, parseFloat(v.toFixed(2))))
  const commit = () => {
    const v = parseFloat(text.replace(",", "."))
    if (Number.isFinite(v)) set(v)
    setEditing(false)
  }
  const stepBy = (d: number) => {
    const base = editing ? parseFloat(text.replace(",", ".")) || 0 : weight
    setEditing(false)
    set(base + d)
  }
  const round = (b: string, label: string, d: number) => (
    <Pressable
      onPress={() => stepBy(d)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.stepBtn, { borderColor: t.ink }, pressed && { backgroundColor: t.inputFill }]}
      hitSlop={6}
    >
      <Text style={[styles.stepBtnText, { color: t.ink }]}>{b}</Text>
    </Pressable>
  )
  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.stepper, { backgroundColor: sheet }]}>
        {round("−", `Less weight, ${step} ${unit}`, -step)}
        <View style={{ alignItems: "center", flex: 1 }}>
          {editing ? (
            <TextInput
              value={text}
              onChangeText={setText}
              onBlur={commit}
              onSubmitEditing={commit}
              keyboardType="decimal-pad"
              returnKeyType="done"
              autoFocus
              selectTextOnFocus
              style={[styles.stepValue, { color: t.ink, minWidth: 90, textAlign: "center" }]}
            />
          ) : (
            <Pressable onPress={() => { setText(weight ? String(weight) : ""); setEditing(true) }} accessibilityRole="button" accessibilityLabel={`${weight} ${unit}, type a weight`}>
              <Text style={[styles.stepValue, { color: t.ink }]}>{weight > 0 ? weight : "0"}</Text>
            </Pressable>
          )}
          <Kicker>{`${unit} · steps of ${step}`}</Kicker>
        </View>
        {round("+", `More weight, ${step} ${unit}`, step)}
      </View>
      <View style={[styles.units, { borderColor: t.ink }]}>
        {(["kg", "lb"] as WeightUnit[]).map((u) => (
          <Pressable
            key={u}
            onPress={() => { if (u !== unit) { set(convertWeight(weight, unit, u)); onUnit(u) } }}
            accessibilityRole="button"
            accessibilityState={{ selected: u === unit }}
            style={[styles.unitBtn, u === unit && { backgroundColor: t.ink }]}
          >
            <Text style={[styles.unitText, { color: u === unit ? t.paper : t.ink }]}>{u}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

/** The load sheet: the exercise's name, "Load", what changes it. Swipe down closes. */
export function LoadSheet({ visible, onClose, name, title = "Load", reason, children }: {
  visible: boolean; onClose: () => void; name: string; title?: string; reason?: string; children: React.ReactNode
}) {
  const t = usePaper()
  return (
    <SwipeSheet visible={visible} onClose={onClose} scroll label={`${title}, ${name}`}>
      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        <View>
          <Kicker>{name}</Kicker>
          <ScTitle size={44} style={{ marginTop: 2 }}>{title}</ScTitle>
        </View>
        {!!reason && <Text style={[styles.reason, { color: t.ink }]}>{reason}</Text>}
        {children}
        <Text style={[styles.foot, { color: t.textMuted }]}>Used for the rest of today&apos;s sets. Swipe down when you&apos;re done.</Text>
      </View>
    </SwipeSheet>
  )
}

const styles = StyleSheet.create({
  photoArea: { flex: 1, overflow: "hidden" },
  info: {
    position: "absolute", right: 16, top: 12, width: 44, height: 44, borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.92)", alignItems: "center", justifyContent: "center",
  },
  card: { marginTop: -30, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 24, paddingBottom: 16 },
  cols: { flexDirection: "row", gap: 20, alignItems: "stretch" },
  amountCol: { gap: 8 },
  rule: { width: 1 },
  loadCol: { flex: 1, minWidth: 0, gap: 8 },
  load: { fontFamily: font.title, fontSize: 44, lineHeight: 46, textTransform: "uppercase" },
  note: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16 },
  noteText: { flex: 1, fontFamily: font.body, fontSize: 15, lineHeight: 20 },
  undo: { fontFamily: font.bold, fontSize: 15, textDecorationLine: "underline" },
  sheetPhoto: { borderRadius: 22 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 18 },
  chipText: { fontFamily: font.bold, fontSize: 15 },
  notes: { fontFamily: font.body, fontSize: 17, lineHeight: 25, marginTop: 8 },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 18, borderRadius: 24 },
  stepBtn: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  stepBtnText: { fontFamily: font.bold, fontSize: 30, lineHeight: 34 },
  stepValue: { fontFamily: font.poster, fontSize: 72, lineHeight: 70, includeFontPadding: false },
  units: { flexDirection: "row", padding: 4, borderRadius: 24, borderWidth: 1.5 },
  unitBtn: { flex: 1, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  unitText: { fontFamily: font.bold, fontSize: 16 },
  reason: { fontFamily: font.body, fontSize: 15, lineHeight: 21 },
  foot: { fontFamily: font.body, fontSize: 15, lineHeight: 21 },
})
