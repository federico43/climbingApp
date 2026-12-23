import { getGym, type Gym } from "@/services/gyms"
import { effectiveGymId, type GymFields } from "@/utils/gymScale"
import { clearAthleteScale, viewAthleteScale } from "@/utils/gymStore"
import { useFocusEffect } from "expo-router"
import { useCallback, useState } from "react"

// Gyms already read, so coming back to an athlete's page doesn't wait.
const known = new Map<string, Gym>()

const keyOf = (gym: Gym | null) => (gym ? JSON.stringify(gym.colours) : "default")

/**
 * The coach's athlete page in that athlete's boulder colours (docs/own-gym.md):
 * their own gym's, or the defaults when they have none. Applies while the
 * screen is focused and `athlete` is given; the coach's own colours come back
 * after. Returns null until the colours are ready, then a key that changes
 * with them: put it in the page's `key`, so it never shows the old names.
 */
export function useAthleteScale(athlete: ({ $id: string } & GymFields) | null): string | null {
  const id = athlete?.$id ?? null
  const gymId = effectiveGymId(athlete)
  const [applied, setApplied] = useState<{ id: string; key: string } | null>(null)

  useFocusEffect(useCallback(() => {
    if (!id) {
      setApplied(null)
      return
    }
    let cancelled = false
    const show = (gym: Gym | null) => {
      viewAthleteScale(gym)
      setApplied({ id, key: keyOf(gym) })
    }
    const cached = gymId ? known.get(gymId) ?? null : null
    if (!gymId || cached) show(cached)
    else viewAthleteScale(null)
    if (gymId) {
      // Read again even when known: the gym's colours may have been edited.
      getGym(gymId).then((gym) => {
        if (cancelled) return
        const usable = gym && gym.colours.length > 0 ? gym : null
        if (usable) known.set(gymId, usable)
        show(usable ?? cached)
      })
    }
    return () => {
      cancelled = true
      clearAthleteScale()
    }
  }, [id, gymId]))

  return applied && applied.id === id ? applied.key : null
}
