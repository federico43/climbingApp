import { paperSheet, useSheet } from "@/theme/paper/legacy"
import { ScreenGradient } from "@/components/ScreenGradient"
import { SubScreenHeader } from "@/components/SubScreenHeader"
import { BLOCK_LABELS, BlockType, blockFromLibraryRow } from "@/components/workoutBlocks"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import { BlockRow, listBlocks } from "@/services/BoulderGraphService"
import { OutlineButton } from "@/components/home/day/parts"
import { usePaper } from "@/components/paper"
import { GroupMark, PaperRow, SearchPill } from "@/components/paper/PaperRows"
import { font } from "@/theme/paper/tokens"
import { adaptationColor } from "@/utils/adaptations"
import { barTone } from "@/utils/timeColumn"
import { useFocusEffect, useRouter } from "expo-router"
import { useCallback, useState } from "react"
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native"
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context"

import { usePullRefresh } from "@/components/PullRefresh"
// Athlete-facing browse screen for the coach-published block library.
// Distinct from the video "Library" tab — this one lists every block the
// coach has saved, runnable individually as a one-block workout.
// Home style (restyle canvas, board "Workout library", 2026-12-12): a
// search pill, then each type as a mono label with its colour, its blocks
// as rows with an outlined Start.
export default function WorkoutLibraryScreen() {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const s = useSheet(sSheet)
  const router = useRouter()
  const workoutCtx = useWorkoutContext()
  const [blocks, setBlocks] = useState<BlockRow[]>([])
  const [loadingBlocks, setLoadingBlocks] = useState(true)
  const [blockSearch, setBlockSearch] = useState("")

  const loadBlocks = useCallback(() => {
    setLoadingBlocks(true)
    listBlocks()
      .then(setBlocks)
      .catch((e) => { console.error(e); setBlocks([]) })
      .finally(() => setLoadingBlocks(false))
  }, [])

  useFocusEffect(useCallback(() => { loadBlocks() }, [loadBlocks]))
  const pull = usePullRefresh(loadBlocks)

  function startBlock(row: BlockRow) {
    try {
      const block = blockFromLibraryRow(row)
      workoutCtx.openWorkout([block], row.name)
      router.back()
    } catch {
      Alert.alert("Couldn't start", "This block couldn't be loaded.")
    }
  }

  const filteredBlocks = (() => {
    const q = blockSearch.trim().toLowerCase()
    if (!q) return blocks
    return blocks.filter((b) =>
      b.name.toLowerCase().includes(q) ||
      (BLOCK_LABELS[b.type as BlockType] ?? "").toLowerCase().includes(q)
    )
  })()

  const groupedBlocks = (Object.keys(BLOCK_LABELS) as BlockType[])
    .map((type) => ({ type, rows: filteredBlocks.filter((b) => b.type === type) }))
    .filter((g) => g.rows.length > 0)

  return (
    <ScreenGradient>
      <SafeAreaView style={s.safe} edges={["top"]}>
        <SubScreenHeader title="Workout Library" name="Workout library" hero="Library" l2="Blocks from your coach" />

        {loadingBlocks ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={t.ink} />
        ) : (
          <ScrollView
            contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 40 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={pull}
          >
            {blocks.length > 0 && <SearchPill value={blockSearch} onChange={setBlockSearch} placeholder="Search blocks" />}
            {groupedBlocks.length === 0 ? (
              <Text style={[s.empty, { color: t.muted }]}>
                {blocks.length === 0 ? "No blocks yet. Check back soon." : "No blocks match your search."}
              </Text>
            ) : (
              groupedBlocks.map((g, gi) => (
                <View key={g.type} style={{ marginTop: gi ? 30 : 28 }}>
                  <GroupMark label={BLOCK_LABELS[g.type]} color={barTone(adaptationColor({ type: g.type }), true, t.mode === "dark")} />
                  {g.rows.map((row, i) => (
                    <PaperRow
                      key={row.$id}
                      first={i === 0}
                      pad={10}
                      name={row.name}
                      chevron={false}
                      right={<OutlineButton label="Start" icon="play" compact onPress={() => startBlock(row)} />}
                    />
                  ))}
                </View>
              ))
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </ScreenGradient>
  )
}

const sSheet = paperSheet(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  scroll: { paddingHorizontal: 24, paddingTop: 26 },
  empty: { fontFamily: font.body, fontSize: 14, marginTop: 28, textAlign: "center" },
}))
