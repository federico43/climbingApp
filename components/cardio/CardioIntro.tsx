import { MonoLink } from "@/components/home/day/parts"
import { Options, StartBar } from "@/components/paper"
import { RichLine, SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { PaperSheet } from "@/components/paper/PaperSheet"
import { PaperScope } from "@/theme/paper/legacy"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { formatTime12, validDays, WEEKDAY_SHORT, type Weekday } from "@/utils/cardio"
import { useEffect, useState } from "react"
import { View } from "react-native"

// The jump rope cardio intro: why, how it works, how often, the athlete's
// days and reminder time, then the commitment. A sheet on the paper like
// the restyle's quick questions (canvas "App screens in the Home style"):
// each page's title, a light line with the key words heavy, the days and
// times as equal boxes, Next as the ink bar. With `daysOnly` it opens
// straight on the days page, to change days or time later.

const TIMES = ["06:00", "07:00", "08:00", "12:00", "17:00", "18:00", "19:00", "20:00"]

const INFO: { title: string; text: string }[] = [
  {
    title: "Now you can train cardio",
    text: "Jump rope builds *the aerobic base* that helps you recover between attempts and last through long sessions.",
  },
  {
    title: "A plan that adjusts itself",
    text: "Short rounds of rope. After each session you answer *4 quick questions* and the app decides: move up, repeat or go lighter.",
  },
  {
    title: "2 or 3 times a week",
    text: "*About 15 minutes*, never two days in a row. Every few weeks a lighter week protects your calves and shins.",
  },
]

// Part of the athlete workout flow: Paper Mint (theme/paper/legacy.tsx).
export function CardioIntro(props: React.ComponentProps<typeof CardioIntroSheet>) {
  return (
    <PaperScope>
      <CardioIntroSheet {...props} />
    </PaperScope>
  )
}

function CardioIntroSheet({ visible, daysOnly, hasTest = true, initialDays, initialTime, onClose, onCommit }: {
  visible: boolean
  daysOnly?: boolean
  /** The first session is the starting test (the coach didn't set a step). */
  hasTest?: boolean
  initialDays?: Weekday[]
  initialTime?: string
  onClose: () => void
  onCommit: (days: Weekday[], time: string) => Promise<void> | void
}) {
  const t = usePaper()
  const daysPage = INFO.length
  const [i, setI] = useState(0)
  const [days, setDays] = useState<Weekday[]>([])
  const [time, setTime] = useState("18:00")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!visible) return
    setI(daysOnly ? daysPage : 0)
    setDays(initialDays ?? [])
    setTime(initialTime ?? "18:00")
  }, [visible, daysOnly, initialDays, initialTime, daysPage])

  const ok = validDays(days)
  const toggle = (d: Weekday) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])

  async function commit() {
    setSaving(true)
    try { await onCommit(days, time) } finally { setSaving(false) }
  }

  const total = INFO.length + 2
  let title: string
  let content: React.ReactNode
  let button: { label: string; onPress: () => void; disabled?: boolean }
  if (i < INFO.length) {
    const p = INFO[i]
    title = p.title
    content = <RichLine text={p.text} />
    button = { label: "Next", onPress: () => setI(i + 1) }
  } else if (i === daysPage) {
    title = "Your days"
    content = (
      <>
        <RichLine text="Pick *2 or 3 days*, not back to back. We'll remind you that day." />
        <Options
          multi
          columns={7}
          options={WEEKDAY_SHORT.map((label, d) => ({ key: String(d), label }))}
          value={days.map(String)}
          onChange={(k) => toggle(Number(k) as Weekday)}
          label="Your days"
          style={{ marginTop: 18 }}
        />
        {days.length > 0 && !ok && <SettingHelp style={{ marginTop: 10 }}>2 or 3 days, with a rest day between them.</SettingHelp>}
        <SettingName style={{ marginTop: 24 }}>Reminder</SettingName>
        <Options
          columns={4}
          options={TIMES.map((x) => ({ key: x, label: formatTime12(x) }))}
          value={time}
          onChange={setTime}
          label="Reminder"
          style={{ marginTop: 10 }}
        />
      </>
    )
    button = daysOnly
      ? { label: saving ? "Saving…" : "Save", onPress: commit, disabled: !ok || saving }
      : { label: "Next", onPress: () => setI(i + 1), disabled: !ok }
  } else {
    title = "Your commitment"
    content = (
      <RichLine
        text={`*${days.length} sessions a week* (${[...days].sort((a, b) => a - b).map((d) => WEEKDAY_SHORT[d]).join(", ")}) for the next 6 weeks.${hasTest ? " Your first session is a short test that finds your starting point." : " Your coach already set your starting point."}`}
      />
    )
    button = { label: saving ? "Saving…" : "I'm in", onPress: commit, disabled: saving }
  }

  const footer = (
    <View style={{ gap: 14 }}>
      {!daysOnly && (
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 6 }}>
          {Array.from({ length: total }, (_, n) => (
            <View key={n} style={{ width: n === i ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: n === i ? t.ink : t.outline }} />
          ))}
        </View>
      )}
      <StartBar label={button.label} icon={i < total - 1 && !daysOnly ? "arrow-forward" : "checkmark"} onPress={button.onPress} disabled={button.disabled} />
      {i > 0 && !daysOnly && <MonoLink label="Back" onPress={() => setI(i - 1)} style={{ alignSelf: "center" }} />}
    </View>
  )

  return (
    <PaperSheet visible={visible} onClose={onClose} title={title} sub={daysOnly ? "Jump rope cardio" : `Jump rope cardio · ${i + 1} of ${total}`} footer={footer}>
      {content}
    </PaperSheet>
  )
}
