import type { TechniqueModuleId } from "@/utils/techniqueModules"

// Each technique module's demo clip, bundled with the app (assets/videos/) so
// it plays at once, with no download (Federico 2026-11-28: no waiting).
// Footwork: Federico's example of the rule on the wall, 29 s, no sound
// (720×1280 H.264, ~2.3 MB). To swap in an edited cut: replace the file and
// ship an EAS update (both channels).
const DEMOS: Partial<Record<TechniqueModuleId, number>> = {
  footwork: require("@/assets/videos/footwork-demo.mp4"),
}

export function techniqueDemo(id: TechniqueModuleId): number | null {
  return DEMOS[id] ?? null
}
