import { createContext, useContext } from "react"
import { useWindowDimensions } from "react-native"

// The size the Home's pages lay out in: the window, or a phone-sized frame
// (the coach's "Their home" tab draws the athlete's two pages at phone size,
// components/home/AthleteHomePreview.tsx).
export const PageFrameContext = createContext<{ width: number; height: number } | null>(null)

export function usePageSize(): { width: number; height: number } {
  const win = useWindowDimensions()
  const frame = useContext(PageFrameContext)
  return frame ?? { width: win.width, height: win.height }
}
