import { usePaper } from "@/components/paper"
import type { MeltPaths } from "@/utils/meltShape"
import { useId } from "react"
import { Platform, View } from "react-native"
import Svg, { ClipPath, Defs, FeGaussianBlur, Filter, G, LinearGradient, Path, Rect, Stop } from "react-native-svg"

// The melt (canvas "MELT · la receta", docs/design-system.md §4): the mass
// in a violet → electric blue → ink gradient, darkest where it soaks into
// the name; a lilac haze outside it; a soft mint rim on its lower edges;
// mint threads falling like smoke; a dark blur where it touches the letters.
// The shapes come from utils/meltShape.ts, fitted to the name. Drawn with
// react-native-svg (its blur works on iOS and Android), so it ships in an
// EAS update; no native build.
//
// Android blurs a copy of the whole drawing per blurred layer, so the
// layers share their blurs and Android draws it at half size (the melt is
// soft anyway). iOS keeps the mass going far above the top, for the bounce
// of a pull-to-refresh.

const BODY: [number, string][] = [
  [0, "#7B35D5"], [0.11, "#7434D9"], [0.225, "#6A32E0"], [0.34, "#5C30E5"], [0.45, "#5132EB"], [0.56, "#4534EF"],
  [0.68, "#3B37F5"], [0.79, "#313BFB"], [0.885, "#262A9E"], [0.95, "#1E1A52"], [1, "#1C1530"],
]
const THREAD: [number, string, number][] = [[0, "#A9E2BE", 1], [0.65, "#8ED4A8", 1], [0.9, "#86BFB2", 0.55], [1, "#6E86C8", 0]]
const HAZE = "#8C72EA"
const CONTACT = "#1C1430"

const ANDROID = Platform.OS === "android"
const SCALE = ANDROID ? 0.5 : 1
const ABOVE = ANDROID ? 0 : 400

// `height`: how far down the drawing may reach (past the letters' top, for the rim's glow).
export function HeroMelt({ paths, width, height }: { paths: MeltPaths; width: number; height: number }) {
  const t = usePaper()
  const id = `m${useId().replace(/[^a-zA-Z0-9]/g, "")}`
  const url = (k: string) => `url(#${id}${k})`
  const h = height + ABOVE
  const blur = (k: string, std: number, pad = 60) => (
    <Filter id={`${id}${k}`} x={`-${pad}%`} y={`-${pad}%`} width={`${100 + pad * 2}%`} height={`${100 + pad * 2}%`}>
      <FeGaussianBlur stdDeviation={std} />
    </Filter>
  )
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ position: "absolute", left: 0, top: -ABOVE, width, height: h, opacity: t.meltOpacity }}
    >
      <Svg
        width={width * SCALE}
        height={h * SCALE}
        viewBox={`0 ${-ABOVE} ${width} ${h}`}
        style={SCALE !== 1 ? { transform: [{ scale: 1 / SCALE }], transformOrigin: "0 0" } : undefined}
      >
        <Defs>
          <LinearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={paths.bottom}>
            {BODY.map(([o, c]) => <Stop key={o} offset={o} stopColor={c} />)}
          </LinearGradient>
          <LinearGradient id={`${id}w`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={paths.bottom - 4}>
            {THREAD.map(([o, c, a]) => <Stop key={o} offset={o} stopColor={c} stopOpacity={a} />)}
          </LinearGradient>
          <ClipPath id={`${id}c`}>
            <Path d={paths.body} />
          </ClipPath>
          {blur("h", 10, 40)}
          {blur("s", 1.6, 20)}
          {blur("g", 6)}
          {blur("e", 2.4)}
          {blur("k", 6, 50)}
          {blur("r", 5, 40)}
          {blur("q", 1.5, 20)}
        </Defs>

        {/* Lilac haze outside the mass */}
        <Path d={paths.body} fill={HAZE} stroke={HAZE} strokeWidth={12} opacity={0.75} filter={url("h")} />
        {/* The mass */}
        <Path d={paths.body} fill={url("b")} filter={ANDROID ? undefined : url("s")} />
        {/* Smoke threads: a wide glow, then a thin core */}
        <G filter={url("g")} opacity={0.4}>
          {paths.threads.map((d, i) => <Path key={i} d={d} fill="none" stroke={url("w")} strokeWidth={12} strokeLinecap="round" />)}
        </G>
        <G filter={url("e")} opacity={0.8}>
          {paths.threads.map((d, i) => <Path key={i} d={d} fill="none" stroke={url("w")} strokeWidth={3.6} strokeLinecap="round" />)}
        </G>
        {/* Where it soaks into the letters */}
        <G filter={url("k")} opacity={0.8}>
          {paths.contacts.map((c, i) => <Rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} rx={10} fill={CONTACT} />)}
        </G>
        {/* The mint rim: a soft glow inside the mass, then the line */}
        <G clipPath={url("c")}>
          <G filter={url("r")} opacity={0.8}>
            {paths.rims.map((d, i) => <Path key={i} d={d} fill="none" stroke={t.meltRim} strokeWidth={16} strokeLinecap="round" />)}
          </G>
        </G>
        <G filter={url("q")}>
          {paths.rims.map((d, i) => <Path key={i} d={d} fill="none" stroke={t.meltRim} strokeWidth={6} strokeLinecap="round" />)}
        </G>
      </Svg>
    </View>
  )
}
