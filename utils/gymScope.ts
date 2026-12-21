// Which gym's walls and sequences this phone shows (docs/own-gym.md): null
// = Soul's. Set by utils/gymStore.ts from the signed-in user's row; read by
// the spray wall / sequence queries (services/BoulderGraphService.tsx). A
// coach's phone stays on Soul. No imports: both sides read it without a cycle.

let current: string | null = null

export function currentGymId(): string | null {
  return current
}

export function setCurrentGymId(id: string | null): void {
  current = id || null
}

// A wall or sequence row's gym (empty = Soul) is the one this phone shows.
export function inCurrentGym(gymId: string | null | undefined): boolean {
  return (gymId || null) === current
}
