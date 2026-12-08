import { Body, Card, Mono, StartBar, TextField, usePaper } from "@/components/paper"
import { Chip, LinkText, Option, Question } from "@/components/project/GuideParts"
import { MovesStrip } from "@/components/project/MovesStrip"
import {
  goalMet, goalText, LESSON_CHIPS, MAX_NOTE, rememberChips, sessionEvidence,
  type Goal, type GuideState, type ProjectDef, type Reflection,
} from "@/utils/projectGuide"
import { Ionicons } from "@expo/vector-icons"
import { useState } from "react"
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native"

// The end of the session's project time (canvas P9 + P10, Federico
// 2026-12-07): was it a success (improved a move, found a beta you couldn't
// at the start), what to remember to get it next time, and the general
// lesson. Next session opens with the answers.

export function ProjectReflection({ project, state, goal, nextLabel, onSave }: {
  project: ProjectDef
  state: GuideState
  goal: Goal | null
  nextLabel: string
  onSave: (r: Omit<Reflection, "at">) => void
}) {
  const t = usePaper()
  const [step, setStep] = useState<"success" | "notes">("success")
  const [success, setSuccess] = useState<boolean | null>(null)
  const [remember, setRemember] = useState("")
  const [lesson, setLesson] = useState("")
  const evidence = sessionEvidence(state, project.moves)
  const met = goalMet(goal, state)
  const skip = () => onSave({ success, remember: "", lesson: "", skipped: true })

  if (step === "success") {
    return (
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} showsVerticalScrollIndicator={false}>
          <Question eyebrow="1 of 3 · how it went">Was today a success?</Question>
          <Card style={{ gap: 6 }}>
            <Mono>A success is</Mono>
            <Body size={15} style={{ lineHeight: 21 }}>You improved a move, or found a beta you couldn&apos;t find at the start of the session.</Body>
          </Card>
          <Card style={{ gap: 8 }}>
            <Mono>Today</Mono>
            <MovesStrip moves={state.moves} sent={state.sent} />
            {goal && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons name={met ? "checkmark-circle" : "ellipse-outline"} size={18} color={met ? t.mintText : t.label} />
                <Body weight={700} size={14.5}>Today&apos;s success: {goalText(goal, project.moves)}{met ? " · done" : ""}</Body>
              </View>
            )}
            {evidence.length > 0
              ? evidence.map((l, i) => <Body key={i} muted size={14.5}>{l}</Body>)
              : <Body muted size={14.5}>No goes logged on the project.</Body>}
          </Card>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Option center label="Yes, I improved" on={success === true} onPress={() => setSuccess(true)} style={{ flex: 1 }} />
            <Option center label="Not really" on={success === false} onPress={() => setSuccess(false)} style={{ flex: 1 }} />
          </View>
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 6, alignItems: "center" }}>
          <StartBar label="Next" sub="2 quick notes for next time" icon="arrow-forward" disabled={success == null} onPress={() => setStep("notes")} />
          <LinkText label="Skip the questions" onPress={skip} />
        </View>
      </View>
    )
  }

  const pickRemember = (c: string) => setRemember((v) => (v.startsWith(c) ? v : `${c}${v.replace(/^(Start|Move \d+): /, "")}`).slice(0, MAX_NOTE))
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Card style={{ gap: 10 }}>
          <Question eyebrow="2 of 3 · for next time">What do you need to remember to get it?</Question>
          <TextField
            value={remember}
            onChangeText={(v) => setRemember(v.slice(0, MAX_NOTE))}
            placeholder="e.g. Tension on the left foot at move 3"
            multiline
            accessibilityLabel="What do you need to remember to get it?"
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {rememberChips(state).map((c) => <Chip key={c} label={c.replace(/: $/, "")} on={remember.startsWith(c)} onPress={() => pickRemember(c)} />)}
          </View>
        </Card>
        <Card style={{ gap: 10 }}>
          <Question eyebrow="3 of 3 · the lesson">What do you take away from today?</Question>
          <TextField
            value={lesson}
            onChangeText={(v) => setLesson(v.slice(0, MAX_NOTE))}
            placeholder="e.g. Don't let the height scare me"
            multiline
            accessibilityLabel="What do you take away from today?"
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {LESSON_CHIPS.map((c) => <Chip key={c} label={c} on={lesson === c} onPress={() => setLesson(c)} />)}
          </View>
        </Card>
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 6, alignItems: "center" }}>
        <StartBar
          label="Save for next time"
          sub={`Next · ${nextLabel}`}
          icon="checkmark"
          onPress={() => onSave({ success, remember: remember.trim(), lesson: lesson.trim() })}
        />
        <LinkText label="Skip" onPress={() => onSave({ success, remember: remember.trim(), lesson: lesson.trim(), skipped: !remember.trim() && !lesson.trim() })} />
      </View>
    </KeyboardAvoidingView>
  )
}
