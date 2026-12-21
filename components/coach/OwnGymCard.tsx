import { Mono, PaperSwitch, usePaper } from "@/components/paper"
import { HoldDot, SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { getGym, sendGymSetupNotification, setGymAccess, wallsOfGym, type Gym } from "@/services/gyms"
import type { AppUser } from "@/services/BoulderGraphService"
import { font } from "@/theme/paper/tokens"
import { effectiveGymId, gymAccessOn, SOUL_GYM_ID, SOUL_GYM_NAME } from "@/utils/gymScale"
import { useEffect, useState } from "react"
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native"

// On the athlete's "Their home" tab, under Home type (docs/own-gym.md,
// Federico 2026-12-21): "Own gym" on → the athlete gets a push and a "Set up
// your gym" task on Today; their colours, wall and sequences stay apart from
// Soul's. The status line says what they set up.
export function OwnGymCard({ athlete, onChanged }: { athlete: AppUser; onChanged?: () => void }) {
  const t = usePaper()
  const [on, setOn] = useState(() => gymAccessOn(athlete))
  const [saving, setSaving] = useState(false)
  const [sent, setSent] = useState(false)
  const [status, setStatus] = useState<{ gym: Gym | null; walls: number } | null>(null)
  const name = athlete.username || "this athlete"
  const gymId = effectiveGymId({ gymAccess: on ? "on" : "", gymId: athlete.gymId })
  const picked = on ? athlete.gymId || null : null

  useEffect(() => {
    setOn(gymAccessOn(athlete))
  }, [athlete.$id, athlete.gymAccess]) // eslint-disable-line react-hooks/exhaustive-deps -- reset when the athlete or the saved switch changes

  useEffect(() => {
    if (!gymId) { setStatus(null); return }
    let cancelled = false
    Promise.all([getGym(gymId), wallsOfGym(gymId).catch(() => [])])
      .then(([gym, walls]) => { if (!cancelled) setStatus({ gym, walls: walls.length }) })
      .catch(() => { if (!cancelled) setStatus({ gym: null, walls: 0 }) })
    return () => { cancelled = true }
  }, [gymId, athlete.$id])

  async function toggle(next: boolean) {
    if (saving) return
    setOn(next)
    setSaving(true)
    try {
      await setGymAccess(athlete.$id, next)
      if (next) push()
      onChanged?.()
    } catch (e: any) {
      setOn(!next)
      Alert.alert(
        "Couldn't change it",
        `${e?.message ?? "Unknown error"}\n\nCheck that the users table has the gymAccess column (scripts/gym/create-tables.mjs).`,
      )
    } finally {
      setSaving(false)
    }
  }

  function push() {
    sendGymSetupNotification(athlete.$id).then(() => setSent(true)).catch(() => {
      Alert.alert("Push not sent", "The switch is saved. Try “Send the push again” when you're online.")
    })
  }

  const summary = !on ? null
    : !picked ? `Not set up yet.${sent ? " Push sent." : ""}`
    : picked === SOUL_GYM_ID ? `${SOUL_GYM_NAME}: Soul's colours and walls.`
    : status?.gym ? `${status.gym.name} · ${status.gym.colours.length} colours · ${status.walls} ${status.walls === 1 ? "wall" : "walls"}`
    : "Loading their gym…"

  return (
    <View style={{ gap: 10, marginBottom: 18 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Mono>Own gym</Mono>
        {saving && <ActivityIndicator size="small" color={t.ink} />}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <SettingName>{`${name} climbs at their own gym`}</SettingName>
          <SettingHelp>
            {on
              ? "On: they set up their gym's colours and spray wall from Today. Their workouts use those colours."
              : "Off: they use Soul's colours and walls. On sends them a push to set up their gym."}
          </SettingHelp>
        </View>
        <PaperSwitch value={on} onValueChange={toggle} label="Own gym" disabled={saving} />
      </View>
      {summary && (
        <View style={{ borderTopWidth: 1, borderTopColor: t.hairline, paddingTop: 12, gap: 6 }}>
          <Mono>Status</Mono>
          <Text style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: t.ink }}>{summary}</Text>
          {status?.gym && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {status.gym.colours.map((c, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <HoldDot color={c.swatch} size={10} />
                  <Text style={{ fontFamily: font.body, fontSize: 13, color: t.muted }}>{c.name}</Text>
                </View>
              ))}
            </View>
          )}
          {status?.gym && (
            <SettingHelp style={{ marginTop: 0 }}>
              {`Grades you pick for ${name} are their colours by position: Orange is their 1st (${status.gym.colours[0]?.name}), Blue their 2nd (${status.gym.colours[1]?.name}), and so on.`}
            </SettingHelp>
          )}
          {!picked && (
            <Pressable onPress={push} accessibilityRole="button" accessibilityLabel="Send the push again" hitSlop={8} style={{ alignSelf: "flex-start", marginTop: 4 }}>
              <Text style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: 1.3, textTransform: "uppercase", textDecorationLine: "underline", color: t.ink }}>
                Send the push again
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}
