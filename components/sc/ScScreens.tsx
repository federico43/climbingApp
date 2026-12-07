import { ringFill, timerColor, TimerRing } from "@/components/IntervalVisuals"
import { CardTitle, Mono, PosterHeadline, Stepper } from "@/components/paper"
import { EffortRow, Ghost, Label } from "@/components/sc/parts"
import { useC } from "@/theme/paper/legacy"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { clockLabel, type Side } from "@/utils/scFlow"
import type { Effort } from "@/utils/scProgression"
import { fitDialSize } from "@/utils/timerDial"
import { Ionicons } from "@expo/vector-icons"
import { Image } from "expo-image"
import React, { useState } from "react"
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"

// The S&C block's running screens (docs/sc-block-ux.md, Phase 8). Content
// only: the block puts them on its screen with the Start bar under them.
// Big type for what's read from the floor (target, load, timers), mono for
// labels, mint only on actions.

/** Phones under this height get the smaller Set & log sizes. */
const COMPACT_HEIGHT = 760

/** Poster size that keeps `text` on one line (Archivo ExtraCondensed, ~9 letters at 82 pt on a 390 pt screen). */
function fitPoster(text: string, max: number, width: number): number {
  const fit = ((82 * 9) / Math.max(4, text.length)) * Math.min(1, width / 390)
  return Math.round(Math.min(max, fit))
}

/** The brief's head: name, the target as a poster ("8–12"), what it counts and the focus as words, the focus cue. */
export function ScTargetHead({ name, big, unit, focus, cue, accessory }: {
  name: string
  big: string
  unit: string
  focus?: string
  cue?: string
  /** Next to the name (the notes button when there's no photo). */
  accessory?: React.ReactNode
}) {
  const t = usePaper()
  const { width } = useWindowDimensions()
  return (
    <View style={styles.head}>
      <View style={styles.nameRow}>
        <CardTitle size={30} numberOfLines={2} style={styles.flexText}>{name}</CardTitle>
        {accessory}
      </View>
      <View style={styles.targetRow}>
        <PosterHeadline size={fitPoster(big, 64, width)} wordPerLine={false} numberOfLines={1}>{big}</PosterHeadline>
        <View style={styles.targetMeta}>
          <Mono size={10.5} color={t.ink}>{unit}</Mono>
          {!!focus && <Mono size={11} color={t.label}>{focus}</Mono>}
        </View>
      </View>
      {!!cue && <Text style={[styles.cue, { color: t.textMuted }]}>{cue}</Text>}
    </View>
  )
}

/**
 * The load on the brief: what it is, big, and one line on why (last time's
 * result, or the automatic easier round with its Undo). Change opens the
 * sheet with the weight, band, level and setting.
 */
export function ScLoadCard({ label, value, reason, onChange, onUndo }: {
  label: string
  value: string
  reason?: string
  onChange: () => void
  onUndo?: () => void
}) {
  const t = usePaper()
  return (
    <View style={[styles.loadCard, { backgroundColor: t.card, borderColor: t.cardBorder }]}>
      <View style={styles.loadRow}>
        <View style={styles.loadValue}>
          <Mono size={10.5} color={t.label}>{label}</Mono>
          <CardTitle size={34} numberOfLines={2}>{value}</CardTitle>
        </View>
        {!!onUndo && <Ghost label="Undo" onPress={onUndo} accessibilityLabel="Undo, keep the load from before" />}
        <Ghost label="Change" onPress={onChange} accessibilityLabel={`Change ${label.toLowerCase()}`} />
      </View>
      {!!reason && <Text style={[styles.reason, { color: t.textMuted }]}>{reason}</Text>}
    </View>
  )
}

/**
 * Set & log's top half, readable from the floor while the set is done: the
 * target (poster 120) and the load (52). Tapping it opens the brief.
 */
export function ScSetLogHero({ name, big, unit, load, onPress }: {
  name: string
  big: string
  unit: string
  load?: string
  onPress?: () => void
}) {
  const t = usePaper()
  const { width, height } = useWindowDimensions()
  const compact = height < COMPACT_HEIGHT
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${big} ${unit}${load ? `, ${load}` : ""}. Exercise details`}
      style={({ pressed }) => [styles.hero, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.heroName}>
        <CardTitle size={24} numberOfLines={2} style={[styles.flexText, styles.center]}>{name}</CardTitle>
        {!!onPress && <Ionicons name="information-circle-outline" size={20} color={t.label} />}
      </View>
      <PosterHeadline size={fitPoster(big, compact ? 88 : 120, width)} wordPerLine={false} numberOfLines={1} style={styles.heroBig}>{big}</PosterHeadline>
      <Mono size={12} color={t.ink}>{unit}</Mono>
      {!!load && <CardTitle size={compact ? 40 : 52} numberOfLines={1} style={styles.heroLoad}>{load}</CardTitle>}
    </Pressable>
  )
}

export type HeldNote = "full" | "early" | "entered"
const HELD_NOTE: Record<HeldNote, string> = { full: "Full hold", early: "Ended early", entered: "Entered" }

/**
 * After a timed hold: the seconds the timer wrote, per side, as big tiles.
 * Nothing to type; tapping a tile opens a stepper to fix it. Effort is
 * optional (and not asked for mobility).
 */
export function ScHeld({ name, target, sides, amounts, notes, onChange, effort, onNamePress, title = "Held" }: {
  name: string
  /** Seconds per side. */
  target: number
  sides: boolean
  amounts: Record<Side, number | null>
  notes: Partial<Record<Side, HeldNote>>
  onChange: (side: Side, secs: number) => void
  effort?: { value: Effort | null; onChange: (v: Effort | null) => void }
  onNamePress?: () => void
  title?: string
}) {
  const t = usePaper()
  const { height } = useWindowDimensions()
  const compact = height < COMPACT_HEIGHT
  const [editing, setEditing] = useState<Side | null>(null)
  const list: Side[] = sides ? ["left", "right"] : ["left"]
  const sideName = (s: Side) => (s === "left" ? "Left side" : "Right side")
  return (
    <View style={styles.held}>
      {onNamePress ? (
        <Pressable onPress={onNamePress} accessibilityRole="button" accessibilityLabel={`${name}, exercise details`} style={styles.heldName}>
          {({ pressed }) => (
            <>
              <CardTitle size={24} numberOfLines={1} style={[styles.flexText, pressed && { opacity: 0.6 }]}>{name}</CardTitle>
              <Ionicons name="information-circle-outline" size={20} color={t.label} />
            </>
          )}
        </Pressable>
      ) : (
        <CardTitle size={24} numberOfLines={1}>{name}</CardTitle>
      )}
      <PosterHeadline size={76} wordPerLine={false} numberOfLines={1}>{title}</PosterHeadline>
      <Mono size={11} color={t.label} style={styles.heldTarget}>{`Target ${target} s${sides ? " each side" : ""} · tap to fix`}</Mono>
      <View style={styles.tiles}>
        {list.map((s) => {
          const v = amounts[s] ?? 0
          const open = editing === s
          const note = notes[s]
          const size = (compact ? 72 : 88) - (v >= 100 ? 24 : 0)
          return (
            <Pressable
              key={s}
              onPress={() => setEditing(open ? null : s)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              accessibilityLabel={`${sides ? sideName(s) : "Held"}: ${v} seconds${note ? `, ${HELD_NOTE[note]}` : ""}. Tap to fix`}
              style={({ pressed }) => [
                styles.tile,
                { height: compact ? 160 : 200, backgroundColor: t.card, borderColor: open ? t.ink : t.ghostBorder },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Mono size={11} color={t.ink}>{sides ? sideName(s) : "Seconds"}</Mono>
              <PosterHeadline size={size} wordPerLine={false} numberOfLines={1}>{`${v} s`}</PosterHeadline>
              <Mono size={10.5} color={t.label}>{note ? HELD_NOTE[note] : " "}</Mono>
            </Pressable>
          )
        })}
      </View>
      {editing && (
        <View style={styles.fix}>
          <Label align={editing === "right" ? "right" : undefined}>{sides ? `${sideName(editing)} · seconds` : "Seconds held"}</Label>
          <Stepper
            value={amounts[editing] ?? target}
            onChange={(v) => onChange(editing, v)}
            min={0}
            max={3600}
            format={(v) => `${v} s`}
            label={sides ? `${sideName(editing)}, seconds held` : "Seconds held"}
          />
        </View>
      )}
      {!!effort && (
        <View style={styles.fix}>
          <Label>Effort · optional</Label>
          <EffortRow value={effort.value} onChange={effort.onChange} />
        </View>
      )}
    </View>
  )
}

/** One exercise as a card row: thumb (photo or icon), name, target · load. */
export function ScUpNext({ name, detail, photoUri, icon = "barbell-outline" }: {
  name: string; detail?: string; photoUri?: string; icon?: React.ComponentProps<typeof Ionicons>["name"]
}) {
  const t = usePaper()
  return (
    <View style={[styles.upNext, { backgroundColor: t.card, borderColor: t.cardBorder }]}>
      {photoUri ? (
        <Image source={{ uri: photoUri }} style={styles.upNextThumb} contentFit="cover" />
      ) : (
        <View style={[styles.upNextThumb, { backgroundColor: t.iconCircle, alignItems: "center", justifyContent: "center" }]}>
          <Ionicons name={icon} size={22} color={t.mintText} />
        </View>
      )}
      <View style={styles.upNextText}>
        <Text style={[styles.upNextName, { color: t.ink }]} numberOfLines={2}>{name}</Text>
        {!!detail && <Mono size={10.5} color={t.textMuted} numberOfLines={1}>{detail}</Mono>}
      </View>
    </View>
  )
}

/**
 * Rest between rounds: REST as a word (the phase reads without colour), the
 * dial (tap to pause), −15 / +15 s, one line per exercise made easier (or
 * harder) for the next round, and the next round's first exercise.
 */
export function ScRest({ secsLeft, total, paused, onTogglePause, nextRound, changes, upNext, onAdjust }: {
  secsLeft: number
  total: number
  paused: boolean
  onTogglePause: () => void
  /** "Round 2 of 3 next" */
  nextRound: string
  changes: { name: string; note: string; raise?: boolean }[]
  upNext?: { name: string; detail?: string; photoUri?: string }
  onAdjust: (deltaSecs: number) => void
}) {
  const C = useC()
  const t = usePaper()
  const { width, height } = useWindowDimensions()
  const size = fitDialSize(width - 32, height * 0.34 - changes.length * 28, 230)
  const running = secsLeft > 0
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.rest} showsVerticalScrollIndicator={false}>
      <PosterHeadline size={76} wordPerLine={false} numberOfLines={1}>Rest</PosterHeadline>
      <Mono size={12} color={t.ink} style={styles.restNext}>{nextRound}</Mono>
      <View style={styles.restDial}>
        <TimerRing
          size={size}
          fill={ringFill(total, secsLeft)}
          color={timerColor(C, running ? "rest" : "over")}
          title="Rest"
          seconds={secsLeft}
          text={running ? clockLabel(secsLeft) : "go!"}
          paused={paused}
          onTogglePause={running ? onTogglePause : undefined}
        />
      </View>
      <View style={styles.adjustRow}>
        <Ghost label="−15 s" height={52} width={120} onPress={() => onAdjust(-15)} accessibilityLabel="15 seconds less rest" />
        <Ghost label="+15 s" height={52} width={120} onPress={() => onAdjust(15)} accessibilityLabel="15 seconds more rest" />
      </View>
      {changes.map((c, i) => (
        <View key={i} style={styles.change}>
          <Ionicons name={c.raise ? "arrow-up" : "arrow-down"} size={18} color={t.ink} style={styles.changeIcon} />
          <Text style={[styles.changeText, { color: t.textMuted }]}>
            <Text style={[styles.changeName, { color: t.ink }]}>{c.name}</Text>
            {` · ${c.note}`}
          </Text>
        </View>
      ))}
      {!!upNext && (
        <View style={styles.upNextBlock}>
          <Mono size={11} color={t.label}>Up next</Mono>
          <ScUpNext name={upNext.name} detail={upNext.detail} photoUri={upNext.photoUri} />
        </View>
      )}
    </ScrollView>
  )
}

/** The intro's exercise list: number, name, target · load. */
export function ScExerciseList({ rows }: { rows: { name: string; detail: string }[] }) {
  const t = usePaper()
  return (
    <View style={[styles.list, { backgroundColor: t.card, borderColor: t.cardBorder }]}>
      {rows.map((r, i) => (
        <View key={i} style={[styles.listRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.hairline }]}>
          <Mono size={12} color={t.label} style={styles.listNum}>{String(i + 1).padStart(2, "0")}</Mono>
          <View style={styles.upNextText}>
            <Text style={[styles.upNextName, { color: t.ink }]} numberOfLines={2}>{r.name}</Text>
            {!!r.detail && <Mono size={10.5} color={t.textMuted} numberOfLines={2}>{r.detail}</Mono>}
          </View>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  flexText: { flexShrink: 1 },
  center: { textAlign: "center" },
  head: { gap: 0 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  targetRow: { flexDirection: "row", alignItems: "flex-end", gap: 14, marginTop: 12 },
  targetMeta: { gap: 2, paddingBottom: 4, flexShrink: 1 },
  cue: { marginTop: 10, fontFamily: font.body, fontSize: 14, lineHeight: 20 },

  loadCard: { borderRadius: 18, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 16, gap: 8 },
  loadRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  loadValue: { flex: 1, gap: 2 },
  reason: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },

  hero: { alignItems: "center", paddingTop: 4 },
  heroName: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, alignSelf: "stretch" },
  heroBig: { marginTop: 4 },
  heroLoad: { marginTop: 8 },

  held: { gap: 0 },
  heldName: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  heldTarget: { marginTop: 8 },
  tiles: { flexDirection: "row", gap: 10, marginTop: 16 },
  tile: { flex: 1, borderRadius: 22, borderWidth: 1.5, padding: 16, justifyContent: "space-between", alignItems: "flex-start" },
  fix: { marginTop: 12, gap: 4 },

  upNext: { flexDirection: "row", alignItems: "center", gap: 12, padding: 8, borderRadius: 18, borderWidth: 1 },
  upNextThumb: { width: 56, height: 56, borderRadius: 12 },
  upNextText: { flex: 1, gap: 2 },
  upNextName: { fontFamily: font.bold, fontSize: 17, lineHeight: 22 },

  rest: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  restNext: { marginTop: 6 },
  restDial: { alignItems: "center", marginTop: 8 },
  adjustRow: { flexDirection: "row", justifyContent: "center", gap: 12, marginTop: 12 },
  change: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 12 },
  changeIcon: { marginTop: 1 },
  changeText: { flex: 1, fontFamily: font.body, fontSize: 14, lineHeight: 20 },
  changeName: { fontFamily: font.bold },
  upNextBlock: { marginTop: 16, gap: 8 },

  list: { borderRadius: 20, borderWidth: 1, paddingVertical: 4 },
  listRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12, paddingHorizontal: 16 },
  listNum: { width: 22 },
})
