// A page the Home should turn to the next time it can: set by a tapped push
// (the "Coach feedback" push opens the Coach feedback page), taken by the
// Home once that page exists (components/home/day/DayHome.tsx).

export type HomePage = "feedback"

let pending: HomePage | null = null
const listeners = new Set<(p: HomePage) => void>()

export function setHomePageIntent(page: HomePage) {
  pending = page
  for (const cb of listeners) cb(page)
}

// An intent set before the Home mounted is handed over on subscribe.
export function subscribeHomePageIntent(cb: (p: HomePage) => void): () => void {
  listeners.add(cb)
  if (pending) cb(pending)
  return () => { listeners.delete(cb) }
}

export function takeHomePageIntent() {
  pending = null
}
