import { ConsumeAuth } from "@/components/auth-context"
import { Card, IconButton, Melt, Mono, PaperBackground, PosterHeadline, StartBar, Stepper, usePaper } from "@/components/paper"
import { RoutineSheet } from "@/components/routines/RoutineSheet"
import {
  getActiveTrainingPlan, getSessionsByUserId, listBlocks, listExercises, listLibraryWorkouts, listPlanWorkouts,
  type AppUser, type ExerciseRow, type ProtocolRow, type SessionRow, type TrainingPlanRow,
} from "@/services/BoulderGraphService"
import { createRoutine, deleteRoutine, updateRoutine, type RoutineDraft } from "@/services/routines"
import { font, space } from "@/theme/paper/tokens"
import { addDays, localDateStr } from "@/utils/planRotation"
import { usePopupTurn } from "@/utils/popupTurn"
import { conditioningRoutineBlocks, mobilityRoutineBlocks } from "@/utils/routineBuild"
import {
  blocksOf, easySummary, EVERY_LABEL, EVERY_OPTIONS, everyOf, firstName, kindOf, makeEasyBlocks, monthDay, NAME_MAX,
  versionMinutes, type RoutineEvery, type RoutineKind, type RoutineRow,
} from "@/utils/routines"
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useState } from "react"
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Text, View } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

// The coach gives an athlete a routine (the canvas, board R1;
// docs/routines.md): the workout (made by the app — mobility, or the plan's
// conditioning on their own — or one from the library), how often, the easy
// version (the app makes it; the coach can change it) and until when. The
// athlete gets a push and makes the deal; they pick the reminder time.
// With `routine` it edits that one, and can end or delete it.

const FOUR_WEEKS = 27 // today + 27 = 4 weeks, today included

type Source = { kind: "mobility" } | { kind: "conditioning" } | { kind: "workout"; workout: ProtocolRow }

export function RoutineEditor({ athlete, routine, onClose, onSaved }: {
  // Shown while set.
  athlete: AppUser | null
  routine?: RoutineRow | null
  onClose: () => void
  // The saved row; null once deleted.
  onSaved: (row: RoutineRow | null) => void
}) {
  const shown = usePopupTurn(!!athlete)
  return (
    <Modal visible={shown} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      {/* A modal is its own native window: it needs its own safe-area provider. */}
      <SafeAreaProvider>
        <PaperBackground>
          {shown && athlete && (
            <EditorPage key={`${athlete.$id}-${routine?.$id ?? "new"}`} athlete={athlete} routine={routine ?? null} onClose={onClose} onSaved={onSaved} />
          )}
        </PaperBackground>
      </SafeAreaProvider>
    </Modal>
  )
}

function EditorPage({ athlete, routine, onClose, onSaved }: {
  athlete: AppUser
  routine: RoutineRow | null
  onClose: () => void
  onSaved: (row: RoutineRow | null) => void
}) {
  const t = usePaper()
  const { User } = ConsumeAuth()
  const today = localDateStr(new Date())
  const who = firstName(athlete.username || "") || "The athlete"

  // What the app builds from.
  const [plan, setPlan] = useState<TrainingPlanRow | null>(null)
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [exercises, setExercises] = useState<ExerciseRow[] | null>(null)
  const [loading, setLoading] = useState(true)

  // The routine.
  const [kind, setKind] = useState<RoutineKind>(routine ? kindOf(routine) : "mobility")
  const [name, setName] = useState(routine?.name ?? "Mobility")
  const [blocks, setBlocks] = useState<any[]>(() => (routine ? blocksOf(routine.blocks) : []))
  const [easyBlocks, setEasyBlocks] = useState<any[]>(() => (routine ? blocksOf(routine.easyBlocks) : []))
  // Changed by the coach = not what the app would make from the full one.
  const [easyEdited, setEasyEdited] = useState(() => !!routine
    && JSON.stringify(makeEasyBlocks(blocksOf(routine.blocks))) !== JSON.stringify(blocksOf(routine.easyBlocks)))
  const [every, setEvery] = useState<RoutineEvery>(routine ? everyOf(routine) : "every_other_day")
  const [until, setUntil] = useState<string | null>(routine ? routine.until ?? null : null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [building, setBuilding] = useState(false)
  const [picking, setPicking] = useState(false)
  const [editingEasy, setEditingEasy] = useState(false)
  const [saving, setSaving] = useState(false)

  const planEnd = plan && plan.windowEnd >= today ? plan.windowEnd : null

  useEffect(() => {
    let cancelled = false
    Promise.all([
      getActiveTrainingPlan(athlete.$id).catch(() => null),
      getSessionsByUserId(athlete.$id).catch(() => [] as SessionRow[]),
      listExercises().catch(() => [] as ExerciseRow[]),
    ]).then(([p, s, ex]) => {
      if (cancelled) return
      setPlan(p)
      setSessions(s)
      setExercises(ex)
      if (!routine) {
        // New: until the end of the plan (or 4 weeks), mobility by default.
        setUntil(p && p.windowEnd >= today ? p.windowEnd : addDays(today, FOUR_WEEKS))
        const built = mobilityRoutineBlocks(ex, s, today, p?.mobilityIds)
        apply({ kind: "mobility" }, built.blocks, built.warnings)
      }
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per athlete / routine (the page is keyed on them)
  }, [])

  function apply(source: Source, built: any[], warn: string[]) {
    setKind(source.kind)
    setName(source.kind === "mobility" ? "Mobility" : source.kind === "conditioning" ? "Conditioning" : (source.workout.name.trim() || "Routine").slice(0, NAME_MAX))
    setBlocks(built)
    setEasyBlocks(makeEasyBlocks(built))
    setEasyEdited(false)
    setWarnings(warn)
  }

  async function pick(source: Source) {
    setPicking(false)
    setBuilding(true)
    try {
      if (source.kind === "mobility") {
        const ex = exercises ?? await listExercises()
        const built = mobilityRoutineBlocks(ex, sessions, today, plan?.mobilityIds)
        apply(source, built.blocks, built.warnings)
      } else if (source.kind === "conditioning") {
        if (!plan) return
        const [planWorkouts, library, ex] = await Promise.all([listPlanWorkouts(plan.$id), listBlocks(), exercises ? Promise.resolve(exercises) : listExercises()])
        const built = conditioningRoutineBlocks(plan, planWorkouts, library, ex, sessions, today)
        apply(source, built.blocks, built.warnings)
      } else {
        apply(source, blocksOf(source.workout.blocks), [])
      }
    } catch (e: any) {
      Alert.alert("Couldn't build it", e?.message ?? "Try again.")
    } finally {
      setBuilding(false)
    }
  }

  async function save() {
    if (blocks.length === 0 || saving) return
    setSaving(true)
    try {
      const draft: RoutineDraft = { name, kind, every, until, blocks, easyBlocks }
      const row = routine
        ? await updateRoutine(routine.$id, draft)
        : await createRoutine(athlete.$id, User?.$id ?? "", draft)
      onSaved(row)
    } catch (e: any) {
      Alert.alert(
        "Couldn't save",
        e?.code === 404 ? "The routines table isn't there yet: run scripts/routines/create-table.mjs --apply first." : e?.message ?? "Try again.",
      )
    } finally {
      setSaving(false)
    }
  }

  function end() {
    if (!routine) return
    Alert.alert("End this routine?", `It stops today: no more reminders for ${who}. What they did stays.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "End it", onPress: async () => {
          try { onSaved(await updateRoutine(routine.$id, { until: addDays(today, -1) })) }
          catch (e: any) { Alert.alert("Couldn't save", e?.message ?? "Try again.") }
        },
      },
    ])
  }

  function remove() {
    if (!routine) return
    Alert.alert("Delete this routine?", `It disappears from ${who}'s Home and from the board. Their sessions stay.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive", onPress: async () => {
          try { await deleteRoutine(routine.$id); onSaved(null) }
          catch (e: any) { Alert.alert("Couldn't delete", e?.message ?? "Try again.") }
        },
      },
    ])
  }

  const full = versionMinutes(JSON.stringify(blocks))
  const easy = versionMinutes(JSON.stringify(easyBlocks))
  const untilChips: { label: string; value: string | null }[] = [
    ...(planEnd ? [{ label: `End of the plan · ${monthDay(planEnd)}`, value: planEnd }] : []),
    { label: `4 weeks · ${monthDay(addDays(today, FOUR_WEEKS))}`, value: addDays(today, FOUR_WEEKS) },
    { label: "No end", value: null },
  ]
  if (until && !untilChips.some((c) => c.value === until)) untilChips.unshift({ label: `Until ${monthDay(until)}`, value: until })
  const ended = !!routine?.until && routine.until < today

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 8 }}>
          <IconButton icon="chevron-back" label="Back" onPress={onClose} />
          <Mono color={t.pink} style={{ flex: 1 }} numberOfLines={1}>{athlete.username || "Athlete"} · homework</Mono>
        </View>
        <View style={{ marginTop: 14 }}>
          <Melt top={0} height={300} />
          <PosterHeadline>{routine ? "Edit routine" : "New routine"}</PosterHeadline>
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={t.mintDeep} />
        ) : (
          <>
            <Card homework eyebrow="Routine" style={{ marginTop: 22, paddingVertical: 6 }}>
              {/* Workout */}
              <Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel={`Workout: ${name}. Change it`}>
                {({ pressed }) => (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, opacity: pressed ? 0.6 : 1 }}>
                    <View style={{ flex: 1 }}>
                      <Mono>Workout</Mono>
                      <Text style={{ fontFamily: font.bold, fontSize: 17, color: t.ink, marginTop: 3 }} numberOfLines={2}>
                        {building ? "Building…" : full ? `${name} · ${full} min` : name}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted }}>{kind === "workout" ? "Library" : "Made by the app"}</Text>
                    <Ionicons name="chevron-forward" size={18} color={t.textMuted} />
                  </View>
                )}
              </Pressable>

              {/* How often */}
              <View style={{ paddingVertical: 12, gap: 8, borderTopWidth: 1, borderTopColor: t.hairline }}>
                <Mono>How often</Mono>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {EVERY_OPTIONS.map((e) => <Chip key={e} label={EVERY_LABEL[e]} on={every === e} onPress={() => setEvery(e)} />)}
                </View>
              </View>

              {/* Easy version */}
              <View style={{ paddingVertical: 12, gap: 10, borderTopWidth: 1, borderTopColor: t.hairline }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Mono>Easy version</Mono>
                    <Text style={{ fontFamily: font.bold, fontSize: 16, color: t.ink, marginTop: 3 }}>
                      {[easy ? `${easy} min` : null, easySummary(easyBlocks)].filter(Boolean).join(" · ") || "—"}
                    </Text>
                    <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted }}>{easyEdited ? "Changed by you" : "Made by the app"}</Text>
                  </View>
                  <Pressable onPress={() => setEditingEasy((v) => !v)} hitSlop={8} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}>
                    <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.mintText }}>{editingEasy ? "Done" : "Edit"}</Text>
                  </Pressable>
                </View>
                {editingEasy && (
                  <EasyEditor
                    full={blocks}
                    easy={easyBlocks}
                    onChange={(b) => { setEasyBlocks(b); setEasyEdited(true) }}
                    onReset={() => { setEasyBlocks(makeEasyBlocks(blocks)); setEasyEdited(false) }}
                  />
                )}
              </View>

              {/* Until */}
              <View style={{ paddingVertical: 12, gap: 8, borderTopWidth: 1, borderTopColor: t.hairline }}>
                <Mono>Until</Mono>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {untilChips.map((c) => <Chip key={c.label} label={c.label} on={until === c.value} onPress={() => setUntil(c.value)} />)}
                </View>
              </View>
            </Card>

            {warnings.length > 0 && (
              <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted, marginTop: 10 }}>{warnings.join("\n")}</Text>
            )}
            <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted, marginTop: 12, paddingHorizontal: 4 }}>
              {routine ? (ended ? "This routine has ended." : `${who} keeps their reminder time.`) : `${who} picks the reminder time when making the deal.`}
            </Text>

            {routine && (
              <View style={{ flexDirection: "row", gap: 18, marginTop: 18, paddingHorizontal: 4 }}>
                {!ended && <QuietLink label="End routine" onPress={end} />}
                <QuietLink label="Delete" onPress={remove} />
              </View>
            )}
          </>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: space.gutter, paddingTop: 10, paddingBottom: 8 }}>
        <StartBar
          label={routine ? "Save" : `Send to ${who}`}
          sub={routine ? "Changes it on their phone" : `${who} gets a push`}
          icon={routine ? "checkmark" : "send"}
          disabled={loading || building || saving || blocks.length === 0}
          onPress={save}
        />
      </View>

      <SourcePicker
        visible={picking}
        canCondition={!!plan?.hasSc}
        onClose={() => setPicking(false)}
        onPick={pick}
      />
    </SafeAreaView>
  )
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      style={{
        paddingHorizontal: 14, height: 40, borderRadius: 20, justifyContent: "center", borderWidth: 1.5,
        borderColor: on ? (t.mode === "dark" ? t.mint : t.ink) : t.ghostBorder, backgroundColor: on ? t.mint : "transparent",
      }}
    >
      <Text style={{ fontFamily: font.bold, fontSize: 14, color: on ? t.onMint : t.ink }}>{label}</Text>
    </Pressable>
  )
}

function QuietLink({ label, onPress }: { label: string; onPress: () => void }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.textMuted, textDecorationLine: "underline" }}>{label}</Text>
    </Pressable>
  )
}

function SourcePicker({ visible, canCondition, onClose, onPick }: {
  visible: boolean
  canCondition: boolean
  onClose: () => void
  onPick: (s: Source) => void
}) {
  const t = usePaper()
  const [library, setLibrary] = useState<ProtocolRow[] | null>(null)
  useEffect(() => {
    if (!visible || library) return
    listLibraryWorkouts().then(setLibrary).catch(() => setLibrary([]))
  }, [visible, library])

  const row = (key: string, title: string, detail: string, onPress?: () => void) => (
    <Pressable key={key} onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={title}>
      {({ pressed }) => (
        <View style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.hairline, opacity: !onPress ? 0.45 : pressed ? 0.6 : 1 }}>
          <Text style={{ fontFamily: font.bold, fontSize: 16, color: t.ink }} numberOfLines={1}>{title}</Text>
          <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted }} numberOfLines={1}>{detail}</Text>
        </View>
      )}
    </Pressable>
  )

  return (
    <RoutineSheet visible={visible} onClose={onClose} nested>
      <Mono>Made by the app</Mono>
      <View>
        {row("mobility", "Mobility", "2 held + 2 by reps · 3 rounds · about 15 min", () => onPick({ kind: "mobility" }))}
        {row("conditioning", "Conditioning",
          canCondition ? "The plan's S&C, on their own" : "Needs an active plan with S&C",
          canCondition ? () => onPick({ kind: "conditioning" }) : undefined)}
      </View>
      <Mono style={{ marginTop: 6 }}>Workout library</Mono>
      {library === null ? (
        <ActivityIndicator color={t.mintDeep} />
      ) : library.length === 0 ? (
        <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted }}>No library workouts.</Text>
      ) : (
        <View>
          {library.map((w) => {
            const min = versionMinutes(w.blocks)
            return row(w.$id, w.name || "Workout", min ? `${min} min` : "—", () => onPick({ kind: "workout", workout: w }))
          })}
        </View>
      )}
    </RoutineSheet>
  )
}

// The easy version, block by block next to the full one: rounds and
// exercises for S&C, series for intervals, minutes for timed blocks,
// attempts where they're counted. Never more than the full version.
function EasyEditor({ full, easy, onChange, onReset }: {
  full: any[]
  easy: any[]
  onChange: (blocks: any[]) => void
  onReset: () => void
}) {
  const t = usePaper()
  const set = (i: number, patch: Record<string, any>) => onChange(easy.map((b, n) => (n === i ? { ...b, ...patch } : b)))
  // Matches an exercise in the full and the easy lists (the app's carry an
  // exerciseId; an old library one may only have its name).
  const exKey = (e: any, n: number) => e?.id ?? e?.exerciseId ?? (e?.name ? `name:${e.name}` : `at:${n}`)

  return (
    <View style={{ gap: 14 }}>
      {full.map((fb, i) => {
        const eb = easy[i] ?? fb
        const title = fb?.blockName || (fb?.type === "strength_conditioning" ? "S&C" : "Block")
        if (fb?.type === "strength_conditioning" && Array.isArray(fb.exercises)) {
          const inEasy = new Set((eb.exercises ?? []).map(exKey))
          return (
            <View key={i} style={{ gap: 8 }}>
              <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>{title}</Text>
              <Stepper label="Rounds" value={eb.rounds ?? 1} min={1} max={Math.max(1, fb.rounds ?? 1)} format={(v) => `${v} round${v === 1 ? "" : "s"}`} onChange={(v) => set(i, { rounds: v })} />
              {fb.exercises.map((e: any, n: number) => {
                const key = exKey(e, n)
                const on = inEasy.has(key)
                return (
                  <Pressable
                    key={`${key}-${n}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={e?.name || "Exercise"}
                    onPress={() => {
                      const next = fb.exercises.filter((x: any, m: number) => (exKey(x, m) === key ? !on : inEasy.has(exKey(x, m))))
                      if (next.length > 0) set(i, { exercises: next })
                    }}
                    style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36 }}
                  >
                    <Ionicons name={on ? "checkbox" : "square-outline"} size={22} color={on ? t.mintDeep : t.textMuted} />
                    <Text style={{ fontFamily: font.body, fontSize: 15, color: t.ink, flex: 1 }} numberOfLines={1}>{e?.name || "Exercise"}</Text>
                  </Pressable>
                )
              })}
            </View>
          )
        }
        const steppers: { key: string; label: string; unit: string; max: number }[] = []
        if (fb?.type === "intervals" && typeof fb.series === "number") steppers.push({ key: "series", label: "Series", unit: "series", max: fb.series })
        if (typeof fb?.timeLimit === "number" && fb.timeLimit > 0) steppers.push({ key: "timeLimit", label: "Minutes", unit: "min", max: fb.timeLimit })
        if (typeof fb?.targetAttempts === "number" && fb.targetAttempts > 0) steppers.push({ key: "targetAttempts", label: "Attempts", unit: "attempts", max: fb.targetAttempts })
        return (
          <View key={i} style={{ gap: 8 }}>
            <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>{title}</Text>
            {steppers.length === 0 ? (
              <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted }}>Same as the full version.</Text>
            ) : steppers.map((s) => (
              <Stepper key={s.key} label={s.label} value={Math.min(eb[s.key] ?? s.max, s.max)} min={1} max={Math.max(1, s.max)} format={(v) => `${v} ${s.unit}`} onChange={(v) => set(i, { [s.key]: v })} />
            ))}
          </View>
        )
      })}
      <Pressable onPress={onReset} accessibilityRole="button" hitSlop={8} style={{ minHeight: 40, justifyContent: "center" }}>
        <Text style={{ fontFamily: font.bodyBold, fontSize: 14, color: t.textMuted, textDecorationLine: "underline" }}>Back to the app&apos;s easy version</Text>
      </Pressable>
    </View>
  )
}
