import { paperSheet, useC, useSheet } from "@/theme/paper/legacy"
import { AppUser } from "@/services/BoulderGraphService"
import { prefetchClips, removeCachedClip } from "@/services/clipCache"
import { forgetClipThumb, knownClipThumb, loadClipThumb } from "@/services/clipThumbs"
import { VideoRow, deleteVideo, getFeedbackForAthlete, getVideosByUserId } from "@/services/videoStorage"
import { VideoPlayerModal } from "@/components/VideoPlayerModal"
import { Ionicons } from "@expo/vector-icons"
import { Image } from "expo-image"
import { useCallback, useEffect, useState } from "react"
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
// (wifi only, see prefetchClips), so the two don't compete.
const PREFETCH_DELAY_MS = 5000

// Coach view: the selected athlete's submitted clips (auto-uploaded from their
// training). Tap to play. Silently hidden when there are no clips (or the
// videos backend isn't configured yet).
export function AthleteVideos({ athlete }: { athlete: AppUser }) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const [videos, setVideos] = useState<VideoRow[]>([])
  const [loading, setLoading] = useState(true)
  // Tapping a card opens it to just watch; tapping the pencil badge opens the
  // same viewer straight into the feedback flow. One modal, one component.
  const [viewing, setViewing] = useState<{ video: VideoRow; startInFeedbackMode: boolean } | null>(null)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [feedbackVideoIds, setFeedbackVideoIds] = useState<Set<string>>(new Set())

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

  function handleDelete(v: VideoRow) {
    Alert.alert("Remove clip", "Remove this clip from the athlete's submissions?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteVideo(v)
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
  if (videos.length === 0) return null

  return (
    <View style={styles.section}>
      <Text style={styles.label}>Submitted clips · {videos.length}</Text>
      <Text style={styles.hint}>Tap to play · pencil icon to give feedback · long-press to remove</Text>
      <View style={styles.grid}>
        {videos.map((v) => (
          <Pressable
            key={v.$id}
            style={styles.card}
            onPress={() => setViewing({ video: v, startInFeedbackMode: false })}
            onLongPress={() => handleDelete(v)}
          >
            <View style={styles.thumb}>
              {thumbs[v.$id] ? (
                <Image source={{ uri: thumbs[v.$id] }} style={styles.thumbImg} contentFit="cover" cachePolicy="memory-disk" transition={120} />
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
                onPress={(e) => { e.stopPropagation(); setViewing({ video: v, startInFeedbackMode: true }) }}
              >
                <Ionicons name={feedbackVideoIds.has(v.$id) ? "checkmark-circle" : "create-outline"} size={16} color="#fff" />
              </Pressable>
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
        ))}
      </View>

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
            onFeedbackSent={refreshFeedbackIds}
          />
        </Modal>
      )}
    </View>
  )
}

const stylesSheet = paperSheet((C) => StyleSheet.create({
  section: { gap: 8 },
  label: { fontSize: 13, fontWeight: "700", color: C.textSecondary, textTransform: "uppercase", letterSpacing: 0.6 },
  hint: { fontSize: 11, color: C.textMuted, marginTop: -4 },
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
  cardBody: { padding: 10, gap: 2 },
  cardLabel: { fontSize: 13, fontWeight: "700", color: C.textPrimary },
  cardMeta: { fontSize: 11, color: C.textSecondary },
}))
