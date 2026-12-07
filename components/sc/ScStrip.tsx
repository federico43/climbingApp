import { IconButton, Mono } from "@/components/paper"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import React from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"

// The S&C block's one strip under the workout header (docs/sc-block-ux.md,
// Phase 8): back, "Round 1 / 3" and "Exercise 1 / 3". It replaces the block's
// own top bar and second progress bar (the workout's bar moves set by set).
// For a few seconds after Done it shows what was logged instead, with Undo.
export function ScStrip({ left, right, onBack, toast }: {
  left: string
  right?: string
  onBack?: () => void
  toast?: { text: string; onUndo: () => void } | null
}) {
  const t = usePaper()
  if (toast) {
    return (
      <View style={styles.row}>
        <View style={[styles.toast, { backgroundColor: t.ink }]} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark" size={20} color={t.mint} />
          <Text style={[styles.toastText, { color: t.paper }]} numberOfLines={1}>{toast.text}</Text>
          <Pressable onPress={toast.onUndo} accessibilityRole="button" accessibilityLabel="Undo, fix the last set" style={styles.undo}>
            {({ pressed }) => (
              <View style={[styles.undoPill, { backgroundColor: t.mint, opacity: pressed ? 0.8 : 1 }]}>
                <Text style={[styles.undoText, { color: t.onMint }]}>Undo</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>
    )
  }
  return (
    <View style={[styles.row, !onBack && styles.rowNoBack]}>
      {onBack && <IconButton icon="chevron-back" label="Back" size={40} onPress={onBack} />}
      <Mono color={t.ink} size={11}>{left}</Mono>
      {!!right && <Mono size={11} style={styles.right}>{right}</Mono>}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingHorizontal: 16, marginBottom: 4 },
  rowNoBack: { minHeight: 32 },
  right: { marginLeft: "auto" },
  toast: { flex: 1, height: 44, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 14 },
  toastText: { flex: 1, fontFamily: font.bold, fontSize: 14 },
  undo: { height: 44, justifyContent: "center", paddingRight: 6 },
  undoPill: { height: 32, borderRadius: 16, paddingHorizontal: 16, justifyContent: "center" },
  undoText: { fontFamily: font.bold, fontSize: 14 },
})
