import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { ConsumeAuth } from "@/components/auth-context"
import { GymSetup } from "@/components/gym/GymSetup"
import { OutlineButton } from "@/components/home/day/parts"
import { usePaper } from "@/components/paper"
import { HoldDot, SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { getAllSprayWalls, getAthletes, type AppUser, type SprayWallRow } from "@/services/BoulderGraphService"
import { deleteGym, listAllGyms, type Gym } from "@/services/gyms"
import { applyGymFromRow } from "@/utils/gymStore"
import { freshReads } from "@/utils/readCache"
import { useFocusEffect } from "@react-navigation/native"
import { useCallback, useState } from "react"
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

// Settings › Gyms, coach only (docs/own-gym.md, Federico 2026-12-21: "a
// place where the coach can edit, delete all gyms"). Every gym athletes
// built, who climbs there, who built it, and its walls. Edit opens the
// colours page; Delete sends its climbers back to "Set up your gym".

interface GymInfo {
  gym: Gym
  climbers: AppUser[]
  owner: string | null
  walls: number
}

export default function GymsScreen() {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const styles = useSheet(stylesSheet)
  const { User, role } = ConsumeAuth()
  const [list, setList] = useState<GymInfo[] | null>(null)
  const [editing, setEditing] = useState<Gym | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    try {
      const [gyms, users, walls] = await Promise.all([
        listAllGyms(),
        getAthletes().catch(() => [] as AppUser[]),
        getAllSprayWalls().catch(() => [] as SprayWallRow[]),
      ])
      setList(gyms.map((gym) => ({
        gym,
        climbers: users.filter((u: any) => u.gymId === gym.id),
        owner: users.find((u) => u.$id === gym.ownerId)?.username ?? null,
        walls: walls.filter((w) => w.gymId === gym.id).length,
      })))
    } catch (e: any) {
      setList([])
      Alert.alert("Couldn't load the gyms", e?.message ?? "Check your connection and try again.")
    }
  }, [])

  useFocusEffect(useCallback(() => { load() }, [load]))

  async function refresh() {
    setRefreshing(true)
    freshReads()
    await load()
    setRefreshing(false)
  }

  function confirmDelete(info: GymInfo) {
    const n = info.climbers.length
    const who = n === 0
      ? "Nobody climbs there."
      : `${info.climbers.map((u) => u.username).join(", ")} ${n === 1 ? "climbs" : "climb"} there and will get "Set up your gym" again.`
    Alert.alert(`Delete ${info.gym.name}?`, `${who} Its walls and sequences are hidden, not deleted.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setBusy(info.gym.id)
          try {
            await deleteGym(info.gym.id, info.climbers.map((u) => u.$id))
            // The coach's own phone was there (testing): back to setup.
            const me = info.climbers.find((u) => u.$id === User?.$id)
            if (me) await applyGymFromRow({ ...(me as any), gymId: "" })
            await load()
          } catch (e: any) {
            Alert.alert("Couldn't delete the gym", `${e?.message ?? "Unknown error"}\n\nIf it says "not authorized", run scripts/gym/create-tables.mjs --apply once more.`)
          } finally {
            setBusy(null)
          }
        },
      },
    ])
  }

  if (role !== "coach") return null

  return (
    <ScreenGradient>
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <SubScreenHeader title="Gyms" name="Gyms" hero="Gyms" l2={list ? `${list.length} ${list.length === 1 ? "gym" : "gyms"} built by athletes` : "Loading"} />
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        >
          <SettingHelp>{"Soul Climbing isn't listed: its colours are the app's own. Editing a gym changes it for everyone who climbs there."}</SettingHelp>
          {list === null ? (
            <ActivityIndicator style={{ marginTop: 30 }} color={t.mintDeep} />
          ) : list.length === 0 ? (
            <SettingHelp style={{ marginTop: 24 }}>No gyms yet. They show here once an athlete builds one.</SettingHelp>
          ) : (
            list.map((info, i) => (
              <View key={info.gym.id} style={[styles.gym, { borderTopColor: t.hairline }, i === 0 && { marginTop: 18 }]}>
                <SettingName>{info.gym.name}</SettingName>
                <View style={styles.dots}>
                  {info.gym.colours.map((c, k) => <HoldDot key={k} color={c.swatch} size={14} />)}
                </View>
                <SettingHelp>{gymLine(info)}</SettingHelp>
                <View style={styles.actions}>
                  <OutlineButton label="Edit" icon="create-outline" onPress={() => setEditing(info.gym)} disabled={!!busy} style={styles.half} />
                  <OutlineButton label={busy === info.gym.id ? "Deleting…" : "Delete"} icon="trash-outline" onPress={() => confirmDelete(info)} disabled={!!busy} style={styles.half} />
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </SafeAreaView>
      {User && (
        <GymSetup
          visible={!!editing}
          userId={User.$id}
          flash={null}
          edit={editing}
          admin
          onSaved={() => freshReads()}
          onClose={() => { setEditing(null); load() }}
        />
      )}
    </ScreenGradient>
  )
}

function gymLine(info: GymInfo): string {
  const n = info.climbers.length
  const climbers = n === 0 ? "Nobody climbs there" : `${info.climbers.map((u) => u.username).join(", ")}`
  const parts = [
    `${info.gym.colours.length} colours`,
    `${info.walls} ${info.walls === 1 ? "wall" : "walls"}`,
    info.owner ? `built by ${info.owner}` : null,
  ].filter(Boolean)
  return `${climbers}. ${parts.join(" · ")}.`
}

const stylesSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  scroll: { paddingHorizontal: 24, paddingTop: 30 },
  gym: { paddingVertical: 18, borderTopWidth: StyleSheet.hairlineWidth },
  dots: { flexDirection: "row", gap: 6, marginTop: 8, marginBottom: 6, flexWrap: "wrap" },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  half: { flex: 1, justifyContent: "center" },
}))
