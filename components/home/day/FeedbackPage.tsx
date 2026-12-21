import { FeedbackViewer } from "@/components/FeedbackViewer"
import { usePaper } from "@/components/paper"
import { BLOCK_LABELS, type BlockType } from "@/components/workoutBlocks"
import { knownClipThumb, loadClipThumb } from "@/services/clipThumbs"
import { getFeedbackForAthlete, getVideosByUserId, type VideoFeedbackRow, type VideoRow } from "@/services/videoStorage"
import { font } from "@/theme/paper/tokens"
import { feedbackForHome, feedbackLine, type FeedbackHomeItem } from "@/utils/feedbackHome"
import { fitHero } from "@/utils/heroFit"
import { sideMelt } from "@/utils/meltShape"
import { clipClock, dayMonth } from "@/utils/videoScreen"
import { Ionicons } from "@expo/vector-icons"
import { Image } from "expo-image"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Modal, Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { bandFor, sideMeltBox } from "./ComingUpPage"
import type { DayPage } from "./DayPager"
import { HeroMelt } from "./HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "./HeroName"
import { usePageSize } from "./pageSize"
import { Level2, MonoText } from "./parts"

// Coach feedback, the Home's third page (Federico 2026-12-21: "when the coach
// leaves feedback, a third Home page shows the videos, to watch them"). It is
// there while there is feedback not watched yet, or from the last 14 days
// (utils/feedbackHome.ts); otherwise Home keeps its two pages. Same look as
// Upcoming workouts: the page's name as level 1 with the side melt, a line
// under it, then the clips. The newest unwatched one leads, big; the rest are
// rows. Tapping one plays the coach's narrated replay (FeedbackViewer, full
// screen, safe-area aware), which marks it watched. The "Coach feedback" push
// opens this page (components/FeedbackNotificationRouter.tsx).

const SIDE = 24
const CARD_SIDE = 16
const TITLE_TOP = 58
const TITLE = "Coach feedback"

type Item = FeedbackHomeItem<VideoFeedbackRow, VideoRow>

function clipName(v: VideoRow): string {
  const route = v.projectName?.trim()
  const what = [route, v.grade?.trim()].filter(Boolean).join(" · ")
  if (what) return what
  return BLOCK_LABELS[v.blockType as BlockType] ?? "Your video"
}

// The feedback for the athlete's clips, read on every Home load (through the
// read cache, so it costs 1–2 reads when nothing changed).
export function useCoachFeedback(userId: string | null) {
  const [feedback, setFeedback] = useState<VideoFeedbackRow[]>([])
  const [videos, setVideos] = useState<VideoRow[]>([])

  const load = useCallback(async () => {
    if (!userId) return
    const rows = await getFeedbackForAthlete(userId).catch(() => null)
    if (!rows) return
    setFeedback(rows)
    // The clips are only needed when there is feedback.
    if (rows.length === 0) return setVideos([])
    const clips = await getVideosByUserId(userId).catch(() => null)
    if (clips) setVideos(clips)
  }, [userId])

  const items = useMemo(() => feedbackForHome(feedback, videos, new Date()), [feedback, videos])
  const markViewed = useCallback((id: string) => {
    setFeedback((list) => list.map((f) => (f.$id === id ? { ...f, viewed: true } : f)))
  }, [])
  return { items, load, markViewed }
}

export function useFeedbackPage({ items, onWatched, title = TITLE, always = false }: {
  items: Item[]
  onWatched: (id: string) => void
  // The coach's preview of an "Online focused" Home draws its Videos page with
  // this look: title "Videos", there even with no feedback.
  title?: string
  always?: boolean
}): {
  page: DayPage | null
  overlay: React.ReactNode
} {
  const t = usePaper()
  const { width } = usePageSize()
  const insets = useSafeAreaInsets()
  const [open, setOpen] = useState<Item | null>(null)

  const fit = fitHero(title, { maxWidth: Math.min(345, width - SIDE * 2), max: 66 })
  const heroTop = TITLE_TOP - HERO_PAD
  const capTop = insets.top + heroTop + heroCapOffset(fit)
  const { box, touch } = sideMeltBox(fit, SIDE, capTop)

  const overlay = open ? (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={() => setOpen(null)}>
      <FeedbackViewer
        feedback={open.feedback}
        video={open.video}
        title={clipName(open.video)}
        onClose={() => {
          onWatched(open.feedback.$id)
          setOpen(null)
        }}
      />
    </Modal>
  ) : null

  if (items.length === 0 && !always) return { page: null, overlay }

  const [lead, ...rest] = items
  const melt = (
    <HeroMelt paths={sideMelt({ ...box, width }, bandFor(insets.top), touch)} width={width} height={Math.round(box.top + 60)} />
  )
  const content = (
    <View>
      <HeroName fit={fit} style={{ marginTop: heroTop, marginLeft: SIDE - HERO_PAD, marginRight: SIDE - HERO_PAD }} />
      <Level2 style={{ marginTop: 7 - HERO_PAD, marginLeft: SIDE, marginRight: CARD_SIDE }}>{lead ? feedbackLine(items) : "No feedback yet"}</Level2>
      <View style={{ marginTop: 25, paddingHorizontal: CARD_SIDE, gap: 10 }}>
        {lead && <LeadCard item={lead} width={width - CARD_SIDE * 2} onOpen={() => setOpen(lead)} />}
        {rest.length > 0 && <MonoText style={{ marginLeft: SIDE - CARD_SIDE, marginTop: 12 }}>Earlier</MonoText>}
        {rest.map((it) => <Row key={it.feedback.$id} item={it} onOpen={() => setOpen(it)} />)}
      </View>
      <Text style={{ fontFamily: font.body, fontSize: 14, lineHeight: 20, color: t.muted, marginTop: 18, marginHorizontal: SIDE }}>
        All your clips and feedback stay in Settings › Videos.
      </Text>
    </View>
  )
  return { page: { key: "feedback", name: title, melt, content }, overlay }
}

function useThumb(video: VideoRow): string | null {
  const [thumb, setThumb] = useState<string | null>(() => knownClipThumb(video))
  useEffect(() => {
    let alive = true
    if (!thumb) loadClipThumb(video).then((uri) => { if (alive && uri) setThumb(uri) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the clip
  }, [video.$id])
  return thumb
}

function metaLine({ feedback }: Item): string {
  const clock = clipClock(feedback.bubbleDurationMs / 1000)
  return [dayMonth(feedback.$createdAt), clock ? `${clock} from your coach` : null].filter(Boolean).join(" · ")
}

function NewChip() {
  const t = usePaper()
  return (
    <View style={{ height: 22, borderRadius: 11, backgroundColor: t.mint, paddingHorizontal: 8, justifyContent: "center" }}>
      <MonoText size={9.5} color="#1D1430" lines={1}>New</MonoText>
    </View>
  )
}

// The newest (unwatched first): the clip big, a mint play circle on it.
function LeadCard({ item, width, onOpen }: { item: Item; width: number; onOpen: () => void }) {
  const t = usePaper()
  const thumb = useThumb(item.video)
  const fresh = !item.feedback.viewed
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`Watch coach feedback on ${clipName(item.video)}${fresh ? ", new" : ""}`}
      style={({ pressed }) => ({ borderRadius: 20, borderWidth: 2, borderColor: t.ink, overflow: "hidden", opacity: pressed ? 0.8 : 1 })}
    >
      <View style={{ width: width - 4, height: Math.round((width - 4) * 0.62), backgroundColor: "#1D1430", alignItems: "center", justifyContent: "center" }}>
        {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.mint, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="play" size={28} color="#1D1430" style={{ marginLeft: 4 }} />
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 21, lineHeight: 24, color: t.ink }}>{clipName(item.video)}</Text>
          <MonoText lines={1} style={{ marginTop: 3 }}>{metaLine(item)}</MonoText>
        </View>
        {fresh && <NewChip />}
      </View>
    </Pressable>
  )
}

function Row({ item, onOpen }: { item: Item; onOpen: () => void }) {
  const t = usePaper()
  const thumb = useThumb(item.video)
  const fresh = !item.feedback.viewed
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`Watch coach feedback on ${clipName(item.video)}${fresh ? ", new" : ""}`}
      style={({ pressed }) => ({
        minHeight: 64, borderRadius: 20, borderWidth: 1.5, borderColor: t.outline,
        flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 8, paddingRight: 16, paddingVertical: 8,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 64, height: 48, borderRadius: 12, overflow: "hidden", backgroundColor: "#1D1430", alignItems: "center", justifyContent: "center" }}>
        {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        <Ionicons name="play" size={16} color={t.mint} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: t.ink }}>{clipName(item.video)}</Text>
        <MonoText lines={1} style={{ marginTop: 3 }}>{metaLine(item)}</MonoText>
      </View>
      {fresh ? <NewChip /> : <Ionicons name="chevron-forward" size={18} color={t.muted} />}
    </Pressable>
  )
}
