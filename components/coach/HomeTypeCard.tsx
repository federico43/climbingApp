import { Mono, Options, usePaper } from "@/components/paper"
import { setHomeType, type AppUser } from "@/services/BoulderGraphService"
import { font } from "@/theme/paper/tokens"
import { HOME_TYPES, parseHomeType, type HomeType } from "@/utils/homeType"
import { useEffect, useState } from "react"
import { ActivityIndicator, Alert, Text, View } from "react-native"

// On the athlete's "Their home" tab: which Home this athlete sees (Federico
// 2026-12-21). Saved in users.homeType; their phone switches the next time
// Home loads (utils/homeTypeStore.ts).
export function HomeTypeCard({ athlete, onChanged }: { athlete: AppUser; onChanged?: (type: HomeType) => void }) {
  const t = usePaper()
  const [type, setType] = useState<HomeType>(() => parseHomeType(athlete.homeType))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setType(parseHomeType(athlete.homeType))
  }, [athlete.$id, athlete.homeType])

  async function pick(next: HomeType) {
    if (next === type || saving) return
    const prev = type
    setType(next)
    setSaving(true)
    try {
      await setHomeType(athlete.$id, next)
      onChanged?.(next)
    } catch (e: any) {
      setType(prev)
      Alert.alert(
        "Couldn't change their Home",
        `${e?.message ?? "Unknown error"}\n\nCheck that the users table has the homeType column (scripts/home-type/create-column.mjs).`,
      )
    } finally {
      setSaving(false)
    }
  }

  const name = athlete.username || "this athlete"
  return (
    <View style={{ gap: 10, marginBottom: 18 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Mono>Home type</Mono>
        {saving && <ActivityIndicator size="small" color={t.ink} />}
      </View>
      <Options
        label={`Which Home ${name} sees`}
        options={HOME_TYPES}
        value={type}
        onChange={pick}
      />
      <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.muted }}>
        {name} sees it the next time their Home loads.
      </Text>
    </View>
  )
}
