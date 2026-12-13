import { DemoVideo } from "@/components/DemoVideo"
import type { Slide } from "@/components/paper"
import type { TechniqueModule, TechniqueModuleId } from "@/utils/techniqueModules"

// Each technique module's demo clip, bundled with the app (assets/videos/) so
// it plays at once, with no download (Federico 2026-11-28: no waiting).
// Footwork: Federico's example of the rule on the wall, 26 s, no sound
// (720×960 H.264, ~2.2 MB). To swap in an edited cut: replace the file and
// ship an EAS update (both channels).
const DEMOS: Partial<Record<TechniqueModuleId, number>> = {
  footwork: require("@/assets/videos/footwork-demo.mp4"),
}

export function techniqueDemo(id: TechniqueModuleId): number | null {
  return DEMOS[id] ?? null
}

// A module's first-time slides (new → name → why → how), the demo clip on
// its "how" slide. They show in the workout preview before the first workout
// with the module (components/FeatureIntros.tsx; Federico 2026-12-08: a new
// feature's intro comes before the workout starts), and again from the block
// ("See the intro again", "Watch the example").
export function techniqueIntroSlides(module: TechniqueModule): Slide[] {
  const demo = techniqueDemo(module.id)
  return module.intro
    .filter((s) => !s.demo || demo != null)
    .map((s) => ({
      poster: s.poster, icon: s.icon as Slide["icon"], title: s.title, text: s.text,
      media: s.demo && demo != null ? <DemoVideo source={demo} label={`${module.name} example`} /> : undefined,
    }))
}
