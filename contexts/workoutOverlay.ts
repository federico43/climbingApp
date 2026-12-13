import { createContext, useContext } from "react"

// Whether the workout overlay is up (also while minimised); false outside
// the WorkoutProvider (the sign-in screens). Screens under the overlay set
// their status bar text again when it closes, because the overlay set its
// own on top. Its own module (not WorkoutContext) so the paper pieces can
// read it without an import cycle.
export const WorkoutOverlayContext = createContext(false)

export function useWorkoutModalVisible(): boolean {
  return useContext(WorkoutOverlayContext)
}
