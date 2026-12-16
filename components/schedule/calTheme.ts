import { font } from "@/theme/paper/tokens"

// The class calendar on the paper (restyle batch 4a, 2026-12-12: it left
// its always-dark theme). Same keys as the old `C` palette so the screens
// swap one import. Mint fills (yours, today, now); mint as text or a line
// is `greenText` / `greenDeep` so it reads on the paper. Block states are
// told apart by fill, outline, dashes and hatching, never colour alone.
export const K = {
  bg: "#F2F1F0",            // paper
  surface: "#F2F1F0",       // sheets: the paper too
  surfaceHigh: "rgba(29,20,48,0.06)", // other classes, inputs
  popover: "#F2F1F0",
  openBg: "rgba(255,255,255,0.6)",    // a class you can join (ink outline)
  border: "rgba(29,20,48,0.12)",      // hairline
  hair2: "rgba(29,20,48,0.07)",
  textPrimary: "#1D1430",   // ink
  textSecondary: "#3D3644",
  textMuted: "#5E5866",
  label: "#4A3F55",
  green: "#8AD6A2",         // mint, as a fill
  greenDeep: "#2F9E63",     // mint lines (now, pending, pick)
  greenText: "#2A7A4E",     // mint as text on the paper
  onMint: "#1D1430",
  red: "#1D1430",           // no red: "running out" reads in ink (bold)
  yellow: "#2A7A4E",        // "waiting" reads mint (dashed), not yellow
  side: "#3A1572",
  past: "rgba(29,20,48,0.35)",
  ink: "#1D1430",
  onInk: "#F6F3ED",
  outline: "rgba(29,20,48,0.25)",
  dim: "rgba(29,20,48,0.4)",
} as const

export const KF = font

// iPad landscape and the web build: calendar plus a side panel, and sheets
// open as a panel on the right instead of from the bottom.
export const WIDE = 1000
