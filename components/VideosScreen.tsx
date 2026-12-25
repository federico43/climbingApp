import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { ScreenEntry } from "@/components/ScreenEntry"
import { ScreenGradient } from "@/components/ScreenGradient"
import { VideoPlayerModal } from "@/components/VideoPlayerModal"
import { FeedbackViewer } from "@/components/FeedbackViewer"
import { ImportVideoModal } from "@/components/ImportVideoModal"
import { BLOCK_LABELS, BlockType } from "@/components/workoutBlocks"
import { ConsumeAuth } from "@/components/auth-context"
import { knownClipThumb, loadClipThumb } from "@/services/clipThumbs"
import { getFeedbackForAthlete, getMyVideos, VideoFeedbackRow, VideoRow } from "@/services/videoStorage"
import { QueuedUpload, retryUpload, useUploadQueue } from "@/services/videoUploadQueue"
import { visibleToAthlete } from "@/utils/coachClips"
import { groupByDate } from "@/utils/dateGroups"
import { deleteVideoFile, listSavedVideos, saveVideoLocally } from "@/utils/saveVideo"
import { useFocusEffect } from "@react-navigation/native"
import { Ionicons } from "@expo/vector-icons"
import { Image as CachedImage } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import * as VideoThumbnails from "expo-video-thumbnails"
import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"
import { MonoLink, OutlineButton } from "@/components/home/day/parts"
import { usePaper } from "@/components/paper"
import { RichLine, SectionLabel } from "@/components/paper/PaperRows"
import { font } from "@/theme/paper/tokens"
import { clipClock, dayMonth, leadFeedback } from "@/utils/videoScreen"
import { ClipTile } from "@/components/paper/ClipTile"

import { usePullRefresh } from "@/components/PullRefresh"
// ─── Types ────────────────────────────────────────────────────────────────────

interface VideoItem {
  id: string
  uri: string
  filename: string
  thumbnail: string | null
  blockType: string | null
  // Pulled in from the camera roll rather than recorded live — see the
  // `_imported` filename tag in saveVideo.tsx.
  imported: boolean
  // ISO timestamp derived from the filename so `groupByDate` works.
  $createdAt: string
}

// ─── Module-level caches ──────────────────────────────────────────────────────

const thumbnailCache = new Map<string, string>()
let videoListCache: VideoItem[] = []

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Three clips a row on the paper (board "Videos").
const SIDE = 24
const TILE_GAP = 9

// Every type a clip's filename might carry — recorded blocks and imported
// clips both draw from this one taxonomy (see BLOCK_LABELS), so any of them
// is recognized here instead of just the handful this used to hardcode.
const KNOWN_BLOCK_TYPES = Object.keys(BLOCK_LABELS)

function extractBlockType(filename: string): string | null {
  for (const type of KNOWN_BLOCK_TYPES) {
    if (filename.includes(type)) return type
  }
  return null
}

// File pattern is `boulderapp_<type>_<timestamp>.mov`
function extractTimestamp(filename: string): number {
  const m = filename.match(/_(\d{10,})\.(mov|mp4|m4v)$/)
  return m ? Number(m[1]) : 0
}

function formatBlockType(type: string | null): string {
  if (!type) return "Climb"
  return type.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")
}

async function getThumbnail(filename: string, uri: string): Promise<string | null> {
  if (thumbnailCache.has(filename)) return thumbnailCache.get(filename)!
  try {
    const result = await Promise.race([
      VideoThumbnails.getThumbnailAsync(uri, { time: 1000, quality: 0.5 }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ])
    const thumbUri = (result as any)?.uri ?? null
    if (thumbUri) thumbnailCache.set(filename, thumbUri)
    return thumbUri
  } catch {
    return null
  }
}

// A submitted clip's name: its project, else its block type.
function clipName(v: VideoRow): string {
  return v.projectName || formatBlockType(v.blockType ?? null)
}

// ─── Screen ───────────────────────────────────────────────────────────────────

// The Videos screen (route app/(tabs)/(buttonTabs)/library.tsx). `embedded`: the third page of an "Online focused" athlete's
// Home (components/home/day/DayHome.tsx, Federico 2026-12-21): no Back, the
// Home's paper behind it, Add a video under the title (the athlete's initial
// sits top right), and room at the bottom for the page dots.
export function VideosScreen({ embedded = false, bottomPad = 0 }: { embedded?: boolean; bottomPad?: number }) {
  const t = usePaper()
  const styles = useSheet(stylesSheet)
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const tileW = Math.floor((Math.min(width, 640) - SIDE * 2 - TILE_GAP * 2) / 3)
  const { User } = ConsumeAuth()
  const [videos, setVideos] = useState<VideoItem[]>(videoListCache)
  const [loading, setLoading] = useState(videoListCache.length === 0)
  const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null)

  // Clips submitted to the coach, and any feedback left on them.
  const [allSubmitted, setSubmitted] = useState<VideoRow[]>([])
  const [submittedThumbs, setSubmittedThumbs] = useState<Record<string, string>>({})
  const [feedbackByVideoId, setFeedbackByVideoId] = useState<Record<string, VideoFeedbackRow>>({})
  // A video the coach added shows only once its feedback is there.
  const submitted = useMemo(
    () => visibleToAthlete(allSubmitted, new Set(Object.keys(feedbackByVideoId))),
    [allSubmitted, feedbackByVideoId],
  )
  const [playRemote, setPlayRemote] = useState<VideoRow | null>(null)
  const [viewerTarget, setViewerTarget] = useState<{ video: VideoRow; feedback: VideoFeedbackRow } | null>(null)

  // Importing a video from the device's camera roll — picked first, then
  // tagged with a type in ImportVideoModal before it's copied into the library.
  const [pickedVideoUri, setPickedVideoUri] = useState<string | null>(null)
  // The picked clip is being converted to 720p (iPhone, see pickVideo).
  const [preparingImport, setPreparingImport] = useState(false)

  useFocusEffect(
    useCallback(() => { loadVideos() }, [])
  )

  const uploadQueue = useUploadQueue()
  const uploadByFilename = useMemo(() => {
    const map: Record<string, QueuedUpload> = {}
    for (const e of uploadQueue) map[e.filename] = e
    return map
  }, [uploadQueue])
  const unsent = uploadQueue.filter((e) => e.status !== "uploaded")
  const failed = unsent.filter((e) => e.status === "failed")
  const uploadedCount = uploadQueue.length - unsent.length

  const loadSubmitted = useCallback(() => {
    if (!User) return
    getMyVideos()
      .then((rows) => {
        setSubmitted(rows)
        // Clips saved with a picture show it at once; older ones get a frame
        // read from the clip in the background (services/clipThumbs.ts, two
        // at a time, kept on the phone).
        const toMake: typeof rows = []
        const seeded: Record<string, string> = {}
        for (const row of rows) {
          const known = knownClipThumb(row)
          if (known) seeded[row.$id] = known
          else toMake.push(row)
        }
        setSubmittedThumbs((prev) => ({ ...prev, ...seeded }))
        for (const row of toMake) {
          loadClipThumb(row).then((thumb) => {
            if (thumb) setSubmittedThumbs((prev) => ({ ...prev, [row.$id]: thumb }))
          })
        }
      })
      .catch((e: any) => { console.warn("[feedback] getMyVideos failed:", e?.message ?? e); setSubmitted([]) })
    getFeedbackForAthlete(User.$id)
      .then((rows) => {
        const byVideo: Record<string, VideoFeedbackRow> = {}
        for (const row of rows) if (!byVideo[row.videoId]) byVideo[row.videoId] = row
        setFeedbackByVideoId(byVideo)
      })
      .catch((e: any) => console.warn("[feedback] getFeedbackForAthlete failed:", e?.message ?? e))
  }, [User])

  useFocusEffect(loadSubmitted)
  const pull = usePullRefresh(() => { loadSubmitted(); return loadVideos() })

  // A queued clip just reached the coach — show it under "Submitted clips".
  useEffect(() => {
    if (uploadedCount > 0) loadSubmitted()
  }, [uploadedCount, loadSubmitted])

  async function loadVideos() {
    if (videoListCache.length === 0) setLoading(true)

    const files = await listSavedVideos()
    const initial: VideoItem[] = files.map(({ filename, uri }) => {
      const ts = extractTimestamp(filename)
      return {
        id: filename,
        uri,
        filename,
        thumbnail: thumbnailCache.get(filename) ?? null,
        blockType: extractBlockType(filename),
        imported: filename.includes("_imported_"),
        $createdAt: (ts ? new Date(ts) : new Date()).toISOString(),
      }
    })

    videoListCache = initial
    setVideos(initial)
    setLoading(false)

    for (const item of initial) {
      if (thumbnailCache.has(item.filename)) continue
      const thumb = await getThumbnail(item.filename, item.uri)
      if (thumb) {
        setVideos((prev) =>
          prev.map((v) => (v.id === item.id ? { ...v, thumbnail: thumb } : v))
        )
      }
    }
  }

  async function handleDeleteVideo(item: VideoItem) {
    Alert.alert("Delete video", "Remove this video permanently?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await deleteVideoFile(item.filename)
          thumbnailCache.delete(item.filename)
          videoListCache = videoListCache.filter((v) => v.id !== item.id)
          setVideos((prev) => prev.filter((v) => v.id !== item.id))
        },
      },
    ])
  }

  // On iPhone a picked clip is converted to 720p H.264 first: a 1080p or 4K
  // camera-roll clip is otherwise 100+ MB to send and for the coach to open.
  // That takes a few seconds after picking (the spinner below). Android has
  // no such option, so its imports stay as they are. `fullSize` skips the
  // conversion, for a clip iOS can't convert.
  async function pickVideo(fullSize: boolean) {
    setPreparingImport(true)
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "videos",
        quality: 1,
        videoExportPreset: fullSize
          ? ImagePicker.VideoExportPreset.Passthrough
          : ImagePicker.VideoExportPreset.H264_1280x720,
      })
      if (result.canceled || !result.assets[0]) return
      setPickedVideoUri(result.assets[0].uri)
    } catch (e: any) {
      console.warn("[import] could not prepare the picked video:", e?.message ?? e)
      if (fullSize) {
        Alert.alert("Import failed", "Could not add this video. Please try again.")
        return
      }
      Alert.alert("Couldn't shrink this video", "Pick it again to add it at full size. It will take longer to reach your coach.", [
        { text: "Cancel", style: "cancel" },
        { text: "Pick again", onPress: () => { pickVideo(true) } },
      ])
    } finally {
      setPreparingImport(false)
    }
  }

  async function handlePickVideo() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo library access to add a video.")
      return
    }
    await pickVideo(false)
  }

  async function handleImportVideo(blockType: BlockType, notifyCoach: boolean) {
    if (!pickedVideoUri) return
    const saved = await saveVideoLocally(pickedVideoUri, blockType, {}, { notifyCoach, imported: true })
    if (!saved) {
      Alert.alert("Import failed", "Could not add this video. Please try again.")
      return
    }
    setPickedVideoUri(null)
    await loadVideos()
  }

  const groups = useMemo(() => groupByDate(videos), [videos])

  // The clip with the coach's newest feedback leads (the one not watched yet first).
  const lead = useMemo(() => {
    const feedback = leadFeedback(feedbackByVideoId, new Set(submitted.map((v) => v.$id)))
    const video = feedback ? submitted.find((v) => v.$id === feedback.videoId) : null
    return feedback && video ? { feedback, video } : null
  }, [feedbackByVideoId, submitted])

  const localTile = (item: VideoItem) => {
    const upload = uploadByFilename[item.filename]
    return (
      <ClipTile
        key={item.id}
        width={tileW}
        thumb={item.thumbnail}
        label={formatBlockType(item.blockType)}
        imported={item.imported}
        badge={upload && upload.status !== "uploaded" ? { kind: "upload", status: upload.status } : null}
        onBadge={upload?.status === "failed" ? () => retryUpload(item.filename) : undefined}
        onPress={() => setSelectedVideo(item)}
        onLongPress={() => handleDeleteVideo(item)}
      />
    )
  }

  const empty = videos.length === 0 && submitted.length === 0

  const Background = embedded ? React.Fragment : ScreenGradient
  return (
    <Background>
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenEntry>
      <SubScreenHeader
        title="Videos"
        name={embedded ? undefined : "Videos"}
        back={embedded ? "none" : undefined}
        hero={lead ? clipName(lead.video) : "Videos"}
        l2={lead ? `Coach feedback · ${dayMonth(lead.feedback.$createdAt)}` : embedded ? "Your clips and your coach's feedback" : "Saved attempt videos"}
        action={embedded ? undefined : { icon: "add", label: "Add a video", onPress: handlePickVideo }}
      />
      {embedded && !empty && !loading && (
        <OutlineButton label="Add a video" icon="add" compact onPress={handlePickVideo} style={{ alignSelf: "flex-start", marginLeft: SIDE, marginBottom: 16 }} />
      )}

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={t.ink} />
      ) : empty ? (
        <View style={styles.empty}>
          <RichLine text="Record your attempts during training. *They'll appear here.*" size={18} />
          <OutlineButton label="Add a video" icon="add" onPress={handlePickVideo} style={{ alignSelf: "flex-start", marginTop: 20 }} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 + bottomPad }]}
          showsVerticalScrollIndicator={false}
          refreshControl={pull}
        >
          {lead && (
            <Pressable
              onPress={() => setViewerTarget({ video: lead.video, feedback: lead.feedback })}
              accessibilityRole="button"
              accessibilityLabel={`Watch your coach's feedback on ${clipName(lead.video)}`}
              style={({ pressed }) => [styles.big, { transform: [{ scale: pressed ? 0.99 : 1 }] }]}
            >
              {submittedThumbs[lead.video.$id] ? (
                <CachedImage source={{ uri: submittedThumbs[lead.video.$id] }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={120} />
              ) : null}
              <View style={[styles.bigPlay, { backgroundColor: t.mint }]}>
                <Ionicons name="play" size={22} color={t.onMint} style={{ marginLeft: 2 }} />
              </View>
              <View style={styles.bigFoot}>
                <Ionicons name="chatbubble-ellipses" size={14} color="#fff" />
                <Text style={styles.bigFootText}>
                  {["Feedback", clipClock(lead.feedback.bubbleDurationMs / 1000)].filter(Boolean).join(" · ")}
                </Text>
              </View>
            </Pressable>
          )}

          {unsent.length > 0 && (
            <View style={[styles.uploadLine, { borderColor: t.hairline, marginTop: lead ? 22 : 0 }]}>
              <Ionicons name={failed.length > 0 ? "alert-circle-outline" : "cloud-upload-outline"} size={18} color={t.muted} />
              <Text style={[styles.uploadText, { color: t.muted }]}>
                {unsent.length === 1 ? "1 video" : `${unsent.length} videos`} waiting to reach your coach
                {failed.length > 0 ? ". No connection or the upload failed." : ""}
              </Text>
              {failed.length > 0 && (
                <MonoLink label="Retry" onPress={() => failed.forEach((e) => retryUpload(e.filename))} />
              )}
            </View>
          )}

          {submitted.length > 0 && (
            <View style={lead || unsent.length ? styles.group : undefined}>
              <SectionLabel>Submitted clips</SectionLabel>
              <View style={styles.tiles}>
                {submitted.map((v) => {
                  const fb = feedbackByVideoId[v.$id]
                  return (
                    <ClipTile
                      key={v.$id}
                      width={tileW}
                      thumb={submittedThumbs[v.$id] ?? null}
                      cached
                      label={clipName(v)}
                      duration={clipClock(v.durationSec)}
                      imported={!!v.imported}
                      badge={fb ? { kind: "feedback", seen: fb.viewed } : null}
                      onPress={() => (fb ? setViewerTarget({ video: v, feedback: fb }) : setPlayRemote(v))}
                    />
                  )
                })}
              </View>
            </View>
          )}

          {groups.map(({ group, items }, gi) => (
            <View key={group} style={gi || submitted.length || lead || unsent.length ? styles.group : undefined}>
              <SectionLabel>{group}</SectionLabel>
              <View style={styles.tiles}>{items.map(localTile)}</View>
            </View>
          ))}
        </ScrollView>
      )}

      </ScreenEntry>

      <Modal
        visible={selectedVideo !== null}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setSelectedVideo(null)}
        statusBarTranslucent
      >
        <VideoPlayerModal
          uri={selectedVideo?.uri ?? null}
          title={formatBlockType(selectedVideo?.blockType ?? null)}
          onClose={() => setSelectedVideo(null)}
        />
      </Modal>

      <Modal
        visible={playRemote !== null}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setPlayRemote(null)}
        statusBarTranslucent
      >
        <VideoPlayerModal
          uri={playRemote?.url ?? null}
          title={playRemote ? (playRemote.projectName || formatBlockType(playRemote.blockType ?? null)) : ""}
          onClose={() => setPlayRemote(null)}
          video={playRemote ?? undefined}
        />
      </Modal>

      {viewerTarget && (
        <Modal
          visible
          animationType="slide"
          presentationStyle="fullScreen"
          onRequestClose={() => setViewerTarget(null)}
          statusBarTranslucent
        >
          <FeedbackViewer
            feedback={viewerTarget.feedback}
            video={viewerTarget.video}
            title={viewerTarget.video.projectName || formatBlockType(viewerTarget.video.blockType ?? null)}
            onClose={() => {
              setFeedbackByVideoId((prev) => ({
                ...prev,
                [viewerTarget.video.$id]: { ...viewerTarget.feedback, viewed: true },
              }))
              setViewerTarget(null)
            }}
          />
        </Modal>
      )}

      <ImportVideoModal
        visible={pickedVideoUri !== null}
        videoUri={pickedVideoUri}
        onClose={() => setPickedVideoUri(null)}
        onImport={handleImportVideo}
      />

      {/* Covers the screen while a picked clip is converted (the picker
          itself is on top until a clip is picked). Centered, so it stays
          clear of the notch. */}
      {preparingImport && (
        <View style={styles.importOverlay}>
          <ActivityIndicator color="#fff" size="large" />
          <Text style={styles.importOverlayText}>Preparing video…</Text>
        </View>
      )}
    </SafeAreaView>
    </Background>
  )
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const stylesSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  importOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center", justifyContent: "center", gap: 12,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  importOverlayText: { color: "#fff", fontFamily: font.bodyBold, fontSize: 14 },

  scroll: { paddingHorizontal: SIDE, paddingTop: 26 },
  big: { width: "100%", aspectRatio: 16 / 10, borderRadius: 18, overflow: "hidden", backgroundColor: "#2E2934", alignItems: "center", justifyContent: "center" },
  bigPlay: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  bigFoot: { position: "absolute", left: 14, bottom: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  bigFootText: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.3, textTransform: "uppercase", color: "#fff" },
  uploadLine: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1 },
  uploadText: { flex: 1, fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  group: { marginTop: 28 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: TILE_GAP, marginTop: 10 },
  empty: { paddingHorizontal: SIDE, paddingTop: 30 },
}))
