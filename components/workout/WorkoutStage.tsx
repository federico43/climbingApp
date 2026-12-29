import { HeroMelt } from "@/components/home/day/HeroMelt"
import { usePageSize } from "@/components/home/day/pageSize"
import type { MeltPaths } from "@/utils/meltShape"
import { setStatusBarStyle } from "expo-status-bar"
import React, { createContext, useContext, useEffect, useState } from "react"
import { View } from "react-native"
import { usePaper } from "@/theme/paper/PaperThemeProvider"

// The workout's stage (restyle canvas, batch 2, 2026-12-12): the workout
// header sits on top and each block draws below it, but the melt that
// falls on a block's big name starts at the top of the screen, under the
// header and the status bar. So a block hands its melt to the stage, which
// draws it behind everything; the stage tells the block where its content
// starts on the screen (`contentTop`), so the name and its melt line up.
// While a melt shows, the status bar's text is light.

export interface StageMelt {
  key: string            // what it was made from: a new key redraws it
  paths: MeltPaths
  height: number
}

interface Stage {
  contentTop: number
  setMelt: (m: StageMelt | null) => void
}

const StageContext = createContext<Stage>({ contentTop: 0, setMelt: () => {} })

export const useStage = () => useContext(StageContext)

// Show this melt while the calling screen is up.
export function useStageMelt(melt: StageMelt | null) {
  const { setMelt } = useStage()
  const key = melt?.key ?? ""
  useEffect(() => {
    setMelt(melt)
    return () => setMelt(null)
    // Redraw only when what it's made from changes (the paths are new objects every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, setMelt])
}

export function WorkoutStage({ contentTop, preview = false, children }: {
  contentTop: number
  /** A drawing of the workout inside another screen: the status bar isn't its own. */
  preview?: boolean
  children: React.ReactNode
}) {
  const t = usePaper()
  const { width } = usePageSize()
  const [melt, setMelt] = useState<StageMelt | null>(null)
  const on = !!melt
  useEffect(() => {
    if (!preview) setStatusBarStyle(on ? "light" : t.mode === "dark" ? "light" : "dark", true)
  }, [preview, on, t.mode])
  useEffect(() => () => { if (!preview) setStatusBarStyle(t.mode === "dark" ? "light" : "dark", true) }, [preview, t.mode])
  return (
    <StageContext.Provider value={{ contentTop, setMelt }}>
      {melt && (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height: melt.height }}>
          <HeroMelt paths={melt.paths} width={width} height={melt.height} />
        </View>
      )}
      {children}
    </StageContext.Provider>
  )
}
