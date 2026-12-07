import { Mono, Stepper } from "@/components/paper"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { EFFORT_LABEL, EFFORTS, repChoices, type Effort, type Target } from "@/utils/scProgression"
import type { Side } from "@/utils/scFlow"
import { Ionicons } from "@expo/vector-icons"
import { LinearGradient } from "expo-linear-gradient"
import React, { useEffect, useState } from "react"
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

type IconName = React.ComponentProps<typeof Ionicons>["name"]

// Small pieces the S&C running screens share (docs/sc-block-ux.md, Phase 8).
// Every tap target is 44 pt or more; mint is the only action colour.

/** Outlined button, 44 pt (52 for the rest's −15 / +15 s). */
export function Ghost({ label, icon, onPress, height = 44, width, accessibilityLabel }: {
  label: string; icon?: IconName; onPress: () => void; height?: number; width?: number; accessibilityLabel?: string
}) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} hitSlop={4}>
      {({ pressed }) => (
        <View
          style={[
            styles.ghost,
            { height, borderRadius: height / 2, borderColor: t.ghostBorder, backgroundColor: pressed ? t.inputFill : "transparent" },
            width != null && { width },
          ]}
        >
          {!!icon && <Ionicons name={icon} size={17} color={t.ink} />}
          <Text style={[styles.ghostText, { color: t.ink, fontSize: height > 48 ? 18 : 15 }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

/** One choice chip: 56 pt numbers (reps), 52 pt words (effort). Selected = mint with an ink outline. */
function Chip({ label, selected, onPress, words }: { label: string; selected: boolean; onPress: () => void; words?: boolean }) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        { height: words ? 52 : 56, borderColor: selected ? t.ink : t.ghostBorder, backgroundColor: selected ? t.mint : pressed ? t.inputFill : "transparent" },
      ]}
    >
      <Text style={[words ? styles.chipWord : styles.chipNumber, { color: selected ? t.onMint : t.ink }]}>{label}</Text>
    </Pressable>
  )
}

/**
 * How many reps: one chip per count from one under the range to one over
 * ("13+"), and "Other" for anything else (a stepper). Nothing is preselected:
 * Done waits for a pick, so a tap-through can't log a perfect set by accident.
 */
export function RepChips({ target, value, onChange, label }: {
  target: Target | null; value: number | null; onChange: (v: number) => void; label?: string
}) {
  const [manual, setManual] = useState(false)
  if (!target || manual) {
    return <Stepper value={value ?? target?.low ?? 0} onChange={onChange} label={label ?? "Reps"} />
  }
  const choices = repChoices(target)
  const top = choices[choices.length - 1]
  const inChoices = value != null && choices.includes(value)
  return (
    <View style={styles.grid}>
      {choices.map((n) => (
        <View key={n} style={styles.cell4}>
          <Chip label={n === top ? `${n}+` : String(n)} selected={value === n} onPress={() => onChange(n)} />
        </View>
      ))}
      <View style={styles.cell4}>
        <Chip label="Other" words selected={value != null && !inChoices} onPress={() => { setManual(true); if (value == null) onChange(target.low) }} />
      </View>
    </View>
  )
}

/** Effort in three words, optional; tapping the selected one clears it. */
export function EffortRow({ value, onChange }: { value: Effort | null; onChange: (v: Effort | null) => void }) {
  return (
    <View style={styles.grid}>
      {EFFORTS.map((e) => (
        <View key={e} style={styles.cell3}>
          <Chip label={EFFORT_LABEL[e]} words selected={value === e} onPress={() => onChange(value === e ? null : e)} />
        </View>
      ))}
    </View>
  )
}

/** A mono label over a section ("How many?", "Effort · optional"). `align` "right": the right side's label sits on the right. */
export function Label({ children, right, align }: { children: string; right?: React.ReactNode; align?: "right" }) {
  const t = usePaper()
  return (
    <View style={[styles.labelRow, align === "right" && styles.labelRight]}>
      <Mono size={11} color={t.ink} style={{ flexShrink: 1 }}>{children}</Mono>
      {right}
    </View>
  )
}

/** Underlined text button, 44 pt tall ("Left and right differ"). */
export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={styles.textLink} hitSlop={4}>
      {({ pressed }) => <Text style={[styles.textLinkText, { color: t.ink, opacity: pressed ? 0.6 : 1 }]}>{label}</Text>}
    </Pressable>
  )
}

// The lavender glow from the edge of the side being worked (C.side), behind
// the content of a both-sides hold. Doesn't take touches.
const GLOW_STOPS = [0, 0.4, 0.8] as const
export function SideGlow({ side, strong }: { side: Side; strong?: boolean }) {
  const a = strong ? [0.35, 0.08, 0] : [0.16, 0.04, 0]
  return (
    <LinearGradient
      colors={a.map((x) => `rgba(167,139,250,${x})`) as [string, string, string]}
      locations={GLOW_STOPS as unknown as [number, number, number]}
      start={{ x: side === "left" ? 0 : 1, y: 0.5 }}
      end={{ x: side === "left" ? 1 : 0, y: 0.5 }}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    />
  )
}

// Height of the on-screen keyboard (0 when closed), so the sheet sits above it.
function useKeyboardHeight() {
  const [h, setH] = useState(0)
  useEffect(() => {
    const ios = Platform.OS === "ios"
    const show = Keyboard.addListener(ios ? "keyboardWillChangeFrame" : "keyboardDidShow", (e) => setH(e.endCoordinates.height))
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setH(0))
    return () => { show.remove(); hide.remove() }
  }, [])
  return h
}

/** Bottom sheet (the load's Change): grabber, title, close, scrolling content; safe areas and keyboard respected. */
export function ScSheet({ visible, title, onClose, children }: {
  visible: boolean; title: string; onClose: () => void; children: React.ReactNode
}) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const kb = useKeyboardHeight()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { backgroundColor: t.paper, paddingBottom: (kb > 0 ? 12 : insets.bottom) + 16, marginBottom: kb, maxHeight: kb > 0 ? "60%" : "85%" },
        ]}
      >
        <View style={[styles.grab, { backgroundColor: t.hairline }]} />
        <View style={styles.sheetHead}>
          <Text style={[styles.sheetTitle, { color: t.ink }]}>{title}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.sheetClose}>
            <Ionicons name="close" size={22} color={t.ink} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  ghost: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18, borderWidth: 1.5 },
  ghostText: { fontFamily: font.bold },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, rowGap: 8 },
  cell4: { width: "25%", paddingHorizontal: 4 },
  cell3: { width: "33.333%", paddingHorizontal: 4 },
  chip: { borderRadius: 18, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  chipNumber: { fontFamily: font.title, fontSize: 26, includeFontPadding: false },
  chipWord: { fontFamily: font.bold, fontSize: 16 },
  labelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
  labelRight: { justifyContent: "flex-end" },
  textLink: { minHeight: 44, justifyContent: "center" },
  textLinkText: { fontFamily: font.bold, fontSize: 14, textDecorationLine: "underline" },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 16, paddingTop: 8 },
  grab: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginBottom: 8 },
  sheetHead: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  sheetTitle: { flex: 1, fontFamily: font.title, fontSize: 24, textTransform: "uppercase" },
  sheetClose: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  sheetBody: { gap: 16, paddingTop: 8, paddingBottom: 8 },
})
