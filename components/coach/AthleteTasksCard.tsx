import { cardSheet } from "@/components/coach/styles"
import { TaskRow, TaskSheet } from "@/components/SessionTasks"
import { AthleteTasksScope, useSessionTasks } from "@/contexts/SessionTasksContext"
import type { AppUser } from "@/services/BoulderGraphService"
import { usePaperScope, useC, useSheet } from "@/theme/paper/legacy"
import { canAdd, MAX_TASKS, removeTasks, type SessionTask } from "@/utils/sessionTasks"
import { Ionicons } from "@expo/vector-icons"
import { useState } from "react"
import { Modal, Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// The athlete's next-session tasks (docs/session-tasks.md) on the coach's
// athlete page (Federico 2026-12-08: the coach sets and changes them too, not
// only the athlete inside a workout). The athlete's own rows and sheet, on
// their users.nextTasks; their phone picks the change up the next time Home
// loads, and runs the tasks right after the warm-up of their next workouts.

export function AthleteTasksCard({ athlete }: { athlete: AppUser }) {
  const [error, setError] = useState(false)
  return (
    <AthleteTasksScope athleteId={athlete.$id} raw={(athlete as any).nextTasks} onError={() => setError(true)}>
      <TasksBody name={athlete.username || "them"} error={error} clearError={() => setError(false)} />
    </AthleteTasksScope>
  )
}

function TasksBody({ name, error, clearError }: { name: string; error: boolean; clearError: () => void }) {
  const C = useC()
  const P = usePaperScope()
  const card = useSheet(cardSheet)
  const insets = useSafeAreaInsets()
  const { list, update } = useSessionTasks()
  // The sheet: which task (null = a new one), or closed.
  const [sheet, setSheet] = useState<{ task: SessionTask | null } | null>(null)
  const open = (task: SessionTask | null) => { clearError(); setSheet({ task }) }

  return (
    <View style={card.card}>
      <View style={card.headerRow}>
        <Text style={card.title}>Next session tasks</Text>
        <Text style={card.sub}>{`${list.tasks.length} of ${MAX_TASKS}`}</Text>
      </View>
      {list.tasks.length === 0 ? (
        <Text style={card.empty}>
          {`None yet. A project or a movement for ${name}: it runs right after the warm-up of their next workouts, until they close it.`}
        </Text>
      ) : (
        <View>
          {list.tasks.map((task, i) => (
            <TaskRow
              key={task.id}
              task={task}
              first={i === 0}
              onEdit={() => open(task)}
              onRemove={() => { clearError(); update((l) => removeTasks(l, [task.id], Date.now())) }}
            />
          ))}
        </View>
      )}
      {error && <Text style={[card.empty, { color: C.textPrimary }]}>Couldn&apos;t save it. Check the connection and try again.</Text>}
      {canAdd(list) ? (
        <Pressable
          style={({ pressed }) => [card.outlineBtn, { alignSelf: "flex-start" }, pressed && { opacity: 0.7 }]}
          onPress={() => open(null)}
          accessibilityRole="button"
          accessibilityLabel={`Add a task for ${name}`}
        >
          <Ionicons name="add" size={P ? 17 : 15} color={P ? P.ink : C.green} />
          <Text style={card.outlineBtnText}>Add a task</Text>
        </Pressable>
      ) : (
        <Text style={card.empty}>Remove one to add another.</Text>
      )}
      <Modal visible={!!sheet} animationType="slide" onRequestClose={() => setSheet(null)}>
        {sheet && <TaskSheet task={sheet.task} onClose={() => setSheet(null)} insets={insets} forName={name} />}
      </Modal>
    </View>
  )
}
