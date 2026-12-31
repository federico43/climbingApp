import { onInk, paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { TimeColumn } from "@/components/home/day/TimeColumn"
import { SectionLabel } from "@/components/paper/PaperRows"
import { RoundButton, ScreenTop } from "@/components/paper/ScreenTop"
import { font } from "@/theme/paper/tokens"
import { adaptationColor } from "@/utils/adaptations"
import type { ColumnPart } from "@/utils/timeColumn"
import { deleteSession, getSprayRoute, getSprayWall, SessionRow, updateSession } from "@/services/BoulderGraphService"
import { SprayWallViewer } from "@/components/SprayWallViewer"
import { ProjectSummaryCard } from "@/components/ProjectBoulderingBlock"
import { CoachSummaryCard, MomentsRow } from "@/components/project/CoachSummaryView"
import { isCoachEvent, logNotes, replay, summarize } from "@/utils/projectCoach"
import { colourName, wallName } from "@/utils/projects"
import { DensityBreakdown } from "@/components/coach/DensityDetail"
import { DENSITY_BLOCK_TYPE, densityClimbs } from "@/utils/densityFlash"
import { SessionReview } from "@/components/coach/SessionReview"
import { VideoPlayerModal } from "@/components/VideoPlayerModal"
import { getVideoById, type VideoRow } from "@/services/videoStorage"
import { fallReasonLabel, PROJECT_V2 } from "@/utils/progression/projectBouldering"
import { colourLabel } from "@/utils/boulderColours"
import { formatPoints, routePoints, summarizeExploration, wallLabel, wentWellLabel } from "@/utils/routeExploration"
import { parseVariations, variationHolds, type RouteVariations, type VariationKey } from "@/utils/sequenceVariations"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useMemo, useState } from "react"
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import { clipsOf } from "@/utils/freeSession"
import { isSprayBlock } from "@/utils/sprayBlocks"
import { reviewLogLine, type ScReviewLog } from "@/utils/scReview"
import { withoutRedoneRounds } from "@/utils/scRedo"

const WALL_IMAGE = require("@/assets/images/spraywall.jpg")

// ─── Helpers ──────────────────────────────────────────────────────────────────

// "Thu 3 Dec": the screen's mono name (restyle canvas, board "A past session").
function shortDate(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00")
  return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${d.getDate()} ${d.toLocaleDateString("en-US", { month: "short" })}`
}

// The session's parts as the time column, all done (dark).
function sessionParts(blocks: ViewBlock[]): ColumnPart[] {
  return blocks.map((b) => ({
    title: b.blockName,
    detail: b.duration > 0 ? formatDuration(b.duration) : "",
    minutes: Math.max(1, Math.round(b.duration / 60)),
    color: adaptationColor(b.block ?? { type: b.blockType }),
    now: true,
  }))
}

// A session's name when the workout's isn't known: its first main block.
function fallbackName(blocks: ViewBlock[]): string {
  const main = blocks.find((b) => b.blockType !== "constraint_warmup") ?? blocks[0]
  return main?.blockName ?? "Session"
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
}

function formatBlockType(type: string): string {
  return (type ?? "").split("_").map((w: string) => w[0].toUpperCase() + w.slice(1)).join(" ")
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "—"
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) {
    if (m === 0) return `${h}h`
    return `${h}h ${m}m`
  }
  if (m === 0) return `${s}s`
  if (s === 0) return `${m}m`
  return `${m}m ${s}s`
}

export function sessionDateKey(session: SessionRow): string {
  try {
    const attempts = JSON.parse(session.attempts)
    if (attempts[0]?.timestamp) return new Date(attempts[0].timestamp).toISOString().slice(0, 10)
  } catch {}
  return session.$createdAt.slice(0, 10)
}

// ─── Edit-time types ──────────────────────────────────────────────────────────

interface EditableBlock {
  key: string        // stable string id (original blockIndex as string)
  block: any
  blockName: string
  blockType: string
  duration: number   // seconds
}

// ─── View-time parse ──────────────────────────────────────────────────────────

interface ViewBlock {
  blockIndex: number
  blockName: string
  blockType: string
  block: any
  duration: number
}

function parseSession(session: SessionRow): {
  blocks: ViewBlock[]
  attempts: any[]
  startTime: string
  totalDuration: number
} {
  let protocol: any[] = []
  let attempts: any[] = []
  let durations: Record<number, number> = {}
  try { protocol = JSON.parse(session.protocol) } catch {}
  try { attempts = withoutRedoneRounds(JSON.parse(session.attempts)) } catch {}
  try { if (session.blockDurations) durations = JSON.parse(session.blockDurations) } catch {}

  // The first thing is logged some way into the first block: when the blocks
  // add up to more than first log → last log, count back from the last one.
  const times = attempts.map((a) => a?.timestamp).filter((x) => typeof x === "number")
  const total = Object.values(durations).reduce((t, d) => t + (Number(d) || 0), 0)
  const firstTs = times.length ? Math.min(times[0], times[times.length - 1] - total * 1000) : undefined
  const startTime = firstTs
    ? formatTime(firstTs)
    : new Date(session.$createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })

  const blocks: ViewBlock[] = protocol.map((block: any, blockIndex: number) => ({
    blockIndex,
    blockName: block.blockName ?? formatBlockType(block.type ?? ""),
    blockType: block.type ?? "",
    block,
    duration: Number(durations[blockIndex] ?? 0),
  }))

  return {
    blocks,
    attempts,
    startTime,
    totalDuration: blocks.reduce((s, b) => s + b.duration, 0),
  }
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  date: string | null
  sessions: SessionRow[]
  onClose: () => void
  onDeleted: (id: string) => void
  onUpdated: (session: SessionRow) => void
  // Coach viewing an athlete: project clips open with feedback recording.
  canGiveFeedback?: boolean
  // Coach: "Open their plan" at the end of the review.
  onOpenPlan?: () => void
  // Coach: a logged S&C exercise opens its progress (exerciseProgress).
  onOpenExercise?: (name: string) => void
  // The workout's name for a session (the big name); else its main block's.
  workoutName?: (session: SessionRow) => string | null
  // Whose session it is, before the date, when nothing behind the page says
  // it (opened from a push).
  who?: string
}

// ─── Project bouldering v2 view ───────────────────────────────────────────────

// Grade / attempts / sent / fall-reason counts, then each attempt with its
// reasons and clip (docs/project-bouldering-v2.md §9). v1 project blocks
// (no pbv marker) keep the generic send/fall list.
function ProjectBlockView({ attempts, canGiveFeedback }: { attempts: any[]; canGiveFeedback?: boolean }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const [video, setVideo] = useState<VideoRow | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)

  async function openClip(id: string) {
    setLoadingId(id)
    const row = await getVideoById(id)
    setLoadingId(null)
    if (row) setVideo(row)
    else Alert.alert("Clip not available", "This clip hasn't finished uploading, or it was deleted.")
  }

  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <ProjectSummaryCard attempts={attempts} />
      <View style={styles.attemptList}>
        {attempts.map((a, i) => (
          <View key={i} style={[styles.attemptRow, i === attempts.length - 1 && { borderBottomWidth: 0 }]}>
            <View style={[styles.attemptBody, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
              <Text style={[styles.attemptLabel, { color: a.success ? C.green : C.textSecondary, minWidth: 28 }]}>#{i + 1}</Text>
              <Text style={[styles.attemptLabel, { flex: 1, color: a.success ? C.green : C.textPrimary }]} numberOfLines={2}>
                {a.success ? "Sent" : (a.fallReasons ?? []).map(fallReasonLabel).join(", ") || "Fall"}
              </Text>
              {a.reviewClip && <Text style={styles.attemptTimestamp}>review</Text>}
              {!!a.videoId && (
                <Pressable onPress={() => openClip(a.videoId)} hitSlop={8} disabled={loadingId === a.videoId}>
                  <Ionicons name={loadingId === a.videoId ? "hourglass-outline" : "play-circle"} size={22} color={C.green} />
                </Pressable>
              )}
            </View>
          </View>
        ))}
      </View>
      {video && (
        <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setVideo(null)} statusBarTranslucent>
          <VideoPlayerModal
            uri={video.url}
            title={video.projectName || "Project bouldering"}
            onClose={() => setVideo(null)}
            video={video}
            canGiveFeedback={canGiveFeedback}
          />
        </Modal>
      )}
    </View>
  )
}

// ─── Project coach view ───────────────────────────────────────────────────────

// The Project bouldering block (docs/project-guide.md): the project, what
// to start with next time and the keys, the session's moments, the clips
// (the first go, a good go at the end) and the athlete's answers.
function CoachBlockView({ attempts, canGiveFeedback }: { attempts: any[]; canGiveFeedback?: boolean }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const [video, setVideo] = useState<VideoRow | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [showLog, setShowLog] = useState(false)
  const own = attempts.filter((a) => isCoachEvent(a.pe))
  const state = replay(own.map((a) => a.pe))
  const sum = summarize(state.log)
  const notes = logNotes(state.log)
  const clips = own.filter((a) => a.videoId)
  const start = state.start

  async function openClip(id: string) {
    setLoadingId(id)
    const row = await getVideoById(id)
    setLoadingId(null)
    if (row) setVideo(row)
    else Alert.alert("Clip not available", "This clip hasn't finished uploading, or it was deleted.")
  }

  return (
    <View style={{ gap: 12, marginTop: 8 }}>
      {start && (
        <Text style={styles.attemptLabel} numberOfLines={2}>
          {`${start.name} · ${colourName(start.colour)} · ${wallName(start.wall)} · ${start.session === 1 ? "new project" : `session ${start.session}`}`}
        </Text>
      )}
      <CoachSummaryCard summary={sum} compact />
      {sum.moments.length > 0 && <MomentsRow moments={sum.moments} size={26} />}
      {clips.length > 0 && (
        <View style={styles.attemptList}>
          {clips.map((a, i) => {
            const last = !!a.pe?.e?.some((x: any) => x.k === "film" && x.last)
            return (
              <View key={a.videoId} style={[styles.attemptRow, i === clips.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={[styles.attemptBody, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
                  <Text style={[styles.attemptLabel, { flex: 1 }]}>{last ? "A good go, at the end" : "First go"}</Text>
                  <Pressable onPress={() => openClip(a.videoId)} hitSlop={8} disabled={loadingId === a.videoId} accessibilityLabel="Play the clip">
                    <Ionicons name={loadingId === a.videoId ? "hourglass-outline" : "play-circle"} size={22} color={C.green} />
                  </Pressable>
                </View>
              </View>
            )
          })}
        </View>
      )}
      {notes.length > 0 && (
        <Pressable onPress={() => setShowLog((v) => !v)} hitSlop={6} accessibilityRole="button">
          <Text style={[styles.attemptTimestamp, { color: C.textSecondary }]}>
            {showLog ? "Hide their answers" : `Their answers · ${notes.length}`}
          </Text>
        </Pressable>
      )}
      {showLog && (
        <View style={{ gap: 4 }}>
          {notes.map((n, i) => <Text key={i} style={[styles.attemptTimestamp, { color: C.textPrimary }]}>{`${i + 1}. ${n}`}</Text>)}
        </View>
      )}
      {video && (
        <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setVideo(null)} statusBarTranslucent>
          <VideoPlayerModal
            uri={video.url}
            title={video.projectName || "Project bouldering"}
            onClose={() => setVideo(null)}
            video={video}
            canGiveFeedback={canGiveFeedback}
          />
        </Modal>
      )}
    </View>
  )
}

// ─── Route exploration view ───────────────────────────────────────────────────

// Part 1: goes and sent / tried per colour, each route with its wall and go.
// Part 2: what they realised they did wrong in part 1 and what went well
// (sessions from before that question have only the first), with their notes.
function ExplorationBlockView({ attempts }: { attempts: any[] }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const sum = summarizeExploration(attempts)
  const goLabel = (r: { sent: boolean; tries: number }) => (r.sent ? (r.tries === 1 ? "Flash" : `Go ${r.tries}`) : "Not sent")
  return (
    <View style={{ gap: 6, marginTop: 8 }}>
      <Text style={styles.blockStats}>
        Part 1 · {formatPoints(sum.points)} pts · {sum.goes} goes · {sum.byColour.map((b) => `${colourLabel(b.colour)} ${b.sent}/${b.tried}`).join(" · ") || "no routes"}
      </Text>
      <View style={styles.attemptList}>
        {sum.routes.map((r, i) => (
          <View key={i} style={[styles.attemptRow, i === sum.routes.length - 1 && { borderBottomWidth: 0 }]}>
            <View style={[styles.attemptBody, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
              <Text style={[styles.attemptLabel, { flex: 1 }]}>{colourLabel(r.colour)} · {wallLabel(r.wall)}</Text>
              <Text style={[styles.attemptLabel, { color: r.sent ? C.green : C.textSecondary }]}>{goLabel(r)} · {formatPoints(routePoints(r))}</Text>
            </View>
          </View>
        ))}
      </View>
      <Text style={styles.blockStats}>
        Part 2 · did wrong: {!sum.answered ? "not answered" : sum.reasons.map(fallReasonLabel).join(", ") || "nothing picked"}
      </Text>
      {!!sum.notes && <Text style={styles.attemptLabel}>“{sum.notes}”</Text>}
      {sum.wellAsked && (
        <Text style={styles.blockStats}>
          Part 2 · went well: {sum.wentWell.map(wentWellLabel).join(", ") || "nothing picked"}
        </Text>
      )}
      {!!sum.wellNotes && <Text style={styles.attemptLabel}>“{sum.wellNotes}”</Text>}
    </View>
  )
}

// ─── Coached block view ───────────────────────────────────────────────────────

// A block the coach ran in person (docs/training-plan-implementation.md §12):
// nothing logged but Done — except sequences, where the athlete saved each
// sequence the coach set with its sends.
// Spray blocks (utils/sprayBlocks.ts) show the same list: the sequences the
// athlete added or chose, with their sends.
function CoachedBlockView({ blockType, attempts, spray }: { blockType: string; attempts: any[]; spray?: boolean }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const routes = useMemo(() => {
    const order: string[] = []
    const by = new Map<string, { tries: number; sends: number }>()
    for (const a of attempts) {
      if (!a.routeId) continue
      if (!by.has(a.routeId)) { order.push(a.routeId); by.set(a.routeId, { tries: 0, sends: 0 }) }
      const r = by.get(a.routeId)!
      r.tries++
      if (a.success) r.sends++
    }
    return order.map((id) => ({ id, ...by.get(id)! }))
  }, [attempts])
  const [info, setInfo] = useState<Record<string, { name: string; level?: number }>>({})
  useEffect(() => {
    for (const r of routes) {
      getSprayRoute(r.id)
        .then((row) => setInfo((p) => ({ ...p, [r.id]: { name: row.name, level: row.level ?? undefined } })))
        .catch(() => {})
    }
  }, [routes])

  if (spray && routes.length === 0) return <Text style={styles.blockStats}>No sequences logged</Text>
  if (!spray && (blockType !== "sequence" || routes.length === 0)) {
    return <Text style={styles.blockStats}>Run by the coach</Text>
  }
  return (
    <View style={styles.attemptList}>
      {routes.map((r, i) => (
        <View key={r.id} style={styles.coachedSeqRow}>
          <Ionicons name="footsteps" size={13} color={C.green} />
          <Text style={styles.routeName} numberOfLines={1}>
            {info[r.id]?.name ?? `Sequence ${i + 1}`}
            {info[r.id]?.level != null ? `  ·  level ${info[r.id]!.level}` : ""}
          </Text>
          <Text style={styles.coachedSeqSends}>{r.sends}/{r.tries} sent</Text>
        </View>
      ))}
    </View>
  )
}

// ─── S&C block view ───────────────────────────────────────────────────────────

// Exercises authored as loadMode "level" carry the container (what was
// actually prescribed) plus its harder-than chain. Find which prescribed
// exercise a logged round belongs to — same family-match reasoning as
// scHistory.ts's findLastScLog, just scoped to this one block's own
// exercises instead of searching session history.
function findPrescribedFor(sc: any, exercises: any[]): any | null {
  return (
    exercises.find((ex) => {
      if (ex.loadMode !== "level" || !ex.levels?.length) return false
      const candidateIds = [ex.exerciseId, ...ex.levels.map((l: any) => l.exerciseId)].filter(Boolean)
      if (candidateIds.length && sc.exerciseId) return candidateIds.includes(sc.exerciseId)
      return sc.exerciseName === ex.name
    }) ?? null
  )
}

// True when a round was logged under a level other than the prescribed
// container — i.e. the athlete actually progressed during this training,
// not just what the coach originally programmed.
function isProgression(sc: any, prescribed: any | null): boolean {
  return !!prescribed && !!sc.exerciseId && sc.exerciseId !== prescribed.exerciseId
}

function ScBlockView({ block, attempts, onOpenExercise }: { block: any; attempts: any[]; onOpenExercise?: (name: string) => void }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const exercises: any[] = block.exercises ?? []

  // Group scData entries by round number (1-indexed, as logged by StrengthConditioningBlock)
  const byRound: Record<number, any[]> = {}
  for (const a of attempts) {
    if (!a.scData) continue
    const r = a.scData.round ?? 1
    if (!byRound[r]) byRound[r] = []
    byRound[r].push(a.scData)
  }
  const loggedRounds = Object.keys(byRound).map(Number).sort((a, b) => a - b)
  const reviews: ScReviewLog[] = attempts.filter((a) => a?.scReview).map((a) => a.scReview)

  // Distinct container→level jumps logged anywhere in this block, so the
  // coach can spot "progression happened this training" without reading
  // every round — the per-round badge below covers the "on which round, to
  // what" detail.
  const progressions = new Set<string>()
  for (const roundNum of loggedRounds) {
    for (const sc of byRound[roundNum]) {
      const prescribed = findPrescribedFor(sc, exercises)
      if (isProgression(sc, prescribed)) progressions.add(`${prescribed.name} → ${sc.exerciseName}`)
    }
  }

  return (
    <View style={{ gap: 10 }}>
      {progressions.size > 0 && (
        <View style={styles.progressionBanner}>
          <Ionicons name="trending-up" size={13} color={C.green} />
          <Text style={styles.progressionBannerText}>{[...progressions].join("  ·  ")}</Text>
        </View>
      )}
      {/* Prescribed exercises */}
      {exercises.length > 0 && (
        <View style={styles.scExerciseList}>
          {exercises.map((ex, i) => (
            <View key={i} style={styles.scExerciseRow}>
              <Text style={styles.scExerciseName}>{ex.name}</Text>
              <Text style={styles.scExerciseReps}>
                {ex.type === "7/3s"
                  ? `${ex.series} series · ${ex.edge}`
                  : ex.type === "both_sides"
                  ? `${ex.reps} each side`
                  : ex.reps}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* Logged data by round */}
      {loggedRounds.length > 0 ? (
        <View style={styles.scLogSection}>
          {loggedRounds.map((roundNum) => (
            <View key={roundNum} style={styles.scRound}>
              <Text style={styles.scRoundLabel}>Round {roundNum}</Text>
              {byRound[roundNum].map((sc, i) => {
                const prescribed = findPrescribedFor(sc, exercises)
                const progressed = isProgression(sc, prescribed)
                return (
                <View key={i} style={styles.scLogRow}>
                  <View style={styles.scLogNameRow}>
                    {onOpenExercise && sc.exerciseName ? (
                      <Pressable onPress={() => onOpenExercise(sc.exerciseName)} hitSlop={4} style={styles.scLogLink}>
                        <Text style={[styles.scLogName, styles.scLogNameLink]}>{sc.exerciseName}</Text>
                        <Ionicons name="trending-up" size={12} color={C.green} />
                      </Pressable>
                    ) : (
                      <Text style={styles.scLogName}>{sc.exerciseName}</Text>
                    )}
                    {!!sc.swappedFrom && (
                      <View style={[styles.levelUpBadge, styles.swapBadge]}>
                        <Ionicons name="swap-horizontal" size={10} color={C.yellow} />
                        <Text style={[styles.levelUpBadgeText, { color: C.yellow }]}>
                          {sc.swapReason === "choice" ? "replaced" : "easier swap for"} {sc.swappedFrom.exerciseName ?? "the set exercise"}
                          {sc.swapScope === "plan" ? " · for the plan" : ""}
                        </Text>
                      </View>
                    )}
                    {progressed && !sc.swappedFrom && (
                      <View style={styles.levelUpBadge}>
                        <Ionicons name="trending-up" size={10} color={C.green} />
                        <Text style={styles.levelUpBadgeText}>from {prescribed.name}</Text>
                      </View>
                    )}
                  </View>
                  {sc.repsCompleted != null ? (
                    <View style={styles.scLogFields}>
                      <Text style={styles.scLogDetail}>{sc.repsCompleted} reps</Text>
                      {!!sc.weight && <Text style={styles.scLogDetail}>{sc.weight}{sc.weightUnit ?? "kg"}</Text>}
                      {!!sc.rpe && <Text style={styles.scLogDetail}>RPE {sc.rpe}</Text>}
                    </View>
                  ) : sc.repsLeft != null ? (
                    <View style={styles.scLogFields}>
                      <Text style={styles.scLogDetail}>
                        {"L: "}{sc.repsLeft} reps{sc.weightLeft ? ` · ${sc.weightLeft}${sc.weightUnit ?? "kg"}` : ""}{sc.rpeLeft ? ` · RPE ${sc.rpeLeft}` : ""}
                      </Text>
                      <Text style={styles.scLogDetail}>
                        {"R: "}{sc.repsRight} reps{sc.weightRight ? ` · ${sc.weightRight}${sc.weightUnit ?? "kg"}` : ""}{sc.rpeRight ? ` · RPE ${sc.rpeRight}` : ""}
                      </Text>
                    </View>
                  ) : sc.seriesDone != null ? (
                    <View style={styles.scLogFields}>
                      <Text style={styles.scLogDetail}>{sc.seriesDone} series · {sc.edge}</Text>
                      {!!sc.rpe && <Text style={styles.scLogDetail}>RPE {sc.rpe}</Text>}
                    </View>
                  ) : (
                    <Text style={styles.scLogDetail}>—</Text>
                  )}
                  {!!sc.notes && <Text style={styles.scLogNotes}>&quot;{sc.notes}&quot;</Text>}
                </View>
                )
              })}
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.blockStats}>No exercises logged</Text>
      )}

      {/* The athlete's end-of-block review (utils/scReview.ts) */}
      {reviews.length > 0 && (
        <View style={styles.scRound}>
          <Text style={styles.scRoundLabel}>Athlete review</Text>
          {reviews.map((r, i) => (
            <View key={i} style={styles.scLogRow}>
              <Text style={styles.scLogName}>{r.exerciseName}</Text>
              <Text style={styles.scLogDetail}>{reviewLogLine(r)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

// ─── Free session block view ───────────────────────────────────────────────────

// The clips filmed in the block (the coach's "Record video"), then the note.
function FreeSessionBlockView({ block, attempts, canGiveFeedback }: { block: any; attempts: any[]; canGiveFeedback?: boolean }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const [video, setVideo] = useState<VideoRow | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const clips = clipsOf(attempts)
  const notedAttempts = attempts.filter((a) => !!a.notes)

  async function openClip(id: string) {
    setLoadingId(id)
    const row = await getVideoById(id)
    setLoadingId(null)
    if (row) setVideo(row)
    else Alert.alert("Clip not available", "This clip hasn't finished uploading, or it was deleted.")
  }

  return (
    <View style={{ gap: 10 }}>
      {clips.length > 0 && (
        <View style={styles.attemptList}>
          {clips.map((a, i) => (
            <View key={a.videoId} style={[styles.attemptRow, i === clips.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={[styles.attemptBody, { flexDirection: "row", alignItems: "center", gap: 8 }]}>
                <Text style={[styles.attemptLabel, { flex: 1 }]}>{`Clip ${i + 1}`}</Text>
                {!!a.timestamp && <Text style={styles.attemptTimestamp}>{formatTime(a.timestamp)}</Text>}
                <Pressable onPress={() => openClip(a.videoId)} hitSlop={8} disabled={loadingId === a.videoId} accessibilityRole="button" accessibilityLabel={`Play clip ${i + 1}`}>
                  <Ionicons name={loadingId === a.videoId ? "hourglass-outline" : "play-circle"} size={22} color={C.green} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}
      {notedAttempts.length === 0 && <Text style={styles.blockStats}>No note added</Text>}
      {notedAttempts.map((a, i) => (
        <View key={i} style={styles.scLogRow}>
          <Text style={styles.scRoundLabel}>{block?.notePrompt || "Note"}</Text>
          <Text style={styles.attemptNotes}>{a.notes}</Text>
        </View>
      ))}
      {video && (
        <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setVideo(null)} statusBarTranslucent>
          <VideoPlayerModal
            uri={video.url}
            title={video.projectName || "Free session"}
            onClose={() => setVideo(null)}
            video={video}
            canGiveFeedback={canGiveFeedback}
          />
        </Modal>
      )}
    </View>
  )
}

// ─── Sequence block view ──────────────────────────────────────────────────────

function SequenceBlockView({ block, attempts }: { block: any; attempts: any[] }) {
  const styles = useSheet(stylesSheet)
  const [variations, setVariations] = useState<RouteVariations>(() => {
    try { return { original: JSON.parse(block.routeHolds ?? "[]") } } catch { return { original: [] } }
  })
  const [wallImageSource, setWallImageSource] = useState<any>(
    block.wallImageUri ? { uri: block.wallImageUri } : WALL_IMAGE
  )
  const [wallSize, setWallSize] = useState<{ w: number; h: number } | null>(
    block.wallWidth && block.wallHeight ? { w: block.wallWidth, h: block.wallHeight } : null
  )

  // Refresh from the live route/wall in case they were edited since this
  // session was logged — falls back to the block's own snapshot on failure.
  useEffect(() => {
    if (!block.routeId) return
    let cancelled = false
    getSprayRoute(block.routeId)
      .then(async (row) => {
        if (cancelled) return
        setVariations(parseVariations(row))
        if (row.wallId) {
          const wall = await getSprayWall(row.wallId)
          if (cancelled) return
          if (wall?.imageUri) setWallImageSource({ uri: wall.imageUri })
          if (wall?.width && wall?.height) setWallSize({ w: wall.width, h: wall.height })
        }
      })
      .catch(() => {/* keep snapshot */})
    return () => { cancelled = true }
  }, [block.routeId])

  // Show the variation the athlete actually climbed (their most recent
  // logged attempt), defaulting to the original.
  const activeVariation: VariationKey =
    ([...attempts].reverse().find((a) => a.variation)?.variation as VariationKey) ?? "original"
  const holds = variationHolds(variations, activeVariation)

  return (
    <View style={[styles.sequenceWallWrap, { aspectRatio: wallSize ? wallSize.w / wallSize.h : 4 / 3 }]}>
      <SprayWallViewer
        imageSource={wallImageSource}
        holds={holds}
        style={{ flex: 1 }}
        interactive={false}
        previewWidth={700}
        naturalSize={wallSize}
      />
    </View>
  )
}

// ─── Attempt status row ────────────────────────────────────────────────────────

function AttemptStatusRow({
  attempt,
  blockType,
  editable,
  onToggle,
}: {
  attempt: any
  blockType: string
  editable: boolean
  onToggle?: () => void
}) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const isProjectBouldering = blockType === "project_bouldering"
  const isSequence = blockType === "sequence"
  const isConstraintWarmup = blockType === "constraint_warmup"
  const isFreeSession = blockType === "free_session"
  const sent = attempt.success

  if (isConstraintWarmup) {
    return <View style={styles.attemptStatusRow} />
  }

  if (isFreeSession) {
    // A free-session note or clip isn't a send/fail attempt — just show when it was logged.
    return (
      <View style={styles.attemptStatusRow}>
        {!!attempt.videoId && <Text style={styles.attemptLabel}>Clip</Text>}
        {attempt.timestamp && <Text style={styles.attemptTimestamp}>{formatTime(attempt.timestamp)}</Text>}
      </View>
    )
  }

  if (isProjectBouldering) {
    // Keep original dot + label style
    return (
      <View style={styles.attemptStatusRow}>
        {editable ? (
          <Pressable onPress={onToggle} hitSlop={8}>
            <View style={[styles.dot, styles.dotEditable, { backgroundColor: sent ? C.green : C.red }]} />
          </Pressable>
        ) : (
          <View style={[styles.dot, { backgroundColor: sent ? C.green : C.red }]} />
        )}
        <Pressable onPress={editable ? onToggle : undefined}>
          <Text style={[styles.attemptLabel, editable && { color: sent ? C.green : C.red }]}>
            {sent ? "Send" : "Fall"}
            {attempt.timestamp ? `  ·  ${formatTime(attempt.timestamp)}` : ""}
          </Text>
        </Pressable>
      </View>
    )
  }

  // Clean horizontal badge for all other block types
  return (
    <Pressable
      style={styles.attemptStatusRow}
      onPress={editable ? onToggle : undefined}
      disabled={!editable}
    >
      <View style={[styles.statusBadge, { backgroundColor: sent ? C.green + "22" : C.red + "22" }]}>
        <Text style={[styles.statusBadgeText, { color: sent ? C.green : C.red }]}>
          {sent ? "SEND" : "FAIL"}
        </Text>
      </View>
      {attempt.timestamp && (
        <Text style={styles.attemptTimestamp}>{formatTime(attempt.timestamp)}</Text>
      )}
      {isSequence && !sent && attempt.highPoint != null && (
        <View style={styles.highPointBadge}>
          <Text style={styles.highPointText}>fell move {attempt.highPoint}</Text>
        </View>
      )}
      {isSequence && !!attempt.variation && (
        <Text style={styles.variationTag}>{attempt.variation}</Text>
      )}
    </Pressable>
  )
}

// ─── One block's full log ─────────────────────────────────────────────────────

function BlockLog({ block, attempts: blockAttempts, canGiveFeedback, onOpenExercise }: {
  block: ViewBlock
  attempts: any[]
  canGiveFeedback?: boolean
  onOpenExercise?: (name: string) => void
}) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const sends = blockAttempts.filter((a) => a.success).length
  const total = blockAttempts.length
  // Density test / Boulder Logger: colours, walls and each boulder.
  const boulders = block.blockType === DENSITY_BLOCK_TYPE ? densityClimbs(blockAttempts) : []
  const spray = isSprayBlock(block.block)
  const coached = !!block.block?.coached && !spray
  return (
    <View style={{ gap: 8 }}>
      {!coached && !spray && block.blockType === "sequence" && !!block.block?.routeName && (
        <View style={styles.routeRow}>
          <Ionicons name="footsteps" size={13} color={C.green} />
          <Text style={styles.routeName} numberOfLines={1}>{block.block.routeName}</Text>
        </View>
      )}
      {!coached && !spray && block.blockType === "sequence" && (
        <SequenceBlockView block={block.block} attempts={blockAttempts} />
      )}
      {coached || spray ? (
        <CoachedBlockView blockType={block.blockType} attempts={blockAttempts} spray={spray} />
      ) : block.blockType === "strength_conditioning" ? (
        <ScBlockView block={block.block} attempts={blockAttempts} onOpenExercise={onOpenExercise} />
      ) : block.blockType === "free_session" ? (
        <FreeSessionBlockView block={block.block} attempts={blockAttempts} canGiveFeedback={canGiveFeedback} />
      ) : block.blockType === "route_exploration" ? (
        <ExplorationBlockView attempts={blockAttempts} />
      ) : boulders.length > 0 ? (
        <DensityBreakdown climbs={boulders} />
      ) : block.blockType === "project_bouldering" && blockAttempts.some((a) => isCoachEvent(a.pe)) ? (
        <CoachBlockView attempts={blockAttempts} canGiveFeedback={canGiveFeedback} />
      ) : block.blockType === "project_bouldering" && blockAttempts.some((a) => a.pbv === PROJECT_V2) ? (
        <ProjectBlockView attempts={blockAttempts} canGiveFeedback={canGiveFeedback} />
      ) : block.blockType !== "constraint_warmup" && (
        <>
          <Text style={styles.blockStats}>
            {total === 0
              ? "No attempts logged"
              : `${sends} send${sends !== 1 ? "s" : ""}  /  ${total} attempt${total !== 1 ? "s" : ""}`}
          </Text>
          {blockAttempts.length > 0 && (
            <View style={styles.attemptList}>
              {blockAttempts.map((attempt, aidx) => (
                <View
                  key={aidx}
                  style={[styles.attemptRow, aidx === blockAttempts.length - 1 && { borderBottomWidth: 0 }]}
                >
                  <View style={styles.attemptBody}>
                    <AttemptStatusRow
                      attempt={attempt}
                      blockType={block.blockType}
                      editable={false}
                    />
                    {attempt.notes ? <Text style={styles.attemptNotes}>{attempt.notes}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  )
}

// ─── Component ────────────────────────────────────────────────────────────────

// A day's sessions over the screen they were opened from.
export function SessionDetailModal(props: Props) {
  return (
    <Modal
      visible={props.date !== null}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={props.onClose}
    >
      {/* React Native Modal renders outside the app's SafeAreaProvider, so
          re-establish one here or insets read as zero and the header slides
          under the iOS status bar / notch. */}
      <SafeAreaProvider>
        <SessionDetail {...props} />
      </SafeAreaProvider>
    </Modal>
  )
}

// The page itself: in the modal above, or as its own screen (workout-review).
export function SessionDetail({ date, sessions, onClose, onDeleted, onUpdated, canGiveFeedback, onOpenExercise, onOpenPlan, workoutName, who }: Props) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const [editingId, setEditingId]                   = useState<string | null>(null)
  const [editedBlocks, setEditedBlocks]             = useState<EditableBlock[]>([])
  const [attemptsByKey, setAttemptsByKey]           = useState<Record<string, any[]>>({})
  const [durationsByKey, setDurationsByKey]         = useState<Record<string, string>>({}) // minutes as string
  const [saving, setSaving]                         = useState(false)
  const [deleting, setDeleting]                     = useState<string | null>(null)

  const daySessions = date ? sessions.filter((s) => sessionDateKey(s) === date) : []

  // ── Edit lifecycle ──────────────────────────────────────────────────────────

  function startEditing(session: SessionRow) {
    const { blocks, attempts } = parseSession(session)

    const eb: EditableBlock[] = blocks.map((b) => ({
      key: String(b.blockIndex),
      block: b.block,
      blockName: b.blockName,
      blockType: b.blockType,
      duration: b.duration,
    }))

    const byKey: Record<string, any[]> = {}
    const durByKey: Record<string, string> = {}
    for (const b of eb) {
      byKey[b.key] = []
      // store as whole minutes string for editing
      durByKey[b.key] = b.duration > 0 ? String(Math.round(b.duration / 60)) : ""
    }
    for (const a of attempts) {
      const k = String(a.blockIndex)
      if (byKey[k]) byKey[k] = [...byKey[k], { ...a }]
    }

    setEditedBlocks(eb)
    setAttemptsByKey(byKey)
    setDurationsByKey(durByKey)
    setEditingId(session.$id)
  }

  function cancelEditing() {
    setEditingId(null)
    setEditedBlocks([])
    setAttemptsByKey({})
    setDurationsByKey({})
  }

  async function saveEdits(session: SessionRow) {
    setSaving(true)
    try {
      const protocol = editedBlocks.map((eb) => eb.block)
      const attempts: any[] = []
      const blockDurationsOut: Record<number, number> = {}

      editedBlocks.forEach((eb, newIdx) => {
        for (const a of attemptsByKey[eb.key] ?? []) {
          attempts.push({ ...a, blockIndex: newIdx })
        }
        const mins = parseFloat(durationsByKey[eb.key] ?? "")
        if (!isNaN(mins) && mins > 0) {
          blockDurationsOut[newIdx] = Math.round(mins * 60)
        }
      })

      const updated = await updateSession(session.$id, {
        protocol: JSON.stringify(protocol),
        attempts: JSON.stringify(attempts),
        blockDurations: JSON.stringify(blockDurationsOut),
      })
      onUpdated(updated)
      setEditingId(null)
      setEditedBlocks([])
      setAttemptsByKey({})
      setDurationsByKey({})
    } finally {
      setSaving(false)
    }
  }

  // ── Block mutations ─────────────────────────────────────────────────────────

  function moveBlock(idx: number, dir: -1 | 1) {
    const next = idx + dir
    if (next < 0 || next >= editedBlocks.length) return
    setEditedBlocks((prev) => {
      const arr = [...prev]
      ;[arr[idx], arr[next]] = [arr[next], arr[idx]]
      return arr
    })
  }

  function deleteBlock(key: string) {
    Alert.alert(
      "Delete block",
      "This will also remove all attempts logged for this block.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            setEditedBlocks((prev) => prev.filter((b) => b.key !== key))
            setAttemptsByKey((prev) => { const n = { ...prev }; delete n[key]; return n })
            setDurationsByKey((prev) => { const n = { ...prev }; delete n[key]; return n })
          },
        },
      ]
    )
  }

  // ── Attempt mutations ───────────────────────────────────────────────────────

  function toggleSuccess(blockKey: string, aidx: number) {
    setAttemptsByKey((prev) => ({
      ...prev,
      [blockKey]: prev[blockKey].map((a, i) =>
        i === aidx ? { ...a, success: !a.success } : a
      ),
    }))
  }

  function updateNotes(blockKey: string, aidx: number, notes: string) {
    setAttemptsByKey((prev) => ({
      ...prev,
      [blockKey]: prev[blockKey].map((a, i) =>
        i === aidx ? { ...a, notes } : a
      ),
    }))
  }

  function deleteAttempt(blockKey: string, aidx: number) {
    setAttemptsByKey((prev) => ({
      ...prev,
      [blockKey]: prev[blockKey].filter((_, i) => i !== aidx),
    }))
  }

  function addAttempt(eb: EditableBlock) {
    setAttemptsByKey((prev) => ({
      ...prev,
      [eb.key]: [
        ...(prev[eb.key] ?? []),
        {
          blockIndex: 0,
          type: eb.blockType,
          success: false,
          timestamp: Date.now(),
          notes: "",
        },
      ],
    }))
  }

  // ── Session delete ──────────────────────────────────────────────────────────

  function handleDelete(session: SessionRow) {
    Alert.alert("Delete session", "Remove this session permanently?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setDeleting(session.$id)
          try {
            await deleteSession(session.$id)
            onDeleted(session.$id)
            if (daySessions.length === 1) onClose()
          } finally {
            setDeleting(null)
          }
        },
      },
    ])
  }

  function sessionMenu(session: SessionRow) {
    Alert.alert("This session", undefined, [
      { text: "Edit", onPress: () => startEditing(session) },
      { text: "Delete", style: "destructive", onPress: () => handleDelete(session) },
      { text: "Cancel", style: "cancel" },
    ])
  }

  // The coach reads a finished workout as a review, not as its full log.
  function reviewOf(session: SessionRow, fill?: boolean) {
    const { blocks, attempts } = parseSession(session)
    return (
      <SessionReview
        key={session.$id}
        session={session}
        fill={fill}
        onOpenExercise={onOpenExercise}
        onOpenPlan={onOpenPlan}
        renderLog={(i) => blocks[i] && <BlockLog block={blocks[i]} attempts={attempts.filter((a) => a.blockIndex === i)} canGiveFeedback={canGiveFeedback} onOpenExercise={onOpenExercise} />}
      />
    )
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* The paper top (board "A past session"): Back, the date in mono,
          the workout as the big name, when and how long under it, ⋯ to
          edit or delete. A day with more sessions counts them instead. */}
      {(() => {
        const single = daySessions.length === 1 ? daySessions[0] : null
        const parsed = single ? parseSession(single) : null
        const hero = single && parsed
          ? workoutName?.(single) || fallbackName(parsed.blocks)
          : daySessions.length > 1 ? `${daySessions.length} sessions` : "No session"
        const l2 = parsed
          ? [parsed.startTime, parsed.totalDuration > 0 ? formatDuration(parsed.totalDuration) : null].filter(Boolean).join(" · ")
          : ""
        return (
          <ScreenTop
            name={[who, date ? shortDate(date) : null].filter(Boolean).join(" · ")}
            hero={hero}
            l2={l2}
            onBack={onClose}
            action={single && editingId !== single.$id ? { icon: "ellipsis-horizontal", label: "Edit or delete", onPress: () => sessionMenu(single) } : undefined}
          />
        )
      })()}

      {daySessions.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>No sessions recorded this day.</Text>
        </View>
      ) : canGiveFeedback && daySessions.length === 1 && !editingId ? reviewOf(daySessions[0], true) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {daySessions.map((session, si) => {
            const { blocks: viewBlocks, attempts: rawAttempts, startTime, totalDuration } = parseSession(session)
            const isEditing = editingId === session.$id

            return (
              <View key={session.$id} style={styles.sessionCard}>
                {/* Session header: a day with more sessions names each one;
                    editing shows Cancel / Save. */}
                {(daySessions.length > 1 || isEditing) && (
                  <View style={styles.sessionTopRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      {daySessions.length > 1 && (
                        <Text style={styles.sessionName} numberOfLines={1}>
                          {workoutName?.(session) || fallbackName(viewBlocks)}
                        </Text>
                      )}
                      <Text style={styles.sessionTime}>
                        {[startTime, totalDuration > 0 ? formatDuration(totalDuration) : null].filter(Boolean).join(" · ")}
                      </Text>
                    </View>
                    <View style={styles.actionRow}>
                      {isEditing ? (
                        <>
                          <Pressable onPress={cancelEditing} hitSlop={8}>
                            <Text style={styles.cancelText}>Cancel</Text>
                          </Pressable>
                          <Pressable
                            style={styles.saveBtn}
                            onPress={() => saveEdits(session)}
                            disabled={saving}
                          >
                            <Text style={styles.saveBtnText}>{saving ? "…" : "Save"}</Text>
                          </Pressable>
                        </>
                      ) : (
                        <RoundButton
                          icon="ellipsis-horizontal"
                          label="Edit or delete"
                          onPress={() => sessionMenu(session)}
                          style={{ opacity: deleting === session.$id ? 0.4 : 1 }}
                        />
                      )}
                    </View>
                  </View>
                )}

                {/* The session's parts, all done — view mode only */}
                {!isEditing && !canGiveFeedback && viewBlocks.length > 0 && (
                  <View style={styles.columnWrap}>
                    <TimeColumn
                      parts={sessionParts(viewBlocks)}
                      height={Math.min(240, Math.max(120, viewBlocks.length * 64))}
                      detailWidth={130}
                    />
                  </View>
                )}

                {/* ── VIEW MODE blocks ── */}
                {!isEditing && !canGiveFeedback && viewBlocks.map((block) => {
                  const coached = !!block.block?.coached && !isSprayBlock(block.block)
                  return (
                    <View key={block.blockIndex} style={styles.blockCard}>
                      <SectionLabel right={coached ? <Text style={styles.coachedText}>Coached</Text> : undefined}>
                        {[block.blockName, block.duration > 0 ? formatDuration(block.duration) : null].filter(Boolean).join(" · ")}
                      </SectionLabel>
                      <BlockLog block={block} attempts={rawAttempts.filter((a) => a.blockIndex === block.blockIndex)} canGiveFeedback={canGiveFeedback} onOpenExercise={onOpenExercise} />
                    </View>
                  )
                })}

                {/* ── The coach's review, a day with more sessions ── */}
                {!isEditing && canGiveFeedback && reviewOf(session)}

                {/* ── EDIT MODE blocks ── */}
                {isEditing && editedBlocks.map((eb, ebIdx) => {
                  const blockAttempts = attemptsByKey[eb.key] ?? []
                  const sends = blockAttempts.filter((a) => a.success).length
                  const total = blockAttempts.length
                  const isFirst = ebIdx === 0
                  const isLast  = ebIdx === editedBlocks.length - 1

                  return (
                    <View key={eb.key} style={styles.blockCard}>
                      {/* Block header with reorder + delete controls */}
                      <View style={styles.blockEditHeader}>
                        <View style={styles.reorderBtns}>
                          <Pressable
                            onPress={() => moveBlock(ebIdx, -1)}
                            disabled={isFirst}
                            hitSlop={6}
                            style={[styles.arrowBtn, isFirst && styles.arrowBtnDisabled]}
                          >
                            <Ionicons name="chevron-up" size={16} color={isFirst ? C.textMuted : C.textSecondary} />
                          </Pressable>
                          <Pressable
                            onPress={() => moveBlock(ebIdx, 1)}
                            disabled={isLast}
                            hitSlop={6}
                            style={[styles.arrowBtn, isLast && styles.arrowBtnDisabled]}
                          >
                            <Ionicons name="chevron-down" size={16} color={isLast ? C.textMuted : C.textSecondary} />
                          </Pressable>
                        </View>

                        <View style={styles.blockLabelWrap}>
                          <View style={styles.typePill}>
                            <Text style={styles.typePillText}>{formatBlockType(eb.blockType)}</Text>
                          </View>
                          <Text style={styles.blockName} numberOfLines={1}>{eb.blockName}</Text>
                        </View>

                        <Pressable
                          onPress={() => deleteBlock(eb.key)}
                          hitSlop={8}
                          style={styles.deleteBlockBtn}
                        >
                          <Ionicons name="trash-outline" size={16} color={C.red} />
                        </Pressable>
                      </View>

                      {/* Duration editor */}
                      <View style={styles.durationRow}>
                        <Ionicons name="time-outline" size={14} color={C.textMuted} />
                        <TextInput
                          style={styles.durationInput}
                          value={durationsByKey[eb.key] ?? ""}
                          onChangeText={(t) =>
                            setDurationsByKey((prev) => ({ ...prev, [eb.key]: t }))
                          }
                          placeholder="—"
                          placeholderTextColor={C.textMuted}
                          keyboardType="decimal-pad"
                          selectTextOnFocus
                        />
                        <Text style={styles.durationUnit}>min</Text>
                      </View>

                      {eb.blockType !== "constraint_warmup" && (
                        <>
                          {eb.blockType !== "free_session" && (
                            <Text style={styles.blockStats}>
                              {total === 0
                                ? "No attempts logged"
                                : `${sends} send${sends !== 1 ? "s" : ""}  /  ${total} attempt${total !== 1 ? "s" : ""}`}
                            </Text>
                          )}

                          {blockAttempts.length > 0 && (
                            <View style={styles.attemptList}>
                              {blockAttempts.map((attempt, aidx) => (
                                <View
                                  key={aidx}
                                  style={[styles.attemptRow, aidx === blockAttempts.length - 1 && { borderBottomWidth: 0 }]}
                                >
                                  <View style={styles.attemptBody}>
                                    <AttemptStatusRow
                                      attempt={attempt}
                                      blockType={eb.blockType}
                                      editable
                                      onToggle={() => toggleSuccess(eb.key, aidx)}
                                    />
                                    <TextInput
                                      style={styles.notesInput}
                                      value={attempt.notes ?? ""}
                                      onChangeText={(t) => updateNotes(eb.key, aidx, t)}
                                      placeholder={eb.blockType === "free_session" ? (eb.block?.notePrompt || "Add a note…") : "Add a note…"}
                                      placeholderTextColor={C.textMuted}
                                      multiline
                                    />
                                  </View>
                                  <Pressable onPress={() => deleteAttempt(eb.key, aidx)} hitSlop={8} style={styles.deleteAttemptBtn}>
                                    <Ionicons name="trash-outline" size={15} color={C.textMuted} />
                                  </Pressable>
                                </View>
                              ))}
                            </View>
                          )}

                          <Pressable style={styles.addAttemptBtn} onPress={() => addAttempt(eb)}>
                            <Ionicons name="add" size={15} color={C.green} />
                            <Text style={styles.addAttemptText}>{eb.blockType === "free_session" ? "Add note" : "Add attempt"}</Text>
                          </Pressable>
                        </>
                      )}
                    </View>
                  )
                })}
              </View>
            )
          })}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const stylesSheet = paperSheet((C, PT) => StyleSheet.create({
  coachedText: { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: C.textPrimary },
  coachedSeqRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  coachedSeqSends: { marginLeft: "auto", fontSize: 13, fontWeight: "800", color: C.green },
  safe: { flex: 1, backgroundColor: C.bg },

  empty: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyText: { fontFamily: font.body, fontSize: 15, color: C.textMuted },

  scroll: { paddingHorizontal: 24, paddingTop: 28, gap: 44 },

  // ── A session: straight on the paper (no card) ──
  sessionCard: { gap: 0 },
  columnWrap: { marginBottom: 4 },
  sessionTopRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 20 },
  sessionName: { fontFamily: font.bold, fontSize: 21, lineHeight: 26, color: C.textPrimary },
  sessionTime: { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: C.textMuted, marginTop: 2 },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  cancelText: { fontFamily: font.bodyBold, fontSize: 15, color: C.textPrimary },
  saveBtn: { backgroundColor: C.textPrimary, borderRadius: 17, height: 34, paddingHorizontal: 16, justifyContent: "center" },
  saveBtnText: { fontFamily: font.bold, fontSize: 14, color: PT ? onInk(PT) : C.bg },

  // ── Block card ──
  blockCard: { marginTop: 40, gap: 8 },

  blockEditHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  reorderBtns: { flexDirection: "column", gap: 2 },
  arrowBtn: { padding: 2 },
  arrowBtnDisabled: { opacity: 0.3 },
  blockLabelWrap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  deleteBlockBtn: { padding: 4 },

  // Duration editor
  durationRow: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingVertical: 4,
  },
  durationInput: {
    fontSize: 14, color: C.textPrimary,
    backgroundColor: C.bg, borderRadius: 8,
    borderWidth: 1, borderColor: C.border,
    paddingHorizontal: 10, paddingVertical: 4,
    minWidth: 56, textAlign: "center",
  },
  durationUnit: { fontSize: 13, color: C.textMuted },

  typePill: { backgroundColor: C.border, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  typePillText: { fontSize: 11, fontWeight: "600", color: C.textSecondary },
  blockName: { fontSize: 14, fontWeight: "700", color: C.textPrimary, flex: 1 },
  blockStats: { fontSize: 12, color: C.textSecondary },

  // ── Attempt list ──
  attemptList: { marginTop: 4, borderTopWidth: 1, borderTopColor: C.border },
  attemptRow: {
    flexDirection: "row", alignItems: "flex-start",
    paddingVertical: 10, gap: 10,
    borderBottomWidth: 1, borderBottomColor: C.border,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  dotEditable: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  attemptBody: { flex: 1, gap: 4 },
  attemptLabel: { fontSize: 13, fontWeight: "500", color: C.textPrimary },
  attemptNotes: { fontSize: 12, color: C.textSecondary, lineHeight: 18 },
  notesInput: {
    fontSize: 13, color: C.textPrimary,
    backgroundColor: C.bg, borderRadius: 8,
    borderWidth: 1, borderColor: C.border,
    padding: 8, minHeight: 36,
  },
  deleteAttemptBtn: { padding: 4, alignSelf: "center" },

  // ── Attempt status row ──
  attemptStatusRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusBadge: {
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.5 },
  attemptTimestamp: { fontSize: 12, color: C.textMuted },
  highPointBadge: {
    backgroundColor: C.surfaceHigh,
    paddingHorizontal: 7, paddingVertical: 2,
    borderRadius: 6,
  },
  highPointText: { fontSize: 11, color: C.textSecondary, fontWeight: "600" },

  routeRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  routeName: { fontSize: 13, fontWeight: "600", color: C.green, flex: 1 },
  sequenceWallWrap: {
    width: "100%", marginTop: 8, borderRadius: 10, overflow: "hidden",
    backgroundColor: C.surfaceHigh,
  },
  variationTag: {
    fontSize: 10, fontWeight: "700", color: C.textSecondary,
    textTransform: "uppercase", letterSpacing: 0.5,
    backgroundColor: C.surfaceHigh, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5,
  },

  // ── S&C view ──
  progressionBanner: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: C.green + "1a", borderRadius: 10,
    paddingHorizontal: 10, paddingVertical: 7,
  },
  progressionBannerText: { fontSize: 12, fontWeight: "700", color: C.green, flex: 1 },
  scExerciseList: { gap: 4, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: C.border },
  scExerciseRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 3 },
  scExerciseName: { fontSize: 13, fontWeight: "600", color: C.textPrimary, flex: 1, marginRight: 8 },
  scExerciseReps: { fontSize: 13, color: C.textSecondary, fontWeight: "500" },
  scLogSection: { gap: 10 },
  scRound: { gap: 4 },
  scRoundLabel: { fontSize: 11, fontWeight: "700", color: C.textMuted, textTransform: "uppercase" as const, letterSpacing: 0.5 },
  scLogRow: { gap: 2, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: C.border },
  scLogNameRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  scLogName: { fontSize: 13, fontWeight: "600", color: C.textPrimary },
  scLogLink: { flexDirection: "row", alignItems: "center", gap: 4 },
  scLogNameLink: { color: C.green, textDecorationLine: "underline" },
  swapBadge: { backgroundColor: C.yellow + "22" },
  levelUpBadge: {
    flexDirection: "row", alignItems: "center", gap: 3,
    backgroundColor: C.green + "22", borderRadius: 6,
    paddingHorizontal: 6, paddingVertical: 2,
  },
  levelUpBadgeText: { fontSize: 10, fontWeight: "700", color: C.green },
  scLogFields: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  scLogDetail: { fontSize: 12, color: C.textSecondary },
  scLogNotes: { fontSize: 12, color: C.textMuted, fontStyle: "italic" as const },

  // ── Add attempt ──
  addAttemptBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingVertical: 8, paddingHorizontal: 4,
    borderTopWidth: 1, borderTopColor: C.border,
  },
  addAttemptText: { fontSize: 13, fontWeight: "600", color: C.green },
}))
