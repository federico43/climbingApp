import { GhostButton, Mono, NavBar, Options, PaperBackground, PaperSwitch, SectionHeader, TextField, usePaper, type Option } from "@/components/paper"
import { SessionStructureEditor } from "@/components/coach/SessionStructureEditor"
import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { MOVEMENT_TYPES, MOVEMENT_TYPE_COLOR, MOVEMENT_TYPE_LABEL, MovementType, isJointPattern } from "@/utils/movementTypes"
import {
  CONSTRAINT_LISTS, CONSTRAINT_LIST_LABEL, CYCLE_MAX, CYCLE_MIN, CYCLE_PRESETS, DEFAULT_TRAITS, MAIN_BLOCKS_LABEL, SC_POSITION_LABEL, SESSION_LABEL,
  SESSION_TYPES, TECHNIQUE_DRILLS, TECHNIQUE_LABEL, planTraits, presetFor,
  type ConstraintList, type MainBlocksMode, type PlanTraits, type ScPosition,
} from "@/utils/planTraits"
import {
  EXERCISES_PER_PATTERN, SC_PATTERN_MAX, SC_PATTERN_MIN, scPatternMax,
  localDateStr, mainTypeLabel, planEndFor, type MainType, type PlanKind, type ScPattern,
} from "@/utils/planRotation"
import { defaultStructure, structureBlocks, structureMinutes, withStructure, type SessionStructures } from "@/utils/sessionStructure"
import { SPECIAL_CASE_EXERCISES } from "@/utils/scPlanBuilder"
import { barTone } from "@/utils/timeColumn"
import { FOCUS_LABEL, FOCUSES, type Focus } from "@/utils/scProgression"
import {
  BlockRow,
  ExerciseRow,
  TrainingPlanRow,
  createTrainingPlan,
  deleteTrainingPlan,
  listBlocks,
  listExercises,
  updateTrainingPlan,
} from "@/services/BoulderGraphService"
import DateTimePicker from "@react-native-community/datetimepicker"
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context"

// Coach-side training plan form (docs/training-plan.md §9): 6-week window,
// "Conditioning only" for athletes who can't climb (S&C only, no climbing
// focus — docs/conditioning-plan.md), the plan's traits instead of a focus
// (coach 2026-12-10, utils/planTraits.ts: the session cycle from a preset or
// by hand, main blocks, the coach's own structure per session type, Technique drill, warm-up constraints, route
// exploration, Mental, where S&C goes), and optional S&C — mobility yes/no, 1–4 movement patterns
// (none for mobility only), and 1–2 library exercises per pattern (with one,
// both weekly workouts use it; with a single pattern, both go in every
// workout, done by sets). Fingers has no picks: it always uses fixed exercises per S&C
// focus (SPECIAL_CASE_EXERCISES).
//
// Layout (Federico 2026-12-10, docs/design-system.md §5 "Forms and coach
// cards"): a full-screen page with Cancel / Save on top and four sections;
// each setting is its name, one line of help, then its control.

// Mobility is its own yes/no, not one of the patterns. Joints are listed on
// their own row (reps only, like balance).
const PICKABLE_PATTERNS = MOVEMENT_TYPES.filter((m) => m !== "mobility" && !isJointPattern(m))
const JOINT_PICKS = MOVEMENT_TYPES.filter((m) => isJointPattern(m))
const FIXED_PATTERNS = new Set<MovementType>(["carry_grip"])

function formatDate(dateStr: string): string {
  return new Date(dateStr + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
}

interface Props {
  visible: boolean
  athleteId: string
  // Editing the active plan in place vs. starting a fresh one (archives
  // whatever's active, per training-plan semantics).
  mode: "edit" | "new"
  current: TrainingPlanRow | null // prefills the form in "edit" mode
  onClose: () => void
  onSaved: (plan: TrainingPlanRow) => void
  onDeleted?: (planId: string) => void
}

export function TrainingPlanModal({ visible, athleteId, mode, current, onClose, onSaved, onDeleted }: Props) {
  const t = usePaper()
  const s = useSheet(sSheet)
  const [name, setName] = useState("")
  const [windowStart, setWindowStart] = useState(localDateStr(new Date()))
  const [pickerOpen, setPickerOpen] = useState(false)
  const [kind, setKind] = useState<PlanKind>("climbing")
  // The plan's traits: the new defaults for a new plan; an old plan's are
  // read from its focus (planTraits) and saved as traits.
  const [traits, setTraits] = useState<PlanTraits>(DEFAULT_TRAITS)
  const setTrait = (patch: Partial<PlanTraits>) => setTraits((prev) => ({ ...prev, ...patch }))
  // The session types the coach structured (utils/sessionStructure.ts), and
  // the one open in its editor.
  const [structures, setStructures] = useState<SessionStructures>({})
  const [structuring, setStructuring] = useState<MainType | null>(null)
  const [blockLibrary, setBlockLibrary] = useState<BlockRow[] | null>(null)
  const [hasSc, setHasSc] = useState(false)
  const [hasMobility, setHasMobility] = useState(false)
  // Mobility exercises the coach chose; none = the app picks.
  const [mobilityIds, setMobilityIds] = useState<string[]>([])
  // S&C focuses on (coach 2026-11-12); all three by default.
  const [scFocuses, setScFocuses] = useState<Focus[]>(FOCUSES)
  // In pick order — mp1…mp4.
  const [patterns, setPatterns] = useState<ScPattern[]>([])
  const [exercises, setExercises] = useState<ExerciseRow[]>([])
  const [saving, setSaving] = useState(false)
  // 4 on climbing plans, 6 on conditioning ones.
  const maxPatterns = scPatternMax(kind)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!visible) return
    listExercises().then(setExercises).catch(console.error)
    listBlocks().then(setBlockLibrary).catch(console.error)
    setStructuring(null)
    if (mode === "edit" && current) {
      setName(current.name ?? "")
      setWindowStart(current.windowStart)
      setKind(current.kind)
      setTraits(planTraits(current))
      setStructures(current.structures)
      setHasSc(current.hasSc)
      setHasMobility(current.hasMobility)
      setMobilityIds(current.mobilityIds)
      setScFocuses(current.scFocuses.length ? current.scFocuses : FOCUSES)
      setPatterns(current.scPatterns)
    } else {
      setName("")
      setWindowStart(localDateStr(new Date()))
      setKind("climbing")
      setTraits(DEFAULT_TRAITS)
      // Per plan: a new one starts from the app's own sessions.
      setStructures({})
      setHasSc(false)
      setHasMobility(false)
      // A new plan starts from the athlete's current mobility picks.
      setMobilityIds(current?.mobilityIds ?? [])
      setScFocuses(FOCUSES)
      setPatterns([])
    }
    setPickerOpen(false)
  }, [visible, mode, current])

  // Editing keeps the plan's pauses, so its end stays pushed back by them.
  const windowEnd = planEndFor(windowStart, mode === "edit" ? current?.pauses : undefined)

  const exercisesByPattern = useMemo(() => {
    const out = new Map<string, ExerciseRow[]>()
    for (const e of exercises) {
      if (!e.movementType) continue
      out.set(e.movementType, [...(out.get(e.movementType) ?? []), e])
    }
    for (const list of out.values()) list.sort((a, b) => a.name.localeCompare(b.name))
    return out
  }, [exercises])
  const mobilityLibrary = exercisesByPattern.get("mobility") ?? []

  function togglePattern(m: MovementType) {
    setPatterns((prev) => {
      if (prev.some((p) => p.movementType === m)) return prev.filter((p) => p.movementType !== m)
      if (prev.length >= maxPatterns) return prev
      // Only one exercise in the library for this pattern → it's the pick.
      const available = exercisesByPattern.get(m) ?? []
      const exerciseIds = !FIXED_PATTERNS.has(m) && available.length === 1 ? [available[0].$id] : []
      return [...prev, { movementType: m, exerciseIds }]
    })
  }

  // At least one focus stays on.
  function toggleFocus(f: Focus) {
    setScFocuses((prev) => (prev.includes(f)
      ? (prev.length > 1 ? prev.filter((x) => x !== f) : prev)
      : FOCUSES.filter((x) => x === f || prev.includes(x))))
  }

  // The cycle: 1 to 4 session types, in order, repeating.
  function addToCycle(x: MainType) {
    setTraits((prev) => (prev.cycle.length >= CYCLE_MAX ? prev : { ...prev, cycle: [...prev.cycle, x] }))
  }
  function removeFromCycle(i: number) {
    setTraits((prev) => (prev.cycle.length <= CYCLE_MIN ? prev : { ...prev, cycle: prev.cycle.filter((_, j) => j !== i) }))
  }

  function toggleMobility(id: string) {
    setMobilityIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function toggleExercise(m: MovementType, id: string) {
    setPatterns((prev) => prev.map((p) => {
      if (p.movementType !== m) return p
      if (p.exerciseIds.includes(id)) return { ...p, exerciseIds: p.exerciseIds.filter((x) => x !== id) }
      if (p.exerciseIds.length >= EXERCISES_PER_PATTERN) return p
      return { ...p, exerciseIds: [...p.exerciseIds, id] }
    }))
  }

  // The preset the cycle matches, if any (else "Custom").
  const preset = presetFor(traits.cycle)
  // What's still missing, in order — the first one is shown under the nav bar.
  const conditioning = kind === "conditioning"
  // A conditioning plan is all S&C.
  const withSc = conditioning || hasSc
  const hasOwnStructure = traits.mainBlocks === "fixed" && traits.cycle.some((x) => !!structures[x])
  const problems: string[] = []
  if (withSc) {
    if (patterns.length < SC_PATTERN_MIN && !hasMobility) problems.push("Pick at least 1 movement pattern, or turn on mobility")
    // Turning Conditioning only off with 5–6 picked.
    if (patterns.length > maxPatterns) problems.push(`Climbing plans take up to ${SC_PATTERN_MAX} movement patterns`)
    for (const p of patterns) {
      if (FIXED_PATTERNS.has(p.movementType)) continue
      if (p.exerciseIds.length === 0) problems.push(`Pick at least 1 ${MOVEMENT_TYPE_LABEL[p.movementType]} exercise`)
    }
  }
  const canSubmit = problems.length === 0

  async function handleSubmit() {
    if (!canSubmit || saving) return
    setSaving(true)
    try {
      const input = {
        name: name.trim() || `${formatDate(windowStart)} – ${formatDate(windowEnd)}`,
        windowStart,
        windowEnd,
        kind,
        // No focus any more: the traits say how the plan runs.
        focus: null,
        traits,
        structures,
        hasSc: withSc,
        hasMobility: withSc && hasMobility,
        // Only ids still in the library; kept when mobility is off, for next time.
        mobilityIds: mobilityLibrary.length === 0 ? mobilityIds : mobilityIds.filter((id) => mobilityLibrary.some((e) => e.$id === id)),
        scPatterns: withSc ? patterns : [],
        scFocuses,
      }
      const plan = mode === "edit" && current
        ? await updateTrainingPlan(current, input)
        : await createTrainingPlan(athleteId, input)
      onSaved(plan)
      onClose()
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not save the training plan.")
    } finally {
      setSaving(false)
    }
  }

  function handleDelete() {
    if (!current) return
    Alert.alert(
      "Delete training plan",
      `Delete "${current.name}"? Workouts already built from it are kept.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete", style: "destructive",
          onPress: async () => {
            setDeleting(true)
            try {
              await deleteTrainingPlan(current)
              onDeleted?.(current.$id)
              onClose()
            } catch (e: any) {
              Alert.alert("Error", e?.message ?? "Could not delete the training plan.")
            } finally {
              setDeleting(false)
            }
          },
        },
      ],
    )
  }

  // One setting (docs/design-system.md §5 "Forms and coach cards"): its name, one line of
  // help, then its control, all on the same left edge.
  const setting = (name: string, help: string | null, control: ReactNode, key?: string) => (
    <View key={key} style={s.setting}>
      <Text style={s.settingName} accessibilityRole="header">{name}</Text>
      {!!help && <Text style={s.help}>{help}</Text>}
      {!!control && <View style={s.control}>{control}</View>}
    </View>
  )
  // A setting turned on and off: name and help on the left, the switch on
  // the right edge; what it opens goes under them.
  const switchSetting = (name: string, help: string, value: boolean, onChange: (on: boolean) => void, more?: ReactNode) => (
    <View style={s.setting}>
      <View style={s.switchRow}>
        <View style={s.switchText}>
          <Text style={s.settingName}>{name}</Text>
          <Text style={s.help}>{help}</Text>
        </View>
        <PaperSwitch value={value} onValueChange={onChange} label={name} />
      </View>
      {!!more && <View style={s.control}>{more}</View>}
    </View>
  )

  // A preset's cycle on one mono line: "PE → PE → Power".
  const shortCycle = (cycle: MainType[]) => cycle.map((x) => (conditioning ? SHORT_SC : SHORT)[x]).join(" → ")
  const patternOption = (m: MovementType): Option<MovementType> => {
    const sel = patterns.some((p) => p.movementType === m)
    const empty = (exercisesByPattern.get(m) ?? []).length === 0 && !FIXED_PATTERNS.has(m)
    const full = !sel && patterns.length >= maxPatterns
    return { key: m, label: MOVEMENT_TYPE_LABEL[m], sub: empty ? "None in the library" : undefined, dot: barTone(MOVEMENT_TYPE_COLOR[m], true, t.mode === "dark"), disabled: (empty || full) && !sel }
  }
  const problem = problems[0] ? `To save: ${problems[0].charAt(0).toLowerCase()}${problems[0].slice(1)}.` : null

  return (
    // A page of its own (a sheet's native window needs its own safe area).
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={structuring ? () => setStructuring(null) : onClose}>
      <SafeAreaProvider>
        <FormPage>
          <NavBar
            title={mode === "edit" ? "Edit training plan" : "New training plan"}
            status="6 weeks · 2 workouts a week"
            onCancel={onClose}
            onSave={handleSubmit}
            saveLabel={saving ? "Saving…" : mode === "edit" ? "Save" : "Start plan"}
            saveDisabled={!canSubmit || saving || deleting}
          />
          {!!problem && (
            <View style={s.problem}>
              <Ionicons name="alert-circle-outline" size={16} color={t.ink} />
              <Text style={s.problemText}>{problem}</Text>
            </View>
          )}
          <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
            <View style={s.column}>
              <SectionHeader style={s.firstSection}>The plan</SectionHeader>
              {setting("Name", null, (
                <TextField
                  value={name}
                  onChangeText={setName}
                  placeholder={`${formatDate(windowStart)} – ${formatDate(windowEnd)}`}
                  accessibilityLabel="Name"
                />
              ))}
              {setting("Dates", null, (
                <>
                  <View style={s.dateRow}>
                    <Pressable
                      style={[s.input, s.dateInput]}
                      onPress={() => setPickerOpen(true)}
                      accessibilityRole="button"
                      accessibilityLabel={`Start date, ${formatDate(windowStart)}`}
                    >
                      <Text style={s.inputText}>{formatDate(windowStart)}</Text>
                    </Pressable>
                    <Mono>to</Mono>
                    <View style={[s.input, s.dateInput, s.dateFixed]}>
                      <Text style={[s.inputText, s.inputTextMuted]}>{formatDate(windowEnd)}</Text>
                    </View>
                  </View>
                  {pickerOpen && (
                    <DateTimePicker
                      value={new Date(windowStart + "T12:00:00")}
                      mode="date"
                      display="default"
                      onChange={(_, selected) => {
                        setPickerOpen(false)
                        if (selected) setWindowStart(localDateStr(selected))
                      }}
                    />
                  )}
                </>
              ))}
              {switchSetting(
                "Conditioning only",
                conditioning ? "No climbing: every workout is strength & conditioning." : "For athletes who can't climb.",
                conditioning,
                (on) => setKind(on ? "conditioning" : "climbing"),
              )}

              <SectionHeader>Sessions</SectionHeader>
              {setting(
                "Cycle",
                `Pick a preset or build your own. It repeats from 1.${mode === "edit" ? " Changes only workouts not built yet." : ""}`,
                (
                  <>
                    <Options
                      label="Cycle presets"
                      columns={2}
                      options={CYCLE_PRESETS.map((p) => ({ key: p.key, label: p.label, sub: shortCycle(p.cycle) }))}
                      value={preset?.key ?? null}
                      onChange={(k) => {
                        const p = CYCLE_PRESETS.find((x) => x.key === k)
                        if (p) setTrait({ cycle: [...p.cycle] })
                      }}
                    />
                    <View style={s.cycleList}>
                      <Mono style={s.cycleHead}>{preset ? `${preset.label}, in order` : "Custom, in order"}</Mono>
                      {traits.cycle.map((x, i) => (
                        <View key={`${i}-${x}`} style={s.cycleRow}>
                          <Mono style={s.cycleIndex}>{String(i + 1).padStart(2, "0")}</Mono>
                          <Text style={s.cycleName}>{mainTypeLabel(x, kind)}</Text>
                          {traits.cycle.length > CYCLE_MIN && (
                            <Pressable
                              onPress={() => removeFromCycle(i)}
                              hitSlop={8}
                              style={s.removeBtn}
                              accessibilityRole="button"
                              accessibilityLabel={`Remove ${mainTypeLabel(x, kind)} from the cycle`}
                            >
                              <Ionicons name="close" size={16} color={t.ink} />
                            </Pressable>
                          )}
                        </View>
                      ))}
                    </View>
                    {traits.cycle.length < CYCLE_MAX && (
                      <View style={s.addRow}>
                        <Mono style={s.addLabel}>Add</Mono>
                        <Options
                          label="Add a session to the cycle"
                          style={s.addOptions}
                          options={SESSION_TYPES.map((x) => ({ key: x, label: `+ ${mainTypeLabel(x, kind)}` }))}
                          value={null}
                          onChange={addToCycle}
                        />
                      </View>
                    )}
                  </>
                ),
              )}
              {!conditioning && setting(
                "Main blocks",
                traits.mainBlocks === "fixed" ? "Each session's own blocks, always in the same order." : "One main block a day, done twice, as before. To choose each session's blocks yourself, pick Fixed order.",
                (
                  <Options
                    label="Main blocks"
                    options={(["fixed", "alternate"] as MainBlocksMode[]).map((m) => ({ key: m, label: MAIN_BLOCKS_LABEL[m] }))}
                    value={traits.mainBlocks}
                    onChange={(m) => setTrait({ mainBlocks: m })}
                  />
                ),
              )}

              {!conditioning && traits.mainBlocks === "fixed" && setting(
                "Session structure",
                `Which blocks each session has, how many and for how long.${mode === "edit" ? " Changes only workouts not built yet." : ""}`,
                (
                  <View>
                    {SESSION_TYPES.filter((x) => traits.cycle.includes(x)).map((x) => {
                      const own = structures[x]
                      const st = own ?? defaultStructure(x)
                      const n = structureBlocks(st)
                      const detail = `${n} block${n === 1 ? "" : "s"}${blockLibrary ? ` · about ${structureMinutes(st, blockLibrary)} min` : ""}`
                      return (
                        <Pressable
                          key={x}
                          onPress={() => setStructuring(x)}
                          accessibilityRole="button"
                          accessibilityLabel={`${SESSION_LABEL[x]} structure, ${own ? "custom" : "default"}, ${detail}`}
                          style={({ pressed }) => [s.structureRow, pressed && { opacity: 0.6 }]}
                        >
                          <View style={s.structureText}>
                            <Text style={s.structureName}>{SESSION_LABEL[x]}</Text>
                            <Mono>{detail}</Mono>
                          </View>
                          <View style={[s.structureChip, own && s.structureChipOn]}>
                            <Mono color={own ? t.onMint : undefined}>{own ? "Custom" : "Default"}</Mono>
                          </View>
                          <Ionicons name="chevron-forward" size={18} color={t.muted} />
                        </Pressable>
                      )
                    })}
                  </View>
                ),
              )}

              {!conditioning && (
                <>
                  <SectionHeader>Warm-up</SectionHeader>
                  {switchSetting(
                    "Technique drill",
                    "15 minutes as the warm-up, not on route exploration days.",
                    !!traits.technique,
                    (on) => setTrait({ technique: on ? TECHNIQUE_DRILLS[0] : null }),
                    traits.technique ? (
                      <Options
                        label="Technique drill"
                        options={TECHNIQUE_DRILLS.map((d) => ({ key: d, label: TECHNIQUE_LABEL[d] }))}
                        value={traits.technique}
                        onChange={(d) => setTrait({ technique: d })}
                      />
                    ) : undefined,
                  )}
                  {!traits.technique && setting(
                    "Constraints",
                    traits.constraints === "session"
                      ? "3 constraints and 1 on 1 off take turns. Strength and PE days use one list, Power days another."
                      : "3 constraints and 1 on 1 off take turns, all from one list, as before.",
                    (
                      <>
                        <Options
                          label="Constraint list"
                          options={[{ key: "session", label: "Follow the session" }, { key: "one", label: "One list" }]}
                          value={traits.constraints === "session" ? "session" : "one"}
                          onChange={(k) => setTrait({ constraints: k === "session" ? "session" : traits.constraints === "session" ? ONE_LIST[0] : traits.constraints })}
                        />
                        {traits.constraints !== "session" && (
                          <Options
                            label="Which list"
                            columns={2}
                            options={ONE_LIST.map((l) => ({ key: l, label: CONSTRAINT_LIST_LABEL[l] }))}
                            value={traits.constraints}
                            onChange={(l) => setTrait({ constraints: l })}
                          />
                        )}
                      </>
                    ),
                  )}
                  {switchSetting(
                    "Route exploration",
                    "Once a week, never on a Monday. That day it is the warm-up and replaces a Project bouldering.",
                    traits.exploration,
                    (on) => setTrait({ exploration: on }),
                  )}
                  {switchSetting(
                    "Mental",
                    "Fall practice, 15 min after the warm-up, not on route exploration days. Athletes can skip it.",
                    traits.mental,
                    (on) => setTrait({ mental: on }),
                  )}
                </>
              )}

              <SectionHeader>S&C</SectionHeader>
              {!conditioning && switchSetting(
                "Strength & conditioning",
                "Exercises by movement pattern, 3 rounds a block.",
                hasSc,
                setHasSc,
              )}
              {withSc && (
                <>
                  {!conditioning && setting(
                    "Where",
                    traits.scPosition === "after_first" ? hasOwnStructure ? "Right after the session's first block, or where you put it in a custom session." : "Right after the session's first block." : "First, before the warm-up, as before.",
                    (
                      <Options
                        label="Where S&C goes"
                        options={(["after_first", "start"] as ScPosition[]).map((pos) => ({ key: pos, label: SC_POSITION_LABEL[pos] }))}
                        value={traits.scPosition}
                        onChange={(pos) => setTrait({ scPosition: pos })}
                      />
                    ),
                  )}
                  {setting(
                    "Focuses",
                    "A workout whose focus is off uses the next one on. Core never does explosiveness; balance and joints have no focus.",
                    <Options label="S&C focuses" multi options={FOCUSES.map((f) => ({ key: f, label: FOCUS_LABEL[f] }))} value={scFocuses} onChange={toggleFocus} />,
                  )}
                  {switchSetting(
                    "With mobility",
                    !hasMobility
                      ? "A held stretch in the first two S&C blocks and a mobility block at the end."
                      : mobilityIds.length === 0 ? "The app picks them. Pick some to use only those." : `Only the ${mobilityIds.length} picked are used.`,
                    hasMobility,
                    setHasMobility,
                    hasMobility && mobilityLibrary.length > 0 ? (
                      <Options
                        label="Mobility exercises"
                        multi
                        columns={2}
                        options={mobilityLibrary.map((e) => ({ key: e.$id, label: e.name }))}
                        value={mobilityIds}
                        onChange={toggleMobility}
                      />
                    ) : undefined,
                  )}
                  {setting(
                    `Movement patterns · ${patterns.length} of ${maxPatterns}`,
                    `1 to ${maxPatterns}${hasMobility ? ", or none for mobility only" : ""}. 3 share one block, 4 make 2 + 2${maxPatterns > 4 ? ", 5 make 3 + 2, 6 make 3 + 3" : ""}. Squat and hinge can share a block of 3, never a pair.`,
                    (
                      <>
                        <Options label="Movement patterns" multi columns={2} options={PICKABLE_PATTERNS.map(patternOption)} value={patterns.map((p) => p.movementType)} onChange={togglePattern} />
                        <Mono style={s.subHead}>Joints · reps only, one more each time up to 15</Mono>
                        <Options label="Joints" multi columns={2} options={JOINT_PICKS.map(patternOption)} value={patterns.map((p) => p.movementType)} onChange={togglePattern} />
                      </>
                    ),
                  )}
                  {patterns.map((p, i) => {
                    const m = p.movementType
                    if (FIXED_PATTERNS.has(m)) {
                      const fixed = SPECIAL_CASE_EXERCISES[m] ?? {}
                      return setting(
                        `${i + 1}. ${MOVEMENT_TYPE_LABEL[m]}`,
                        `Fixed by the day's focus: ${FOCUSES.map((f) => `${fixed[f]} (${FOCUS_LABEL[f].toLowerCase()})`).join(", ")}.`,
                        null,
                        m,
                      )
                    }
                    const available = exercisesByPattern.get(m) ?? []
                    return setting(
                      `${i + 1}. ${MOVEMENT_TYPE_LABEL[m]}`,
                      `Pick 1 or 2 · ${p.exerciseIds.length} picked`,
                      (
                        <Options
                          label={`${MOVEMENT_TYPE_LABEL[m]} exercises`}
                          multi
                          columns={2}
                          options={available.map((e) => {
                            const pos = p.exerciseIds.indexOf(e.$id)
                            const tags = [pos >= 0 ? `Pick ${pos + 1}` : "", e.focuses?.length ? `${e.focuses.map((f) => FOCUS_LABEL[f]).join("/")} only` : ""].filter(Boolean)
                            return { key: e.$id, label: e.name, sub: tags.join(" · ") || undefined }
                          })}
                          value={p.exerciseIds}
                          onChange={(id) => toggleExercise(m, id)}
                        />
                      ),
                      m,
                    )
                  })}
                  {patterns.length === 1 && (
                    <Text style={[s.help, s.footnote]}>
                      One pattern: both picks go in every workout, by sets (all rounds of one, then all rounds of the
                      other). Pick 1 goes first in the week&apos;s first workout, pick 2 in the second.
                    </Text>
                  )}
                  {patterns.length > 1 && (
                    <Text style={[s.help, s.footnote]}>
                      Pick 1 is for the week&apos;s first workout, pick 2 for the second. With one pick, both workouts use
                      it. If a pick isn&apos;t used for the day&apos;s focus, the other one is.
                    </Text>
                  )}
                </>
              )}

              {mode === "edit" && current && (
                <GhostButton
                  label={deleting ? "Deleting…" : "Delete plan"}
                  icon="trash-outline"
                  onPress={handleDelete}
                  disabled={saving || deleting}
                  style={s.deleteBtn}
                />
              )}
            </View>
          </ScrollView>
          {/* Over the form, which stays where it was scrolled to. */}
          {structuring && (
            <SessionStructureEditor
              key={structuring}
              type={structuring}
              value={structures[structuring] ?? defaultStructure(structuring)}
              library={blockLibrary}
              showSc={hasSc && traits.scPosition === "after_first"}
              onCancel={() => setStructuring(null)}
              onDone={(st) => {
                setStructures((prev) => withStructure(prev, structuring, st))
                setStructuring(null)
              }}
            />
          )}
        </FormPage>
      </SafeAreaProvider>
    </Modal>
  )
}

// The form's page: paper, under the status bar and above the home indicator.
function FormPage({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets()
  return <PaperBackground style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>{children}</PaperBackground>
}

// Short names for the preset cards' mono line.
const SHORT: Record<MainType, string> = { strength: "Strength", power_endurance: "PE", power: "Power" }
const SHORT_SC: Record<MainType, string> = { strength: "Max", power_endurance: "Hyper", power: "Explosive" }
// "One list for the plan" (as before): the lists to pick from.
const ONE_LIST = CONSTRAINT_LISTS.filter((l): l is Exclude<ConstraintList, "session"> => l !== "session")

// The cycle's numbers and "ADD" share one column, so names and the add
// options start on the same edge.
const CYCLE_GUTTER = 30

// The form's type scale (docs/design-system.md §5 "Forms and coach cards"): mono capitals
// 10.5 for section headers and labels, 13 for help and controls, 17 bold for
// a setting's name.
const sSheet = paperSheet((C, P) => StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingBottom: 40 },
  column: { width: "100%", maxWidth: 640, alignSelf: "center" },
  firstSection: { marginTop: 18 },
  setting: { marginTop: 22 },
  settingName: { fontFamily: font.bold, fontSize: 17, color: P?.ink ?? C.textPrimary },
  help: { fontFamily: font.body, fontSize: 13, lineHeight: 18, color: P?.textMuted ?? C.textSecondary, marginTop: 4 },
  control: { marginTop: 12, gap: 10 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  switchText: { flex: 1 },
  input: {
    height: 48, borderRadius: 16, paddingHorizontal: 14, justifyContent: "center",
    backgroundColor: P?.inputFill ?? C.bg, borderWidth: 1.5, borderColor: P?.inputBorder ?? C.border,
  },
  inputText: { fontFamily: font.body, fontSize: 15, color: P?.ink ?? C.textPrimary, fontVariant: ["tabular-nums"] },
  inputTextMuted: { color: P?.textMuted ?? C.textMuted },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  dateInput: { flex: 1 },
  dateFixed: { borderStyle: "dashed" },
  cycleList: { marginTop: 4 },
  cycleHead: { marginBottom: 2 },
  cycleRow: {
    flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44,
    borderBottomWidth: 1, borderBottomColor: P?.hairline ?? C.border,
  },
  cycleIndex: { width: CYCLE_GUTTER },
  cycleName: { flex: 1, fontFamily: font.bold, fontSize: 13, color: P?.ink ?? C.textPrimary },
  removeBtn: {
    width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: P?.outline ?? C.border,
    alignItems: "center", justifyContent: "center",
  },
  structureRow: {
    flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: P?.hairline ?? C.border,
  },
  structureText: { flex: 1, gap: 3 },
  structureName: { fontFamily: font.bold, fontSize: 13, color: P?.ink ?? C.textPrimary },
  structureChip: { borderRadius: 999, borderWidth: 1.5, borderColor: P?.outline ?? C.border, paddingHorizontal: 9, paddingVertical: 4 },
  structureChipOn: { backgroundColor: P?.mint ?? C.green, borderColor: P?.mint ?? C.green },
  addRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  addLabel: { width: CYCLE_GUTTER },
  addOptions: { flex: 1 },
  subHead: { marginTop: 6 },
  footnote: { marginTop: 18 },
  problem: {
    flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: P?.inputFill ?? C.surfaceHigh,
  },
  problemText: { flex: 1, fontFamily: font.bodyBold, fontSize: 13, color: P?.ink ?? C.textPrimary },
  deleteBtn: { marginTop: 36 },
}))
