import { usePopupTurn } from "@/utils/popupTurn"
import { CheckinRow, saveCheckin } from "@/services/BoulderGraphService"
import { MonoText } from "@/components/home/day/parts"
import { StartBar } from "@/components/paper"
import { Options } from "@/components/paper/Options"
import { SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { PaperSheet } from "@/components/paper/PaperSheet"
import { useEffect, useState } from "react"
import { View } from "react-native"

const REST_LEVELS = ["1", "2", "3", "4", "5"] as const
type Rest = (typeof REST_LEVELS)[number]

interface Props {
  visible: boolean
  onDone: () => void
  // Dismiss without saving — e.g. the athlete taps the X to skip for now.
  // They can still fill it in later from Settings.
  onClose: () => void
  // Pre-fills the form when reopened after already checking in today (the
  // Settings entry point lets them revisit/correct it).
  initial?: CheckinRow | null
}

// Quick daily readiness check-in — how rested the athlete is and whether
// they've eaten — shown once per day before the Home screen content, and
// reachable any time after from Settings if they skipped it.
// Home style (restyle canvas, board "Daily check-in"): a sheet on the paper
// over Today; each question is a setting (name, one line of help) with
// equal options, and the ink Continue bar.
export function DailyCheckInModal({ visible, onDone, onClose, initial }: Props) {
  const [restRating, setRestRating] = useState<number | null>(null)
  const [ate, setAte] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!visible) return
    setRestRating(initial?.restRating ?? null)
    setAte(initial?.ate ?? null)
  }, [visible, initial])

  // Waits for any other pop-up (e.g. a feature intro) to close first.
  const shown = usePopupTurn(visible)
  const canSubmit = restRating != null && ate != null

  async function handleSubmit() {
    if (!canSubmit || saving) return
    setSaving(true)
    try {
      await saveCheckin(restRating!, ate!)
      onDone()
    } finally {
      setSaving(false)
    }
  }

  return (
    <PaperSheet
      visible={shown}
      onClose={onClose}
      title="How are you feeling today?"
      sub="Quick check-in before you train"
      footer={
        <StartBar
          label={saving ? "Saving…" : "Continue"}
          icon="arrow-forward"
          onPress={handleSubmit}
          disabled={!canSubmit || saving}
        />
      }
    >
      <SettingName style={{ marginTop: 30 }}>How well rested are you?</SettingName>
      <SettingHelp>1 is exhausted, 5 is fully rested.</SettingHelp>
      <Options<Rest>
        label="How well rested are you?"
        options={REST_LEVELS.map((n) => ({ key: n, label: n }))}
        value={restRating != null ? (String(restRating) as Rest) : null}
        onChange={(k) => setRestRating(Number(k))}
        style={{ marginTop: 12 }}
      />
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
        <MonoText size={9.5}>Exhausted</MonoText>
        <MonoText size={9.5}>Fully rested</MonoText>
      </View>

      <SettingName style={{ marginTop: 26 }}>Have you eaten today?</SettingName>
      <Options<"yes" | "no">
        label="Have you eaten today?"
        options={[{ key: "yes", label: "Yes" }, { key: "no", label: "Not yet" }]}
        value={ate == null ? null : ate ? "yes" : "no"}
        onChange={(k) => setAte(k === "yes")}
        style={{ marginTop: 12 }}
      />
    </PaperSheet>
  )
}
