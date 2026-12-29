import { NewBlockRing } from "@/components/blockForm"
import { AdaptationPicker, BLOCK_LABELS, Block, BlockSheetFields, SCLibraryContext } from "@/components/workoutBlocks"
import { Mono, Options, StartBar, hexAlpha } from "@/components/paper"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { ADAPTATION_COLOR, ADAPTATION_LABEL, resolveAdaptation } from "@/utils/adaptations"
import { blockMinutes, blockOrdinal, noteExcerpt, type BlockMode } from "@/utils/builderSpine"
import { barTone } from "@/utils/timeColumn"
import { noteParts } from "@/utils/blockNotes"
import { Ionicons } from "@expo/vector-icons"
import React, { useContext, useMemo, useState } from "react"
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native"
import type { EdgeInsets } from "react-native-safe-area-context"

// Phone workout builder (mock-ups 2026-11-25, "Mobile builder · spine +
// expanded block"): the blocks hang off a vertical spine of numbered nodes,
// each one a short card (category, minutes, name, the note's first line, a
// Homework chip). A tap opens the block's sheet: rename, the
// adaptation it trains, its settings, Own / Homework and the note
// for the athlete, closed with the Done bar.


function blockTitle(b: Block): string {
  if (b.type === "strength_conditioning") {
    return b.exercises.length ? b.exercises.map((e) => e.name || "Unnamed").join(", ") : "No exercises yet"
  }
  return b.blockName?.trim() || BLOCK_LABELS[b.type]
}

/** Drag handle: 2 × 3 dots. */
function Grip({ color }: { color: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 3, padding: 2 }} accessibilityElementsHidden importantForAccessibility="no">
      {[0, 1].map((c) => (
        <View key={c} style={{ gap: 3 }}>
          {[0, 1, 2].map((r) => <View key={r} style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: color }} />)}
        </View>
      ))}
    </View>
  )
}

/** The note, light, with its key numbers heavy ("Warm up with **4 orange routes**"). */
function NoteText({ text, color }: { text: string; color: string }) {
  return (
    <Text style={[styles.noteText, { color, fontFamily: font.light, fontSize: 15, lineHeight: 22 }]}>
      {noteParts(text).map((p, i) => p.key ? <Text key={i} style={{ fontFamily: font.bold }}>{p.text}</Text> : p.text)}
    </Text>
  )
}

/** The suggested warm-up, above the blocks (canvas batch 3b: no spine). */
export function SpineWarmup({ children }: { children: React.ReactNode; hasBlocks?: boolean }) {
  return <View style={{ paddingBottom: 12 }}>{children}</View>
}

// A block on the builder (canvas "App screens in the Home style", batch 3b,
// Federico 2026-12-12): a row on the paper with the Home time column's bar
// (the block's colour toned, as tall as its minutes) instead of the spine,
// the number, type and minutes in mono, the name, the note's first line;
// long-press to drag, tap for its sheet.
export function SpineBlockRow({ block, index, mode, dueLabel, isActive, isNew, onOpen, onDrag }: {
  block: Block
  index: number
  total?: number
  mode: BlockMode
  /** "Sat 29 Nov" when the block is homework. */
  dueLabel?: string
  isActive?: boolean
  /** Just made in the form: ringed for a moment. */
  isNew?: boolean
  onOpen: () => void
  onDrag: () => void
}) {
  const t = usePaper()
  const homework = mode === "homework"
  const note = noteExcerpt(block.description)
  const minutes = blockMinutes(block)
  const bar = barTone(ADAPTATION_COLOR[resolveAdaptation(block)], true, t.mode === "dark")
  return (
    <Pressable
      onPress={onOpen}
      onLongPress={onDrag}
      delayLongPress={250}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${blockTitle(block)}`}
      accessibilityHint="Long-press to reorder"
      style={({ pressed }) => [
        styles.row,
        { borderTopWidth: index === 0 ? 0 : 1, borderTopColor: t.hairline, backgroundColor: isActive ? t.paper : "transparent" },
        (pressed || isActive) && { opacity: 0.85 },
        isActive && { transform: [{ scale: 1.02 }] },
      ]}
    >
      <View style={[styles.bar, { minHeight: Math.max(52, Math.round(minutes * 4.6)), backgroundColor: bar }]} />
      <View style={styles.rowBody}>
        <Mono color={t.muted} size={9.5} numberOfLines={1}>
          {`${String(index + 1).padStart(2, "0")} · ${BLOCK_LABELS[block.type]} · ${minutes} min`}
        </Mono>
        <Text style={[styles.cardTitle, { color: t.ink }]} numberOfLines={2}>{blockTitle(block)}</Text>
        {!!note && <Text style={[styles.cardNote, { color: t.textMuted }]} numberOfLines={1}>{note}</Text>}
        {homework && (
          <View style={[styles.chip, { borderColor: t.pink }]}>
            <Mono color={t.pink} size={9.5}>{dueLabel ? `Homework · ${dueLabel}` : "Homework"}</Mono>
          </View>
        )}
      </View>
      <View style={styles.rowEnd}>
        <Grip color={hexAlpha(t.ink, 0.45)} />
        <Ionicons name="chevron-forward" size={18} color={t.muted} />
      </View>
      {isNew && <NewBlockRing radius={18} outset={12} />}
    </Pressable>
  )
}

const MODES: { key: BlockMode; label: string; icon: React.ComponentProps<typeof Ionicons>["name"] }[] = [
  { key: "own", label: "Own", icon: "person-outline" },
  { key: "homework", label: "Homework", icon: "home-outline" },
]

/** The block's sheet over the builder (the mock-up's "Expanded" screen). */
export function BlockSheet({ block, index, total, mode, athleteName, canHomework, insets, onUpdate, onMode, onDelete, onClose }: {
  block: Block | null
  index: number
  total: number
  mode: BlockMode
  /** null = library workout: no Own / Homework. */
  athleteName: string | null
  canHomework: boolean
  insets: EdgeInsets
  onUpdate: (b: Block) => void
  onMode: (m: BlockMode) => void
  onDelete: () => void
  onClose: () => void
}) {
  const t = usePaper()
  const [renaming, setRenaming] = useState(false)
  const [editingNote, setEditingNote] = useState(false)
  const [trainsOpen, setTrainsOpen] = useState(false)
  // S&C "Add exercise" opens the builder's exercise library, which sits
  // under this sheet: close the sheet first so the library shows.
  const library = useContext(SCLibraryContext)
  const sheetLibrary = useMemo(() => library && ({ open: (id: string) => { onClose(); library.open(id) } }), [library, onClose])

  const close = () => { setRenaming(false); setEditingNote(false); setTrainsOpen(false); onClose() }
  const title = block ? blockTitle(block) : ""
  const adaptation = block ? resolveAdaptation(block) : "general"
  const modes = MODES.filter((m) => (m.key !== "homework" || canHomework))

  return (
    <Modal visible={!!block} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close the block" />
        {block && (
          <View style={[styles.sheet, { backgroundColor: t.paper, marginTop: insets.top + 64, paddingBottom: insets.bottom + 8 }]}>
            <View style={[styles.handle, { backgroundColor: hexAlpha(t.ink, 0.3) }]} />
            <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.sheetTop}>
                <Mono color={t.ink} style={{ flex: 1 }}>{blockOrdinal(index, total)}</Mono>
                {block.type !== "strength_conditioning" && (
                  <Pressable onPress={() => setRenaming((r) => !r)} hitSlop={10} style={styles.linkBtn} accessibilityRole="button">
                    <Ionicons name={renaming ? "checkmark" : "pencil"} size={13} color={t.ink} />
                    <Text style={[styles.link, { color: t.ink }]}>{renaming ? "Done" : "Rename"}</Text>
                  </Pressable>
                )}
              </View>
              {renaming ? (
                <TextInput
                  value={block.blockName}
                  onChangeText={(v) => onUpdate({ ...block, blockName: v })}
                  placeholder={BLOCK_LABELS[block.type]}
                  placeholderTextColor={t.label}
                  autoFocus
                  onSubmitEditing={() => setRenaming(false)}
                  style={[styles.renameInput, { color: t.ink, borderBottomColor: t.ink }]}
                />
              ) : (
                <Text style={[styles.sheetTitle, { color: t.ink }]}>{title}</Text>
              )}

              {block.type !== "strength_conditioning" && (
                <>
                  <Pressable
                    onPress={() => setTrainsOpen((o) => !o)}
                    style={[styles.trains, { borderColor: t.outline }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Trains ${ADAPTATION_LABEL[adaptation]}. Change`}
                  >
                    <Mono color={t.muted} size={9.5}>Trains</Mono>
                    <View style={[styles.dot, { backgroundColor: ADAPTATION_COLOR[adaptation] }]} />
                    <Text style={[styles.trainsText, { color: t.ink }]}>{ADAPTATION_LABEL[adaptation]}</Text>
                    <Ionicons name={trainsOpen ? "chevron-up" : "chevron-down"} size={14} color={t.ink} />
                  </Pressable>
                  {trainsOpen && (
                    <AdaptationPicker value={adaptation} onChange={(v) => { onUpdate({ ...block, adaptation: v }); setTrainsOpen(false) }} />
                  )}
                </>
              )}

              <View style={styles.fieldsCard}>
                <SCLibraryContext.Provider value={sheetLibrary}>
                  <BlockSheetFields block={block} onUpdate={onUpdate} />
                </SCLibraryContext.Provider>
              </View>

              {!!athleteName && modes.length > 1 && (
                <View style={[styles.section, { borderTopColor: t.hairline }]}>
                  <Mono color={t.muted} size={10.5}>{`For ${athleteName}`}</Mono>
                  <Options
                    label={`For ${athleteName}`}
                    options={modes.map((m) => ({ key: m.key, label: m.label }))}
                    value={mode}
                    onChange={onMode}
                    style={{ marginTop: 8 }}
                  />
                </View>
              )}

              <View style={[styles.section, { borderTopColor: t.hairline, gap: 8 }]}>
                <View style={styles.sheetTop}>
                  <Mono color={t.muted} size={10.5} style={{ flex: 1 }} numberOfLines={1}>{athleteName ? `Note for ${athleteName}` : "Note for the athlete"}</Mono>
                  <Pressable onPress={() => setEditingNote((e) => !e)} hitSlop={10} style={styles.linkBtn} accessibilityRole="button">
                    <Ionicons name={editingNote ? "checkmark" : "pencil"} size={13} color={t.ink} />
                    <Text style={[styles.link, { color: t.ink }]}>{editingNote ? "Done" : "Edit"}</Text>
                  </Pressable>
                </View>
                {editingNote ? (
                  <TextInput
                    value={block.description}
                    onChangeText={(v) => onUpdate({ ...block, description: v } as Block)}
                    placeholder="What should they know before starting?"
                    placeholderTextColor={t.label}
                    multiline
                    autoFocus
                    style={[styles.noteInput, { color: t.ink, backgroundColor: t.inputFill, borderColor: t.inputBorder }]}
                  />
                ) : (
                  block.description?.trim()
                    ? <NoteText text={block.description.trim()} color={t.ink} />
                    : <Text style={[styles.noteText, { color: t.label }]}>No note yet. Tap Edit to add one.</Text>
                )}
              </View>

              <Pressable onPress={onDelete} style={styles.deleteBtn} hitSlop={8} accessibilityRole="button">
                <Ionicons name="trash-outline" size={13} color={t.muted} />
                <Mono color={t.muted} size={10.5}>Delete block</Mono>
              </Pressable>
            </ScrollView>
            <View style={styles.sheetFooter}>
              <StartBar label="Done" sub="Back to the workout" icon="checkmark" onPress={close} />
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", gap: 14, paddingVertical: 12 },
  bar: { width: 12, borderRadius: 6 },
  rowBody: { flex: 1, minWidth: 0, justifyContent: "center", gap: 3 },
  rowEnd: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  cardTitle: { fontFamily: font.bold, fontSize: 18, lineHeight: 22 },
  cardNote: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start",
    borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, marginTop: 2,
  },

  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { flex: 1, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginTop: 8 },
  sheetContent: { paddingHorizontal: 24, paddingTop: 18, paddingBottom: 24, gap: 14 },
  sheetTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  linkBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32 },
  link: { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", textDecorationLine: "underline" },
  sheetTitle: { fontFamily: font.bold, fontSize: 28, lineHeight: 32, marginTop: 2 },
  section: { paddingTop: 14, borderTopWidth: 1 },
  renameInput: { fontFamily: font.title, fontSize: 34, borderBottomWidth: 2, paddingVertical: 6, marginTop: 4 },
  trains: {
    flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start",
    borderWidth: 1.5, borderRadius: 17, paddingHorizontal: 12, height: 34,
  },
  trainsText: { fontFamily: font.bold, fontSize: 14 },
  fieldsCard: { paddingVertical: 2 },
  segment: { flexDirection: "row", borderWidth: 2, borderRadius: 999, padding: 4, gap: 4 },
  segmentItem: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    height: 42, borderRadius: 999,
  },
  segmentText: { fontFamily: font.bold, fontSize: 15 },
  noteCard: { borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  noteText: { fontFamily: font.body, fontSize: 14, lineHeight: 20 },
  noteInput: { minHeight: 90, borderRadius: 14, borderWidth: 1.5, padding: 12, fontFamily: font.body, fontSize: 14, textAlignVertical: "top" },
  deleteBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 36 },
  deleteText: { fontFamily: font.bold, fontSize: 13 },
  sheetFooter: { paddingHorizontal: 16, paddingTop: 8 },
})
