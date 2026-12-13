import { StartBar } from "@/components/paper"
import { ScPhoto } from "@/components/sc/ui"
import { StepDeck } from "@/components/workout/Steps"
import { IntroHero } from "@/components/workout/WorkoutHero"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { noteSteps } from "@/utils/blockNotes"
import React from "react"
import { ScrollView, StyleSheet, Text, View } from "react-native"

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

// The S&C block's first screen. Restyle canvas (board "S&C starts",
// Federico 2026-12-12): the block's name centred with the curtain melt,
// like every block's start; one row per exercise on the paper (its photo,
// name, the target big and the load under it), split by hairlines; the
// coach's steps as cards; Start as the ink bar.
export function ScIntro({ title, l2, rows, note, startLabel = "Start", startSub, startDisabled, onStart, overlay }: {
  title: string
  /** Level 2 under the name ("18 min"). */
  l2?: string | null
  rows: IntroRow[]
  note?: string | null
  startLabel?: string
  /** Under Start ("3 rounds"). */
  startSub?: string
  startDisabled?: boolean
  onStart: () => void
  /** The first time: the "New look" card over the intro. */
  overlay?: React.ReactNode
}) {
  const t = usePaper()
  const steps = noteSteps(note)
  return (
    <View style={{ flex: 1 }}>
      <IntroHero title={title} l2={l2 ?? null} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 18, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 24 }}>
          {rows.map((r, i) => (
            <View
              key={r.key}
              accessible
              accessibilityLabel={`${r.name}. ${r.amount}${r.unit ? ` ${r.unit}` : ""}${r.sub ? `. ${r.sub}` : ""}`}
              style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: t.hairline }]}
            >
              <ScPhoto uri={r.photoUri} style={styles.thumb} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.name, { color: t.ink }]} numberOfLines={2}>{r.name}</Text>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 4 }}>
                  <Text style={[styles.amount, { color: t.ink }]} numberOfLines={1}>{r.amount}</Text>
                  {!!r.unit && <Text style={[styles.unit, { color: t.muted }]}>{r.unit}</Text>}
                </View>
                {!!r.sub && <Text style={[styles.unit, { color: t.muted, marginTop: 2 }]} numberOfLines={1}>{r.sub}</Text>}
              </View>
            </View>
          ))}
        </View>
        {steps.length > 0 && <StepDeck steps={steps} style={{ marginTop: 22 }} />}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
        <StartBar label={startLabel} sub={startSub} onPress={onStart} disabled={startDisabled} />
      </View>
      {overlay}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 12 },
  thumb: { width: 72, height: 72, borderRadius: 16 },
  name: { fontFamily: font.bold, fontSize: 17, lineHeight: 22 },
  amount: { fontFamily: font.black, fontSize: 24, lineHeight: 26 },
  unit: { fontFamily: font.body, fontSize: 14, lineHeight: 18 },
})
