import { createContext, useContext, useEffect } from "react"

// Lets a block tell the workout host "the athlete has started me" so the host's
// time-constraint countdown begins on the block's Start (not on block entry,
// which would tick during the intro/ready screen). `start()` is idempotent per
// block — the host ignores repeat calls until the next block.
export type BlockTimerApi = { start: () => void }

export const BlockTimerContext = createContext<BlockTimerApi>({ start: () => {} })

export const useBlockTimer = () => useContext(BlockTimerContext)

// The workout's shared rest timer (hooks/WorkoutHook.tsx startRestTimer):
// lets the blocks that show it pause / resume it without threading props.
export type RestPauseApi = { paused: boolean; toggle: () => void }

export const RestPauseContext = createContext<RestPauseApi>({ paused: false, toggle: () => {} })

export const useRestPause = () => useContext(RestPauseContext)

// How far through the block the athlete is (0–1; null = the block doesn't
// say), so the workout's progress bar moves inside a long block — the S&C
// block reports it set by set (utils/scFlow.ts workoutProgress).
export const BlockProgressContext = createContext<(fraction: number | null) => void>(() => {})

/** Reports `fraction` to the workout's progress bar while the block is on screen. */
export function useReportBlockProgress(fraction: number | null) {
  const report = useContext(BlockProgressContext)
  useEffect(() => { report(fraction) }, [report, fraction])
  useEffect(() => () => report(null), [report])
}
