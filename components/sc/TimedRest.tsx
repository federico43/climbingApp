import { usePauseClock } from "@/hooks/usePauseClock"
import { cue } from "@/services/scCues"
import { useHeaderLeft } from "@/utils/blockTimer"
import * as Haptics from "expo-haptics"
import { useEffect, useRef, useState } from "react"

/**
 * A rest inside an exercise (between warm-up holds, between test tries):
 * its time is the header's pill (tap = pause), the last 3 s tick and the
 * end beeps; `onDone` once, at the end. Over the block's rounds ring
 * (priority 1) while it runs.
 */
export function useTimedRest(secs: number, onDone: () => void) {
  const clock = usePauseClock()
  const [startedAt] = useState(() => Date.now())
  const doneRef = useRef(onDone)
  useEffect(() => { doneRef.current = onDone })
  const { now } = clock
  useEffect(() => {
    const end = startedAt + secs * 1000
    let last = -1
    let finished = false
    const id = setInterval(() => {
      const r = Math.max(0, Math.ceil((end - now()) / 1000))
      if (r !== last) {
        last = r
        if (r >= 1 && r <= 3) cue.tick()
      }
      if (r <= 0 && !finished) {
        finished = true
        clearInterval(id)
        cue.go()
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        doneRef.current()
      }
    }, 200)
    return () => clearInterval(id)
  }, [secs, startedAt, now])
  useHeaderLeft({ kind: "clock", total: secs, startedAt, paused: clock.paused, now: clock.now, toggle: clock.toggle, tag: "Rest" }, 1)
  return clock
}
