import { BlockNotes } from "@/components/BlockNotes"
import { Melt, PosterHeadline, posterSize } from "@/components/paper"
import { ScFooter, ScPhoto, useSheetColor } from "@/components/sc/ui"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { useHeaderBack, useHeaderLeft } from "@/utils/blockTimer"
import React from "react"
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"

export interface IntroRow {
  key: string
  name: string
  /** The target, big: "8–12", "30 s". */
  amount: string
  /** After it, small: "reps". */
  unit?: string
  /** Under it: the load ("12 kg", "Green band") or "each side". */
  sub?: string
  photoUri?: string
}

// The S&C block's first screen (Federico's canvas "Intro B", 2026-12-08):
// "Strength & conditioning" on the header's left, the block name as the
// poster, one white card per exercise with its photo, target and load, on
// the green melt (no purple), and Start. The cards share the room; past four
// they scroll.
export function ScIntro({ title, rows, note, startLabel = "Start", startDisabled, onStart, onBack, overlay }: {
  title: string
  rows: IntroRow[]
  note?: string | null
  startLabel?: string
  startDisabled?: boolean
  onStart: () => void
  onBack?: () => void
  /** The first time: the "New look" card over the intro. */
  overlay?: React.ReactNode
}) {
  const t = usePaper()
  const sheetColor = useSheetColor()
  const { width, height } = useWindowDimensions()
  useHeaderBack(onBack)
  useHeaderLeft({ kind: "label", text: "Strength & conditioning" })
  const size = Math.min(82, posterSize(title, 82, width))
  const small = height < 700
  const fill = rows.length <= 4
  const cards = rows.map((r) => (
    <View
      key={r.key}
      accessible
      accessibilityLabel={`${r.name}. ${r.amount}${r.unit ? ` ${r.unit}` : ""}${r.sub ? `. ${r.sub}` : ""}`}
      style={[
        styles.card,
        { backgroundColor: sheetColor, borderColor: t.cardBorder },
        fill ? { flex: 1, minHeight: small ? 72 : 88, maxHeight: 150 } : { height: small ? 88 : 104 },
      ]}
    >
      <ScPhoto uri={r.photoUri} style={{ width: small ? 92 : 118, alignSelf: "stretch" }} />
      <View style={styles.cardText}>
        <Text style={[styles.name, { color: t.ink, fontSize: small ? 18 : 21, lineHeight: small ? 22 : 25 }]} numberOfLines={2}>{r.name}</Text>
        <Text style={[styles.amount, { color: t.ink }]} numberOfLines={1}>
          {r.amount}
          {!!r.unit && <Text style={[styles.unit, { color: t.textMuted }]}> {r.unit}</Text>}
        </Text>
        {!!r.sub && <Text style={[styles.sub, { color: t.textMuted }]} numberOfLines={1}>{r.sub}</Text>}
      </View>
    </View>
  ))
  return (
    <View style={{ flex: 1 }}>
      <Melt top={0} height={320} green />
      <View style={styles.poster}>
        <PosterHeadline size={size}>{title}</PosterHeadline>
      </View>
      {fill ? (
        <View style={styles.list}>
          {cards}
          {!!note?.trim() && <BlockNotes text={note} />}
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.list, { flex: undefined }]} showsVerticalScrollIndicator={false}>
          {cards}
          {!!note?.trim() && <BlockNotes text={note} />}
        </ScrollView>
      )}
      <ScFooter label={startLabel} icon="play" onPress={onStart} disabled={startDisabled} />
      {overlay}
    </View>
  )
}

const styles = StyleSheet.create({
  poster: { paddingHorizontal: 16, paddingTop: 12 },
  list: { flex: 1, gap: 12, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 },
  card: { flexDirection: "row", borderWidth: 1, borderRadius: 24, overflow: "hidden" },
  cardText: { flex: 1, minWidth: 0, justifyContent: "center", gap: 4, paddingHorizontal: 16, paddingVertical: 10 },
  name: { fontFamily: font.bold },
  amount: { fontFamily: font.title, fontSize: 26, lineHeight: 28, textTransform: "uppercase" },
  unit: { fontFamily: font.body, fontSize: 15, textTransform: "none" },
  sub: { fontFamily: font.body, fontSize: 15, lineHeight: 20 },
})
