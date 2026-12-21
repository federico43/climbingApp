import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { CreateSequenceModal } from "@/components/AthleteSequenceCreator"
import { ConsumeAuth } from "@/components/auth-context"
import { OutlineButton } from "@/components/home/day/parts"
import { StartBar, usePaper } from "@/components/paper"
import { MoreButton, PaperRow, RichLine, SectionLabel } from "@/components/paper/PaperRows"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import { deleteSprayRoute, getMySprayRoutes, SprayRouteRow } from "@/services/BoulderGraphService"
import { useFocusEffect } from "@react-navigation/native"
import { useCallback, useState } from "react"
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"
import { freshReads } from "@/utils/readCache"

// Settings › My sequences — the athlete's own spray-wall routes: try,
// edit, delete, or build a new one (Settings has a "New sequence" shortcut).
// Home style (restyle canvas, board "My sequences"): the newest one is the
// big name with "Try it now"; all of them are rows with ⋯ (Edit / Delete).
export default function MySequencesScreen() {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const styles = useSheet(stylesSheet)
  const { User } = ConsumeAuth()
  const workoutCtx = useWorkoutContext()
  const [sequences, setSequences] = useState<SprayRouteRow[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [modal, setModal] = useState<{ editing: SprayRouteRow | null } | null>(null)

  const load = useCallback(async () => {
    try {
      setSequences(await getMySprayRoutes(User!.$id))
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }, [User])

  useFocusEffect(
    useCallback(() => {
      if (!User) return
      load()
    }, [User, load])
  )


  function tryOut(route: SprayRouteRow) {
    workoutCtx.openWorkout(
      [{
        id: `sequence-${route.$id}`,
        type: "sequence",
        blockName: route.name,
        description: "",
        targetAttempts: 5,
        restTime: 120,
        routeId: route.$id,
        routeName: route.name,
        routeHolds: route.holds,
        startingVariation: "original",
      }],
      route.name,
    )
  }

  function confirmDelete(route: SprayRouteRow) {
    Alert.alert("Delete sequence", `Delete "${route.name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          try {
            await deleteSprayRoute(route.$id)
            setSequences((prev) => prev.filter((r) => r.$id !== route.$id))
          } catch (e: any) { Alert.alert("Error", e?.message ?? "Could not delete the sequence.") }
        },
      },
    ])
  }

  function openMenu(route: SprayRouteRow) {
    Alert.alert(route.name, undefined, [
      { text: "Edit", onPress: () => setModal({ editing: route }) },
      { text: "Delete", style: "destructive", onPress: () => confirmDelete(route) },
      { text: "Cancel", style: "cancel" },
    ])
  }

  // The newest sequence leads: its name is the big name and "Try it now" starts it.
  const sorted = [...sequences].sort((a, b) => b.$createdAt.localeCompare(a.$createdAt))
  const newest = sorted[0] ?? null
  const levelOf = (r: SprayRouteRow) => (r.level != null ? `Lvl ${r.level}` : null)

  return (
    <ScreenGradient>
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <SubScreenHeader
          title="My sequences"
          name="My sequences"
          hero={newest?.name ?? "My sequences"}
          l2={newest ? ["Newest", newest.level != null ? `Level ${newest.level}` : null].filter(Boolean).join(" · ") : loading ? "" : "Build your first one"}
          action={{ icon: "add", label: "New sequence", onPress: () => setModal({ editing: null }) }}
        />

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={t.ink} />
        ) : (
          <ScrollView
            contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={async () => {
                  setRefreshing(true)
                  freshReads()
                  try { await load() }
                  finally { setRefreshing(false) }
                }}
                tintColor={t.ink}
                colors={[t.mint]}
              />
            }
          >
            {newest ? (
              <>
                <StartBar label="Try it now" sub="5 tries · 2 min rest" onPress={() => tryOut(newest)} style={styles.start} />
                <SectionLabel style={styles.group}>All your sequences</SectionLabel>
                {sorted.map((route, i) => (
                  <PaperRow
                    key={route.$id}
                    first={i === 0}
                    name={route.name}
                    monoLine={[levelOf(route), "Tap to try"].filter(Boolean).join(" · ")}
                    onPress={() => tryOut(route)}
                    chevron={false}
                    right={<MoreButton onPress={() => openMenu(route)} label={`${route.name}: edit or delete`} />}
                  />
                ))}
              </>
            ) : (
              <View>
                <RichLine text="No sequences yet. *Build one on the spray wall* and try it here." />
                <OutlineButton label="New sequence" icon="add" onPress={() => setModal({ editing: null })} style={styles.emptyButton} />
              </View>
            )}
          </ScrollView>
        )}
      </SafeAreaView>

      {User && (
        <CreateSequenceModal
          visible={modal !== null}
          athleteId={User.$id}
          editing={modal?.editing ?? null}
          onClose={() => setModal(null)}
          onSaved={(route) => {
            setSequences((prev) => {
              const exists = prev.some((r) => r.$id === route.$id)
              return exists ? prev.map((r) => (r.$id === route.$id ? route : r)) : [route, ...prev]
            })
          }}
        />
      )}
    </ScreenGradient>
  )
}

const stylesSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  scroll: { paddingHorizontal: 24, paddingTop: 28 },
  start: { marginHorizontal: -8 },
  group: { marginTop: 40 },
  emptyButton: { alignSelf: "flex-start", marginTop: 20 },
}))
