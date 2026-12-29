import { useHoldUpdates } from "@/utils/updateHold"
import { paperSheet, useC, usePaperScope, useSheet } from "@/theme/paper/legacy"
import { GhostButton, HeadlineInput, Melt, MintButton, Mono, PaperBackground, PaperSwitch, StartBar, TitleGlow } from "@/components/paper"
import { AddBlockModal, BlockFormLayer, NewBlockRing, useJustMade } from "@/components/blockForm"
import type { BlockFormRequest } from "@/components/blockForm/types"
import { BlockSheet, SpineBlockRow, SpineWarmup } from "@/components/coach/BuilderSpine"
import { RoundButton, ScreenTop } from "@/components/paper/ScreenTop"
import { HoldDot, SectionRule } from "@/components/paper/PaperRows"
import { MonoText, OutlineButton } from "@/components/home/day/parts"
import { blockMode, workoutMinutes, type BlockMode } from "@/utils/builderSpine"
import { font } from "@/theme/paper/tokens"
import { BoulderLevelOptions } from "@/utils/boulderColours"
import { Ionicons } from "@expo/vector-icons"
import { AppUser, ExerciseRow, ProtocolRow, clearHomeWorkout, createProtocol, deleteProtocol, setProtocolPlanned, updateProtocol } from "@/services/BoulderGraphService"
import { AssignPanel } from "@/components/coach/AssignPanel"
import { assignError, finishAssign, type AssignChoice } from "@/services/assignWorkout"
import { plannedFromRow, plannedLabel, type Planned } from "@/utils/assignWorkout"
import { AthleteRecentSessionsSummary } from "@/components/AthleteRecentSessionsSummary"
import { SuggestedWarmupCard } from "@/components/SuggestedWarmupCard"
import { defaultDueBy, homeworkName, shortDay } from "@/utils/homework"
import { notifyHomeworkAssigned } from "@/services/homework"
import { logVirtual, removeVirtual, virtualForWorkout, type VirtualClass } from "@/services/classSchedule"
import { addDays, localDateStr } from "@/utils/planRotation"
import { carryHomework } from "@/utils/planWorkout"
import {
  AuthoringAthleteContext,
  Block,
  BlockEditorRow,
  BlockPickerModal,
  CARD_GRID_FULL_COLUMNS_WIDTH,
  ExerciseLibraryPane,
  ReorderableCardGrid,
  SCLibraryContext,
  exerciseFromLibrary,
  injectLocalIds,
  stripLocalIds,
} from "@/components/workoutBlocks"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ActivityIndicator,
  Alert,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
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

// Per-athlete workout builder (big screen). Two card panes: the workout (left)
// and the available blocks (right). Saving creates a protocol and assigns it to
// the athlete. The left pane's ⋮ menu copies the workout to other athletes.
// Built additively — reuses the existing block editor/picker without changing
// the protocol-designer screen.
//
// When `athlete` is omitted, the builder is in library mode: it saves an
// untagged (global) protocol instead of one owned by a specific athlete.
//
// `plan` = a new workout built from the athlete's training plan: it's saved
// with the plan's id and its place in the rotation. (Splitting its S&C off
// into a workout of its own was removed 2026-10-14; S&C parts saved before
// that, planPart "sc", are still read everywhere.)
//
// With an athlete, any block can be made homework: on save it moves into a
// workout of its own (planPart "homework", with a deadline) that the athlete
// schedules themselves (docs/training-plan-implementation.md §8).
// `initialHomeworkIds` pre-marks blocks (Build's Density test).
export function AthleteWorkoutBuilder({
  athlete,
  roster,
  protocol,
  initialBlocks,
  initialName,
  initialHomeworkIds,
  plan,
  focusLabel,
  planPanel,
  onClose,
  onSaved,
}: {
  /** A new plan workout: the plan card's focus and ⇄ Swaps, shown above the
   *  blocks. Gets the builder's setters to rebuild the parts they change. */
  planPanel?: (edit: { setBlocks: (f: (prev: Block[]) => Block[]) => void; setName: (f: (prev: string) => string) => void }) => React.ReactNode
  /** The athlete's plan focus ("Mental"), for the eyebrow ("FEDE18 · MENTAL FOCUS"). */
  focusLabel?: string | null
  athlete?: AppUser | null
  roster: AppUser[]
  protocol?: ProtocolRow | null  // when set, edit this template instead of creating a new one
  // Pre-fill a new (unsaved) workout — e.g. from the suggested-workout
  // algorithm. Ignored when `protocol` is set (editing an existing one wins).
  initialBlocks?: Block[]
  initialName?: string
  initialHomeworkIds?: string[]
  plan?: { planId: string; planIndex: number }
  onClose: () => void
  onSaved?: () => void
}) {
  const C = useC()
  const P = usePaperScope()
  const s = useSheet(sSheet)
  // A reload here would lose unsaved work — see utils/updateHold.ts.
  useHoldUpdates()
  const editing = !!protocol
  const [name, setName] = useState(protocol?.name ?? initialName ?? "")
  // Phone (canvas batch 3b): the name is level 1; Rename opens a field.
  const [renaming, setRenaming] = useState(false)
  const [blocks, setBlocks] = useState<Block[]>(() => {
    if (protocol) {
      try { return injectLocalIds(JSON.parse(protocol.blocks ?? "[]")) }
      catch { return [] }
    }
    return initialBlocks ?? []
  })
  // Narrow list: the one expanded row. Wide grid: any number of open cards.
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [openCards, setOpenCards] = useState<Set<string>>(new Set())
  // Wide grid: per-card widths set by dragging a card's right edge (layout
  // only — not saved with the workout).
  const [cardWidths, setCardWidths] = useState<Record<string, number>>({})
  function resizeCard(id: string, w: number | null) {
    setCardWidths((prev) => {
      const n = { ...prev }
      if (w == null) delete n[id]; else n[id] = w
      return n
    })
  }
  function toggleCard(id: string) {
    setOpenCards((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }
  const [saving, setSaving] = useState(false)
  // Blocks (local ids) marked as homework, and its deadline.
  const today = localDateStr(new Date())
  const [homeworkIds, setHomeworkIds] = useState<Set<string>>(() => new Set(initialHomeworkIds ?? []))
  const [dueBy, setDueBy] = useState(() => defaultDueBy(today))
  const [homeworkOpen, setHomeworkOpen] = useState(false)
  function toggleHomework(id: string) {
    setHomeworkIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }
  // The plan panel's changes rebuild whole parts (new blocks, new ids): a
  // part marked as homework stays marked (carryHomework).
  function setPlanBlocks(f: (prev: Block[]) => Block[]) {
    const next = f(blocks)
    setHomeworkIds((ids) => carryHomework(blocks, next, ids))
    setBlocks(next)
  }
  const [menuOpen, setMenuOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  // The day the coach puts it on ("When"), saved with the workout.
  const [whenOpen, setWhenOpen] = useState(false)
  const startedOn = protocol ? plannedFromRow(protocol) : null
  const [when, setWhen] = useState<AssignChoice | null>(null)
  const [dateRemoved, setDateRemoved] = useState(false)
  const whenPlanned: Planned | null = when ? when.planned : dateRemoved ? null : startedOn
  async function removeDate() {
    if (!protocol) { setWhen(null); setWhenOpen(false); return }
    try {
      await setProtocolPlanned(protocol.$id, null)
      setWhen(null)
      setDateRemoved(true)
      setWhenOpen(false)
      onSaved?.()
    } catch (e: any) {
      Alert.alert("Error", assignError(e))
    }
  }
  const [copyTargets, setCopyTargets] = useState<Set<string>>(new Set())
  const [copying, setCopying] = useState(false)
  // The S&C block whose exercise library is open (right pane on wide, an
  // overlay on the list on narrow).
  const [libraryBlockId, setLibraryBlockId] = useState<string | null>(null)
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const wide = width >= 900  // narrow → single pane + block picker as a sheet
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
  // The "New block" form over the builder, asked for by the Mac's picker (on
  // a phone it's over the picker, in AddBlockModal).
  const [form, setForm] = useState<BlockFormRequest | null>(null)
  // Phone (Paper): the block open in its sheet.
  const [sheetId, setSheetId] = useState<string | null>(null)
  const spine = !!P && !wide
  // The block just made in the form: ringed for a moment, and the list goes
  // to it if it's out of sight.
  const [made, showMade] = useJustMade()
  const gridRef = useRef<ScrollView>(null)
  const gridScrolled = useRef(0)
  const madeCard = useRef<View>(null)
  const madeAt = made ? blocks.findIndex((b) => b.id === made) : -1
  useEffect(() => {
    if (madeAt < 0) return
    // Once the form (or the picker) is gone and the cards have moved.
    const id = setTimeout(() => {
      if (!wide) { listRef.current?.scrollToIndex({ index: madeAt, viewPosition: 0.5, animated: true }); return }
      madeCard.current?.measureInWindow((_x, y, _w, h) => {
        const off = y + h + 40 > height ? y + h + 40 - height : y < 120 ? y - 120 : 0
        if (off) gridRef.current?.scrollTo({ y: Math.max(0, gridScrolled.current + off), animated: true })
      })
    }, 350)
    return () => clearTimeout(id)
  }, [madeAt, wide, height])
  // Phone header: where the chips end (the title glow's height).
  const [titleH, setTitleH] = useState(0)

  // Right pane (block picker/library) width — user-resizable by dragging the
  // divider. Kept in a ref too so the pan handlers (created once) always read
  // the latest value instead of the one captured at mount.
  const [rightPaneWidth, setRightPaneWidth] = useState(420)
  const rightPaneWidthRef = useRef(rightPaneWidth)
  useEffect(() => { rightPaneWidthRef.current = rightPaneWidth }, [rightPaneWidth])
  // The card grid hugs its widest row (see ReorderableCardGrid's fitWithin);
  // whatever it leaves over goes to the right pane. Paused while the divider
  // is dragged so the divider tracks the pointer.
  const [panesWidth, setPanesWidth] = useState(0)
  const [gridFitWidth, setGridFitWidth] = useState(0)
  const [draggingDivider, setDraggingDivider] = useState(false)
  // The right pane gives up width (down to its minimum, whatever the divider
  // says) so the grid gets three columns wide enough for its longest S&C name.
  const [gridNeed, setGridNeed] = useState(CARD_GRID_FULL_COLUMNS_WIDTH)
  const paneChrome = PANE_DIVIDER_W + BLOCK_GRID_PAD * 2
  const rightPaneBase = panesWidth === 0
    ? rightPaneWidth
    : Math.max(RIGHT_PANE_MIN, Math.min(rightPaneWidth, panesWidth - paneChrome - gridNeed))
  const gridAvailable = Math.max(0, panesWidth - rightPaneBase - paneChrome)
  const gridLeftover = wide && !draggingDivider && blocks.length > 0 && gridFitWidth > 0
    ? Math.max(0, gridAvailable - gridFitWidth)
    : 0
  const rightPaneVisibleRef = useRef(0)
  rightPaneVisibleRef.current = rightPaneBase + gridLeftover
  const fitWithin = useMemo(() => ({ available: gridAvailable, onWidth: setGridFitWidth, onNeed: setGridNeed }), [gridAvailable])
  const dragStartWidthRef = useRef(rightPaneWidth)
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2,
      onPanResponderGrant: () => {
        // Start from the pane's on-screen width.
        dragStartWidthRef.current = rightPaneVisibleRef.current
        setDraggingDivider(true)
      },
      onPanResponderMove: (_, g) => {
        const min = RIGHT_PANE_MIN
        const max = Math.max(min, width * 0.6)
        setRightPaneWidth(Math.min(max, Math.max(min, dragStartWidthRef.current - g.dx)))
      },
      onPanResponderRelease: () => setDraggingDivider(false),
      onPanResponderTerminate: () => setDraggingDivider(false),
    })
  ).current

  function addBlock(b: Block, isNew = false) {
    setBlocks((p) => [...p, b])
    setForm(null)
    // Written a moment ago: its settings don't open again, it's shown where it landed.
    if (isNew) { showMade(b); return }
    setExpandedId(b.id)
    setOpenCards((prev) => new Set(prev).add(b.id))
    // A fresh S&C block is useless until it has exercises — open the library
    // for it straight away instead of making the coach hit "Add exercise".
    // (Blocks picked from the library already come with theirs.)
    if (b.type === "strength_conditioning" && b.exercises.length === 0) setLibraryBlockId(b.id)
    else if (spine) setSheetId(b.id)
  }
  function updateBlock(b: Block) { setBlocks((p) => p.map((x) => (x.id === b.id ? b : x))) }
  const deleteBlock = useCallback((id: string) => {
    const b = blocks.find((x) => x.id === id)
    Alert.alert("Delete block", `Remove "${b?.blockName || "this block"}" from the workout?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => {
        setLibraryBlockId((cur) => (cur === id ? null : cur))
        setSheetId((cur) => (cur === id ? null : cur))
        setBlocks((p) => p.filter((x) => x.id !== id))
        setHomeworkIds((prev) => { const n = new Set(prev); n.delete(id); return n })
      } },
    ])
  }, [blocks])

  // Narrow: drag-to-reorder list via the grip (long-press starts the drag).
  const renderBlock = ({ item, drag, isActive, getIndex }: RenderItemParams<Block>) => spine ? (
    <SpineBlockRow
      block={item}
      index={getIndex() ?? blocks.indexOf(item)}
      total={blocks.length}
      mode={blockMode(canHomework && homeworkIds.has(item.id))}
      dueLabel={shortDay(dueBy).split(" ").slice(0, 2).join(" ")}
      isActive={isActive}
      isNew={item.id === made}
      onOpen={() => setSheetId(item.id)}
      onDrag={drag}
    />
  ) : frame(item, (
    <BlockEditorRow
      card
      block={item}
      isExpanded={expandedId === item.id}
      isActive={isActive}
      onToggleExpand={() => setExpandedId((p) => (p === item.id ? null : item.id))}
      onDrag={drag}
      onUpdate={updateBlock}
      onDelete={() => deleteBlock(item.id)}
    />
  ))

  // Hosts the exercise library for S&C blocks (signalled via context).
  const libraryController = useMemo(() => ({ open: setLibraryBlockId }), [])
  function addExerciseToBlock(blockId: string, ex: ExerciseRow) {
    setBlocks((p) => p.map((b) =>
      b.id === blockId && b.type === "strength_conditioning"
        ? { ...b, exercises: [...b.exercises, exerciseFromLibrary(ex, b.exercises)] }
        : b))
  }

  function validate(): boolean {
    if (!name.trim()) { Alert.alert("Name required", "Give this workout a name."); return false }
    if (blocks.length === 0) { Alert.alert("No blocks", "Add at least one block from the right."); return false }
    return true
  }

  // Homework only for an athlete's workout — and only for a workout that's
  // itself a plain one (not an S&C part or homework being edited).
  const canHomework = !!athlete && !protocol?.planPart
  // "Virtual class": the workout is sent as an online class, so it uses a
  // session of the athlete's package (functions/aiProtocol classVirtual).
  // Editing one already sent shows the switch on; turning it off gives the
  // session back.
  const [virtualOn, setVirtualOn] = useState(false)
  const [virtualRow, setVirtualRow] = useState<VirtualClass | null>(null)
  useEffect(() => {
    if (!protocol?.$id || !athlete) return
    let live = true
    virtualForWorkout(protocol.$id).then((v) => { if (live && v) { setVirtualRow(v); setVirtualOn(true) } })
    return () => { live = false }
  }, [protocol?.$id, athlete])
  const homework = canHomework ? blocks.filter((b) => homeworkIds.has(b.id)) : []
  const kept = homework.length ? blocks.filter((b) => !homeworkIds.has(b.id)) : blocks

  // Every block of an existing workout marked homework: the workout itself
  // becomes the homework — saved as a homework row, then the original is
  // deleted (an empty workout can't stay). Confirmed first, since it leaves
  // the athlete's workout list.
  const wholeToHomework = editing && homework.length > 0 && kept.length === 0

  function handleSave() {
    if (!validate()) return
    if (wholeToHomework) {
      Alert.alert(
        "Move the whole workout to homework?",
        `"${name.trim()}" becomes homework due ${shortDay(dueBy)} and leaves the athlete's workouts.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Move", onPress: () => { void save() } },
        ],
      )
      return
    }
    void save()
  }

  async function save() {
    setSaving(true)
    // No athlete selected → this is a global library workout.
    const source = athlete ? undefined : "library"
    // The plan slot the homework belongs to (a new plan workout, or the one being edited).
    const slot = plan ?? (protocol?.planId && protocol.planIndex ? { planId: protocol.planId, planIndex: protocol.planIndex } : undefined)

    // Homework first: if it can't be saved, nothing is — the builder stays
    // open with the blocks still marked, instead of a workout saved without
    // them (or with them) and no homework.
    let homeworkRow: ProtocolRow | null = null
    if (homework.length > 0) {
      try {
        homeworkRow = await createProtocol({
          name: homeworkName(name, homework), blocks: stripLocalIds(stripCoached(homework)), athleteId: athlete!.$id,
          ...slot, planPart: "homework", dueBy,
        })
      } catch (e: any) {
        Alert.alert(
          "Homework not saved",
          `Nothing was saved: ${e?.message ?? "unknown error"}\n\n` +
            "Check that the protocol table has the dueBy column, then save again.",
        )
        setSaving(false)
        return
      }
    }

    // The saved workout's id, for its virtual class.
    let savedId: string | null = null
    try {
      if (wholeToHomework) {
        await deleteProtocol(protocol!.$id)
      } else if (editing) {
        await updateProtocol(protocol!.$id, { name: name.trim(), blocks: stripLocalIds(stripCoached(kept)), source })
        savedId = protocol!.$id
        if (when) await setProtocolPlanned(protocol!.$id, when.planned)
      } else if (kept.length === 0) {
        // The whole workout is homework.
      } else {
        savedId = (await createProtocol({ name: name.trim(), blocks: stripLocalIds(stripCoached(kept)), athleteId: athlete?.$id, source, ...plan, ...(when && { planned: when.planned }) })).$id
        if (athlete) await clearHomeWorkout(athlete.$id)
      }
    } catch (e: any) {
      // Undo the homework so a retry doesn't make it twice.
      if (homeworkRow) await deleteProtocol(homeworkRow.$id).catch(() => {})
      Alert.alert("Error", when ? assignError(e) : e?.message ?? "Could not save the workout.")
      setSaving(false)
      return
    }
    // The replaced workout leaves that day; the others on the class get a copy.
    if (when && savedId) {
      try { await finishAssign({ name: name.trim(), blocks: JSON.stringify(stripLocalIds(stripCoached(kept))), planId: null, planIndex: null }, when) } catch (e: any) {
        Alert.alert("Workout saved", `Not all of the day change went through: ${assignError(e)}`)
      }
    }

    // Only now that both are saved does the athlete hear about it.
    if (homeworkRow) notifyHomeworkAssigned(homeworkRow.$id, shortDay(dueBy))
    // The virtual class: logged today when switched on, given back when off
    // (or the workout became homework). The workout is saved either way.
    try {
      const want = virtualOn && !!savedId && !!athlete
      if (want && !virtualRow) await logVirtual(athlete!.$id, today, savedId!)
      if (!want && virtualRow) await removeVirtual(virtualRow.$id)
    } catch (e: any) {
      Alert.alert("Workout saved", `The virtual class wasn't ${virtualOn ? "counted" : "taken back"}: ${e?.message ?? "try again"}. Fix it in Classes › Sessions left › Virtual.`)
    }
    onSaved?.()
    onClose()
  }

  async function copyToAthletes() {
    if (!validate()) return
    const ids = [...copyTargets]
    if (ids.length === 0) { setCopyOpen(false); return }
    setCopying(true)
    try {
      // Each target gets its own copy (a new template) so they can diverge later.
      for (const id of ids) {
        await createProtocol({ name: name.trim(), blocks: stripLocalIds(stripCoached(blocks)), athleteId: id })
      }
      setCopyOpen(false)
      setCopyTargets(new Set())
      onSaved?.()
      Alert.alert("Copy complete", `Copied to ${ids.length} athlete${ids.length !== 1 ? "s" : ""}.`)
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not copy the workout.")
    } finally {
      setCopying(false)
    }
  }

  const otherAthletes = roster.filter((a) => a.$id !== athlete?.$id)
  const athleteName = athlete?.username ?? athlete?.$id ?? null
  // Whose phone the "New block" form shows, and the workout beside it.
  const blockFor = { athlete: athleteName, flash: athlete ? athlete.flashLevel ?? null : undefined, workout: blocks }
  const firstName = athleteName?.trim().split(/\s+/)[0] ?? null

  // A copy in the shared library (untagged), whatever this workout is.
  const [savingLibrary, setSavingLibrary] = useState(false)
  async function saveToLibrary() {
    if (!validate()) return
    setSavingLibrary(true)
    try {
      await createProtocol({ name: name.trim(), blocks: stripLocalIds(stripCoached(blocks)), source: "library" })
      Alert.alert("Saved to the library", `"${name.trim()}" is in the workout library now. This workout is still open here.`)
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not save to the library.")
    } finally {
      setSavingLibrary(false)
    }
  }

  // ─── Paper Mint (design chat 2026-11-22) ───────────────────────────────
  // Each block card gets its own Move to homework toggle (instead of the
  // picker); a homework block is outlined in pink.
  function frame(b: Block, node: React.ReactElement) {
    if (!P || !athlete) return node
    const hw = homeworkIds.has(b.id)
    return (
      <View style={[s.pFrame, hw && s.pFrameHw]}>
        {node}
        <View style={s.pFoot}>
          <View style={{ flex: 1 }} />
          {canHomework && (
            <Pressable
              onPress={() => toggleHomework(b.id)}
              style={[s.pHwBtn, hw && s.pHwBtnOn]}
              accessibilityRole="button"
              accessibilityLabel={hw ? `Undo homework: ${blockLabel(b)}` : `Move ${blockLabel(b)} to homework`}
            >
              <Ionicons name={hw ? "arrow-undo" : "school-outline"} size={14} color={hw ? (P.mode === "dark" ? P.onMint : "#FFFFFF") : P.pink} />
              <Text style={[s.pHwText, hw && s.pHwTextOn]}>{hw ? "In homework · undo" : "Move to homework"}</Text>
            </Pressable>
          )}
        </View>
      </View>
    )
  }

  // Own / Homework from the phone's block sheet.
  function setMode(id: string, m: BlockMode) {
    setHomeworkIds((prev) => { const n = new Set(prev); if (m === "homework") n.add(id); else n.delete(id); return n })
  }
  const sheetIndex = sheetId ? blocks.findIndex((b) => b.id === sheetId) : -1
  const sheetBlock = sheetIndex >= 0 ? blocks[sheetIndex] : null

  const flash = BoulderLevelOptions.find((g) => g.value === athlete?.flashLevel)
  const totalMin = workoutMinutes(blocks)
  const chips = [
    plan ? `Workout ${plan.planIndex} of 12` : null,
    `${blocks.length} block${blocks.length === 1 ? "" : "s"}`,
    blocks.length ? `${totalMin} min` : null,
  ].filter(Boolean) as string[]
  const warmup = athlete && !plan ? <SuggestedWarmupCard athleteId={athlete.$id} blocks={blocks} onApply={setBlocks} spine={spine} /> : null

  // Phone (canvas "App screens in the Home style", batch 3b, Federico
  // 2026-12-12): the Home-style top (Back, the athlete · New workout, the
  // workout's name as level 1, what it is and its minutes as level 2, ⋯),
  // a mono line, the athlete's last days, then THE WORKOUT as numbered rows
  // with the time column's bars, Add block, SENDING IT as rows on the paper
  // and the ink Send bar at the bottom.
  const [heroName, ...nameRest] = (name.trim() || (editing ? "Workout" : "New workout")).split(" · ")
  const phoneL2 = [...nameRest, blocks.length ? `${totalMin} min` : null].filter(Boolean).join(" · ")
  const metaLine = [
    focusLabel ? `${focusLabel} focus` : plan ? "From the plan" : editing ? "Editing" : athlete ? "New workout" : "Library",
    plan ? `workout ${plan.planIndex} of 12` : null,
  ].filter(Boolean).join(" · ")
  const phoneTop = P && spine && (
    <ScreenTop
      back="back"
      onBack={onClose}
      name={`${athleteName ?? "Library"} · ${editing ? "Edit workout" : "New workout"}`}
      hero={heroName}
      heroLines={1}
      l2={phoneL2 || " "}
      right={athlete ? <RoundButton icon="ellipsis-horizontal" label="More" outlined={false} onPress={() => setMenuOpen((o) => !o)} /> : undefined}
    />
  )
  const phoneHead = P && spine && (
    <View style={s.pHeadPhone}>
      <View style={s.pMetaRow}>
        <MonoText color={P.ink} lines={1} style={{ flexShrink: 1 }}>{flash ? `${metaLine} · Flash` : metaLine}</MonoText>
        {flash && <HoldDot color={flash.color} size={9} />}
        {flash && <MonoText color={P.ink}>{flash.label}</MonoText>}
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => setRenaming((r) => !r)} hitSlop={10} style={s.pLink} accessibilityRole="button">
          <Ionicons name={renaming ? "checkmark" : "pencil"} size={12} color={P.ink} />
          <Text style={s.pLinkText}>{renaming ? "Done" : "Rename"}</Text>
        </Pressable>
      </View>
      {renaming && (
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Workout name"
          placeholderTextColor={P.muted}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => setRenaming(false)}
          style={s.pNameField}
        />
      )}
      {homework.length > 0 && (
        <View style={[s.pChip, s.pChipHw, { alignSelf: "flex-start", marginTop: 12 }]}>
          <Text style={[s.pChipText, { color: P.pink }]}>{`Homework · due ${shortDay(dueBy)}`}</Text>
        </View>
      )}
      {athlete && <View style={{ marginTop: 14 }}><AthleteRecentSessionsSummary athleteId={athlete.$id} wide={wide} flat /></View>}
      {planPanel?.({ setBlocks: setPlanBlocks, setName })}
      <SectionRule
        style={{ marginTop: 30 }}
        right={blocks.length > 0 ? <MonoText>{`${blocks.length} block${blocks.length === 1 ? "" : "s"} · ${totalMin} min`}</MonoText> : undefined}
      >
        The workout
      </SectionRule>
      {warmup && <View style={{ marginTop: 14 }}><SpineWarmup>{warmup}</SpineWarmup></View>}
    </View>
  )

  // Name, chips and the athlete's context — scrolls with the blocks.
  const paperHead = P && spine ? phoneHead : P && (
    <View style={s.pHead}>
      {spine ? (
        // Phone (mock-ups 2026-11-25): a soft glow behind the name only —
        // blue-violet top right, mint under it — ending at the chips, so
        // the training days, warm-up and blocks sit on plain paper.
        titleH > 0 && (
          <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
            <TitleGlow width={width} height={titleH} variant="header" />
          </View>
        )
      ) : (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
          <Melt top={10} height={wide ? 240 : 190} />
        </View>
      )}
      <Mono color={P.ink} size={11} numberOfLines={1}>
        {[athleteName ?? "Library", focusLabel ? `${focusLabel} focus` : editing ? "editing" : plan ? "from the plan" : "new workout"].join(" · ")}
      </Mono>
      <HeadlineInput value={name} onChangeText={setName} placeholder="Workout name" style={{ marginTop: 10 }} />
      <View style={s.pChips} onLayout={(e) => setTitleH(e.nativeEvent.layout.y + e.nativeEvent.layout.height + 12)}>
        {chips.map((c) => <View key={c} style={[s.pChip, spine && s.pChipSpine]}><Text style={[s.pChipText, spine && s.pChipTextSpine]}>{c}</Text></View>)}
        {flash && (
          // The flash grade's own colour is data (a route colour), not UI.
          <View style={[s.pChip, s.pChipRow, spine && s.pChipSpine]}>
            <Text style={[s.pChipText, spine && s.pChipTextSpine]}>Flash</Text>
            <View style={[s.pFlashDot, { backgroundColor: flash.color }]} />
            <Text style={[s.pChipText, spine && s.pChipTextSpine]}>{flash.label}</Text>
          </View>
        )}
        {homework.length > 0 && (
          <View style={[s.pChip, s.pChipHw]}><Text style={[s.pChipText, { color: P.pink }]}>{`Homework · due ${shortDay(dueBy)}`}</Text></View>
        )}
      </View>
      {athlete && <View style={{ marginTop: 14 }}><AthleteRecentSessionsSummary athleteId={athlete.$id} wide={wide} flat={spine} /></View>}
      {!spine && warmup}
      {planPanel?.({ setBlocks: setPlanBlocks, setName })}
      <View style={s.pRule}>
        <Mono color={P.ink} size={11} style={{ flex: 1 }}>The workout</Mono>
        {blocks.length > 0 && <Mono color={P.ink} size={11}>{`${totalMin} min`}</Mono>}
      </View>
      {spine && warmup && <View style={{ marginTop: 14, marginHorizontal: -16, marginBottom: -4 }}><SpineWarmup hasBlocks={blocks.length > 0}>{warmup}</SpineWarmup></View>}
    </View>
  )

  // Under the blocks: the homework deadline and the whole-workout switch.
  const paperFooter = P && canHomework && blocks.length > 0 && (
    <View style={s.pAfter}>
      <SectionRule style={{ marginBottom: 2 }}>Sending it</SectionRule>
      {homework.length > 0 && (
        <View style={[s.pCard, s.pCardHw]}>
          <Mono color={P.pink}>{`Homework · ${homework.length} block${homework.length === 1 ? "" : "s"}`}</Mono>
          <Text style={s.pCardText}>{athleteName ?? "The athlete"} picks the day to do it, before the deadline.</Text>
          <View style={s.dueRow}>
            <Pressable
              style={[s.pDueStep, dueBy <= today && { opacity: 0.3 }]}
              disabled={dueBy <= today}
              onPress={() => setDueBy((d) => addDays(d, -1))}
              accessibilityLabel="Deadline one day earlier"
            >
              <Ionicons name="remove" size={20} color={P.ink} />
            </Pressable>
            <View style={{ flex: 1, alignItems: "center" }}>
              <Text style={s.dueDate}>Due {shortDay(dueBy)}</Text>
              <Text style={s.homeworkSub}>{dueDaysLabel(today, dueBy)}</Text>
            </View>
            <Pressable style={s.pDueStep} onPress={() => setDueBy((d) => addDays(d, 1))} accessibilityLabel="Deadline one day later">
              <Ionicons name="add" size={20} color={P.ink} />
            </Pressable>
          </View>
        </View>
      )}
      <View style={[s.pCard, s.pCardRow]}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={s.pCardTitle}>Move the whole workout to homework</Text>
          <Text style={s.pCardText}>{athleteName ?? "The athlete"} does it alone, on a day they pick.</Text>
        </View>
        <PaperSwitch
          value={kept.length === 0}
          onValueChange={(on) => setHomeworkIds(on ? new Set(blocks.map((b) => b.id)) : new Set())}
          label="Move the whole workout to homework"
        />
      </View>
      {kept.length > 0 && !!athlete && (
        <View style={[s.pCard, s.pCardRow]}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={s.pCardTitle}>When</Text>
            <Text style={s.pCardText}>
              {whenPlanned ? `${athleteName ?? "The athlete"} sees it on ${plannedLabel(whenPlanned)}.` : "No day yet. It shows as their latest workout until you pick one."}
            </Text>
          </View>
          <GhostButton label={whenPlanned ? "Change" : "Add to a class"} compact onPress={() => setWhenOpen(true)} />
        </View>
      )}
      {kept.length > 0 && (
        <View style={[s.pCard, s.pCardRow]}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={s.pCardTitle}>Virtual class</Text>
            <Text style={s.pCardText}>
              {virtualRow ? `Counted on ${shortDay(virtualRow.date)}. Turn off to give the session back.` : `Uses 1 session of ${athleteName ?? "the athlete"}'s package, today.`}
            </Text>
          </View>
          <PaperSwitch value={virtualOn} onValueChange={setVirtualOn} label="Virtual class" />
        </View>
      )}
    </View>
  )

  // Paper: the builder sits on paper (melt + grain), legacy on its dark sheet.
  const Root = P ? PaperBackground : View
  const sendLabel = saving ? "Saving…" : editing || !athlete ? "Save" : kept.length === 0 ? "Send as homework" : `Send to ${firstName}`

  return (
   <AuthoringAthleteContext.Provider value={athlete?.$id ?? null}>
   <SCLibraryContext.Provider value={libraryController}>
    <Root style={P ? undefined : s.root}>
      <View style={[s.shell, P ? {
        // Paper: a page of its own on paper, not a sheet over Design.
        marginTop: insets.top, marginBottom: insets.bottom, marginHorizontal: 0,
        borderRadius: 0, borderWidth: 0, shadowOpacity: 0, elevation: 0, backgroundColor: "transparent",
        // The screen top's melt starts under the status bar, above the shell.
        overflow: "visible",
      } : {
        marginTop: insets.top + (wide ? 14 : 0),
        marginBottom: insets.bottom + (wide ? 24 : 0),
        marginHorizontal: wide ? 24 : 0,
        borderRadius: wide ? 24 : 0,
        borderWidth: wide ? 1 : 0,
        shadowOpacity: wide ? 0.45 : 0,
        elevation: wide ? 12 : 0,
      }]}>
        {P && spine ? (
          phoneTop
        ) : P ? (
          <View style={s.pTop}>
            <Pressable onPress={onClose} hitSlop={8} style={s.pBack} accessibilityRole="button" accessibilityLabel="Close without saving">
              <Ionicons name="chevron-back" size={20} color={P.ink} />
              <Text style={[s.pBackText, spine && s.pBackTextPhone]} numberOfLines={1}>{firstName ? (spine ? firstName : `Back to ${firstName}`) : "Back"}</Text>
            </Pressable>
            <View style={{ flex: 1 }} />
            {wide && !!athlete && otherAthletes.length > 0 && (
              <GhostButton label="Copy to athletes" icon="copy-outline" compact onPress={() => setCopyOpen(true)} />
            )}
            {wide && !!athlete && (
              <GhostButton label={savingLibrary ? "Saving…" : "Save to library"} icon="albums-outline" compact disabled={savingLibrary} onPress={saveToLibrary} />
            )}
            {!wide && !!athlete && (
              <Pressable style={[s.pDots, spine && s.pDotsPhone]} onPress={() => setMenuOpen((o) => !o)} hitSlop={6} accessibilityLabel="More">
                <Ionicons name="ellipsis-horizontal" size={18} color={P.ink} />
              </Pressable>
            )}
            {/* Phone: "✓ Save" as in the mock-up (it still sends the workout to the athlete). */}
            <MintButton
              label={spine && sendLabel.startsWith("Send to") ? "Save" : sendLabel}
              icon={editing || !athlete || spine ? "checkmark" : "paper-plane"}
              compact={!wide && !spine}
              disabled={saving}
              onPress={handleSave}
            />
          </View>
        ) : (
        <View style={s.header}>
          <Pressable onPress={onClose} hitSlop={8}><Text style={s.cancel}>Cancel</Text></Pressable>
          <View style={s.titleWrap}>
            <Text style={s.title} numberOfLines={1}>
              {editing ? "Edit workout" : "New workout"}{athleteName ? ` · ${athleteName}` : " · Library"}
            </Text>
            <Text style={s.titleStatus}>{editing ? "Editing" : "Creating"} · unsaved changes</Text>
          </View>
          <Pressable onPress={handleSave} disabled={saving} hitSlop={8}>
            <Text style={[s.save, saving && { opacity: 0.4 }]}>{saving ? "Saving…" : "Save"}</Text>
          </Pressable>
        </View>
        )}

        <View style={s.panes} onLayout={(e) => setPanesWidth(e.nativeEvent.layout.width)}>
        {/* Left: the workout */}
        <View style={s.leftPane}>
          {!P && (<>
          <View style={s.leftHeader}>
            <TextInput
              style={s.nameInput}
              placeholder="Workout name"
              value={name}
              onChangeText={setName}
              placeholderTextColor="#888"
            />
            <Pressable style={s.dotsBtn} onPress={() => setMenuOpen((o) => !o)} hitSlop={8}>
              <Text style={s.dots}>⋮</Text>
            </Pressable>
          </View>

          {/* What the athlete did last time — collapsed by default so it
              doesn't eat into the block list on narrow screens. */}
          {athlete && <AthleteRecentSessionsSummary athleteId={athlete.$id} wide={wide} />}

          {/* Homework: blocks moved into a workout of their own on save. */}
          {canHomework && blocks.length > 0 && (
            <Pressable style={s.splitRow} onPress={() => setHomeworkOpen(true)}>
              <View style={{ flex: 1 }}>
                <Text style={s.splitLabel}>Homework</Text>
                <Text style={s.homeworkSub} numberOfLines={2}>
                  {homework.length === 0
                    ? "None — tap to make a block homework"
                    : `${homework.map(blockLabel).join(", ")} · due ${shortDay(dueBy)}`}
                </Text>
              </View>
              <Text style={s.homeworkEdit}>{homework.length ? "Edit" : "Add"}</Text>
            </Pressable>
          )}

          {/* The constraint warm-up rotation for this athlete (3 blocks). */}
          {athlete && !plan && <SuggestedWarmupCard athleteId={athlete.$id} blocks={blocks} onApply={setBlocks} />}
          {planPanel?.({ setBlocks: setPlanBlocks, setName })}
          </>)}

          {/* GestureHandlerRootView wraps ONLY the card grid. Wrapping the
              whole builder broke taps on overlays on macOS (RNGH nested in a
              Modal swallows pressable touches there). */}
          <GestureHandlerRootView style={{ flex: 1 }}>
            {blocks.length === 0 ? (
              <ScrollView contentContainerStyle={P ? undefined : s.blockList} keyboardShouldPersistTaps="handled">
                {paperHead}
                {spine ? (
                  <View style={{ paddingHorizontal: 24 }}>
                    <Text style={s.pEmptyText}>No blocks yet.</Text>
                    <OutlineButton label="Add block" icon="add" onPress={() => setPickerOpen(true)} style={s.pAddBlock} />
                  </View>
                ) : (
                <View style={P ? s.pEmpty : undefined}>
                  <Text style={s.empty}>{wide ? (P ? "Add blocks from the list on the right. Each one lands at the end of the workout." : "Add blocks from the right →") : "Tap “Add block” below"}</Text>
                </View>
                )}
              </ScrollView>
            ) : wide ? (
              // Big screens: numbered, reorderable cards (long-press the grip
              // to drag) — same grid as S&C exercises — each one the full
              // "Edit block" editor, sized like exercise cards. Tap a card's
              // header to expand/collapse it.
              <ScrollView
                ref={gridRef}
                onScroll={(e) => { gridScrolled.current = e.nativeEvent.contentOffset.y }}
                scrollEventThrottle={100}
                contentContainerStyle={s.blockGrid}
                keyboardShouldPersistTaps="handled"
              >
                {paperHead && <View style={{ marginHorizontal: -BLOCK_GRID_PAD, marginTop: -18, marginBottom: 14 }}>{paperHead}</View>}
                <ReorderableCardGrid
                  items={blocks}
                  onReorder={setBlocks}
                  widths={cardWidths}
                  onResize={resizeCard}
                  fitWithin={fitWithin}
                  renderCard={(b) => (
                    <View ref={b.id === made ? madeCard : undefined}>
                      {frame(b, (
                        <BlockEditorRow
                          card
                          standalone
                          block={b}
                          isExpanded={openCards.has(b.id)}
                          isActive={false}
                          onToggleExpand={() => toggleCard(b.id)}
                          onDrag={() => {}}
                          onUpdate={updateBlock}
                          onDelete={() => deleteBlock(b.id)}
                        />
                      ))}
                      {b.id === made && <NewBlockRing radius={26} />}
                    </View>
                  )}
                />
                {paperFooter}
              </ScrollView>
            ) : (
              <DraggableFlatList
                ref={listRef}
                onScrollToIndexFailed={() => {}}
                data={blocks}
                containerStyle={{ flex: 1 }}
                keyExtractor={(item) => item.id}
                onDragEnd={({ data }) => setBlocks(data)}
                renderItem={renderBlock}
                // Spine cards show homework, its deadline and the ring of a new one, kept outside `blocks`.
                extraData={`${[...homeworkIds].join(",")}|${dueBy}|${made ?? ""}`}
                contentContainerStyle={P ? s.pBlockList : s.blockList}
                ListHeaderComponent={paperHead || undefined}
                ListFooterComponent={spine ? (
                  <View>
                    <OutlineButton label="Add block" icon="add" onPress={() => setPickerOpen(true)} style={s.pAddBlock} />
                    {paperFooter}
                  </View>
                ) : paperFooter || undefined}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
              />
            )}
          </GestureHandlerRootView>

          {/* Narrow screens: the block picker opens as a sheet instead of a side pane */}
          {!wide && !libraryBlockId && (spine ? (
            <StartBar
              label={sendLabel}
              sub={`${heroName} · ${blocks.length} block${blocks.length === 1 ? "" : "s"} · ${totalMin} min`}
              icon="checkmark"
              disabled={saving}
              style={s.pAddBar}
              onPress={handleSave}
            />
          ) : (
            <Pressable style={s.addBlockBtn} onPress={() => setPickerOpen(true)}>
              <Text style={s.addBlockBtnText}>+ Add block</Text>
            </Pressable>
          ))}

          {/* Narrow: the S&C exercise library opens as a bottom sheet; the
              list shrinks above it so each added exercise shows up there. */}
          {!wide && libraryBlockId && (
            <View style={[s.libSheet, { height: Math.round(height * LIB_SHEET_FRACTION) }]}>
              <ExerciseLibraryPane
                variant="overlay"
                onClose={() => setLibraryBlockId(null)}
                onAdd={(ex) => addExerciseToBlock(libraryBlockId, ex)}
              />
            </View>
          )}

          {/* ⋮ menu */}
          {menuOpen && (
            <>
              <Pressable style={s.menuBackdrop} onPress={() => setMenuOpen(false)} />
              <View style={s.menu}>
                <Pressable
                  style={s.menuItem}
                  onPress={() => { setMenuOpen(false); setCopyOpen(true) }}
                >
                  <Text style={s.menuItemText}>Copy to another athlete</Text>
                </Pressable>
                {P && !!athlete && (
                  <Pressable style={s.menuItem} onPress={() => { setMenuOpen(false); void saveToLibrary() }}>
                    <Text style={s.menuItemText}>Save to library</Text>
                  </Pressable>
                )}
              </View>
            </>
          )}
        </View>

        {/* Drag to resize the pane split */}
        {wide && (
          <View
            style={[s.paneDivider, Platform.OS === "web" && ({ cursor: "col-resize" } as any)]}
            {...panResponder.panHandlers}
          >
            <View style={s.paneDividerGrip} />
          </View>
        )}

        {/* Right: available blocks, or — while picking exercises for an S&C
            block card — the exercise library (wide screens only). Blocks
            being *created* in the picker aren't in `blocks` yet, so they edit
            their exercises inline instead of via this host. */}
        {wide && (
          <View style={[s.rightPane, { width: rightPaneBase + gridLeftover }]}>
            {libraryBlockId ? (
              <ExerciseLibraryPane
                variant="overlay"
                onClose={() => setLibraryBlockId(null)}
                onAdd={(ex) => addExerciseToBlock(libraryBlockId, ex)}
              />
            ) : (
              <SCLibraryContext.Provider value={null}>
                <BlockPickerModal onAdd={addBlock} onClose={() => {}} onOpenForm={setForm} embedded />
              </SCLibraryContext.Provider>
            )}
          </View>
        )}
        </View>
      </View>

      {/* Narrow: the block picker, full screen. It stays if the window gets
          wide while it's open, with what's written in its form. */}
      {(!wide || pickerOpen) && (
        <AddBlockModal
          visible={pickerOpen}
          onAdd={(b, isNew) => { addBlock(b, isNew); setPickerOpen(false) }}
          onClose={() => setPickerOpen(false)}
          {...blockFor}
        />
      )}

      {/* Phone: the block's sheet (mock-up "Expanded block"). */}
      {spine && (
        <BlockSheet
          block={sheetBlock}
          index={Math.max(0, sheetIndex)}
          total={blocks.length}
          mode={sheetBlock ? blockMode(canHomework && homeworkIds.has(sheetBlock.id)) : "own"}
          athleteName={athleteName}
          canHomework={canHomework}
          insets={insets}
          onUpdate={updateBlock}
          onMode={(m) => sheetBlock && setMode(sheetBlock.id, m)}
          onDelete={() => sheetBlock && deleteBlock(sheetBlock.id)}
          onClose={() => setSheetId(null)}
        />
      )}

      {/* Homework picker: which blocks, and the deadline. */}
      <Modal visible={homeworkOpen} transparent animationType="fade" onRequestClose={() => setHomeworkOpen(false)}>
        <Pressable style={s.copyBackdrop} onPress={() => setHomeworkOpen(false)}>
          <Pressable style={s.copyCard} onPress={() => {}}>
            <Text style={s.copyTitle}>Homework</Text>
            <Text style={s.copySub}>
              These blocks become a workout of their own. {athleteName ?? "The athlete"} picks the day to do it, before the deadline.
            </Text>
            <View style={s.copyPills}>
              {/* One tap to send the whole workout. */}
              <Pressable
                style={[s.copyPill, kept.length === 0 && s.copyPillSel]}
                onPress={() => setHomeworkIds(kept.length === 0 ? new Set() : new Set(blocks.map((b) => b.id)))}
              >
                <Text style={[s.copyPillText, kept.length === 0 && s.copyPillTextSel]}>Whole workout</Text>
              </Pressable>
              {blocks.map((b) => {
                const sel = homeworkIds.has(b.id)
                return (
                  <Pressable
                    key={b.id}
                    style={[s.copyPill, sel && s.copyPillSel]}
                    onPress={() => setHomeworkIds((prev) => {
                      const n = new Set(prev); if (n.has(b.id)) n.delete(b.id); else n.add(b.id); return n
                    })}
                  >
                    <Text style={[s.copyPillText, sel && s.copyPillTextSel]}>{blockLabel(b)}</Text>
                  </Pressable>
                )
              })}
            </View>
            <Text style={s.splitLabel}>Deadline</Text>
            <View style={s.dueRow}>
              <Pressable
                style={[s.dueStep, dueBy <= today && { opacity: 0.3 }]}
                disabled={dueBy <= today}
                onPress={() => setDueBy((d) => addDays(d, -1))}
                hitSlop={6}
              >
                <Text style={s.dueStepText}>−</Text>
              </Pressable>
              <View style={{ flex: 1, alignItems: "center" }}>
                <Text style={s.dueDate}>{shortDay(dueBy)}</Text>
                <Text style={s.homeworkSub}>{dueDaysLabel(today, dueBy)}</Text>
              </View>
              <Pressable style={s.dueStep} onPress={() => setDueBy((d) => addDays(d, 1))} hitSlop={6}>
                <Text style={s.dueStepText}>+</Text>
              </Pressable>
            </View>
            <Pressable style={s.copyConfirm} onPress={() => setHomeworkOpen(false)}>
              <Text style={s.copyConfirmText}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {!!athlete && whenOpen && (
        <AssignPanel
          visible
          athlete={athlete}
          workoutName={name.trim() || "This workout"}
          current={whenPlanned}
          movingId={protocol?.$id}
          onClose={() => setWhenOpen(false)}
          onConfirm={(r) => { setWhen(r); setDateRemoved(false); setWhenOpen(false) }}
          onRemove={whenPlanned ? () => { void removeDate() } : undefined}
        />
      )}

      {/* Copy-to-athlete picker */}
      <Modal visible={copyOpen} transparent animationType="fade" onRequestClose={() => setCopyOpen(false)}>
        <Pressable style={s.copyBackdrop} onPress={() => setCopyOpen(false)}>
          <Pressable style={s.copyCard} onPress={() => {}}>
            <Text style={s.copyTitle}>Copy workout to</Text>
            <Text style={s.copySub}>Each athlete gets their own copy.</Text>
            <View style={s.copyPills}>
              {otherAthletes.length === 0 ? (
                <Text style={s.empty}>No other athletes.</Text>
              ) : otherAthletes.map((a) => {
                const sel = copyTargets.has(a.$id)
                return (
                  <Pressable
                    key={a.$id}
                    style={[s.copyPill, sel && s.copyPillSel]}
                    onPress={() => setCopyTargets((prev) => {
                      const n = new Set(prev); if (n.has(a.$id)) n.delete(a.$id); else n.add(a.$id); return n
                    })}
                  >
                    <Text style={[s.copyPillText, sel && s.copyPillTextSel]}>{a.username ?? a.$id}</Text>
                  </Pressable>
                )
              })}
            </View>
            <Pressable
              style={[s.copyConfirm, (copyTargets.size === 0 || copying) && { opacity: 0.5 }]}
              onPress={copyToAthletes}
              disabled={copyTargets.size === 0 || copying}
            >
              {copying ? <ActivityIndicator color={C.bg} /> : (
                <Text style={s.copyConfirmText}>
                  Copy to {copyTargets.size || ""} athlete{copyTargets.size !== 1 ? "s" : ""}
                </Text>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <BlockFormLayer request={form} onClose={() => setForm(null)} {...blockFor} />
    </Root>
   </SCLibraryContext.Provider>
   </AuthoringAthleteContext.Provider>
  )
}

// The "Coached" mode is gone: an older workout's coached flag isn't saved again.
function stripCoached(bs: Block[]): Block[] {
  return bs.map((b) => (b.coached ? { ...b, coached: undefined } : b))
}

function blockLabel(b: Block): string {
  return b.blockName?.trim() || b.type.replace(/_/g, " ")
}

// "5 days from today" (counting today as day 0).
function dueDaysLabel(today: string, dueBy: string): string {
  let n = 0
  for (let d = today; d < dueBy && n < 400; d = addDays(d, 1)) n++
  return n === 0 ? "today" : n === 1 ? "tomorrow" : `${n} days from today`
}

const PANE_DIVIDER_W = 14
const RIGHT_PANE_MIN = 280
const BLOCK_GRID_PAD = 18

const sSheet = paperSheet((C, P) => StyleSheet.create({
  // ─── Paper Mint (design chat 2026-11-22) ───
  pTop: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 16, paddingTop: 6, paddingBottom: 8, minHeight: 52,
  },
  pBack: { flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 1, minHeight: 44 },
  pBackText: { fontSize: 15, fontWeight: "800", color: C.textPrimary, textDecorationLine: "underline" },
  pDots: P ? {
    width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: P.ghostBorder,
    alignItems: "center", justifyContent: "center",
  } : {},
  pHead: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  pChips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  pChip: P ? {
    borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5,
    backgroundColor: P.card, borderWidth: 1, borderColor: P.cardBorder,
  } : {},
  pChipHw: P ? { borderColor: P.pink, borderWidth: 1.5 } : {},
  pChipText: P ? { fontFamily: font.mono, fontSize: 11, letterSpacing: 0.5, color: P.ink } : {},
  pChipRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  pFlashDot: { width: 8, height: 8, borderRadius: 4 },
  pRule: P ? { flexDirection: "row", alignItems: "center", marginTop: 18, paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: P.ink } : {},
  pBackTextPhone: { textDecorationLine: "none", fontSize: 17 },
  pDotsPhone: { width: 40, height: 40, borderRadius: 20, borderColor: P?.ink },
  pChipSpine: P ? { backgroundColor: "transparent", borderColor: P.ink, borderWidth: 1.5 } : {},
  pChipTextSpine: { textTransform: "uppercase", letterSpacing: 1.2, fontSize: 10.5 },
  pAddBar: { marginHorizontal: 16, marginTop: 6, marginBottom: 8 },
  pBlockList: { paddingHorizontal: 24, paddingBottom: 40 },
  pHeadPhone: { paddingTop: 14, paddingBottom: 4 },
  pMetaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  pLink: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 28 },
  pLinkText: {
    fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase",
    color: P?.ink ?? C.textPrimary, textDecorationLine: "underline",
  },
  pNameField: {
    marginTop: 12, height: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: P?.inputFill ?? C.surfaceHigh,
    fontFamily: font.bodyBold, fontSize: 17, color: P?.ink ?? C.textPrimary,
  },
  pAddBlock: { justifyContent: "center", height: 48, borderRadius: 24, marginTop: 14 },
  pEmptyText: { fontFamily: font.body, fontSize: 15, color: P?.textMuted ?? C.textMuted, marginTop: 18 },
  pEmpty: P ? {
    margin: 16, padding: 18, borderRadius: 22, borderWidth: 1.5, borderStyle: "dashed", borderColor: P.ghostBorder,
  } : {},
  // A block card with its homework footer.
  pFrame: { borderRadius: 26, borderWidth: 2, borderColor: "transparent", marginBottom: 4 },
  pFrameHw: P ? { borderColor: P.pink } : {},
  pFoot: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingTop: 2, paddingBottom: 10, flexWrap: "wrap" },
  pHwBtn: P ? {
    flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, paddingHorizontal: 12,
    borderRadius: 999, borderWidth: 1.5, borderColor: P.pink,
  } : {},
  pHwBtnOn: P ? { backgroundColor: P.pink } : {},
  pHwText: P ? { fontFamily: font.bold, fontSize: 13, color: P.pink } : {},
  pHwTextOn: P ? { color: P.mode === "dark" ? P.onMint : "#FFFFFF" } : {},
  // Paper (canvas batch 3b): SENDING IT, each setting a row on the paper.
  pAfter: { paddingTop: 44 },
  pCard: P ? { paddingVertical: 16, gap: 6, borderTopWidth: 1, borderTopColor: P.hairline } : {},
  pCardHw: {},
  pCardRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  pCardTitle: P ? { fontFamily: font.bold, fontSize: 17, color: P.ink } : { fontSize: 16, fontWeight: "800", color: C.textPrimary },
  pCardText: P ? { fontFamily: font.body, fontSize: 13, lineHeight: 18, color: P.textMuted } : { fontSize: 13, color: C.textSecondary },
  pDueStep: P ? {
    width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: P.ink,
    alignItems: "center", justifyContent: "center",
  } : {},

  // Solid dark gray — same tone as the library pane, so the whole screen
  // reads as one dedicated surface instead of a scrim over Design.
  root: { flex: 1, backgroundColor: C.surface },
  // One continuous sheet — header included — instead of a header floating on
  // the scrim above two separate cards.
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
  // A persistent reminder that this whole screen is a draft — nothing here
  // is saved until "Save" is tapped, unlike the tabs it floats over.
  titleStatus: { fontSize: 11, fontWeight: "600", color: C.green, textAlign: "center", marginTop: 2 },
  save: { fontSize: 16, color: C.green, fontWeight: "800" },

  panes: { flex: 1, flexDirection: "row" },
  leftPane: { flex: 1, minWidth: 280 },

  // Narrow: the library is a bottom sheet under the (shrunk) block list.
  libSheet: {
    backgroundColor: C.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16,
    borderTopWidth: 1, borderColor: C.border, overflow: "hidden",
  },
  // Width is user-controlled via the drag divider (default set in state).
  rightPane: { minWidth: RIGHT_PANE_MIN },
  paneDivider: { width: PANE_DIVIDER_W, alignItems: "center", justifyContent: "center" },
  paneDividerGrip: { width: 3, height: 44, borderRadius: 2, backgroundColor: C.border },

  leftHeader: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8,
  },
  nameInput: {
    flex: 1, backgroundColor: C.surfaceHigh, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: C.textPrimary,
  },
  splitRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginHorizontal: 14, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: C.surfaceHigh, borderRadius: 10,
  },
  splitLabel: { fontSize: 14, color: C.textPrimary, fontWeight: "600" },
  homeworkSub: { fontSize: 12, color: C.textSecondary, marginTop: 2 },
  homeworkEdit: { fontSize: 14, color: C.green, fontWeight: "700", marginLeft: 10 },
  dueRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4, marginBottom: 8 },
  dueStep: {
    width: 40, height: 40, borderRadius: 10, backgroundColor: C.surfaceHigh,
    alignItems: "center", justifyContent: "center",
  },
  dueStepText: { fontSize: 22, color: C.textPrimary, fontWeight: "700" },
  dueDate: { fontSize: 16, color: C.textPrimary, fontWeight: "800" },
  dotsBtn: {
    width: 38, height: 38, borderRadius: 10, backgroundColor: C.surfaceHigh,
    alignItems: "center", justifyContent: "center",
  },
  dots: { fontSize: 20, color: C.textSecondary, fontWeight: "800" },

  blockList: { padding: 14, paddingBottom: 40 },
  // Extra room for the grid cards' number badge / grip, which sit half
  // outside each card.
  blockGrid: { paddingHorizontal: BLOCK_GRID_PAD, paddingTop: 18, paddingBottom: 40 },
  empty: { fontSize: 14, color: C.textMuted, textAlign: "center", marginTop: 24 },
  addBlockBtn: {
    margin: 12, borderRadius: 12, paddingVertical: 13, alignItems: "center",
    borderWidth: 1, borderColor: C.green, borderStyle: "dashed",
  },
  addBlockBtnText: { fontSize: 15, fontWeight: "800", color: C.green },

  menuBackdrop: { ...StyleSheet.absoluteFillObject },
  // Paper: an opaque sheet of paper, outlined, right under the ⋯.
  menu: {
    position: "absolute", top: P ? 4 : 56, right: 14,
    backgroundColor: P ? P.paper : C.surfaceHigh, borderRadius: P ? 16 : 12, borderWidth: P ? 1.5 : 1, borderColor: P ? P.outline : C.border,
    paddingVertical: 4, minWidth: 220,
    shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 10, elevation: 8,
  },
  menuItem: { paddingHorizontal: 14, paddingVertical: 12 },
  menuItemText: P ? { fontFamily: font.bodyBold, fontSize: 15, color: P.ink } : { fontSize: 14, color: C.textPrimary, fontWeight: "600" },

  copyBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", padding: 24 },
  copyCard: { width: "100%", maxWidth: 420, backgroundColor: C.surface, borderRadius: 18, padding: 20, gap: 8 },
  copyTitle: { fontSize: 18, fontWeight: "800", color: C.textPrimary },
  copySub: { fontSize: 13, color: C.textSecondary, marginBottom: 8 },
  copyPills: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  copyPill: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: C.surfaceHigh, borderWidth: 1, borderColor: C.border },
  copyPillSel: { backgroundColor: C.green, borderColor: C.green },
  copyPillText: { fontSize: 14, fontWeight: "600", color: C.textSecondary },
  copyPillTextSel: { color: C.bg },
  copyConfirm: { backgroundColor: C.green, borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 4 },
  copyConfirmText: { fontSize: 15, fontWeight: "800", color: C.bg },
}))
