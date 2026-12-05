import { useBlockTimerAlert } from "@/hooks/useBlockTimerAlert"
import { usePauseClock } from "@/hooks/usePauseClock"
import { useEffect, useRef, useState } from "react"

// Countdown from `minutes` while `running`; calls onEnd once at zero. Beeps at
// zero, and notifies (as `label`) when it runs out with the app in the background.
// Pausable (`paused` / `toggle`); starting it again starts unpaused.
// Used by route exploration's timed parts and the technique module's spray wall.
export function useCountdown(minutes: number, running: boolean, label: string, onEnd: () => void) {
  const [left, setLeft] = useState(minutes * 60)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const clock = usePauseClock()
  const { now, reset } = clock
  useBlockTimerAlert(running ? clock.real(endsAt) : null, label)
  const onEndRef = useRef(onEnd)
  onEndRef.current = onEnd
  useEffect(() => {
    if (!running) return
    reset()
    const end = Date.now() + minutes * 60 * 1000
    setEndsAt(end)
    setLeft(minutes * 60)
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - now()) / 1000))
      setLeft(s)
      if (s === 0) { clearInterval(id); onEndRef.current() }
    }, 250)
    return () => { clearInterval(id); setEndsAt(null) }
  }, [running, minutes, now, reset])
  return { left, paused: clock.paused, toggle: left > 0 ? clock.toggle : undefined }
}
