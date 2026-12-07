import { usePaper } from "@/components/paper"
import { Ionicons } from "@expo/vector-icons"
import { useVideoPlayer, VideoView, type VideoSource } from "expo-video"
import { useEffect, useRef, useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"

// A short demo clip (e.g. Federico's footwork example, assets/videos/). It
// ships inside the app, so it starts at once with no download, offline too.
// Loops with no sound and mixes with the athlete's music (never stops it).
// Tap to pause or play; the corner button plays it full screen. The clip
// (3:4 by default) is fitted into the room its parent leaves: give the
// parent a size or flex.
export function DemoVideo({ source, aspect = 3 / 4, label = "Demo video" }: {
  source: VideoSource
  /** width / height of the clip. */
  aspect?: number
  label?: string
}) {
  const t = usePaper()
  const player = useVideoPlayer(source, (p) => {
    p.loop = true
    p.muted = true
    p.audioMixingMode = "mixWithOthers"
  })
  const [playing, setPlaying] = useState(false)
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  // A tap on pause stays paused (a late "ready" must not restart it).
  const userPaused = useRef(false)
  const view = useRef<VideoView>(null)

  useEffect(() => {
    // play() before the clip has loaded can be dropped silently, so start on
    // "ready" too (CoachFeedbackRecorder.tsx does the same).
    const ready = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay" && !player.playing && !userPaused.current) player.play()
    })
    const change = player.addListener("playingChange", ({ isPlaying }) => setPlaying(isPlaying))
    if (player.status === "readyToPlay" && !userPaused.current) player.play()
    return () => { ready.remove(); change.remove() }
  }, [player])

  const toggle = () => {
    if (player.playing) {
      userPaused.current = true
      player.pause()
    } else {
      userPaused.current = false
      player.play()
    }
  }

  const width = box ? Math.min(box.width, box.height * aspect) : 0
  const height = aspect > 0 ? width / aspect : 0

  return (
    <View style={styles.fill} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {width > 0 && (
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={playing ? `${label}, playing. Tap to pause` : `${label}, paused. Tap to play`}
          style={[styles.frame, { width, height, borderColor: t.ink }]}
        >
          {/* An explicit size, not absoluteFill: on web a <video> with only
              left/right/top/bottom keeps its own (much bigger) size. */}
          <VideoView
            ref={view}
            player={player}
            style={{ width, height }}
            contentFit="cover"
            nativeControls={false}
            allowsPictureInPicture={false}
            pointerEvents="none"
          />
          {!playing && (
            <View style={styles.paused} pointerEvents="none">
              <View style={[styles.playCircle, { backgroundColor: t.mint, borderColor: t.ink }]}>
                <Ionicons name="play" size={26} color={t.onMint} style={{ marginLeft: 3 }} />
              </View>
            </View>
          )}
          <Pressable
            onPress={() => { view.current?.enterFullscreen().catch(() => {}) }}
            accessibilityRole="button"
            accessibilityLabel={`${label}, full screen`}
            hitSlop={8}
            style={[styles.expand, { backgroundColor: t.mint, borderColor: t.ink }]}
          >
            <Ionicons name="expand" size={18} color={t.onMint} />
          </Pressable>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: "center", justifyContent: "center" },
  frame: { borderRadius: 22, borderWidth: 1.5, overflow: "hidden", backgroundColor: "#000" },
  paused: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.25)" },
  playCircle: { width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  expand: { position: "absolute", right: 10, bottom: 10, width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
})
