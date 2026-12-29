import { TimerRing } from "@/components/IntervalVisuals"
import { usePageSize } from "@/components/home/day/pageSize"
import { StartBar, usePaper } from "@/components/paper"
import { BigCircle, StrokeIcon } from "@/components/project/CoachParts"
import { PartHero } from "@/components/workout/WorkoutHero"
import { StepScroll } from "@/components/workout/Steps"
import { font } from "@/theme/paper/tokens"
import { noteSteps, type NoteChip } from "@/utils/blockNotes"
import { useHeaderBack } from "@/utils/blockTimer"
import { clipsLabel, filmLine, filmSize } from "@/utils/freeSession"
import { fitDialSize } from "@/utils/timerDial"
import { Ionicons } from "@expo/vector-icons"
import React, { useState } from "react"
import { StyleSheet, Text, View } from "react-native"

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
// With `film` (a Free session the coach set to record video, Federico
// 2026-12-23) Project bouldering's green Film circle sits over the bar, as
// big as the room allows, with the clips saved so far under it; beside the
// dial when there is one, and small at the bar's left with `children`, so
// the wall keeps its size.
export function ActiveScreen({ title, meta, onBack, notes, words, chips, ring, film, action, children }: {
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
  /** The green Film circle: opens the camera. `saved`: clips filmed so far. */
  film?: { saved: number; onPress: () => void }
  /** The ink bar at the bottom. `next`: what comes after it, e.g. "one question". */
  action: { label: string; next?: string; icon?: IconName; onPress: () => void }
  children?: React.ReactNode
}) {
  const { height: windowH } = usePageSize()
  const t = usePaper()
  const [area, setArea] = useState({ w: 0, h: 0 })
  useHeaderBack(onBack)
  const steps = noteSteps(notes)

  return (
    <View style={styles.root}>
      <PartHero title={title} l2={meta} />
      {steps.length > 0 && (
        // Long steps scroll inside the top third, so the dial keeps its room
        // (with no dial they take it). A short phone gives the Film circle more.
        <StepScroll
          steps={steps}
          words={words}
          chips={chips}
          maxHeight={ring || children || film ? Math.round(windowH * (film && windowH < 700 ? 0.24 : 0.3)) : undefined}
        />
      )}
      {children ? (
        <>
          <View style={styles.children}>{children}</View>
          {ring && (
            <View style={styles.ringSmall}>
              <TimerRing {...ring} size={150} />
            </View>
          )}
        </>
      ) : ring || film ? (
        <View
          style={styles.ringArea}
          onLayout={(e) => {
            const { width: w, height: h } = e.nativeEvent.layout
            setArea((a) => (Math.abs(a.w - w) < 1 && Math.abs(a.h - h) < 1 ? a : { w, h }))
          }}
        >
          {area.h > 0 && (film ? (
            <>
              <View style={styles.filmRow}>
                {ring && <TimerRing {...ring} size={FILM_DIAL} />}
                <BigCircle size={filmSize(area.w, area.h, ring ? FILM_DIAL_W : 0)} label="Film" film onPress={film.onPress} />
              </View>
              <View style={styles.filmLine}>
                {film.saved > 0 && <StrokeIcon name="check" size={17} color={t.mintText} width={2.8} />}
                <Text style={{ fontFamily: font.body, fontSize: 15, lineHeight: 20, color: t.ink }} numberOfLines={1}>{filmLine(film.saved)}</Text>
              </View>
            </>
          ) : ring && <TimerRing {...ring} size={fitDialSize(area.w - 32, area.h - 16)} />)}
        </View>
      ) : steps.length === 0 && <View style={{ flex: 1 }} />}
      <View style={styles.footer}>
        {film && !!children && <BigCircle size={72} label="Film" film onPress={film.onPress} />}
        <StartBar
          label={action.label}
          sub={film && children && film.saved > 0 ? `${clipsLabel(film.saved)} saved` : action.next ? `Next · ${action.next}` : undefined}
          icon={action.icon ?? "checkmark"}
          onPress={action.onPress}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  )
}

// The count-up dial beside the Film circle (the dial look starts at 120).
const FILM_DIAL = 150
const FILM_DIAL_W = 172 // with its ticks

const styles = StyleSheet.create({
  root: { flex: 1 },
  children: { flex: 1, marginTop: 12 },
  ringSmall: { alignItems: "center", paddingTop: 8 },
  ringArea: { flex: 1, alignItems: "center", justifyContent: "center" },
  filmRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20 },
  filmLine: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 10 },
  footer: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
})
