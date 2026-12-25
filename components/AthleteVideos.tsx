import { paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { AddVideoSheet, type PickedVideo } from "@/components/coach/AddVideoSheet"
import { MonoText, OutlineButton } from "@/components/home/day/parts"
import { RichLine } from "@/components/paper/PaperRows"
import { forgetCoachUpload, retryCoachUpload, startCoachUpload, useCoachUploads, type CoachUpload } from "@/services/coachUpload"
import { tooLong, type ClipName } from "@/utils/coachClips"
import { parseProjectList } from "@/utils/projects"
import { useHoldUpdates } from "@/utils/updateHold"
import { clipClock } from "@/utils/videoScreen"
import { AppUser } from "@/services/BoulderGraphService"
import { prefetchClips, removeCachedClip } from "@/services/clipCache"
import { forgetClipThumb, knownClipThumb, loadClipThumb } from "@/services/clipThumbs"
import { VideoRow, deleteVideo, getFeedbackForAthlete, getVideosByUserId } from "@/services/videoStorage"
import { VideoPlayerModal } from "@/components/VideoPlayerModal"
import { Ionicons } from "@expo/vector-icons"
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import * as VideoThumbnails from "expo-video-thumbnails"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native"

function formatBlockType(type?: string | null): string {
  if (!type) return "Clip"
  return type.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" })
}

// A coach who taps a clip right after opening the tab streams it; only after
// this long do the newest unopened clips start downloading in the background
// (see prefetchClips), so the two don't compete.
const PREFETCH_DELAY_MS = 5000

// The sheet's fade out: iOS can't open the recorder over a closing sheet
// (it would freeze the screen, see utils/popupTurn.ts).
const AFTER_CLOSE_MS = 450

// Coach view: the selected athlete's submitted clips (auto-uploaded from their
// training), plus the ones the coach adds here: videos the athlete sent
// another way. Tap to play.
export function AthleteVideos({ athlete }: { athlete: AppUser }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const [videos, setVideos] = useState<VideoRow[]>([])
  const [loading, setLoading] = useState(true)
  // Tapping a card opens it to just watch; tapping the pencil badge opens the
  // same viewer straight into the feedback flow. One modal, one component.
  const [viewing, setViewing] = useState<{ video: VideoRow; startInFeedbackMode: boolean; upload?: CoachUpload } | null>(null)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [feedbackVideoIds, setFeedbackVideoIds] = useState<Set<string>>(new Set())

  // Adding a video: picked from the coach's photos, then named in the sheet.
  const [picked, setPicked] = useState<PickedVideo | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [sheetKey, setSheetKey] = useState(0)
  const projects = useMemo(() => parseProjectList(athlete.project), [athlete.project])

  // Videos added on this phone: on their way up, or up since the list loaded.
  const allUploads = useCoachUploads()
  const uploads = useMemo(() => allUploads.filter((u) => u.clip.userId === athlete.$id), [allUploads, athlete.$id])
  useHoldUpdates(uploads.some((u) => u.status === "uploading"))
  const tiles = useMemo(() => {
    const listed = new Set(videos.map((v) => v.$id))
    return [...uploads.filter((u) => !listed.has(u.id)).map((u) => u.clip), ...videos]
  }, [uploads, videos])

  const refreshFeedbackIds = useCallback(() => {
    getFeedbackForAthlete(athlete.$id)
      .then((rows) => setFeedbackVideoIds(new Set(rows.map((r) => r.videoId))))
      .catch((e: any) => console.warn("[feedback] getFeedbackForAthlete failed:", e?.message ?? e))
  }, [athlete.$id])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    getVideosByUserId(athlete.$id)
      .then((v) => {
        if (cancelled) return
        setVideos(v)
        // The grid renders now: clips saved with a picture show it at once,
        // the rest get one made in the background (services/clipThumbs.ts,
        // two at a time, newest first) and show a play icon until then.
        const seeded: Record<string, string> = {}
        const toMake: VideoRow[] = []
        for (const row of v) {
          const known = knownClipThumb(row)
          if (known) seeded[row.$id] = known
          else toMake.push(row)
        }
        setThumbs(seeded)
        for (const row of toMake) {
          loadClipThumb(row).then((t) => {
            if (!cancelled && t) setThumbs((prev) => ({ ...prev, [row.$id]: t }))
          })
        }
      })
      .catch((e) => { console.error(e); if (!cancelled) setVideos([]) })
      .finally(() => { if (!cancelled) setLoading(false) })
    refreshFeedbackIds()
    return () => { cancelled = true }
  }, [athlete.$id, refreshFeedbackIds])

  // Option E: the newest clips the coach hasn't opened get ready ahead of
  // time, so they open instantly (services/clipCache.ts).
  useEffect(() => {
    if (videos.length === 0) return
    const id = setTimeout(() => {
      prefetchClips(videos).catch((e: any) => console.warn("[clipCache] prefetch failed:", e?.message ?? e))
    }, PREFETCH_DELAY_MS)
    return () => clearTimeout(id)
  }, [videos])

  // On iPhone the picked video is converted to 720p first, like an athlete's
  // import (see pickVideo in VideosScreen); `fullSize` skips that.
  async function pickVideo(fullSize: boolean) {
    setPreparing(true)
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "videos",
        quality: 1,
        videoExportPreset: fullSize
          ? ImagePicker.VideoExportPreset.Passthrough
          : ImagePicker.VideoExportPreset.H264_1280x720,
      })
      const asset = result.canceled ? null : result.assets[0]
      if (!asset) return
      if (tooLong(asset.duration)) {
        Alert.alert(
          "Video too long",
          `This one is ${clipClock((asset.duration ?? 0) / 1000)}. Videos can be up to 3 minutes: trim it in your photos, then pick it again.`,
        )
        return
      }
      const frame = await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500, quality: 0.5 }).catch(() => null)
      if (!picked) setSheetKey((k) => k + 1)
      setPicked({
        uri: asset.uri,
        picture: frame?.uri ?? null,
        durationSec: asset.duration ? asset.duration / 1000 : null,
      })
    } catch (e: any) {
      console.warn("[coachUpload] could not prepare the picked video:", e?.message ?? e)
      if (fullSize) {
        Alert.alert("Couldn't add this video", "Please try again.")
        return
      }
      Alert.alert("Couldn't shrink this video", "Pick it again to add it at full size. It will take longer to upload.", [
        { text: "Cancel", style: "cancel" },
        { text: "Pick again", onPress: () => { pickVideo(true) } },
      ])
    } finally {
      setPreparing(false)
    }
  }

  async function handleAdd() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo library access to add a video.")
      return
    }
    await pickVideo(false)
  }

  function handlePicked(video: PickedVideo, name: ClipName, giveFeedback: boolean) {
    const upload = startCoachUpload({
      athleteId: athlete.$id, localUri: video.uri, picture: video.picture, durationSec: video.durationSec, name,
    })
    setPicked(null)
    if (giveFeedback) {
      setTimeout(() => setViewing({ video: upload.clip, startInFeedbackMode: true, upload }), AFTER_CLOSE_MS)
    }
  }

  function open(v: VideoRow, startInFeedbackMode: boolean) {
    setViewing({ video: v, startInFeedbackMode, upload: uploads.find((u) => u.id === v.$id) })
  }

  function handleDelete(v: VideoRow) {
    Alert.alert("Remove clip", "Remove this clip from the athlete's submissions?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            // One not up yet has no row to delete: its upload cleans up.
            const upload = uploads.find((u) => u.id === v.$id)
            if (!upload || upload.status === "uploaded") await deleteVideo(v)
            forgetCoachUpload(v.$id)
            forgetClipThumb(v.$id)
            removeCachedClip(v).catch(() => {})
            setVideos((prev) => prev.filter((x) => x.$id !== v.$id))
          } catch (e: any) {
            Alert.alert("Error", e?.message ?? "Could not remove the clip.")
          }
        },
      },
    ])
  }

  if (loading) {
    return <ActivityIndicator style={{ marginVertical: 14 }} color={C.green} />
  }
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <MonoText style={{ flexShrink: 1 }}>{`Submitted clips · ${tiles.length}`}</MonoText>
        <OutlineButton label={preparing ? "Preparing…" : "Add a video"} icon="add" compact disabled={preparing} onPress={handleAdd} />
      </View>
      {tiles.length > 0
        ? <Text style={styles.hint}>Tap to play · pencil icon to give feedback · long-press to remove</Text>
        : <RichLine text={`No clips yet. *Add a video ${athlete.username} sent you* and give your feedback here.`} size={18} />}
      <View style={styles.grid}>
        {tiles.map((v) => {
          const upload = uploads.find((u) => u.id === v.$id)
          const thumb = thumbs[v.$id] ?? upload?.picture
          const pending = upload && upload.status !== "uploaded" ? upload : null
          return (
          <Pressable
            key={v.$id}
            style={styles.card}
            onPress={() => open(v, false)}
            onLongPress={() => handleDelete(v)}
          >
            <View style={styles.thumb}>
              {thumb ? (
                <Image source={{ uri: thumb }} style={styles.thumbImg} contentFit="cover" cachePolicy="memory-disk" transition={120} />
              ) : null}
              <View style={styles.playBadge}>
                <Ionicons name="play" size={16} color="#fff" />
              </View>
              {v.imported && (
                <View style={styles.importedBadge}>
                  <Ionicons name="download-outline" size={14} color="#fff" />
                </View>
              )}
              <Pressable
                style={styles.feedbackBadge}
                hitSlop={6}
                onPress={(e) => { e.stopPropagation(); open(v, true) }}
              >
                <Ionicons name={feedbackVideoIds.has(v.$id) ? "checkmark-circle" : "create-outline"} size={16} color="#fff" />
              </Pressable>
              {pending && (
                <Pressable
                  style={styles.uploadTag}
                  hitSlop={8}
                  disabled={pending.status !== "failed"}
                  onPress={(e) => { e.stopPropagation(); retryCoachUpload(pending.id) }}
                >
                  <Text style={styles.uploadTagText}>
                    {pending.status === "failed" ? "Failed · Retry" : `Uploading ${Math.round(pending.progress * 100)}%`}
                  </Text>
                </Pressable>
              )}
            </View>
            <View style={styles.cardBody}>
              <Text style={styles.cardLabel} numberOfLines={1}>
                {v.projectName || formatBlockType(v.blockType)}
              </Text>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {[v.grade, formatDate(v.$createdAt)].filter(Boolean).join(" · ")}
              </Text>
            </View>
          </Pressable>
          )
        })}
      </View>

      <AddVideoSheet
        key={sheetKey}
        picked={picked}
        preparing={preparing}
        athleteName={athlete.username}
        projects={projects}
        onChangeVideo={() => pickVideo(false)}
        onClose={() => setPicked(null)}
        onDone={handlePicked}
      />

      {viewing && (
        <Modal
          visible
          animationType="slide"
          presentationStyle="fullScreen"
          onRequestClose={() => setViewing(null)}
          statusBarTranslucent
        >
          <VideoPlayerModal
            uri={viewing.video.url}
            title={viewing.video.projectName || formatBlockType(viewing.video.blockType)}
            onClose={() => setViewing(null)}
            video={viewing.video}
            canGiveFeedback
            startInFeedbackMode={viewing.startInFeedbackMode}
            localUri={viewing.upload?.localUri}
            uploadId={viewing.upload?.id}
            athleteName={athlete.username}
            onFeedbackSent={() => {
              refreshFeedbackIds()
              // A video just added: back to the list, unless the coach
              // already left it for another one.
              const sentId = viewing.upload?.id
              if (sentId) setViewing((now) => (now?.upload?.id === sentId ? null : now))
            }}
          />
        </Modal>
      )}
    </View>
  )
}

const stylesSheet = paperSheet((C) => StyleSheet.create({
  section: { gap: 8 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  hint: { fontSize: 11, color: C.textMuted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  card: {
    width: "31%", flexGrow: 1,
    backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border,
    overflow: "hidden",
  },
  thumb: { height: 100, alignItems: "center", justifyContent: "center", backgroundColor: C.surfaceHigh },
  thumbImg: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  playBadge: {
    width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.45)", paddingLeft: 2,
  },
  feedbackBadge: {
    position: "absolute", top: 6, right: 6,
    width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  importedBadge: {
    position: "absolute", top: 6, left: 6,
    width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  uploadTag: {
    position: "absolute", left: 6, bottom: 6, borderRadius: 11, paddingHorizontal: 8, paddingVertical: 4,
    backgroundColor: "rgba(14,12,18,0.78)",
  },
  uploadTagText: { fontSize: 10, fontWeight: "700", color: "#fff" },
  cardBody: { padding: 10, gap: 2 },
  cardLabel: { fontSize: 13, fontWeight: "700", color: C.textPrimary },
  cardMeta: { fontSize: 11, color: C.textSecondary },
}))
