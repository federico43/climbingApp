import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { useAuth } from "@/components/auth-context"
import { FeedbackViewer } from "@/components/FeedbackViewer"
import { MonoLink, MonoText } from "@/components/home/day/parts"
import { usePaper } from "@/components/paper"
import { ClipTile } from "@/components/paper/ClipTile"
import { HoldDot, PaperRow, RichLine, SectionLabel } from "@/components/paper/PaperRows"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { VideoPlayerModal } from "@/components/VideoPlayerModal"
import { knownClipThumb } from "@/services/clipThumbs"
import { useProjects } from "@/services/projects"
import { getFeedbackForAthlete, getMyVideos, type VideoFeedbackRow, type VideoRow } from "@/services/videoStorage"
import { font } from "@/theme/paper/tokens"
import { visibleToAthlete } from "@/utils/coachClips"
import { dayMonth } from "@/utils/videoScreen"
import { findProject, homeProjects, projectDetail, projectGroups, type ProjectRow } from "@/utils/projects"
import { useFocusEffect } from "@react-navigation/native"
import { useRouter } from "expo-router"
import { useCallback, useEffect, useMemo, useState } from "react"
import { BackHandler, Modal, ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

// Settings › Projects (restyle canvas, boards "Projects" and "One project",
// 2026-12-12): only what Project bouldering stores (utils/projects.ts) — no
// photo, no status, no due date. The project worked on last is the big
// name with how its last session ended; the rest are rows, not topped yet
// then topped. Tap one for its page: the colour and wall, "Next time, …",
// its keys, its clips and its days. The old projects screen (photos, due
// dates) isn't used any more.

const sentence = (n: { pre: string; hi: string; post: string }) => `${n.pre}*${n.hi}*${n.post}`

export default function ProjectsScreen() {
  const { User } = useAuth()
  const { list } = useProjects(User?.$id ?? null)
  const [openId, setOpenId] = useState<string | null>(null)
  const open = openId ? findProject(list, openId) : null

  // Android back closes the project page first.
  useFocusEffect(
    useCallback(() => {
      if (!openId) return
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        setOpenId(null)
        return true
      })
      return () => sub.remove()
    }, [openId])
  )

  return (
    <ScreenGradient>
      {open ? (
        <ProjectPage key={open.id} projectId={open.id} onBack={() => setOpenId(null)} />
      ) : (
        <ProjectList onOpen={setOpenId} />
      )}
    </ScreenGradient>
  )
}

function ProjectList({ onOpen }: { onOpen: (id: string) => void }) {
  const t = usePaper()
  const styles = useSheet(stylesSheet)
  const insets = useSafeAreaInsets()
  const { User } = useAuth()
  const { list } = useProjects(User?.$id ?? null)
  const lead = homeProjects(list)[0] ?? null
  const groups = projectGroups(list)
  const l2 = lead ? [lead.next.pre.trim(), lead.next.hi].filter(Boolean).join("\n") : "Start one in a Project bouldering block"

  const rows = (items: ProjectRow[]) => items.map((p, i) => (
    <PaperRow
      key={p.id}
      first={i === 0}
      name={p.name}
      monoLine={p.meta}
      left={<View style={styles.dotBox}><HoldDot color={p.hex} size={14} /></View>}
      onPress={() => onOpen(p.id)}
    />
  ))

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <SubScreenHeader title="Projects" name="Projects" hero={lead?.name ?? "Projects"} l2={l2} l2Lines={2} />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        {lead && (
          <>
            <View style={styles.chip}>
              <HoldDot color={lead.hex} size={12} />
              <MonoText size={10.5} style={styles.mono}>
                {projectDetail(findProject(list, lead.id)!).chip}
              </MonoText>
            </View>
            {lead.keys && (
              <Text style={[styles.keys, { color: t.muted }]}>
                Keys: <Text style={{ fontFamily: font.bold, color: t.ink }}>{lead.keys}</Text>
              </Text>
            )}
          </>
        )}
        {groups.open.length > 0 && (
          <View style={lead ? styles.group : undefined}>
            <SectionLabel>Not topped yet</SectionLabel>
            <View style={styles.rows}>{rows(groups.open)}</View>
          </View>
        )}
        {groups.topped.length > 0 && (
          <View style={groups.open.length || lead ? styles.groupNext : undefined}>
            <SectionLabel>Topped</SectionLabel>
            <View style={styles.rows}>{rows(groups.topped)}</View>
          </View>
        )}
        <Text style={[styles.note, { color: t.muted }]}>
          A new project starts in a Project bouldering block: name it when the block asks.
        </Text>
      </ScrollView>
    </SafeAreaView>
  )
}

// One project: its colour and wall, how the last session ended (big and
// light, the key words heavy), its keys, two clips, its days.
function ProjectPage({ projectId, onBack }: { projectId: string; onBack: () => void }) {
  const t = usePaper()
  const styles = useSheet(stylesSheet)
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { User } = useAuth()
  const { list } = useProjects(User?.$id ?? null)
  const project = findProject(list, projectId)
  const detail = useMemo(() => (project ? projectDetail(project) : null), [project])

  // Its clips (the same read as Videos): the first go and the newest.
  const [allClips, setClips] = useState<VideoRow[]>([])
  const [feedback, setFeedback] = useState<Record<string, VideoFeedbackRow>>({})
  const [play, setPlay] = useState<VideoRow | null>(null)
  const [watch, setWatch] = useState<{ video: VideoRow; feedback: VideoFeedbackRow } | null>(null)
  useEffect(() => {
    if (!User || !project?.clips) return
    let live = true
    getMyVideos()
      .then((rows) => { if (live) setClips(rows.filter((v) => v.projectId === projectId)) })
      .catch(() => {})
    getFeedbackForAthlete(User.$id)
      .then((rows) => {
        if (!live) return
        const byVideo: Record<string, VideoFeedbackRow> = {}
        for (const row of rows) if (!byVideo[row.videoId]) byVideo[row.videoId] = row
        setFeedback(byVideo)
      })
      .catch(() => {})
    return () => { live = false }
  }, [User, project?.clips, projectId])

  if (!detail) return null
  // A video the coach added shows only once its feedback is there.
  const clips = visibleToAthlete(allClips, new Set(Object.keys(feedback)))
  const byDate = [...clips].sort((a, b) => a.$createdAt.localeCompare(b.$createdAt))
  const shown = byDate.length > 1 ? [byDate[0], byDate[byDate.length - 1]] : byDate
  const clipCount = Math.max(detail.clips, clips.length)

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <SubScreenHeader title="Projects" name="Projects" hero={detail.name} l2={detail.since} onBack={onBack} />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
        <View style={styles.chip}>
          <HoldDot color={detail.hex} size={12} />
          <MonoText size={10.5} style={styles.mono}>{detail.holds}</MonoText>
        </View>
        <RichLine text={sentence(detail.next)} size={24} lineHeight={31} style={styles.next} />
        {detail.keys && (
          <Text style={[styles.keys, { color: t.muted, marginTop: 12 }]}>
            Keys: <Text style={{ fontFamily: font.bold, color: t.ink }}>{detail.keys}</Text>
          </Text>
        )}

        {clipCount > 0 && (
          <View style={styles.group}>
            <SectionLabel right={<MonoText size={10.5} style={styles.mono}>{`${clipCount} clip${clipCount === 1 ? "" : "s"}`}</MonoText>}>
              On film
            </SectionLabel>
            {shown.length > 0 && (
              <View style={styles.film}>
                {shown.map((v, i) => {
                  const fb = feedback[v.$id]
                  return (
                    <View key={v.$id} style={{ flex: 1, minWidth: 0 }}>
                      <ClipTile
                        width={0}
                        fill
                        thumb={knownClipThumb(v)}
                        cached
                        label=""
                        badge={fb ? { kind: "feedback", seen: fb.viewed } : null}
                        onPress={() => (fb ? setWatch({ video: v, feedback: fb }) : setPlay(v))}
                      />
                      <Text style={[styles.filmName, { color: t.ink }]}>{i === 0 && shown.length > 1 ? "First go" : "Latest go"}</Text>
                      <MonoText size={10} style={styles.mono}>
                        {`${new Date(v.$createdAt).toLocaleDateString("en-US", { weekday: "short" })} ${dayMonth(v.$createdAt)}`}
                      </MonoText>
                    </View>
                  )
                })}
              </View>
            )}
            <MonoLink
              label={`All ${clipCount} clip${clipCount === 1 ? "" : "s"} in Videos`}
              onPress={() => router.push("/(tabs)/(buttonTabs)/library" as any)}
              style={{ marginTop: 16 }}
            />
          </View>
        )}

        <View style={styles.group}>
          <SectionLabel>Sessions</SectionLabel>
          <View style={styles.rows}>
            {detail.days.map((d, i) => (
              <View key={d.key} style={[styles.dayRow, { borderTopWidth: i ? 1 : 0, borderTopColor: t.hairline }]}>
                <Text style={[styles.dayName, { color: t.ink }]}>{d.day}</Text>
                <MonoText size={10.5} style={styles.mono}>{d.label}</MonoText>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      <Modal visible={play !== null} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setPlay(null)} statusBarTranslucent>
        <VideoPlayerModal uri={play?.url ?? null} title={detail.name} onClose={() => setPlay(null)} video={play ?? undefined} />
      </Modal>
      {watch && (
        <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setWatch(null)} statusBarTranslucent>
          <FeedbackViewer
            feedback={watch.feedback}
            video={watch.video}
            title={detail.name}
            onClose={() => {
              setFeedback((prev) => ({ ...prev, [watch.video.$id]: { ...watch.feedback, viewed: true } }))
              setWatch(null)
            }}
          />
        </Modal>
      )}
    </SafeAreaView>
  )
}

const stylesSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  scroll: { paddingHorizontal: 24, paddingTop: 18 },
  chip: { flexDirection: "row", alignItems: "center", gap: 8 },
  mono: { letterSpacing: 1.4 },
  keys: { fontFamily: font.body, fontSize: 15, lineHeight: 21, marginTop: 10 },
  next: { marginTop: 22 },
  group: { marginTop: 40 },
  groupNext: { marginTop: 32 },
  rows: { marginTop: 4 },
  dotBox: { width: 22, alignItems: "center" },
  note: { fontFamily: font.body, fontSize: 13, lineHeight: 18, marginTop: 28 },
  film: { flexDirection: "row", gap: 12, marginTop: 12 },
  filmName: { fontFamily: font.bold, fontSize: 15, marginTop: 8 },
  dayRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 11 },
  dayName: { fontFamily: font.bold, fontSize: 15 },
}))
