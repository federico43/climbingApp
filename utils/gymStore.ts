// The signed-in athlete's own gym on this phone (docs/own-gym.md): whether
// the coach switched it on, the gym they picked, and its colours. Applying
// it swaps the app's colour scale (utils/boulderColours.ts) and the walls /
// sequences shown (utils/gymScope.ts). A coach's phone stays on Soul unless
// their own row has the switch on. While the coach has an athlete's page open,
// that athlete's colours are used instead (viewAthleteScale).
// The last gym is kept on the phone, so colours are right before (or
// without) a connection.

import { getGym, type Gym } from "@/services/gyms"
import { setActiveScale, type BoulderLevelOption } from "@/utils/boulderColours"
import { effectiveGymId, gymAccessOn, gymScaleOptions, gymSetupPending, type GymFields } from "@/utils/gymScale"
import { setCurrentGymId } from "@/utils/gymScope"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useSyncExternalStore } from "react"

export interface GymState {
  access: boolean   // the coach's "Own gym" switch
  pending: boolean  // switched on, nothing picked yet: the setup task shows on Today
  gymId: string | null // the gym whose colours and walls apply (null = Soul's)
  gym: Gym | null
  version: number   // bumps on every change, so renders never serve a stale result
}

const CACHE_KEY = "own-gym:last"
let state: GymState = { access: false, pending: false, gymId: null, gym: null, version: 0 }
const listeners = new Set<() => void>()

// The athlete whose page the coach has open: their colours (null = Trepa's
// defaults), or undefined when no athlete's page is open.
let viewed: { scale: BoulderLevelOption[] | null } | undefined

// The open athlete's colours win over the signed-in user's own. The coach
// picks sequences from Soul's walls only (docs/own-gym.md), so the coach's
// own gym's walls stay out of an athlete's workout too.
function applyScale() {
  if (viewed) {
    setCurrentGymId(null)
    setActiveScale(viewed.scale)
    return
  }
  setCurrentGymId(state.gymId)
  setActiveScale(state.gym ? gymScaleOptions(state.gym.colours) : null)
}

// The coach opened an athlete's page (hooks/useAthleteScale.ts). No gym, or
// none set up yet → the default colours, whatever the coach's own gym is.
export function viewAthleteScale(gym: Gym | null): void {
  viewed = { scale: gym && gym.colours.length > 0 ? gymScaleOptions(gym.colours) : null }
  applyScale()
}

// The coach left it: back to their own colours.
export function clearAthleteScale(): void {
  viewed = undefined
  applyScale()
}

function set(next: Omit<GymState, "version">) {
  state = { ...next, version: state.version + 1 }
  applyScale()
  listeners.forEach((l) => l())
}

export function getGymState(): GymState {
  return state
}

// Before the users row is read (offline start): the last gym this phone had.
export async function restoreCachedGym(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY)
    if (!raw || state.version > 0) return
    const gym = JSON.parse(raw) as Gym
    if (gym?.id && Array.isArray(gym.colours)) set({ access: true, pending: false, gymId: gym.id, gym })
  } catch {}
}

function remember(gym: Gym | null) {
  ;(gym ? AsyncStorage.setItem(CACHE_KEY, JSON.stringify(gym)) : AsyncStorage.removeItem(CACHE_KEY)).catch(() => {})
}

// From a freshly read users row (sign-in, Home load). Any account whose own
// row has the switch on, a coach's too (Federico tests on his coach account,
// 2026-12-21); a coach with it off stays on Soul, like every other account.
export async function applyGymFromRow(row: GymFields | null | undefined): Promise<void> {
  if (!row) return
  const access = gymAccessOn(row)
  const pending = gymSetupPending(row)
  const gymId = effectiveGymId(row)
  if (!gymId) {
    if (state.access !== access || state.pending !== pending || state.gymId) set({ access, pending, gymId: null, gym: null })
    remember(null)
    return
  }
  // Same gym: show it now, refresh its colours quietly.
  const known = state.gym?.id === gymId ? state.gym : null
  if (!known || state.access !== access || state.pending !== pending || state.gymId !== gymId) {
    set({ access, pending, gymId, gym: known })
  }
  const gym = await getGym(gymId)
  if (!gym || gym.colours.length === 0) return
  if (state.gymId !== gymId) return
  const same = known && known.name === gym.name && JSON.stringify(known.colours) === JSON.stringify(gym.colours)
  if (!same) set({ access, pending, gymId, gym })
  remember(gym)
}

// Signed out: back to Soul.
export function resetGym(): void {
  viewed = undefined
  set({ access: false, pending: false, gymId: null, gym: null })
  remember(null)
}

// Right after the athlete picks or edits their gym (no read needed).
export function setMyGym(gym: Gym | null): void {
  set({ access: true, pending: false, gymId: gym?.id ?? null, gym })
  remember(gym)
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const snapshot = () => state

export function useGym(): GymState {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
