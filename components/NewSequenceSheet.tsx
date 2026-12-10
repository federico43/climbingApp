import { CreateSequenceModal } from "@/components/AthleteSequenceCreator"
import { useAuth } from "@/components/auth-context"
import { useWorkoutContext } from "@/contexts/WorkoutContext"
import { SprayRouteRow } from "@/services/BoulderGraphService"
import { Alert } from "react-native"

// Build a sequence, then try it now or find it later in Settings › My
// sequences. Opened from Settings › New sequence: the "+ Sequence" button
// left the home screen (Federico 2026-12-10).
export function NewSequenceSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { User } = useAuth()
  const workoutCtx = useWorkoutContext()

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

  if (!User) return null
  return (
    <CreateSequenceModal
      visible={visible}
      athleteId={User.$id}
      editing={null}
      onClose={onClose}
      onSaved={(route) => {
        Alert.alert("Sequence saved", "Find it any time in Settings › My sequences.", [
          { text: "OK", style: "cancel" },
          { text: "Try it now", onPress: () => tryOut(route) },
        ])
      }}
    />
  )
}
