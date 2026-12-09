import { Card, CardTitle, IconButton, Melt, Mono, PaperBackground, PosterHeadline, SlidesBody, StartBar, usePaper, type Slide } from "@/components/paper"
import { font, space } from "@/theme/paper/tokens"
import { usePopupTurn } from "@/utils/popupTurn"
import {
  DEFAULT_REMIND, dealOf, EVENING_NUDGE, EVENING_NUDGE_LATEST_REMIND, EVERY_LABEL, everyOf, REMIND_OPTIONS, timeLabel12, versionMinutes,
  type RoutineEvery, type RoutineRow,
} from "@/utils/routines"
import { Ionicons } from "@expo/vector-icons"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useEffect, useState } from "react"
import { Alert, Modal, Pressable, ScrollView, Text, View } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

// "The deal" (the canvas, board R2): the athlete's side of a routine the
// coach sent. Three promises to tick (do it, tell the coach when they can't,
// do the easy version when short on time) and a reminder time; "I'm in"
// makes the deal. The first time, the feature's intro comes first
// (feature-intros rule: new feature → name → why → how). With a deal
// already made it opens straight on the page, to change the reminder time.

export const ROUTINES_INTRO_KEY = "feature-intro-seen:routines"

export const ROUTINES_INTRO: Slide[] = [
  {
    poster: "New",
    icon: "sparkles",
    title: "Something new from your coach",
    text: "Your coach can now give you short routines to do at home, between your workouts.",
  },
  {
    poster: "Routines",
    icon: "repeat",
    title: "This is a routine",
    text: "A short session that comes back: mobility every other day, a quick conditioning session… It shows on your Home, and the app reminds you.",
  },
  {
    poster: "Why",
    icon: "trending-up",
    title: "Little and often wins",
    text: "A few minutes done often does more than a long session now and then. Doing it is what counts, even the short version.",
  },
  {
    poster: "How",
    icon: "checkmark-done",
    title: "Make a deal",
    text: "Promise to do it, to tell your coach when you can't, and to do the easy version when you're short on time. Then pick when the app reminds you.",
  },
]

const EVERY_PHRASE: Record<RoutineEvery, string> = {
  every_other_day: "every other day",
  three_a_week: "3 times a week",
  daily: "every day",
}

export function RoutineDeal({ routine, onClose, onDeal }: {
  routine: RoutineRow | null
  onClose: () => void
  // Resolves once the deal is saved; throws to keep the page open.
  onDeal: (remind: string) => Promise<void>
}) {
  const shown = usePopupTurn(!!routine)
  const [stage, setStage] = useState<"loading" | "intro" | "deal">("loading")
  const editing = !!routine && !!dealOf(routine)

  useEffect(() => {
    if (!shown) { setStage("loading"); return }
    if (editing) { setStage("deal"); return }
    AsyncStorage.getItem(ROUTINES_INTRO_KEY)
      .then((v) => setStage(v ? "deal" : "intro"))
      .catch(() => setStage("deal"))
  }, [shown, editing])

  function introDone() {
    AsyncStorage.setItem(ROUTINES_INTRO_KEY, "1").catch(() => {})
    setStage("deal")
  }

  return (
    <Modal visible={shown} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      {/* A modal is its own native window: it needs its own safe-area provider. */}
      <SafeAreaProvider>
        <PaperBackground>
          {shown && routine && stage === "intro" && (
            <SlidesBody label="Routines" slides={ROUTINES_INTRO} finishLabel="See the deal" onFinish={introDone} onClose={introDone} />
          )}
          {shown && routine && stage === "deal" && (
            <DealPage routine={routine} editing={editing} onClose={onClose} onDeal={onDeal} />
          )}
        </PaperBackground>
      </SafeAreaProvider>
    </Modal>
  )
}

function DealPage({ routine, editing, onClose, onDeal }: {
  routine: RoutineRow
  editing: boolean
  onClose: () => void
  onDeal: (remind: string) => Promise<void>
}) {
  const t = usePaper()
  const every = everyOf(routine)
  const full = versionMinutes(routine.blocks)
  const easy = versionMinutes(routine.easyBlocks)
  const promises = [
    `I'll do it ${EVERY_PHRASE[every]}`,
    "If I can't, I'll tell my coach in the app",
    easy ? `Short on time? I'll do the ${easy} min version` : "Short on time? I'll do the easy version",
  ]
  const [ticked, setTicked] = useState<boolean[]>(() => promises.map(() => editing))
  const [remind, setRemind] = useState(() => dealOf(routine)?.remind ?? DEFAULT_REMIND)
  const [saving, setSaving] = useState(false)
  const all = ticked.every(Boolean)
  const name = routine.name.trim() || "Routine"

  async function commit() {
    if (!all || saving) return
    setSaving(true)
    try {
      await onDeal(remind)
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : "Check your connection and try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: 24 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8 }}>
          <Mono color={t.pink}>From your coach</Mono>
          <IconButton icon="close" label="Close" onPress={onClose} />
        </View>
        <View style={{ marginTop: 10 }}>
          <Melt top={0} height={300} />
          <PosterHeadline>The deal</PosterHeadline>
        </View>

        <Card homework eyebrow={`Routine · ${EVERY_LABEL[every].toLowerCase()}`} style={{ marginTop: 22 }}>
          <CardTitle size={24}>{full ? `${name} · ${full} min` : name}</CardTitle>
        </Card>

        <Card style={{ marginTop: 12, paddingVertical: 4 }}>
          {promises.map((p, i) => (
            <Pressable
              key={p}
              onPress={() => setTicked((prev) => prev.map((v, n) => (n === i ? !v : v)))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: ticked[i] }}
              accessibilityLabel={p}
              style={({ pressed }) => ({
                flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14,
                borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.hairline, opacity: pressed ? 0.7 : 1,
              })}
            >
              <View
                style={{
                  width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center",
                  ...(ticked[i]
                    ? { backgroundColor: t.mint, borderWidth: 1.5, borderColor: t.mode === "dark" ? t.mint : t.ink }
                    : { borderWidth: 2, borderColor: t.ghostBorder }),
                }}
              >
                {ticked[i] && <Ionicons name="checkmark" size={17} color={t.onMint} />}
              </View>
              <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 17, color: t.ink }}>{p}</Text>
            </Pressable>
          ))}
        </Card>

        <Mono style={{ marginTop: 18 }}>Remind me at</Mono>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
          {REMIND_OPTIONS.map((h) => {
            const on = h === remind
            return (
              <Pressable
                key={h}
                onPress={() => setRemind(h)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={{
                  paddingHorizontal: 16, height: 40, borderRadius: 20, justifyContent: "center",
                  borderWidth: 1.5, borderColor: on ? (t.mode === "dark" ? t.mint : t.ink) : t.ghostBorder,
                  backgroundColor: on ? t.mint : "transparent",
                }}
              >
                <Text style={{ fontFamily: font.bold, fontSize: 15, color: on ? t.onMint : t.ink }}>{timeLabel12(h)}</Text>
              </Pressable>
            )
          })}
        </View>
        <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted, marginTop: 10 }}>
          {remind <= EVENING_NUDGE_LATEST_REMIND
            ? `On the days it's due. Not done by then? One more at ${timeLabel12(EVENING_NUDGE)}.`
            : "On the days it's due."}
        </Text>
      </ScrollView>

      <View style={{ paddingHorizontal: space.gutter, paddingTop: 10, paddingBottom: 8 }}>
        <StartBar
          label={editing ? "Save" : "I'm in"}
          sub={all ? `Reminder at ${timeLabel12(remind)}` : `Tick the ${promises.length} to make the deal`}
          icon="checkmark"
          disabled={!all || saving}
          onPress={commit}
        />
      </View>
    </SafeAreaView>
  )
}
