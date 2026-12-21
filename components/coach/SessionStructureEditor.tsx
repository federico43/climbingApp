import { BLOCK_LABELS } from "@/components/workoutBlocks"
import { AddBar, GhostButton, Mono, NavBar, Options, PaperBackground, SectionHeader, Stepper, TextField, usePaper } from "@/components/paper"
import { PaperSheet } from "@/components/paper/PaperSheet"
import type { BlockRow } from "@/services/BoulderGraphService"
import { font } from "@/theme/paper/tokens"
import { ADAPTATION_COLOR, resolveAdaptation } from "@/utils/adaptations"
import { SESSION_LABEL } from "@/utils/planTraits"
import type { MainType } from "@/utils/planRotation"
import {
  STRUCTURE_MAX_COPIES, STRUCTURE_MAX_STEPS, STRUCTURE_MINUTES,
  addStep, canGoInStructure, changeStep, defaultStructure, hasTimeLimit, isDefaultStructure, refOf, removeStep, reorderStructure,
  rowFor, rowMinutes, stepMinutes, structureBlocks, structureItems, structureMinutes,
  type SessionStructure, type StructureItem,
} from "@/utils/sessionStructure"
import { barTone } from "@/utils/timeColumn"
import { Ionicons } from "@expo/vector-icons"
import { useMemo, useState } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import DraggableFlatList, { type RenderItemParams } from "react-native-draggable-flatlist"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// One session type's structure (Federico 2026-12-21, mockup
// https://claude.ai/artifact/14uhjrkPesYd1mysaR1FAD): its blocks in order,
// how many times each, their minutes, and where S&C goes. It covers the plan
// form as a page of its own; Done hands the structure back to the form,
// which saves it with the plan. Rules in utils/sessionStructure.ts.

export function SessionStructureEditor({ type, value, library, showSc, onCancel, onDone }: {
  type: MainType
  value: SessionStructure
  /** null while it loads. */
  library: BlockRow[] | null
  /** S&C goes somewhere in this session (on, and not at the start). */
  showSc: boolean
  onCancel: () => void
  onDone: (s: SessionStructure) => void
}) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const [draft, setDraft] = useState(value)
  const [picking, setPicking] = useState(false)
  // The step whose minutes sheet is open.
  const [timing, setTiming] = useState<number | null>(null)
  const rows = useMemo(() => library ?? [], [library])
  const isDefault = isDefaultStructure(type, draft)
  const blocks = structureBlocks(draft)
  const full = draft.steps.length >= STRUCTURE_MAX_STEPS
  const items = structureItems(draft).filter((x) => showSc || x !== "sc")
  const timed = timing === null ? undefined : draft.steps[timing]
  const timedRow = timed && rowFor(refOf(timed), rows)

  const renderItem = ({ item, drag, isActive }: RenderItemParams<StructureItem>) => {
    if (item === "sc") {
      return (
        <Pressable
          onLongPress={drag}
          delayLongPress={200}
          accessibilityRole="button"
          accessibilityLabel="S&C goes here"
          accessibilityHint="Long-press to move it"
          style={[styles.sc, isActive && { backgroundColor: t.paper }]}
        >
          <View style={[styles.scLine, { borderColor: t.violet }]} />
          <Mono color={t.violet}>S&C goes here</Mono>
          <View style={[styles.scLine, { borderColor: t.violet }]} />
        </Pressable>
      )
    }
    const step = draft.steps[item]
    const minutes = stepMinutes(step, rows)
    const canTime = hasTimeLimit(step.type)
    const detail = !library ? "" : minutes === null ? "Not in your library" : step.timeLimit ? `${minutes} min` : `About ${minutes} min`
    return (
      <View style={[styles.row, { borderBottomColor: t.hairline }, isActive && { backgroundColor: t.paper }]}>
        <Pressable
          onPress={canTime ? () => setTiming(item) : undefined}
          onLongPress={drag}
          delayLongPress={200}
          accessibilityRole="button"
          accessibilityLabel={`${step.name}, ${detail}`}
          accessibilityHint={canTime ? "Tap to set its minutes, long-press to move it" : "Long-press to move it"}
          style={styles.rowMain}
        >
          <Ionicons name="reorder-two-outline" size={20} color={t.muted} />
          <View style={styles.rowText}>
            <Text style={[styles.name, { color: t.ink }]}>{step.name}</Text>
            {!!detail && <Mono color={t.muted} style={canTime ? styles.underlined : undefined}>{detail}</Mono>}
          </View>
        </Pressable>
        <Pressable
          onPress={() => setDraft((s) => changeStep(s, item, { copies: (step.copies % STRUCTURE_MAX_COPIES) + 1 }))}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`${step.name}: ${step.copies} time${step.copies === 1 ? "" : "s"}. Change`}
          style={({ pressed }) => [styles.copies, { borderColor: t.outline }, pressed && { backgroundColor: t.inputFill }]}
        >
          <Text style={[styles.copiesText, { color: t.ink }]}>× {step.copies}</Text>
        </Pressable>
        <Pressable
          onPress={() => setDraft((s) => removeStep(s, item))}
          disabled={draft.steps.length <= 1}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${step.name}`}
          style={[styles.remove, { borderColor: t.outline }, draft.steps.length <= 1 && { opacity: 0.35 }]}
        >
          <Ionicons name="close" size={16} color={t.ink} />
        </Pressable>
      </View>
    )
  }

  return (
    <PaperBackground style={[StyleSheet.absoluteFill, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {/* Its own root: Android needs one inside a Modal for the drag. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <NavBar
          title="Session structure"
          status={isDefault ? "Default" : "Custom"}
          onCancel={onCancel}
          onSave={() => onDone(draft)}
          saveLabel="Done"
        />
        <DraggableFlatList
          data={items}
          keyExtractor={(x) => String(x)}
          renderItem={renderItem}
          onDragEnd={({ data }) => setDraft((s) => reorderStructure(s, data))}
          containerStyle={{ flex: 1 }}
          contentContainerStyle={styles.list}
          extraData={[draft, library, t]}
          ListHeaderComponent={
            <View style={styles.head}>
              <Text style={[styles.title, { color: t.ink }]} accessibilityRole="header">{SESSION_LABEL[type]}</Text>
              <Text style={[styles.sub, { color: t.ink }]}>
                {blocks} block{blocks === 1 ? "" : "s"}{library ? ` · about ${structureMinutes(draft, rows)} min` : ""}
              </Text>
              <Text style={[styles.help, styles.headHelp, { color: t.textMuted }]}>
                Hold a row to move it. Tap its minutes to change them, or × 1 to repeat it.
              </Text>
            </View>
          }
          ListFooterComponent={
            <View style={styles.foot}>
              {full
                ? <Text style={[styles.help, { color: t.textMuted }]}>That&apos;s the most a session takes: {STRUCTURE_MAX_STEPS} different rows. Remove one to add another.</Text>
                : <AddBar label="Add a block from the library" onPress={() => setPicking(true)} />}
              <Text style={[styles.help, { color: t.textMuted }]}>
                The minutes are only the climbing: no warm-up, S&C or tests. On a route exploration day, the
                exploration takes the first Project bouldering&apos;s place, if there is one.
              </Text>
              {!isDefault && <GhostButton label="Reset to default" icon="refresh" onPress={() => setDraft(defaultStructure(type))} />}
            </View>
          }
        />

        <BlockPicker
          visible={picking}
          library={library}
          onPick={(row) => { setDraft((s) => addStep(s, row)); setPicking(false) }}
          onClose={() => setPicking(false)}
        />
        <PaperSheet visible={!!timed} onClose={() => setTiming(null)} title={timed?.name} sub="Minutes in this session">
          {timed && timing !== null && (
            <View style={styles.sheetBody}>
              <Options
                label="Minutes"
                options={[
                  { key: "own", label: "The block's own", sub: timedRow ? `About ${rowMinutes(timedRow)} min` : undefined },
                  { key: "set", label: "Set a time", sub: "For this session" },
                ]}
                value={timed.timeLimit ? "set" : "own"}
                onChange={(k) => setDraft((s) => changeStep(s, timing, {
                  timeLimit: k === "own" ? undefined : timed.timeLimit ?? nearestMinutes(timedRow ? rowMinutes(timedRow) : 15),
                }))}
              />
              {!!timed.timeLimit && (
                <Stepper
                  label="Minutes"
                  {...STRUCTURE_MINUTES}
                  value={timed.timeLimit}
                  onChange={(n) => setDraft((s) => changeStep(s, timing, { timeLimit: n }))}
                />
              )}
              {timed.copies > 1 && <Text style={[styles.help, { color: t.textMuted }]}>It runs {timed.copies} times, each for this long.</Text>}
            </View>
          )}
        </PaperSheet>
      </GestureHandlerRootView>
    </PaperBackground>
  )
}

// The stepper's value closest to a block's own time.
function nearestMinutes(n: number): number {
  const { min, max, step } = STRUCTURE_MINUTES
  return Math.min(max, Math.max(min, Math.round(n / step) * step))
}

// Every library block but route exploration (the plan's own switch), by type.
function BlockPicker({ visible, library, onPick, onClose }: {
  visible: boolean
  library: BlockRow[] | null
  onPick: (row: BlockRow) => void
  onClose: () => void
}) {
  const t = usePaper()
  const [query, setQuery] = useState("")
  const q = query.trim().toLowerCase()
  const found = (library ?? []).filter((r) => canGoInStructure(r.type) && (!q || r.name.toLowerCase().includes(q)))
  const groups = (Object.keys(BLOCK_LABELS) as (keyof typeof BLOCK_LABELS)[])
    .map((type) => ({ type, rows: found.filter((r) => r.type === type) }))
    .filter((g) => g.rows.length > 0)
  return (
    <PaperSheet visible={visible} onClose={onClose} title="Add a block" sub="From your library">
      <View style={styles.sheetBody}>
        <TextField value={query} onChangeText={setQuery} placeholder="Search" accessibilityLabel="Search blocks" autoCorrect={false} />
        {groups.length === 0 && (
          <Text style={[styles.help, { color: t.textMuted }]}>{library ? "No blocks found." : "Loading your library…"}</Text>
        )}
        {groups.map(({ type, rows }) => (
          <View key={type}>
            <SectionHeader>{BLOCK_LABELS[type]}</SectionHeader>
            {rows.map((r) => (
              <Pressable
                key={r.$id}
                onPress={() => onPick(r)}
                accessibilityRole="button"
                accessibilityLabel={`Add ${r.name}`}
                style={({ pressed }) => [styles.pick, { borderBottomColor: t.hairline }, pressed && { opacity: 0.6 }]}
              >
                <View style={[styles.dot, { backgroundColor: barTone(ADAPTATION_COLOR[adaptationOf(r)], true, t.mode === "dark") }]} />
                <View style={styles.rowText}>
                  <Text style={[styles.name, { color: t.ink }]}>{r.name}</Text>
                  <Mono color={t.muted}>About {rowMinutes(r)} min</Mono>
                </View>
                <Ionicons name="add" size={22} color={t.ink} />
              </Pressable>
            ))}
          </View>
        ))}
      </View>
    </PaperSheet>
  )
}

function adaptationOf(row: BlockRow) {
  try { return resolveAdaptation({ ...JSON.parse(row.data), type: row.type }) } catch { return resolveAdaptation({ type: row.type } as any) }
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingBottom: 40, width: "100%", maxWidth: 640, alignSelf: "center" },
  head: { paddingTop: 22, paddingBottom: 10 },
  title: { fontFamily: font.black, fontSize: 48, lineHeight: 48, textTransform: "uppercase", includeFontPadding: false },
  sub: { fontFamily: font.light, fontSize: 16, letterSpacing: 3, textTransform: "uppercase", marginTop: 6 },
  headHelp: { marginTop: 12 },
  help: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1 },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 10 },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontFamily: font.bold, fontSize: 17, lineHeight: 21 },
  underlined: { textDecorationLine: "underline" },
  copies: { minWidth: 52, height: 40, borderRadius: 20, borderWidth: 1.5, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  copiesText: { fontFamily: font.bold, fontSize: 15 },
  remove: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  sc: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  scLine: { flex: 1, borderTopWidth: 1.5, borderStyle: "dashed", opacity: 0.5 },
  foot: { gap: 16, marginTop: 18 },
  sheetBody: { gap: 16, marginTop: 16 },
  pick: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 8, borderBottomWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
})
