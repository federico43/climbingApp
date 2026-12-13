import { usePaper } from "@/components/paper"
import { useAuth } from "@/components/auth-context"
import { TaskRow, TaskSheet } from "@/components/SessionTasks"
import { openTasksIntro } from "@/components/SessionTasksIntro"
import { useSessionTasks } from "@/contexts/SessionTasksContext"
import { font } from "@/theme/paper/tokens"
import { canAdd, MAX_TASKS, removeTasks, type SessionTask } from "@/utils/sessionTasks"
import { useState } from "react"
import { Modal, Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { MonoLink, MonoText } from "./parts"

// Next-session tasks (rule 2026-12-08: athletes change them outside workouts
// too): the same rows and sheet as the old Home's card
// (components/SessionTasks.tsx), straight on the paper, no card. Since
// Upcoming Workouts (2026-12-12) they sit on the day card of each climbing
// workout coming up, the workouts that run them. Inside that card "How it
// works" must close it first (iOS shows one pop-up at a time): `onHowItWorks`.

export function DayTasks({ onHowItWorks = openTasksIntro }: { onHowItWorks?: () => void } = {}) {
  const t = usePaper()
  const { role } = useAuth()
  const insets = useSafeAreaInsets()
  const { list, update } = useSessionTasks()
  const [sheet, setSheet] = useState<{ task: SessionTask | null } | null>(null)
  if (role === "coach") return null
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <MonoText>{`Next session tasks · ${list.tasks.length} of ${MAX_TASKS}`}</MonoText>
        <Pressable onPress={onHowItWorks} hitSlop={10} accessibilityRole="button" accessibilityLabel="How next-session tasks work">
          <MonoText color={t.ink}>How it works</MonoText>
        </Pressable>
      </View>
      {list.tasks.length === 0 ? (
        <Text style={{ fontFamily: font.body, fontSize: 15, lineHeight: 21, color: t.muted, marginTop: 10 }}>
          Your project, or a movement you haven&apos;t figured out. It comes right after the warm-up.
        </Text>
      ) : (
        <View style={{ marginTop: 4 }}>
          {list.tasks.map((task, i) => (
            <TaskRow
              key={task.id}
              task={task}
              first={i === 0}
              onEdit={() => setSheet({ task })}
              onRemove={() => update((l) => removeTasks(l, [task.id], Date.now()))}
            />
          ))}
        </View>
      )}
      {canAdd(list) ? (
        <MonoLink label="Add a task" onPress={() => setSheet({ task: null })} style={{ marginTop: 12 }} />
      ) : (
        <Text style={{ fontFamily: font.body, fontSize: 13, color: t.muted, marginTop: 8 }}>Remove one to add another.</Text>
      )}
      <Modal visible={!!sheet} animationType="slide" onRequestClose={() => setSheet(null)}>
        {sheet && <TaskSheet task={sheet.task} onClose={() => setSheet(null)} insets={insets} />}
      </Modal>
    </View>
  )
}
