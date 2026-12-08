import { CardTitle, GhostButton, MintButton, Mono, usePaper } from "@/components/paper"
import { markNudged, sendRoutineNudge } from "@/services/routines"
import { font } from "@/theme/paper/tokens"
import { firstName, NUDGE_MAX, nudgeMessage, type BoardItem } from "@/utils/routines"
import { useEffect, useState } from "react"
import { Share, Text, TextInput, View } from "react-native"
import { RoutineSheet } from "./RoutineSheet"

// The coach's nudge (the canvas, board R4): a ready message to edit, sent as
// a push to the athlete's phone, or shared to WhatsApp (the share sheet,
// which also has Copy). Either way the board remembers when.

export function NudgeSheet({ item, onClose, onNudged }: {
  item: Pick<BoardItem, "routine" | "athleteName" | "group" | "noDeal"> | null
  onClose: () => void
  onNudged?: () => void
}) {
  const t = usePaper()
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const who = item ? firstName(item.athleteName) || "them" : ""

  useEffect(() => {
    if (!item) return
    setText(nudgeMessage(item))
    setResult(null)
  }, [item])

  async function push() {
    if (!item || !text.trim()) return
    setBusy(true)
    setResult(null)
    try {
      const reached = await sendRoutineNudge(item.routine.$id, text)
      if (reached > 0) {
        markNudged(item.routine.$id).catch(() => {})
        onNudged?.()
        setResult(`Sent to ${who}'s phone.`)
      } else {
        setResult(`${who} has no notifications on their phone. Send it on WhatsApp instead.`)
      }
    } catch (e: any) {
      setResult(e?.message ? `Couldn't send it: ${e.message}` : "Couldn't send it. Try WhatsApp.")
    } finally {
      setBusy(false)
    }
  }

  async function share() {
    if (!item || !text.trim()) return
    try {
      const r = await Share.share({ message: text.trim() })
      if (r.action === Share.sharedAction) {
        markNudged(item.routine.$id).catch(() => {})
        onNudged?.()
      }
    } catch {}
  }

  const cant = item?.group === "cant"
  return (
    <RoutineSheet
      visible={!!item}
      onClose={onClose}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <MintButton label={busy ? "Sending…" : "Send push"} icon="notifications-outline" disabled={busy || !text.trim()} onPress={push} />
          </View>
          <View style={{ flex: 1 }}>
            <GhostButton label="Copy for WhatsApp" icon="logo-whatsapp" disabled={!text.trim()} onPress={share} />
          </View>
        </View>
      }
    >
      <Mono>{cant ? `Message ${who}` : `Nudge ${who}`} · ready message</Mono>
      <CardTitle size={24}>{item ? `${item.routine.name.trim() || "Routine"}` : ""}</CardTitle>
      <TextInput
        value={text}
        onChangeText={(v) => setText(v.slice(0, NUDGE_MAX))}
        multiline
        maxLength={NUDGE_MAX}
        accessibilityLabel="Message"
        style={{
          minHeight: 96, backgroundColor: t.inputFill, borderRadius: 16, borderWidth: 1.5, borderColor: t.inputBorder,
          padding: 12, fontFamily: font.body, fontSize: 16, color: t.ink, textAlignVertical: "top",
        }}
      />
      {result && <Text style={{ fontFamily: font.bodyBold, fontSize: 14, color: t.textMuted }}>{result}</Text>}
    </RoutineSheet>
  )
}
