import { useHeaderLeft } from "@/utils/blockTimer"
import { useEffect, useRef, useState } from "react"

// A block's rest shown as the header's timer pill (restyle canvas: "one
// timer per screen", the rest's clock in the top row; 4x4, spray wall,
// sequence). The workout hook still owns the rest (restTimeRemaining, its
// beeps, the pause): this only mirrors it in the pill. A new rest starts
// when `active` turns on or its length changes; tapping the pill pauses it.
export function useHeaderRest({ active, total, remaining, rest }: {
  active: boolean
  total: number
  remaining: number | null
  rest: { paused: boolean; toggle: () => void }
}) {
  const [clock, setClock] = useState({ start: 0, pausedAt: 0 })
  useEffect(() => {
    if (active) setClock({ start: Date.now(), pausedAt: 0 })
  }, [active, total])
  // The rest started over at the same length (the picked length tapped
  // again, another attempt logged during it): its time left jumps up, so the
  // pill starts over too. A pause and resume never raises it.
  const lastLeft = useRef<number | null>(null)
  useEffect(() => {
    const before = lastLeft.current
    lastLeft.current = remaining
    if (active && remaining != null && before != null && remaining > before) setClock({ start: Date.now(), pausedAt: 0 })
  }, [active, remaining])
  function toggle() {
    setClock((c) => (rest.paused
      ? { start: c.pausedAt ? c.start + (Date.now() - c.pausedAt) : c.start, pausedAt: 0 }
      : { ...c, pausedAt: Date.now() }))
    rest.toggle()
  }
  useHeaderLeft(
    active && (remaining ?? 0) > 0 && clock.start > 0
      ? { kind: "clock", total, startedAt: clock.start, paused: rest.paused, now: () => clock.pausedAt || Date.now(), toggle, tag: "Rest" }
      : null,
    1,
  )
}
