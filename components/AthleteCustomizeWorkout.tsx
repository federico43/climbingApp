import { useHoldUpdates } from "@/utils/updateHold"
import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { AddBlockModal, BlockFormLayer, NewBlockRing, useJustMade } from "@/components/blockForm"
import type { BlockFormRequest } from "@/components/blockForm/types"
import { ExerciseRow, ProtocolRow, createProtocol, getUsers, updateProtocol } from "@/services/BoulderGraphService"
import {
  AuthoringAthleteContext,
  Block,
  BlockEditorRow,
  BlockPickerModal,
  ExerciseLibraryPane,
  SCLibraryContext,
  exerciseFromLibrary,
  injectLocalIds,
  stripLocalIds,
} from "@/components/workoutBlocks"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native"
import DraggableFlatList, { RenderItemParams } from "react-native-draggable-flatlist"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// Narrow screens: share of the window the S&C exercise library takes as a
// bottom sheet, leaving the workout visible above it.
const LIB_SHEET_FRACTION = 0.5

// Lets an athlete fork a library workout (or edit a copy they already saved)
// into their own "From the Library" list. A trimmed-down sibling of
// AthleteWorkoutBuilder — same block editor/picker, no coach-only cross-athlete
// copy chrome. Saves always tag the row with source: "library" so it's kept
// separate from the coach's assigned workouts on Home.
export function AthleteCustomizeWorkout({
  athleteId,
  seedName,
  seedBlocks,
  protocol,
  onClose,
  onSaved,
}: {
  athleteId: string
  seedName?: string
  seedBlocks?: any[]        // raw (no local ids) blocks from a library template
  protocol?: ProtocolRow | null  // when set, edit this saved copy instead of creating a new one
  onClose: () => void
  onSaved?: () => void
}) {
  const s = useSheet(sSheet)
  // A reload here would lose unsaved work — see utils/updateHold.ts.
  useHoldUpdates()
  const editing = !!protocol
  const [name, setName] = useState(protocol?.name ?? seedName ?? "")
  const [blocks, setBlocks] = useState<Block[]>(() => {
    try {
      if (protocol) return injectLocalIds(JSON.parse(protocol.blocks ?? "[]"))
      if (seedBlocks) return injectLocalIds(seedBlocks)
      return []
    } catch { return [] }
  })
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [libraryBlockId, setLibraryBlockId] = useState<string | null>(null)
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const wide = width >= 900
  // Narrow: keep the S&C block being filled in view above the library
  // sheet — its newest exercise and Add button at the bottom of the list.
  const listRef = useRef<any>(null)  // the list's FlatList (typed as RNGH's)
  useEffect(() => {
    if (wide || !libraryBlockId) return
    const index = blocks.findIndex((b) => b.id === libraryBlockId)
    if (index < 0) return
    const t = setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 1, animated: true }), 120)
    return () => clearTimeout(t)
  }, [wide, libraryBlockId, blocks])
  const [pickerOpen, setPickerOpen] = useState(false)
  // The "New block" form over this page (wide), and the block just made in it.
  const [form, setForm] = useState<BlockFormRequest | null>(null)
  const [made, showMade] = useJustMade()
  const madeAt = made ? blocks.findIndex((b) => b.id === made) : -1
  useEffect(() => {
    if (madeAt < 0) return
    const id = setTimeout(() => listRef.current?.scrollToIndex({ index: madeAt, viewPosition: 0.5, animated: true }), 350)
    return () => clearTimeout(id)
  }, [madeAt])
  // Their flash colour, for the phone beside the form: read when it first opens.
  const [flash, setFlash] = useState<string | null>()
  const wantsFlash = !!form && flash === undefined
  useEffect(() => {
    if (!wantsFlash) return
    let live = true
    getUsers(athleteId).then((u: any) => { if (live) setFlash(u?.flashLevel ?? null) }).catch(() => { /* the phone says [flash colour] */ })
    return () => { live = false }
  }, [wantsFlash, athleteId])
  const blockFor = { athlete: null, flash, you: true, workout: blocks }

  function addBlock(b: Block, isNew = false) {
    setBlocks((p) => [...p, b])
    setForm(null)
    if (isNew) showMade(b)
    else setExpandedId(b.id)
  }
  function updateBlock(b: Block) { setBlocks((p) => p.map((x) => (x.id === b.id ? b : x))) }
  function deleteBlock(id: string) { setBlocks((p) => p.filter((x) => x.id !== id)) }

  const renderBlock = useCallback(({ item, drag, isActive }: RenderItemParams<Block>) => (
    <View>
      <BlockEditorRow
        block={item}
        isExpanded={expandedId === item.id}
        isActive={isActive}
        onToggleExpand={() => setExpandedId((p) => (p === item.id ? null : item.id))}
        onDrag={drag}
        onUpdate={updateBlock}
        onDelete={() => deleteBlock(item.id)}
      />
      {item.id === made && <NewBlockRing radius={16} />}
    </View>
  ), [expandedId, made])

  const libraryController = useMemo(() => ({ open: setLibraryBlockId }), [])
  function addExerciseToBlock(blockId: string, ex: ExerciseRow) {
    setBlocks((p) => p.map((b) =>
      b.id === blockId && b.type === "strength_conditioning"
        ? { ...b, exercises: [...b.exercises, exerciseFromLibrary(ex, b.exercises)] }
        : b))
  }

  function validate(): boolean {
    if (!name.trim()) { Alert.alert("Name required", "Give this workout a name."); return false }
    if (blocks.length === 0) { Alert.alert("No blocks", "Add at least one block."); return false }
    return true
  }

  async function handleSave() {
    if (!validate()) return
    setSaving(true)
    try {
      if (editing) {
        await updateProtocol(protocol!.$id, { name: name.trim(), blocks: stripLocalIds(blocks) })
      } else {
        await createProtocol({ name: name.trim(), blocks: stripLocalIds(blocks), athleteId, source: "library" })
      }
      onSaved?.()
      onClose()
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not save the workout.")
      setSaving(false)
    }
  }

  return (
   <AuthoringAthleteContext.Provider value={athleteId}>
   <SCLibraryContext.Provider value={libraryController}>
    <View style={s.root}>
      <View style={[s.shell, {
        marginTop: insets.top + (wide ? 14 : 0),
        marginBottom: insets.bottom + (wide ? 24 : 0),
        marginHorizontal: wide ? 24 : 0,
        borderRadius: wide ? 24 : 0,
        borderWidth: wide ? 1 : 0,
        shadowOpacity: wide ? 0.45 : 0,
        elevation: wide ? 12 : 0,
      }]}>
        <View style={s.header}>
          <Pressable onPress={onClose} hitSlop={8}><Text style={s.cancel}>Cancel</Text></Pressable>
          <View style={s.titleWrap}>
            <Text style={s.title} numberOfLines={1}>{editing ? "Edit my workout" : "Customize workout"}</Text>
            <Text style={s.titleStatus}>{editing ? "Editing" : "Creating"} · unsaved changes</Text>
          </View>
          <Pressable onPress={handleSave} disabled={saving} hitSlop={8}>
            <Text style={[s.save, saving && { opacity: 0.4 }]}>{saving ? "Saving…" : "Save"}</Text>
          </Pressable>
        </View>

        <View style={s.panes}>
        <View style={s.leftPane}>
          <View style={s.leftHeader}>
            <TextInput
              style={s.nameInput}
              placeholder="Workout name"
              value={name}
              onChangeText={setName}
              placeholderTextColor="#888"
            />
          </View>

          <GestureHandlerRootView style={{ flex: 1 }}>
            {blocks.length === 0 ? (
              <View style={s.blockList}><Text style={s.empty}>{wide ? "Add blocks from the right →" : "Tap “Add block” below"}</Text></View>
            ) : (
              <DraggableFlatList
                ref={listRef}
                onScrollToIndexFailed={() => {}}
                data={blocks}
                containerStyle={{ flex: 1 }}
                keyExtractor={(item) => item.id}
                onDragEnd={({ data }) => setBlocks(data)}
                renderItem={renderBlock}
                contentContainerStyle={s.blockList}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
              />
            )}
          </GestureHandlerRootView>

          {!wide && !libraryBlockId && (
            <Pressable style={s.addBlockBtn} onPress={() => setPickerOpen(true)}>
              <Text style={s.addBlockBtnText}>+ Add block</Text>
            </Pressable>
          )}

          {/* Narrow: the library opens as a bottom sheet under the shrunk list.
              On wide screens it takes over the right pane instead (below),
              since that space is already dedicated to picking things. */}
          {!wide && libraryBlockId && (
            <View style={[s.libSheet, { height: Math.round(height * LIB_SHEET_FRACTION) }]}>
              <ExerciseLibraryPane
                variant="overlay"
                onClose={() => setLibraryBlockId(null)}
                onAdd={(ex) => addExerciseToBlock(libraryBlockId, ex)}
              />
            </View>
          )}
        </View>

        {wide && (
          <View style={s.rightPane}>
            {libraryBlockId ? (
              <ExerciseLibraryPane
                variant="overlay"
                onClose={() => setLibraryBlockId(null)}
                onAdd={(ex) => addExerciseToBlock(libraryBlockId, ex)}
              />
            ) : (
              <SCLibraryContext.Provider value={null}>
                <BlockPickerModal onAdd={addBlock} onClose={() => {}} onOpenForm={setForm} allowSaveToLibrary={false} embedded />
              </SCLibraryContext.Provider>
            )}
          </View>
        )}
        </View>
      </View>

      {(!wide || pickerOpen) && (
        <AddBlockModal
          visible={pickerOpen}
          onAdd={(b, isNew) => { addBlock(b, isNew); setPickerOpen(false) }}
          onClose={() => setPickerOpen(false)}
          allowSaveToLibrary={false}
          {...blockFor}
        />
      )}
      <BlockFormLayer request={form} onClose={() => setForm(null)} {...blockFor} />
    </View>
   </SCLibraryContext.Provider>
   </AuthoringAthleteContext.Provider>
  )
}

const sSheet = paperSheet((C) => StyleSheet.create({
  // Solid dark gray — same tone as the library pane, so the whole screen
  // reads as one dedicated surface instead of a scrim over Design.
  root: { flex: 1, backgroundColor: C.surface },
  shell: {
    flex: 1, marginHorizontal: 24,
    backgroundColor: C.surface, borderRadius: 24,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", overflow: "hidden",
    shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 24, shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: C.border,
  },
  cancel: { fontSize: 16, color: "rgba(255,255,255,0.85)", fontWeight: "600" },
  titleWrap: { flex: 1, marginHorizontal: 12 },
  title: { fontSize: 16, fontWeight: "700", color: "#fff", textAlign: "center" },
  titleStatus: { fontSize: 11, fontWeight: "600", color: C.green, textAlign: "center", marginTop: 2 },
  save: { fontSize: 16, color: C.green, fontWeight: "800" },

  panes: { flex: 1, flexDirection: "row" },
  leftPane: { flex: 1 },
  rightPane: { width: 420, borderLeftWidth: 1, borderLeftColor: C.border },

  libSheet: {
    backgroundColor: C.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16,
    borderTopWidth: 1, borderColor: C.border, overflow: "hidden",
  },

  leftHeader: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8,
  },
  nameInput: {
    flex: 1, backgroundColor: C.surfaceHigh, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: C.textPrimary,
  },

  blockList: { padding: 14, gap: 10, paddingBottom: 40 },
  empty: { fontSize: 14, color: C.textMuted, textAlign: "center", marginTop: 24 },
  addBlockBtn: {
    margin: 12, borderRadius: 12, paddingVertical: 13, alignItems: "center",
    borderWidth: 1, borderColor: C.green, borderStyle: "dashed",
  },
  addBlockBtnText: { fontSize: 15, fontWeight: "800", color: C.green },
}))
