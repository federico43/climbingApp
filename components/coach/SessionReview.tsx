import { MonoLink, MonoText, OutlineButton } from "@/components/home/day/parts"
import { usePaper } from "@/components/paper"
import { StartBar } from "@/components/paper/Buttons"
import { HoldDot, PaperRow, SectionRule } from "@/components/paper/PaperRows"
import { MomentSquare } from "@/components/project/CoachSummaryView"
import { TaskSheet } from "@/components/SessionTasks"
import { VideoPlayerModal } from "@/components/VideoPlayerModal"
import { AthleteTasksScope, useSessionTasks } from "@/contexts/SessionTasksContext"
import { getSessionsByUserId, getUsers, type AppUser, type SessionRow } from "@/services/BoulderGraphService"
import { knownClipThumb, loadClipThumb } from "@/services/clipThumbs"
import { getFeedbackForAthlete, getVideoById, getVideosByUserId, type VideoRow } from "@/services/videoStorage"
import { font } from "@/theme/paper/tokens"
import { BoulderLevelOptions, colourLabel } from "@/utils/boulderColours"
import { buildSessionReview, gradesText, hasUnlinkedWarmups, linkWarmupClips, sessionsBefore, type ReviewBlock, type ReviewChip, type ReviewClip, type ReviewSet } from "@/utils/sessionReview"
import { canAdd, MAX_TASKS } from "@/utils/sessionTasks"
import { barTone } from "@/utils/timeColumn"
import { Ionicons } from "@expo/vector-icons"
import { Image } from "expo-image"
import React, { useEffect, useMemo, useRef, useState } from "react"
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// The coach's review of one finished workout (canvas "Coach workout review",
// Federico 2026-12-25, https://claude.ai/artifact/VtrXQvN3C5BcaTSPNyQfor):
// what needs a look, the clips, what the athlete wrote, each block against
// the last time (closed until tapped), then what's next. What it says comes
// from utils/sessionReview.ts; the page around it (name, Edit, Delete) is
// SessionDetail's. The athlete's own view of a past session is unchanged.

interface Props {
  session: SessionRow
  // Fills the page: its own scroll, with Give feedback fixed at the bottom.
  // Off when a day has more than one session (they share one scroll).
  fill?: boolean
  onOpenExercise?: (name: string) => void
  onOpenPlan?: () => void
  // The full log of a block with no summary of its own.
  renderLog: (blockIndex: number) => React.ReactNode
}

// undefined = still looking, null = not there (uploading, or deleted).
type Clips = Record<string, VideoRow | null | undefined>

export function SessionReview({ session: saved, fill, onOpenExercise, onOpenPlan, renderLog }: Props) {
  const t = usePaper()
  const athleteId = saved.userId
  const [athlete, setAthlete] = useState<AppUser | null>(null)
  const [history, setHistory] = useState<SessionRow[] | null>(null)
  const [historyFailed, setHistoryFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const [clips, setClips] = useState<Clips>({})
  const [answered, setAnswered] = useState<Set<string>>(() => new Set())
  const [viewing, setViewing] = useState<{ video: VideoRow; title: string; feedback: boolean } | null>(null)
  const [open, setOpen] = useState<Set<number>>(() => projectBlocks(saved))
  const scroll = useRef<ScrollView>(null)
  const blocksY = useRef(0)
  const blockY = useRef<Record<number, number>>({})

  // Their earlier sessions (the same cached read as their page) and their
  // flash colour. The page shows before these arrive.
  useEffect(() => {
    let cancelled = false
    Promise.all([getSessionsByUserId(athleteId), getUsers(athleteId)])
      .then(([rows, user]) => {
        if (cancelled) return
        setAthlete((user as unknown as AppUser) ?? null)
        setHistory(rows)
      })
      .catch((e) => {
        console.error("Session review: history", e)
        if (!cancelled) setHistoryFailed(true)
      })
    return () => { cancelled = true }
  }, [athleteId, tries])

  // Warm-up clips from before they were linked to their boulder.
  const [videos, setVideos] = useState<VideoRow[]>([])
  const unlinked = useMemo(() => hasUnlinkedWarmups(saved), [saved])
  useEffect(() => {
    if (!unlinked) return
    let cancelled = false
    getVideosByUserId(athleteId)
      .then((rows) => { if (!cancelled) setVideos(rows) })
      .catch((e) => console.warn("Session review: warm-up clips", e?.message ?? e))
    return () => { cancelled = true }
  }, [unlinked, athleteId])
  const session = useMemo(() => linkWarmupClips(saved, videos), [saved, videos])

  const before = useMemo(() => (history ? sessionsBefore(session, history) : null), [history, session])
  const flashLevel = athlete?.flashLevel
  const review = useMemo(() => buildSessionReview({ session, before, flashLevel }), [session, before, flashLevel])

  const clipIds = review.clips.map((c) => c.videoId).join(",")
  useEffect(() => {
    if (!clipIds) return
    let cancelled = false
    for (const id of clipIds.split(",")) {
      getVideoById(id).then((row) => { if (!cancelled) setClips((p) => ({ ...p, [id]: row })) })
    }
    getFeedbackForAthlete(athleteId)
      .then((rows) => { if (!cancelled) setAnswered(new Set(rows.map((r) => r.videoId))) })
      .catch((e) => console.warn("Session review: feedback", e?.message ?? e))
    return () => { cancelled = true }
  }, [clipIds, athleteId])

  const waiting = review.clips.filter((c) => clips[c.videoId] && !answered.has(c.videoId))
  const nextClip = waiting[0]

  function toggle(index: number) {
    setOpen((prev) => {
      const next = new Set(prev)
      if (!next.delete(index)) next.add(index)
      return next
    })
  }
  // A line in Worth a look: its block, open.
  function show(index: number) {
    setOpen((prev) => new Set(prev).add(index))
    scroll.current?.scrollTo({ y: Math.max(0, blocksY.current + (blockY.current[index] ?? 0) - 12), animated: true })
  }

  const tile = (c: ReviewClip) => (
    <ClipTile
      key={c.videoId}
      clip={c}
      row={clips[c.videoId]}
      answered={answered.has(c.videoId)}
      onPlay={(video) => setViewing({ video, title: c.label, feedback: false })}
    />
  )
  const comparing = !history && !historyFailed
  const body = (
    <>
      <View>
        <SectionRule right={comparing || historyFailed ? undefined : <MonoText size={10.5} color={t.ink}>{String(review.looks.length)}</MonoText>}>Worth a look</SectionRule>
        {comparing ? <ActivityIndicator color={t.ink} style={{ marginVertical: 20 }} />
          : historyFailed ? (
            <View style={{ paddingTop: 14, gap: 12, alignItems: "flex-start" }}>
              <Small>Couldn’t load their earlier workouts to compare.</Small>
              <OutlineButton compact label="Try again" onPress={() => { setHistoryFailed(false); setTries((n) => n + 1) }} />
            </View>
          )
            : review.looks.length === 0 ? (
              <PaperRow first name="Nothing to flag" line="Nothing below last time, no missed flash routes, no stuck project." left={<MintCircle icon="checkmark" />} />
            )
              : review.looks.map((l, i) => (
                <PaperRow key={`${l.block}-${i}`} first={i === 0} name={l.title} nameLines={2} line={l.line} lineLines={4} onPress={() => show(l.block)} />
              ))}
      </View>

      {review.clips.length > 0 && (
        <View>
          <SectionRule right={<MonoText size={10.5}>{`${review.clips.filter((c) => answered.has(c.videoId)).length} of ${review.clips.length} answered`}</MonoText>}>Clips</SectionRule>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingTop: 14 }}>
            {review.clips.map(tile)}
          </View>
        </View>
      )}

      {review.words.length > 0 && (
        <View>
          <SectionRule>In their words</SectionRule>
          {review.words.map((w, i) => (
            <View key={i} style={{ paddingVertical: 13, gap: 4, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.hairline }}>
              <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 23, color: t.ink }}>{`“${w.text}”`}</Text>
              <MonoText>{w.from}</MonoText>
            </View>
          ))}
        </View>
      )}

      <View onLayout={(e) => { blocksY.current = e.nativeEvent.layout.y }}>
        <SectionRule right={history ? <MonoText size={10.5}>vs last time</MonoText> : undefined}>The session</SectionRule>
        {review.blocks.map((b, i) => (
          <View
            key={b.index}
            onLayout={(e) => { blockY.current[b.index] = e.nativeEvent.layout.y }}
            style={{ borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.hairline }}
          >
            <BlockHead block={b} open={open.has(b.index)} onPress={b.body.kind === "none" ? undefined : () => toggle(b.index)} />
            {open.has(b.index) && b.body.kind !== "none" && (
              <View style={{ paddingTop: 4, paddingBottom: 22, paddingLeft: 28, gap: 16 }}>
                {b.body.kind === "clips"
                  ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{review.clips.filter((c) => c.block === b.index).map(tile)}</View>
                  : <BlockBody block={b} onOpenExercise={onOpenExercise} renderLog={renderLog} />}
              </View>
            )}
          </View>
        ))}
      </View>

      <View>
        <SectionRule>Next</SectionRule>
        {athlete && (
          <AthleteTasksScope athleteId={athleteId} raw={(athlete as any).nextTasks}>
            <AddTask name={athlete.username || "them"} />
          </AthleteTasksScope>
        )}
        {onOpenPlan && <PaperRow first={!athlete} name="Open their plan" line="Create their next workout" onPress={onOpenPlan} />}
      </View>
    </>
  )

  const player = viewing && (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setViewing(null)} statusBarTranslucent>
      <VideoPlayerModal
        uri={viewing.video.url}
        title={viewing.title}
        onClose={() => setViewing(null)}
        video={viewing.video}
        canGiveFeedback
        startInFeedbackMode={viewing.feedback}
        onFeedbackSent={() => {
          const id = viewing.video.$id
          setAnswered((prev) => new Set(prev).add(id))
        }}
      />
    </Modal>
  )

  if (!fill) return <View style={{ gap: 34 }}>{body}{player}</View>
  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 28, paddingBottom: 40, gap: 34 }} showsVerticalScrollIndicator={false}>
        {body}
      </ScrollView>
      {nextClip && (
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, borderTopWidth: 1, borderTopColor: t.hairline }}>
          <StartBar
            label="Give feedback"
            sub={`${waiting.length} ${waiting.length === 1 ? "clip" : "clips"} waiting · ${nextClip.label}`}
            icon="videocam"
            onPress={() => setViewing({ video: clips[nextClip.videoId]!, title: nextClip.label, feedback: true })}
          />
        </View>
      )}
      {player}
    </View>
  )
}

// Project bouldering starts open: what they did in it is what he reads
// (Federico 2026-12-29: "I want an expanded version").
function projectBlocks(session: SessionRow): Set<number> {
  try {
    const blocks: any[] = JSON.parse(session.protocol || "[]")
    return new Set(blocks.flatMap((b, i) => (b?.type === "project_bouldering" ? [i] : [])))
  } catch { return new Set() }
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function Small({ children, color }: { children: string; color?: string }) {
  const t = usePaper()
  return <Text style={{ fontFamily: font.body, fontSize: 14, lineHeight: 20, color: color ?? t.muted }}>{children}</Text>
}

function Strong({ children, size = 15 }: { children: string; size?: number }) {
  const t = usePaper()
  return <Text style={{ flexShrink: 1, fontFamily: font.bold, fontSize: size, lineHeight: Math.round(size * 1.3), color: t.ink }}>{children}</Text>
}

function MintCircle({ icon }: { icon: keyof typeof Ionicons.glyphMap }) {
  const t = usePaper()
  return (
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.mint, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name={icon} size={20} color={t.onMint} />
    </View>
  )
}

// Better = mint, lower = an ink outline, the same = a quiet one.
function Chip({ chip }: { chip: ReviewChip }) {
  const t = usePaper()
  const up = chip.tone === "up"
  return (
    <View style={{ borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: up ? t.mint : "transparent", borderColor: up ? t.mint : chip.tone === "down" ? t.ink : t.outline }}>
      <MonoText color={up ? t.onMint : t.ink}>{chip.text}</MonoText>
    </View>
  )
}

function Tag({ children }: { children: string }) {
  const t = usePaper()
  return (
    <View style={{ borderRadius: 16, borderWidth: 1.5, borderColor: t.outline, paddingHorizontal: 11, paddingVertical: 5 }}>
      <Text style={{ fontFamily: font.body, fontSize: 13, color: t.ink }}>{children}</Text>
    </View>
  )
}

const swatch = (colour: string, fallback: string) => BoulderLevelOptions.find((o) => o.value === colour)?.color ?? fallback

// One dot per boulder, in its colour.
function Dots({ grades, size = 14 }: { grades: string[]; size?: number }) {
  const t = usePaper()
  if (grades.length === 0) return null
  return (
    <View accessible accessibilityLabel={gradesText(grades)} style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {grades.map((g, i) => <HoldDot key={i} color={swatch(g, t.muted)} size={size} />)}
    </View>
  )
}

function ClipTile({ clip, row, answered, onPlay }: { clip: ReviewClip; row: VideoRow | null | undefined; answered: boolean; onPlay: (row: VideoRow) => void }) {
  const t = usePaper()
  const [made, setMade] = useState<string | null>(null)
  useEffect(() => {
    if (!row || knownClipThumb(row)) return
    let cancelled = false
    loadClipThumb(row).then((uri) => { if (!cancelled) setMade(uri) })
    return () => { cancelled = true }
  }, [row])
  const thumb = row ? knownClipThumb(row) ?? made : null
  const status = row === undefined ? "Loading" : row === null ? "Not uploaded yet, or deleted" : answered ? "Answered" : "No feedback yet"
  return (
    <Pressable
      disabled={!row}
      onPress={() => row && onPlay(row)}
      accessibilityRole="button"
      accessibilityLabel={`${clip.label}. ${status}`}
      style={({ pressed }) => ({ width: "48%", maxWidth: 260, opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ height: 176, borderRadius: 18, overflow: "hidden", backgroundColor: "#14111A", alignItems: "center", justifyContent: "center" }}>
        {thumb && <Image source={{ uri: thumb }} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" cachePolicy="memory-disk" />}
        {row === undefined ? <ActivityIndicator color="#F2F1F0" />
          : <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: t.mint, alignItems: "center", justifyContent: "center", opacity: row ? 1 : 0.4 }}>
            <Ionicons name={row ? "play" : "cloud-offline-outline"} size={20} color={t.onMint} />
          </View>}
      </View>
      <View style={{ paddingTop: 9, gap: 3 }}>
        <Strong>{clip.label}</Strong>
        <MonoText lines={2}>{status}</MonoText>
      </View>
    </Pressable>
  )
}

const minutes = (seconds: number) => (seconds < 60 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`)

function BlockHead({ block, open, onPress }: { block: ReviewBlock; open: boolean; onPress?: () => void }) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityState={onPress ? { expanded: open } : undefined}
      accessibilityLabel={[block.name, block.line, block.chip?.text].filter(Boolean).join(", ")}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ width: 14, alignSelf: "stretch", minHeight: Math.min(72, Math.max(28, block.seconds / 60)), borderRadius: 7, backgroundColor: barTone(block.color, true, t.mode === "dark") }} />
      <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Strong size={17}>{block.name}</Strong>
          {block.chip && <Chip chip={block.chip} />}
        </View>
        <Small>{block.line}</Small>
        <Dots grades={block.grades} />
        {block.seconds > 0 && <MonoText>{minutes(block.seconds)}</MonoText>}
      </View>
      {onPress ? <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={t.muted} /> : <View style={{ width: 18 }} />}
    </Pressable>
  )
}

function Answers({ label, picked }: { label: string; picked: string[] }) {
  return (
    <View style={{ gap: 8 }}>
      <MonoText>{label}</MonoText>
      {picked.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{picked.map((p) => <Tag key={p}>{p}</Tag>)}</View> : <Small>Nothing picked</Small>}
    </View>
  )
}

function SetRow({ set, quiet }: { set: ReviewSet; quiet?: boolean }) {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
      <MonoText style={{ width: 76 }} color={quiet ? t.muted : t.ink}>{set.label}</MonoText>
      <View style={{ flex: 1 }}><Dots grades={set.grades} size={18} /></View>
      <Small color={quiet ? t.muted : t.ink}>{set.tops}</Small>
    </View>
  )
}

const momentsText = (steps: { choices: unknown[] }[]) => {
  const n = steps.reduce((sum, s) => sum + s.choices.length, 0)
  return `${n} ${n === 1 ? "moment" : "moments"}`
}

function BlockBody({ block, onOpenExercise, renderLog }: { block: ReviewBlock; onOpenExercise?: (name: string) => void; renderLog: (i: number) => React.ReactNode }) {
  const t = usePaper()
  const b = block.body
  switch (b.kind) {
    case "exploration":
      return (
        <>
          {b.colours.map((c) => (
            <View key={c.colour} style={{ flexDirection: "row", gap: 10 }}>
              <HoldDot color={swatch(c.colour, t.muted)} size={12} style={{ marginTop: 4 }} />
              <View style={{ flex: 1 }}>
                <Strong>{c.title}</Strong>
                {c.lines.map((l) => <Small key={l}>{l}</Small>)}
              </View>
            </View>
          ))}
          {b.wrong && <Answers label="Went wrong" picked={b.wrong} />}
          {b.well && <Answers label="Went well" picked={b.well} />}
        </>
      )
    case "project":
      return (
        <>
          <View style={{ gap: 6 }}>
            <MonoText>{b.about}</MonoText>
            <Text style={{ fontFamily: font.bold, fontSize: 21, lineHeight: 28, color: t.ink }}>
              {b.next.pre}<Text style={{ backgroundColor: t.mint, color: t.onMint }}>{b.next.hi}</Text>{b.next.post}
            </Text>
            {!!b.keys && <Small>{`Keep in mind ${b.keys}.`}</Small>}
          </View>
          {b.steps.length > 0 && (
            <View style={{ gap: 20 }}>
              <SectionRule right={<MonoText size={10.5}>{momentsText(b.steps)}</MonoText>}>Their session</SectionRule>
              {b.steps.map((s, i) => (
                <View key={i} style={{ gap: 12 }}>
                  <MonoText color={t.ink}>{s.title}</MonoText>
                  {s.choices.map((c, j) => (
                    <View key={j} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <MomentSquare icon={c.icon} tone={c.tone} size={36} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.muted }}>{c.ask}</Text>
                        <Text style={{ fontFamily: font.bold, fontSize: 15, lineHeight: 20, color: t.ink }}>{c.answer}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          )}
        </>
      )
    case "fourByFour":
      return (
        <>
          <View style={{ gap: 12 }}>
            {b.sets.map((s, i) => <SetRow key={i} set={s} />)}
          </View>
          {b.last && <View style={{ borderTopWidth: 1, borderTopColor: t.hairline, paddingTop: 14 }}><SetRow set={b.last} quiet /></View>}
          <Small>{`${[...new Set([...b.sets, ...(b.last ? [b.last] : [])].flatMap((s) => s.grades))].map(colourLabel).join(", ")}. One dot per boulder; tops are counted per set.`}</Small>
        </>
      )
    case "strength":
      return (
        <>
          {b.exercises.map((x, i) => (
            <View key={`${x.name}-${i}`} style={{ gap: 3, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.hairline, paddingTop: i === 0 ? 0 : 14 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Strong>{x.name}</Strong>
                {x.chip && <Chip chip={x.chip} />}
              </View>
              <Small color={t.ink}>{x.today}</Small>
              {!!x.last && <Small>{x.last}</Small>}
              {!!x.answers && <Small color={t.ink}>{x.answers}</Small>}
              {onOpenExercise && <MonoLink label="Progress" onPress={() => onOpenExercise(x.name)} style={{ marginTop: 6 }} />}
            </View>
          ))}
        </>
      )
    case "log": return <>{renderLog(block.index)}</>
    default: return null
  }
}

// A task for their next workouts (docs/session-tasks.md), without leaving
// the review.
function AddTask({ name }: { name: string }) {
  const insets = useSafeAreaInsets()
  const { list } = useSessionTasks()
  const [open, setOpen] = useState(false)
  const room = canAdd(list)
  return (
    <>
      <PaperRow
        first
        name="Add a task"
        line={room ? `For their next session · ${list.tasks.length} of ${MAX_TASKS} set` : `They already have ${MAX_TASKS}. Remove one on their page first.`}
        onPress={room ? () => setOpen(true) : undefined}
      />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        {open && <TaskSheet task={null} onClose={() => setOpen(false)} insets={insets} forName={name} />}
      </Modal>
    </>
  )
}
