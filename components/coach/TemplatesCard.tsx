import { paperSheet, useC, useSheet, usePaperScope } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { AthleteWorkoutBuilder } from "@/components/AthleteWorkoutBuilder"
import { pickLatestWorkout } from "@/components/LatestWorkoutCard"
import { cardSheet } from "@/components/coach/styles"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import {
  AppUser,
  ProtocolRow,
  copyProtocolToAthlete,
  deleteProtocol,
  getUsers,
  listAthleteTemplates,
  setHomeWorkout,
} from "@/services/BoulderGraphService"
import { normalizeProjectBlock } from "@/utils/progression/projectBouldering"
import { Ionicons } from "@expo/vector-icons"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native"

// Number of blocks in a protocol's serialized blocks JSON.
function blockCount(p: ProtocolRow): number {
  try { return JSON.parse(p.blocks ?? "[]").length } catch { return 0 }
}

const BLOCK_TYPE_LABEL: Record<string, string> = {
  project_bouldering: "Project", constraint_warmup: "Warmup", strength_conditioning: "S&C",
  exploration_session: "Explore", sequence: "Sequence", free_session: "Free",
  four_by_four: "4×4", intervals: "Intervals", route_exploration: "Exploration",
}

// Block previews in workout order: name (custom, else a short type label) plus
// the time limit in minutes when the block has one.
function blockPreviews(p: ProtocolRow): { name: string; timeLimit?: number }[] {
  try {
    return (JSON.parse(p.blocks ?? "[]") as any[]).map((b) => ({
      name: (b?.blockName ?? "").toString().trim() || BLOCK_TYPE_LABEL[b?.type] || b?.type || "Block",
      timeLimit: b?.type === "project_bouldering" ? normalizeProjectBlock(b).timeLimit  // always timed (v2)
        : typeof b?.timeLimit === "number" && b.timeLimit > 0 ? b.timeLimit : undefined,
    }))
  } catch { return [] }
}

// How many templates the card lists before "Show all".
const TEMPLATES_SHOWN = 6

// The athlete's coach-assigned templates: Test / Edit / ⋮ (show on Home,
// copy, delete) and + Add. The one the athlete sees on Home is tagged. Block chips only when there's room (`wide`).
// `onHomeworkChanged`: a save may split blocks (or the whole workout) off
// into homework, which the athlete's homework card must pick up.
export function TemplatesCard({ athlete, roster, wide, onHomeworkChanged }: {
  athlete: AppUser; roster: AppUser[]; wide: boolean; onHomeworkChanged?: () => void
}) {
  const C = useC()
  const card = useSheet(cardSheet)
  const P = usePaperScope()
  const styles = useSheet(stylesSheet)
  const workoutCtx = useWorkoutContext()
  const [templates, setTemplates] = useState<ProtocolRow[]>([])
  const [homeWorkoutId, setHomeWorkoutId] = useState<string | null>(athlete.homeWorkoutId ?? null)
  const [loading, setLoading] = useState(false)
  const [building, setBuilding] = useState(false)
  const [editProtocol, setEditProtocol] = useState<ProtocolRow | null>(null)
  const [copyFor, setCopyFor] = useState<ProtocolRow | null>(null)
  const [copyTargets, setCopyTargets] = useState<Set<string>>(new Set())
  const [copying, setCopying] = useState(false)

  // (An athlete's own library-derived saves live in a separate pool and
  // don't show up in this admin view; homework / split-off S&C neither.)
  const load = useCallback(() => {
    setLoading(true)
    Promise.all([
      listAthleteTemplates(athlete.$id),
      // Fresh: the roster's copy is stale once a pick changes.
      getUsers(athlete.$id).catch(() => null),
    ])
      .then(([rows, user]) => {
        setTemplates(rows.filter((r) => r.source !== "library" && r.planPart !== "homework"))
        setHomeWorkoutId((user as any)?.homeWorkoutId ?? null)
      })
      .catch((e) => { console.error(e); setTemplates([]) })
      .finally(() => setLoading(false))
  }, [athlete.$id])

  useEffect(() => { load() }, [load])

  function handleTest(p: ProtocolRow) {
    let blocks: any[] = []
    try { blocks = p.blocks ? JSON.parse(p.blocks) : [] } catch {}
    if (blocks.length === 0) { Alert.alert("Empty workout", "This workout has no blocks to test."); return }
    workoutCtx.openWorkout(blocks, p.name)
  }

  function confirmDelete(p: ProtocolRow) {
    Alert.alert("Delete template", `Delete "${p.name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try {
            await deleteProtocol(p.$id)
            setTemplates((prev) => prev.filter((x) => x.$id !== p.$id))
          } catch (e: any) { Alert.alert("Error", e?.message ?? "Could not delete the template.") }
        },
      },
    ])
  }

  // What the athlete's Home shows: the pick, else the newest workout.
  const home = pickLatestWorkout(templates, homeWorkoutId)
  const onHomeId = home.workout?.$id ?? null

  async function pickForHome(id: string | null) {
    try {
      await setHomeWorkout(athlete.$id, id)
      setHomeWorkoutId(id)
    } catch (e: any) {
      Alert.alert(
        "Couldn't change Home",
        `${e?.message ?? "Unknown error"}\n\nCheck that the users table has the homeWorkoutId column.`,
      )
    }
  }

  function openMenu(p: ProtocolRow) {
    // Split-off S&C rides along with its workout — it can't be Home's own.
    const homeAction = p.planPart ? []
      : p.$id !== onHomeId ? [{ text: "Show on athlete's home", onPress: () => pickForHome(p.$id) }]
        : home.picked ? [{ text: "Show the newest workout on home", onPress: () => pickForHome(null) }]
          : []
    Alert.alert(p.name, undefined, [
      ...homeAction,
      { text: "Copy to another athlete", onPress: () => { setCopyFor(p); setCopyTargets(new Set()) } },
      { text: "Delete", style: "destructive", onPress: () => confirmDelete(p) },
      { text: "Cancel", style: "cancel" },
    ])
  }

  async function doCopy() {
    if (!copyFor) return
    const ids = [...copyTargets]
    if (ids.length === 0) { setCopyFor(null); return }
    setCopying(true)
    try {
      for (const id of ids) await copyProtocolToAthlete(copyFor, id)
      setCopyFor(null)
      Alert.alert("Copy complete", `Copied to ${ids.length} athlete${ids.length !== 1 ? "s" : ""}.`)
    } catch (e: any) {
      Alert.alert("Error", e?.message ?? "Could not copy the template.")
    } finally {
      setCopying(false)
    }
  }

  const others = roster.filter((a) => a.$id !== athlete.$id)

  // Newest first, only the latest few unless the coach opens the rest
  // (coach 2026-11-12).
  const [showAll, setShowAll] = useState(false)
  const newestFirst = useMemo(
    () => [...templates].sort((a, b) => b.$createdAt.localeCompare(a.$createdAt)),
    [templates],
  )
  const shown = showAll ? newestFirst : newestFirst.slice(0, TEMPLATES_SHOWN)

  return (
    <View style={card.card}>
      <View style={card.headerRow}>
        <Text style={card.title}>Templates · {templates.length}</Text>
        {P ? (
          // Paper (canvas batch 3a): a small outlined pill.
          <Pressable style={styles.addPill} onPress={() => { setEditProtocol(null); setBuilding(true) }} accessibilityRole="button" accessibilityLabel="Add a template">
            <Ionicons name="add" size={15} color={P.ink} />
            <Text style={styles.addPillText}>Add</Text>
          </Pressable>
        ) : (
          <Pressable style={card.primaryBtn} onPress={() => { setEditProtocol(null); setBuilding(true) }}>
            <Ionicons name="add" size={15} color={C.bg} />
            <Text style={card.primaryBtnText}>Add</Text>
          </Pressable>
        )}
      </View>

      {loading ? (
        <ActivityIndicator color={C.green} />
      ) : templates.length === 0 ? (
        <Text style={card.empty}>No templates yet — add one to get started.</Text>
      ) : shown.map((p, i) => (
        <View key={p.$id} style={[styles.row, P && i === 0 && { borderTopWidth: 0, paddingTop: 2 }]}>
          <View style={styles.rowTop}>
            <View style={{ flex: 1 }}>
              <View style={styles.nameRow}>
                <Text style={[styles.name, { flexShrink: 1 }]} numberOfLines={1}>{p.name}</Text>
                {p.$id === onHomeId && (P ? (
                  <View style={styles.homeTag}>
                    <View style={styles.homeDot} />
                    <Text style={styles.homeTagText}>On home</Text>
                  </View>
                ) : (
                  <View style={styles.homeTag}>
                    <Ionicons name="home" size={10} color={C.green} />
                    <Text style={styles.homeTagText}>On home</Text>
                  </View>
                ))}
              </View>
              <Text style={P ? styles.rowMono : card.sub}>{blockCount(p)} block{blockCount(p) !== 1 ? "s" : ""}</Text>
            </View>
            <Pressable style={styles.iconBtn} onPress={() => handleTest(p)} accessibilityLabel="Test">
              <Ionicons name="play" size={15} color={P ? P.ink : C.green} />
            </Pressable>
            <Pressable style={styles.iconBtn} onPress={() => { setEditProtocol(p); setBuilding(true) }} accessibilityLabel="Edit">
              <Ionicons name={P ? "pencil" : "create-outline"} size={15} color={P ? P.ink : C.green} />
            </Pressable>
            <Pressable style={styles.menuBtn} onPress={() => openMenu(p)} hitSlop={6} accessibilityLabel="More">
              <Ionicons name={P ? "ellipsis-horizontal" : "ellipsis-vertical"} size={P ? 20 : 16} color={P ? P.muted : C.textSecondary} />
            </Pressable>
          </View>
          {wide && (
            <View style={styles.previewWrap}>
              {blockPreviews(p).map((b, i) => (
                <View key={i} style={styles.previewChip}>
                  <Text style={styles.previewIndex}>{i + 1}</Text>
                  <Text style={styles.previewChipText} numberOfLines={1}>{b.name}</Text>
                  {b.timeLimit != null && <Text style={styles.previewTime}>⏱{b.timeLimit}m</Text>}
                </View>
              ))}
            </View>
          )}
        </View>
      ))}
      {!loading && templates.length > TEMPLATES_SHOWN && (
        <Pressable onPress={() => setShowAll((v) => !v)} hitSlop={6} style={styles.showAll}>
          <Text style={styles.showAllText}>{showAll ? "Show fewer" : `Show all ${templates.length}`}</Text>
        </Pressable>
      )}

      <Modal visible={building} transparent animationType="fade" onRequestClose={() => setBuilding(false)}>
        <AthleteWorkoutBuilder
          athlete={athlete}
          roster={roster}
          protocol={editProtocol}
          onClose={() => setBuilding(false)}
          onSaved={() => { load(); onHomeworkChanged?.() }}
        />
      </Modal>

      {/* Copy a template to other athletes */}
      <Modal visible={copyFor !== null} transparent animationType="fade" onRequestClose={() => setCopyFor(null)}>
        <Pressable style={styles.copyBackdrop} onPress={() => setCopyFor(null)}>
          <Pressable style={styles.copyCard} onPress={() => {}}>
            <Text style={styles.copyTitle} numberOfLines={1}>Copy “{copyFor?.name}” to</Text>
            <Text style={styles.copySub}>Each athlete gets their own copy.</Text>
            <View style={styles.copyPills}>
              {others.length === 0 ? (
                <Text style={card.sub}>No other athletes.</Text>
              ) : others.map((a) => {
                const sel = copyTargets.has(a.$id)
                return (
                  <Pressable
                    key={a.$id}
                    style={[styles.copyPill, sel && styles.copyPillSel]}
                    onPress={() => setCopyTargets((prev) => {
                      const n = new Set(prev); if (n.has(a.$id)) n.delete(a.$id); else n.add(a.$id); return n
                    })}
                  >
                    <Text style={[styles.copyPillText, sel && styles.copyPillTextSel]}>{a.username ?? a.$id}</Text>
                  </Pressable>
                )
              })}
            </View>
            <Pressable
              style={[styles.copyConfirm, (copyTargets.size === 0 || copying) && { opacity: 0.5 }]}
              disabled={copyTargets.size === 0 || copying}
              onPress={doCopy}
            >
              {copying ? <ActivityIndicator color={C.bg} /> : (
                <Text style={styles.copyConfirmText}>
                  Copy to {copyTargets.size || ""} athlete{copyTargets.size !== 1 ? "s" : ""}
                </Text>
              )}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  )
}

// Paper (canvas batch 3a): rows on the paper, names 17/800, mono details,
// round outlined Test / Edit buttons and a ⋯.
const stylesSheet = paperSheet((C, P) => StyleSheet.create({
  showAll: P ? { alignSelf: "flex-start", paddingVertical: 8 } : { alignSelf: "center", paddingVertical: 8 },
  showAllText: P
    ? { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.4, textTransform: "uppercase", color: P.ink, textDecorationLine: "underline" }
    : { fontSize: 13, fontWeight: "700", color: C.green },
  row: P
    ? { gap: 8, paddingVertical: 13, borderTopWidth: 1, borderTopColor: P.hairline }
    : { gap: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.border },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: P ? { fontFamily: font.bold, fontSize: 17, color: P.ink } : { fontSize: 14.5, fontWeight: "700", color: C.textPrimary },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowMono: { marginTop: 4, fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: P?.muted ?? C.textMuted },
  homeTag: P
    ? { flexDirection: "row", alignItems: "center", gap: 5, marginLeft: 2 }
    : {
      flexDirection: "row", alignItems: "center", gap: 3,
      borderWidth: 1, borderColor: C.green, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1,
    },
  homeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: P?.mintDeep ?? C.green },
  homeTagText: P
    ? { fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.1, textTransform: "uppercase", color: P.mintText }
    : { fontSize: 10, fontWeight: "800", color: C.green },
  iconBtn: P
    ? { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: P.outline, alignItems: "center", justifyContent: "center" }
    : { borderWidth: 1, borderColor: C.green, borderRadius: 10, padding: 7 },
  menuBtn: { paddingHorizontal: 4, paddingVertical: 6 },
  addPill: {
    flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 12,
    borderRadius: 16, borderWidth: 1.5, borderColor: P?.outline ?? C.border,
  },
  addPillText: { fontFamily: font.bodyBold, fontSize: 13, color: P?.ink ?? C.textPrimary },
  previewWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  previewChip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: C.surfaceHigh, borderRadius: 8, paddingLeft: 6, paddingRight: 9, paddingVertical: 4,
  },
  previewIndex: { fontSize: 10, fontWeight: "800", color: C.green },
  previewChipText: { fontSize: 11, color: C.textSecondary, fontWeight: "600", maxWidth: 120 },
  previewTime: { fontSize: 10, color: C.green, fontWeight: "800" },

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
