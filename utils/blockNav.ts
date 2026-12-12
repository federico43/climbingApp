import { createContext, useContext } from "react"

// Tells a block whether it's the workout's last one, so its "advance" button
// can read "Finish workout" instead of suggesting there's another block.
export const LastBlockContext = createContext(false)

// The next block's name, for the line under a block's last button
// ("Next · Project bouldering", restyle canvas 2026-12-12). Null on the last.
export const NextBlockNameContext = createContext<string | null>(null)

export const useNextBlockLabel = (label: string) =>
  useContext(LastBlockContext) ? "Finish workout" : label

/** "Next · Project bouldering", or null on the last block. */
export function useNextBlockSub(): string | null {
  const last = useContext(LastBlockContext)
  const name = useContext(NextBlockNameContext)
  return last || !name ? null : `Next · ${name}`
}
