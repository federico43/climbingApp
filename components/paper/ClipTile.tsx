import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import type { UploadStatus } from "@/services/videoUploadQueue"
import { Ionicons } from "@expo/vector-icons"
import { Image as CachedImage } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { Image, Pressable, StyleSheet, Text, View } from "react-native"

export type TileBadge = { kind: "feedback"; seen: boolean } | { kind: "upload"; status: UploadStatus } | null

const UPLOAD_ICON: Record<UploadStatus, keyof typeof Ionicons.glyphMap> = {
  pending: "time-outline",
  uploading: "cloud-upload-outline",
  uploaded: "cloud-done-outline",
  failed: "alert-circle",
}

// A clip on the paper (board "Videos"): its picture, a light play circle,
// the coach's feedback top right (mint = new, a check once watched), its
// length top left and its name over a dark fade at the foot.
export function ClipTile({ width, fill, thumb, cached, label, duration, imported, badge, onBadge, onPress, onLongPress }: {
  width: number
  /** Fill the column it's in (4:5) instead of a fixed width (a project's clips). */
  fill?: boolean
  thumb: string | null
  cached?: boolean
  label: string
  duration?: string | null
  imported?: boolean
  badge: TileBadge
  onBadge?: () => void
  onPress: () => void
  onLongPress?: () => void
}) {
  const t = usePaper()
  const size = fill ? { width: "100%" as const, aspectRatio: 4 / 5, borderRadius: 16 } : { width, height: Math.round(width * 1.4) }
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={label || "Play clip"}
      style={({ pressed }) => [tile.box, size, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}
    >
      {thumb ? (
        cached
          ? <CachedImage source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={120} />
          : <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} />
      ) : null}
      <View style={[StyleSheet.absoluteFill, tile.center, { paddingBottom: label ? "12%" : 0 }]}>
        <View style={[tile.play, fill && { width: 44, height: 44, borderRadius: 22 }]}>
          <Ionicons name="play" size={fill ? 18 : 14} color={MEDIA_INK} style={{ marginLeft: 2 }} />
        </View>
      </View>
      {duration ? (
        <Text style={tile.duration}>{duration}</Text>
      ) : imported ? (
        <Ionicons name="download-outline" size={14} color="rgba(255,255,255,0.85)" style={tile.corner} />
      ) : null}
      {badge?.kind === "feedback" && (
        <View style={[tile.badge, { backgroundColor: badge.seen ? "rgba(242,241,240,0.85)" : t.mint }]}>
          <Ionicons name={badge.seen ? "checkmark" : "chatbubble-ellipses"} size={13} color={MEDIA_INK} />
        </View>
      )}
      {badge?.kind === "upload" && (
        <Pressable onPress={onBadge} disabled={!onBadge} hitSlop={8} style={[tile.badge, { backgroundColor: "rgba(0,0,0,0.55)" }]}>
          <Ionicons name={UPLOAD_ICON[badge.status]} size={14} color={badge.status === "failed" ? "#F2B8B5" : "#fff"} />
        </Pressable>
      )}
      {!!label && (
        <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.65)"]} style={tile.foot}>
          <Text style={tile.label} numberOfLines={2}>{label}</Text>
        </LinearGradient>
      )}
    </Pressable>
  )
}

const MEDIA_INK = "#1D1430"

const tile = StyleSheet.create({
  box: { borderRadius: 14, overflow: "hidden", backgroundColor: "#2E2934" },
  center: { alignItems: "center", justifyContent: "center" },
  play: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: "rgba(242,241,240,0.92)", alignItems: "center", justifyContent: "center",
  },
  duration: { position: "absolute", left: 8, top: 8, fontFamily: font.mono, fontSize: 9, letterSpacing: 1, color: "rgba(255,255,255,0.85)" },
  corner: { position: "absolute", left: 7, top: 7 },
  badge: { position: "absolute", right: 7, top: 7, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingTop: 18, paddingBottom: 7 },
  label: { fontFamily: font.bold, fontSize: 12, lineHeight: 14, color: "#fff" },
})

