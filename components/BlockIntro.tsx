import { TimeColumn } from "@/components/home/day/TimeColumn"
import { StartBar, TextButton } from "@/components/paper"
import { IntroHero, PartHero } from "@/components/workout/WorkoutHero"
import { StepDeck } from "@/components/workout/Steps"
import { noteSteps } from "@/utils/blockNotes"
import { useHeaderBack } from "@/utils/blockTimer"
import type { ColumnPart } from "@/utils/timeColumn"
import { Ionicons } from "@expo/vector-icons"
import React, { useState } from "react"
import { ScrollView, StyleSheet, View } from "react-native"

type IconName = React.ComponentProps<typeof Ionicons>["name"]

// A block's screen before it starts (restyle canvas batch 2, Federico
// 2026-12-12: "block start = Today layout"): the block's name centred with
// the curtain melt falling on it, its minutes (and other facts) as level 2,
// then what it holds: its parts as the time column (`parts`), anything the
// block adds (`children`: facts, a level, last time), and the coach's
// steps as cards to swipe; the ink Start bar at the bottom. The workout's
// header (block pill, Back, ⋯, close) sits above; `onBack` sets what its
// Back does here.
export function BlockIntro({
  title, onBack, facts = [], note, children, parts, words, part, step,
  startLabel = "Start", startSub, startIcon = "play", onStart, startDisabled, secondary,
}: {
  title: string
  onBack?: () => void
  /** Level 2 under the name, e.g. ["10 min", "6 rounds"]; empty ones are skipped. */
  facts?: (string | null | undefined | false)[]
  /** The coach's note (block description): one card per step to swipe. */
  note?: string | null
  /** Kept for callers; the cards say "Step 1 of 3". */
  notesTitle?: string
  /** Words to make heavy in the steps. */
  words?: string[]
  /** The step on show, when something else picks it (the coach's live phone). */
  step?: number
  children?: React.ReactNode
  /** The block's parts as the time column (Route exploration: warm-up, breathe, explore, project). */
  parts?: ColumnPart[]
  /** A part inside a block about to start (Breathe, Explore): its name left with the side melt, not centred. */
  part?: boolean
  startLabel?: string
  /** Mono line under the label, e.g. "Free session · 4 min". */
  startSub?: string
  startIcon?: IconName
  onStart: () => void
  startDisabled?: boolean
  /** A second, quieter action under the Start bar (Fall practice's "Not today"). */
  secondary?: { label: string; onPress: () => void }
}) {
  useHeaderBack(onBack)
  const steps = noteSteps(note)
  const l2 = facts.filter(Boolean).join(" · ")
  const [area, setArea] = useState(0)
  const hasParts = !!parts?.length
  // The column takes the room the screen has (Today's 300 on a big phone).
  const columnH = Math.max(160, Math.min(300, area - (children ? 120 : 24)))

  return (
    <View style={styles.root}>
      {part ? <PartHero title={title} l2={l2 || null} l2Lines={2} /> : <IntroHero title={title} l2={l2 || null} />}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        onLayout={(e) => setArea(Math.round(e.nativeEvent.layout.height))}
      >
        {hasParts && area > 0 && (
          <View style={styles.side}>
            <TimeColumn parts={parts!} height={columnH} />
          </View>
        )}
        {children && <View style={[styles.side, hasParts && { marginTop: 22 }]}>{children}</View>}
        {steps.length > 0 && <StepDeck steps={steps} words={words} index={step} style={{ marginTop: hasParts || children ? 26 : 0 }} />}
      </ScrollView>
      <View style={styles.footer}>
        <StartBar label={startLabel} sub={startSub} icon={startIcon} onPress={onStart} disabled={startDisabled} />
        {secondary && (
          <View style={styles.secondary}>
            <TextButton label={secondary.label} onPress={secondary.onPress} />
          </View>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, paddingTop: 26, paddingBottom: 12 },
  side: { paddingHorizontal: 24 },
  footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 12 },
  secondary: { alignItems: "center", justifyContent: "center", minHeight: 44 },
})
