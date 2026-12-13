import { StartBar } from "@/components/paper/Buttons"
import { Options, type Option } from "@/components/paper/Options"
import { SettingName } from "@/components/paper/PaperRows"
import type { CardioAnswers, Effort, Pace, Pain, PainZone, Rest, StopReason } from "@/utils/cardio"
import { useState } from "react"
import { ScrollView, View } from "react-native"

// The 4 end-of-session questions (rest, pain, rhythm, effort) plus the two
// follow-ups: why they stopped, and where it hurt. They replace heart rate:
// the plan moves up, repeats or goes down from them (utils/cardio.ts).
// On the paper (restyle canvas, board "Jump rope: how did it go?"): each
// question's name, then its answers as equal boxes; Save pinned under them.

const REST: Option<Rest>[] = [
  { key: "plenty", label: "More than enough" },
  { key: "enough", label: "Just right" },
  { key: "short", label: "A bit short" },
  { key: "notRecovering", label: "I couldn't recover" },
]
const PAIN: Option<Pain>[] = [
  { key: "none", label: "None" },
  { key: "mild", label: "Mild discomfort" },
  { key: "pain", label: "Pain" },
]
const ZONE: Option<PainZone>[] = [
  { key: "calf", label: "Calf" },
  { key: "achilles", label: "Achilles" },
  { key: "shin", label: "Shin" },
  { key: "foot", label: "Foot" },
]
const PACE: Option<Pace>[] = [
  { key: "all", label: "Every series, no stops" },
  { key: "stopped1to2", label: "Stopped 1–2 times" },
  { key: "stoppedMany", label: "Stopped many times" },
]
const WHY: Option<StopReason>[] = [
  { key: "coordination", label: "The rope caught" },
  { key: "tired", label: "I was tired" },
]
const EFFORT: Option<Effort>[] = [
  { key: "easy", label: "Easy" },
  { key: "steady", label: "Steady" },
  { key: "mixed", label: "Hard and easy in turns" },
  { key: "allOut", label: "All out" },
]

function Question<T extends string>({ title, options, value, onPick, columns, first }: {
  title: string; options: Option<T>[]; value: T | undefined; onPick: (v: T) => void; columns?: number; first?: boolean
}) {
  return (
    <View style={{ marginTop: first ? 0 : 26 }}>
      <SettingName>{title}</SettingName>
      <Options options={options} value={value ?? null} onChange={onPick} columns={columns} label={title} style={{ marginTop: 10 }} />
    </View>
  )
}

export function CardioQuestions({ top, onDone, saving }: {
  /** The screen's top (close, "How did it go?"). */
  top: React.ReactNode
  onDone: (a: CardioAnswers) => void
  saving?: boolean
}) {
  const [rest, setRest] = useState<Rest>()
  const [pain, setPain] = useState<Pain>()
  const [zone, setZone] = useState<PainZone>()
  const [pace, setPace] = useState<Pace>()
  const [why, setWhy] = useState<StopReason>()
  const [effort, setEffort] = useState<Effort>()

  const needZone = pain === "pain"
  const needWhy = pace != null && pace !== "all"
  const ready = rest && pain && pace && effort && (!needZone || zone) && (!needWhy || why)

  return (
    <View style={{ flex: 1 }}>
      {top}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 26, paddingBottom: 24 }}>
        <Question first title="Rest between series" options={REST} value={rest} onPick={setRest} columns={2} />
        <Question title="Any pain?" options={PAIN} value={pain} onPick={setPain} />
        {needZone && <Question title="Where?" options={ZONE} value={zone} onPick={setZone} columns={2} />}
        <Question title="Did you keep the rhythm?" options={PACE} value={pace} onPick={setPace} columns={1} />
        {needWhy && <Question title="Why did you stop?" options={WHY} value={why} onPick={setWhy} />}
        <Question title="How hard did it feel?" options={EFFORT} value={effort} onPick={setEffort} columns={2} />
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 }}>
        <StartBar
          label={saving ? "Saving…" : "Save"}
          sub="Then what's next"
          icon="checkmark"
          disabled={!ready || saving}
          onPress={() => ready && onDone({
            rest: rest!, pain: pain!, pace: pace!, effort: effort!,
            stopReason: needWhy ? why ?? null : null, painZone: needZone ? zone ?? null : null,
          })}
        />
      </View>
    </View>
  )
}
