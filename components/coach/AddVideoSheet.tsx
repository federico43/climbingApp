import { MonoLink } from "@/components/home/day/parts"
import { Options, StartBar, TextField } from "@/components/paper"
import { SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { PaperSheet } from "@/components/paper/PaperSheet"
import { font } from "@/theme/paper/tokens"
import { clipNameOf, nameChoices, WRITE_NAME, type ClipName } from "@/utils/coachClips"
import { MAX_NAME, type ProjectList } from "@/utils/projects"
import { clipClock } from "@/utils/videoScreen"
import { useMemo, useState } from "react"
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native"

export interface PickedVideo {
  uri: string
  picture: string | null
  durationSec: number | null
}

// Coach: a video an athlete sent another way, on its way into the app. One
// optional question (what they're climbing), then straight into recording
// feedback, or just the upload. PaperSheet keeps it clear of the iOS bar and
// the home indicator.
export function AddVideoSheet({ picked, preparing, athleteName, projects, onChangeVideo, onClose, onDone }: {
  picked: PickedVideo | null
  // Another video is being picked or converted ("Change").
  preparing: boolean
  athleteName: string
  projects: ProjectList
  onChangeVideo: () => void
  onClose: () => void
  onDone: (video: PickedVideo, name: ClipName, giveFeedback: boolean) => void
}) {
  const [choice, setChoice] = useState<string | null>(null)
  const [written, setWritten] = useState("")
  const choices = useMemo(() => nameChoices(projects), [projects])
  const duration = clipClock(picked?.durationSec)

  const finish = (giveFeedback: boolean) => {
    if (picked && !preparing) onDone(picked, clipNameOf(projects, choice, written), giveFeedback)
  }

  return (
    <PaperSheet
      visible={picked !== null}
      onClose={onClose}
      title="Add a video"
      sub={`For ${athleteName}`}
      footer={
        <View>
          <StartBar label="Give feedback" sub="Uploads while you record" icon="videocam" onPress={() => finish(true)} disabled={preparing} />
          <MonoLink label="Only upload it" onPress={() => finish(false)} style={{ alignSelf: "center", height: 44, marginTop: 6, justifyContent: "center" }} />
        </View>
      }
    >
      <View style={styles.preview}>
        {picked?.picture ? <Image source={{ uri: picked.picture }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        {preparing && <ActivityIndicator color="#fff" size="large" />}
        {duration && <Text style={[styles.tag, styles.duration]}>{duration}</Text>}
        <Pressable onPress={onChangeVideo} disabled={preparing} hitSlop={8} accessibilityRole="button" accessibilityLabel="Change video" style={styles.change}>
          <Text style={styles.tag}>Change</Text>
        </Pressable>
      </View>

      <SettingName style={{ marginTop: 22 }}>What are they climbing?</SettingName>
      <SettingHelp style={{ marginTop: 4 }}>{`${athleteName} sees this name on the video. You can skip it.`}</SettingHelp>
      <Options
        label="What are they climbing?"
        options={choices}
        columns={2}
        value={choice}
        // A second tap on the picked one clears it: the name is optional.
        onChange={(k) => setChoice((was) => (was === k ? null : k))}
        style={{ marginTop: 12 }}
      />
      {choice === WRITE_NAME && (
        <TextField
          value={written}
          onChangeText={setWritten}
          placeholder="Name of the climb"
          accessibilityLabel="Name of the climb"
          maxLength={MAX_NAME}
          autoFocus
          returnKeyType="done"
          style={{ marginTop: 10 }}
        />
      )}
    </PaperSheet>
  )
}

const styles = StyleSheet.create({
  preview: {
    height: 216, marginTop: 20, borderRadius: 18, overflow: "hidden",
    backgroundColor: "#2E2934", alignItems: "center", justifyContent: "center",
  },
  tag: {
    fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: "#fff",
    backgroundColor: "rgba(14,12,18,0.72)", borderRadius: 13, overflow: "hidden", paddingHorizontal: 10, paddingVertical: 7,
  },
  duration: { position: "absolute", left: 12, bottom: 12 },
  change: { position: "absolute", right: 12, bottom: 12 },
})
