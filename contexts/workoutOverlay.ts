import { createContext, useContext } from "react"

// Whether the workout overlay is up over this screen (also while minimised);
// false outside the WorkoutProvider (the sign-in screens) and inside the
// overlay itself. Screens under the overlay leave the status bar to it and
// set theirs again when it closes. Its own module (not WorkoutContext) so the
// paper pieces can read it without an import cycle.
export const WorkoutOverlayContext = createContext(false)

export function useWorkoutModalVisible(): boolean {
  return useContext(WorkoutOverlayContext)
}
