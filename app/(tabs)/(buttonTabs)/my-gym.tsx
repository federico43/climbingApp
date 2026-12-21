import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { ConsumeAuth } from "@/components/auth-context"
import { GymSetup } from "@/components/gym/GymSetup"
import { usePaper } from "@/components/paper"
import { HoldDot, PaperRow, SectionLabel, SettingHelp } from "@/components/paper/PaperRows"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { getUsers, type SprayWallRow } from "@/services/BoulderGraphService"
import { wallsOfGym } from "@/services/gyms"
import { font } from "@/theme/paper/tokens"
import { colourLabel } from "@/utils/boulderColours"
import { SOUL_GYM_NAME } from "@/utils/gymScale"
import { applyGymFromRow, useGym } from "@/utils/gymStore"
import { freshReads } from "@/utils/readCache"
import { useFocusEffect } from "@react-navigation/native"
import { useRouter } from "expo-router"
import { useCallback, useState } from "react"
import { ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

// Settings › My gym (docs/own-gym.md): the gym the athlete climbs at, its
// colours, their flash level and walls. Edit its colours (whoever built it),
// add a wall, or change gym. Only shown when the coach switched "Own gym" on.
type Open = { mode: "setup" } | { mode: "edit" } | { mode: "wall" } | null

export default function MyGymScreen() {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const styles = useSheet(stylesSheet)
  const router = useRouter()
  const { User } = ConsumeAuth()
  const gym = useGym()
  const [walls, setWalls] = useState<SprayWallRow[]>([])
  const [flash, setFlash] = useState<string | null>(null)
  const [open, setOpen] = useState<Open>(null)
  const userId = User?.$id ?? null
  const gymId = gym.gym?.id ?? null

  const load = useCallback(async () => {
    if (!userId) return
    const row: any = await getUsers(userId).catch(() => null)
    if (row) {
      setFlash(row.flashLevel ?? null)
      await applyGymFromRow(row)
    }
  }, [userId])

  useFocusEffect(useCallback(() => { load() }, [load]))
  useFocusEffect(useCallback(() => {
    if (!gymId) { setWalls([]); return }
    wallsOfGym(gymId).then(setWalls).catch(() => setWalls([]))
  }, [gymId]))

  const mine = !!gym.gym && gym.gym.ownerId === userId
  const name = gym.gym?.name ?? (gym.pending ? "Not set up yet" : SOUL_GYM_NAME)

  return (
    <ScreenGradient>
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <SubScreenHeader title="My gym" name="My gym" hero={name} l2={gym.gym ? `${gym.gym.colours.length} colours · ${walls.length} ${walls.length === 1 ? "wall" : "walls"}` : gym.pending ? "Set it up in 3 steps" : "Soul's colours and walls"} />
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
          {gym.pending ? (
            <PaperRow first name="Set up your gym" line="Colours first, then your spray wall." onPress={() => setOpen({ mode: "setup" })} />
          ) : (
            <>
              <SectionLabel>Colours</SectionLabel>
              {gym.gym ? (
                <View style={{ paddingTop: 10, gap: 8 }}>
                  {gym.gym.colours.map((c, i) => (
                    <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: t.muted, width: 20 }}>{String(i + 1).padStart(2, "0")}</Text>
                      <HoldDot color={c.swatch} size={14} />
                      <Text style={{ fontFamily: font.bold, fontSize: 17, color: t.ink }}>{c.name}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <SettingHelp>{"Soul Climbing's colours: Orange to Black."}</SettingHelp>
              )}
              <PaperRow first name="Your flash level" value={flash ? colourLabel(flash) : "Not set"} style={{ marginTop: 10 }} />
              {/* Only the athlete who built it (Federico 2026-12-21); the coach edits any gym from Settings › Gyms. */}
              {mine && <PaperRow name="Edit your gym" line="Its name, colours and their order. You built it, so only you and your coach can." onPress={() => setOpen({ mode: "edit" })} />}

              {gym.gym && (
                <>
                  <SectionLabel style={styles.group}>Spray walls</SectionLabel>
                  {walls.map((w, i) => <PaperRow key={w.$id} first={i === 0} name={w.name} line="Build a sequence on it" onPress={() => router.push("/(tabs)/(buttonTabs)/my-sequences" as any)} />)}
                  <PaperRow first={walls.length === 0} name="Add a wall" line="A photo of it, straight on." onPress={() => setOpen({ mode: "wall" })} />
                </>
              )}

              <SectionLabel style={styles.group}>Moving gym</SectionLabel>
              <PaperRow first name="Change gym" line="Pick another gym or build one. Your flash level keeps its place on the new colours." onPress={() => setOpen({ mode: "setup" })} />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
      {userId && (
        <GymSetup
          visible={!!open}
          userId={userId}
          flash={flash}
          edit={open?.mode === "edit" ? gym.gym : null}
          wallOnly={open?.mode === "wall" ? gym.gym : null}
          onSaved={() => freshReads()}
          onClose={() => {
            setOpen(null)
            load()
            if (gymId) wallsOfGym(gymId).then(setWalls).catch(() => {})
          }}
        />
      )}
    </ScreenGradient>
  )
}

const stylesSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  scroll: { paddingHorizontal: 24, paddingTop: 30 },
  group: { marginTop: 34 },
}))
