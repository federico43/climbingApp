import { TimerRing } from "@/components/IntervalVisuals"
import { StartBar } from "@/components/paper"
import { PartHero } from "@/components/workout/WorkoutHero"
import { StepList } from "@/components/workout/Steps"
import { noteSteps, type NoteChip } from "@/utils/blockNotes"
import { useHeaderBack } from "@/utils/blockTimer"
import { fitDialSize } from "@/utils/timerDial"
import { Ionicons } from "@expo/vector-icons"
import React, { useState } from "react"
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"

type IconName = React.ComponentProps<typeof Ionicons>["name"]
type RingProps = React.ComponentProps<typeof TimerRing>

// A part while it runs (restyle canvas batch 2, Federico 2026-12-12): what
// you do now is the big name, left-aligned with the side melt, and stays
// big while it runs (the clock is the header's pill); a thin level 2 under
// it ("Easy routes · 5 min"); the coach's steps as a short numbered list
// (key words heavy, the rest light); a dial when the part has one; the ink
// bar that ends the part, with what comes next on its mono line.
// With `children` (e.g. the spray wall viewer) they take the room and the
// dial, if any, sits small under them.
export function ActiveScreen({ title, meta, onBack, notes, words, chips, ring, action, children }: {
  title: string
  /** Level 2 under the name, e.g. "8:00 total". */
  meta?: string | null
  onBack?: () => void
  /** The coach's steps (one per line or sentence). */
  notes?: string | null
  /** Extra words to make heavy in the steps. */
  words?: string[]
  /** Colour chips under a step, by step index (0 = first). */
  chips?: Record<number, NoteChip[]>
  /** The dial; ActiveScreen sizes it. What comes next goes on the bar, not under the dial. */
  ring?: Omit<RingProps, "size" | "next">
  /** The ink bar at the bottom. `next`: what comes after it, e.g. "one question". */
  action: { label: string; next?: string; icon?: IconName; onPress: () => void }
  children?: React.ReactNode
}) {
  const { height: windowH } = useWindowDimensions()
  const [size, setSize] = useState(0)
  useHeaderBack(onBack)
  const steps = noteSteps(notes)

  return (
    <View style={styles.root}>
      <PartHero title={title} l2={meta} />
      {steps.length > 0 && (
        // Long steps scroll inside the top third, so the dial keeps its room
        // (with no dial they take it).
        <ScrollView
          style={ring || children ? { flexGrow: 0, maxHeight: Math.round(windowH * 0.3) } : { flex: 1 }}
          contentContainerStyle={{ paddingTop: 12 }}
          showsVerticalScrollIndicator={false}
        >
          <StepList steps={steps} words={words} chips={chips} />
        </ScrollView>
      )}
      {!ring && !children ? (
        steps.length === 0 && <View style={{ flex: 1 }} />
      ) : children ? (
        <>
          <View style={styles.children}>{children}</View>
          {ring && (
            <View style={styles.ringSmall}>
              <TimerRing {...ring} size={150} />
            </View>
          )}
        </>
      ) : (
        <View
          style={styles.ringArea}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout
            setSize(fitDialSize(width - 32, height - 16))
          }}
        >
          {ring && size > 0 && <TimerRing {...ring} size={size} />}
        </View>
      )}
      <View style={styles.footer}>
        <StartBar
          label={action.label}
          sub={action.next ? `Next · ${action.next}` : undefined}
          icon={action.icon ?? "checkmark"}
          onPress={action.onPress}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  children: { flex: 1, marginTop: 12 },
  ringSmall: { alignItems: "center", paddingTop: 8 },
  ringArea: { flex: 1, alignItems: "center", justifyContent: "center" },
  footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
})
