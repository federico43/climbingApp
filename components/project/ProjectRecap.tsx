import { Body, Card, Melt, Mono, PosterHeadline, posterSize, StartBar, usePaper } from "@/components/paper"
import { FeedbackViewer } from "@/components/FeedbackViewer"
import { VideoPlayerModal } from "@/components/VideoPlayerModal"
import { MovesStrip } from "@/components/project/MovesStrip"
import { LinkText } from "@/components/project/GuideParts"
import { getFeedbackForVideo, getVideoById, type VideoFeedbackRow, type VideoRow } from "@/services/videoStorage"
import { font } from "@/theme/paper/tokens"
import { goalText, moveWords, projectTitle, recapLines, todaysGoal, type ParkedProject } from "@/utils/projectGuide"
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useState } from "react"
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"

// The project block's first screen when there's a project (canvas P1,
// Federico 2026-12-07): "last session this and this happened, here's the
// clip and your coach's feedback, today's success is to get what was left".

const shortDay = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })

interface ClipInfo { move: number; video: VideoRow | null; feedback: VideoFeedbackRow | null }

// The last session's clips (at most 2), and the coach's feedback on each:
// a few small reads when the block opens.
function useClips(clips: { move: number; videoId: string }[]): { items: ClipInfo[]; loading: boolean } {
  const [items, setItems] = useState<ClipInfo[]>([])
  const [loading, setLoading] = useState(clips.length > 0)
  const ids = clips.slice(0, 2).map((c) => `${c.move}:${c.videoId}`).join(",")
  useEffect(() => {
    let alive = true
    const list = ids ? ids.split(",").map((s) => ({ move: Number(s.split(":")[0]), videoId: s.split(":")[1] })) : []
    if (!list.length) { setLoading(false); return }
    Promise.all(list.map(async (c) => {
      const video = await getVideoById(c.videoId).catch(() => null)
      const feedback = video ? (await getFeedbackForVideo(c.videoId).catch(() => []))[0] ?? null : null
      return { move: c.move, video, feedback }
    })).then((r) => { if (alive) { setItems(r); setLoading(false) } })
    return () => { alive = false }
  }, [ids])
  return { items, loading }
}

export function ProjectRecap({ project, onContinue, onNew, onBack }: {
  project: ParkedProject
  onContinue: () => void
  onNew: () => void
  onBack?: () => void
}) {
  const t = usePaper()
  const { width } = useWindowDimensions()
  const last = project.last
  const title = projectTitle(project.project)
  const goal = todaysGoal(project)
  const { items, loading } = useClips(last?.clips ?? [])
  const [watch, setWatch] = useState<{ video: VideoRow; feedback: VideoFeedbackRow | null } | null>(null)
  const sent = !!last?.sent
  const size = Math.min(76, posterSize(title, 76, width))

  return (
    <View style={{ flex: 1 }}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
        <Melt top={90} height={420} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 }} showsVerticalScrollIndicator={false}>
        {onBack && <LinkText label="Back" icon="chevron-back" onPress={onBack} />}
        <Mono>Project bouldering · your project</Mono>
        <PosterHeadline size={size}>{title}</PosterHeadline>

        {last ? (
          <Card style={{ gap: 10 }}>
            <Mono>Last time · {shortDay(last.at)}</Mono>
            <MovesStrip moves={last.moves} sent={sent} />
            {recapLines(last).map((l, i) => <Body key={i} muted size={14.5}>{l}</Body>)}
            {loading && <ActivityIndicator color={t.mintDeep} style={{ alignSelf: "flex-start" }} />}
            {items.map((c) => c.video && (
              <View key={c.move} style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: t.hairline }}>
                {c.feedback && (
                  <PlayRow
                    label={`Your coach's feedback on ${moveWords(c.move)}`}
                    meta={clock(c.feedback.bubbleDurationMs)}
                    onPress={() => setWatch({ video: c.video!, feedback: c.feedback })}
                  />
                )}
                <PlayRow label={`Your clip of ${moveWords(c.move)}`} onPress={() => setWatch({ video: c.video!, feedback: null })} muted={!!c.feedback} />
              </View>
            ))}
            {!loading && (last.clips.length > 0) && items.every((c) => !c.feedback) && (
              <Body muted size={13.5}>No feedback from your coach yet.</Body>
            )}
          </Card>
        ) : (
          <Card><Body muted size={14.5}>You set this project up but haven&apos;t climbed it in a session yet.</Body></Card>
        )}

        {!!(last?.remember || last?.lesson) && (
          <Card style={{ gap: 6 }}>
            {!!last?.remember && (
              <>
                <Mono>You wrote</Mono>
                <Body weight={800} size={15.5}>“{last.remember}”</Body>
              </>
            )}
            {!!last?.lesson && (
              <>
                <Mono style={{ marginTop: last.remember ? 6 : 0 }}>Your lesson</Mono>
                <Body weight={800} size={15.5}>“{last.lesson}”</Body>
              </>
            )}
          </Card>
        )}

        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10, paddingHorizontal: 4, flexWrap: "wrap" }}>
          <Mono>Today&apos;s success</Mono>
          <Text style={{ fontFamily: font.title, fontSize: 24, color: t.ink, textTransform: "uppercase" }}>{goalText(goal, project.project.moves)}</Text>
        </View>
      </ScrollView>

      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 8, alignItems: "center" }}>
        {sent ? (
          <>
            <StartBar label="New project" sub="You sent this one" icon="add" onPress={onNew} />
            <LinkText label="Keep working on it" onPress={onContinue} />
          </>
        ) : (
          <>
            <StartBar label="Continue project" sub="Next · go from the start" onPress={onContinue} />
            <LinkText label="New project" onPress={onNew} />
          </>
        )}
      </View>

      {watch && (
        <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setWatch(null)} statusBarTranslucent>
          {watch.feedback ? (
            <FeedbackViewer feedback={watch.feedback} video={watch.video} title={title} onClose={() => setWatch(null)} />
          ) : (
            <VideoPlayerModal uri={watch.video.url} title={title} video={watch.video} onClose={() => setWatch(null)} />
          )}
        </Modal>
      )}
    </View>
  )
}

function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

function PlayRow({ label, meta, onPress, muted }: { label: string; meta?: string; onPress: () => void; muted?: boolean }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: muted ? "transparent" : t.iconCircle, borderWidth: muted ? 1.5 : 0, borderColor: t.ghostBorder, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="play" size={18} color={muted ? t.ink : t.mint} />
        </View>
        <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 15, color: t.ink }}>{label}</Text>
        {!!meta && <Mono color={t.ink}>{meta}</Mono>}
      </View>
    </Pressable>
  )
}
