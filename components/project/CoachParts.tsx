import { hexAlpha } from "@/components/paper/Cards"
import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import type { Sentence } from "@/utils/projectCoach"
import type { Wall } from "@/utils/projects"
import React from "react"
import { Pressable, StyleProp, Text, TextStyle, View, ViewStyle } from "react-native"
import Svg, { Circle, Path } from "react-native-svg"

// Shared pieces of the Project bouldering screens (Federico's design
// 2026-12-08): stroke icons drawn from the design's paths, the eyebrow and
// title, the two big bars (ink "Choose your project", mint "Next block"),
// sentences with a highlighted part, the wall-angle drawings.

export const ICON = {
  film: "M3 7h12v10H3z M15 11l6-3v8l-6-3",
  camera: "M5 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z M16 10.5l5-3v9l-5-3z",
  move: "M6 18a3 3 0 1 0 0.01 0 M18 6a3 3 0 1 0 0.01 0 M8 16 C 10 10, 13 8, 16 7",
  eye: "M2 12 Q 12 3 22 12 Q 12 21 2 12 Z M12 9.5a2.5 2.5 0 1 0 0.01 0",
  key: "M10 14a4 4 0 1 1 3-3 l7 7 M17 15l2-2",
  check: "M5 12.5l4.5 4.5L19 7.5",
  link: "M3 18l5-6 5 3 8-9",
  fall: "M12 4v13 M6 12l6 6 6-6",
  flag: "M6 21V4 M6 4l12 4-12 4",
  plan: "M4 8h12l-3-3 M20 16H8l3 3",
  wait: "M6 12h.01 M12 12h.01 M18 12h.01",
  beta: "M4 7h11l-3-3M20 17H9l3 3",
  adjust: "M5 6h14M5 12h14M5 18h14M9 4v4M15 10v4M11 16v4",
  nextMove: "M5 12h12M13 6l6 6-6 6",
  fromStart: "M4 20h16M8 20V9l4-4 4 4v11",
  log: "M5 4h11l3 3v13H5z M9 10h6M9 14h6",
  arrow: "M5 12h14M13 6l6 6-6 6",
  chevron: "M9 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  search: "M16 16l4 4 M11 4.5a6.5 6.5 0 1 0 0.01 0",
  down: "M6 9l6 6 6-6",
  close: "M6 6l12 12M18 6L6 18",
  play: "M8 5.5v13l10-6.5z",
} as const
export type IconKey = keyof typeof ICON

export function StrokeIcon({ name, size = 22, color, width = 2, fill }: { name: IconKey; size?: number; color: string; width?: number; fill?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={ICON[name]} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" fill={fill ? color : "none"} />
    </Svg>
  )
}

export function Eyebrow({ text, mint, style }: { text: string; mint?: boolean; style?: StyleProp<TextStyle> }) {
  const t = usePaper()
  return (
    <Text
      style={[{ fontFamily: font.mono, fontSize: 10.5, lineHeight: 14, letterSpacing: 1.5, textTransform: "uppercase", color: mint ? t.mintText : t.label }, style]}
      numberOfLines={1}
    >
      {text}
    </Text>
  )
}

// The screen's title: condensed, uppercase, no chromatic shadow (that's only
// for the block's poster).
export function CoachTitle({ children, size = 40, style }: { children: string; size?: number; style?: StyleProp<TextStyle> }) {
  const t = usePaper()
  return (
    <Text
      accessibilityRole="header"
      style={[{ fontFamily: font.poster, fontSize: size, lineHeight: size * 0.92, letterSpacing: -0.4, textTransform: "uppercase", color: t.ink, paddingTop: 2 }, style]}
    >
      {children}
    </Text>
  )
}

// "Next time, *start with move 4*." — the highlighted part bold on a mint marker.
export function HiSentence({ s, size, lineHeight, style }: { s: Sentence; size: number; lineHeight: number; style?: StyleProp<TextStyle> }) {
  const t = usePaper()
  return (
    <Text style={[{ fontFamily: font.body, fontSize: size, lineHeight, color: t.ink, letterSpacing: -0.3 }, style]}>
      {s.pre}
      <Text style={{ fontFamily: font.bold, backgroundColor: hexAlpha(t.mint, t.mode === "dark" ? 0.4 : 0.75) }}>{s.hi}</Text>
      {s.post}
    </Text>
  )
}

// The ink bar at the bottom of the start screens: "Choose your project",
// "Start project" (80 high, a mint circle at the end).
export function InkBar({ label, sub, icon = "arrow", onPress, style }: {
  label: string; sub?: string; icon?: "arrow" | "play"; onPress: () => void; style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={sub ? `${label}, ${sub}` : label} onPress={onPress} style={style}>
      {({ pressed }) => (
        <View
          style={{
            height: 80, borderRadius: 40, backgroundColor: t.ink, flexDirection: "row", alignItems: "center",
            paddingLeft: 28, paddingRight: 10, gap: 12, transform: [{ scale: pressed ? 0.98 : 1 }],
          }}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontFamily: font.bold, fontSize: 22, lineHeight: 26, color: t.paper }} numberOfLines={1}>{label}</Text>
            {!!sub && (
              <Text style={{ fontFamily: font.mono, fontSize: 11, lineHeight: 14, letterSpacing: 1.5, color: t.paper, opacity: 0.7, textTransform: "uppercase" }} numberOfLines={1}>
                {sub}
              </Text>
            )}
          </View>
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: t.mint, borderWidth: 2, borderColor: t.paper, alignItems: "center", justifyContent: "center" }}>
            <StrokeIcon name={icon} size={22} color="#121014" width={2.5} fill={icon === "play"} />
          </View>
        </View>
      )}
    </Pressable>
  )
}

// The mint bar with a hard offset: "Let's go", "Next block".
export function MintBar({ label, onPress, style }: { label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[{ height: 78 }, style]}>
      {({ pressed }) => (
        <View style={{ height: 72 }}>
          <View style={{ position: "absolute", left: 0, right: 0, top: 6, height: 72, borderRadius: 36, backgroundColor: dark ? "#2F9E63" : t.ink }} />
          <View
            style={{
              height: 72, borderRadius: 36, backgroundColor: t.mint, flexDirection: "row", alignItems: "center",
              justifyContent: "space-between", paddingLeft: 28, paddingRight: 10, transform: [{ translateY: pressed ? 4 : 0 }],
            }}
          >
            <Text style={{ fontFamily: font.bold, fontSize: 20, color: "#121014" }} numberOfLines={1}>{label}</Text>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "#121014", alignItems: "center", justifyContent: "center" }}>
              <StrokeIcon name="arrow" size={22} color="#8AD6A2" width={2.5} />
            </View>
          </View>
        </View>
      )}
    </Pressable>
  )
}

// The green circle with a hard offset: Film, Step back, End now. Also a Free
// session's Film button (components/ActiveScreen.tsx), at the size its screen
// has room for; the icon and the word scale with it.
export function BigCircle({ size, label, caption, film, onPress }: { size: number; label: string; caption?: string | null; film: boolean; onPress: () => void }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  const small = size < 100
  const word = size >= 180 ? 40 : small ? 18 : 34
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={caption ? `${label}, ${caption}` : label} style={{ width: size, height: size + 6 }}>
      {({ pressed }) => (
        <>
          <View style={{ position: "absolute", top: 6, width: size, height: size, borderRadius: size / 2, backgroundColor: dark ? "#2F9E63" : t.ink }} />
          <View
            style={{
              width: size, height: size, borderRadius: size / 2, backgroundColor: t.mint, alignItems: "center", justifyContent: "center",
              gap: size >= 180 ? 10 : small ? 1 : 6, transform: [{ translateY: pressed ? 4 : 0 }],
            }}
          >
            {film && <StrokeIcon name="camera" size={size >= 180 ? 40 : small ? 24 : 34} color="#121014" />}
            <Text
              maxFontSizeMultiplier={small ? 1.1 : undefined}
              style={{ fontFamily: font.poster, fontSize: word, lineHeight: word * 0.95, color: "#121014", textTransform: "uppercase", textAlign: "center", paddingTop: small ? 2 : 4 }}
            >
              {label}
            </Text>
            {!!caption && <Text style={{ maxWidth: 150, fontFamily: font.body, fontSize: 15, lineHeight: 19, color: "#121014", textAlign: "center" }}>{caption}</Text>}
          </View>
        </>
      )}
    </Pressable>
  )
}

// Slab / vertical / overhang, as on the design's wall-angle tiles.
const WALL_PATH: Record<Wall, { d: string; cx: number; cy: number }> = {
  slab: { d: "M38 44L22 6", cx: 40, cy: 26 },
  vertical: { d: "M28 44V6", cx: 40, cy: 26 },
  overhang: { d: "M20 44L44 6", cx: 50, cy: 32 },
}

// `color` draws it in one colour (e.g. ink on a picked mint tile in dark mode).
export function WallDrawing({ wall, width = 64, hold = true, stroke = 4, color }: { wall: Wall; width?: number; hold?: boolean; stroke?: number; color?: string }) {
  const t = usePaper()
  const w = WALL_PATH[wall] ?? WALL_PATH.vertical
  const ink = color ?? t.ink
  const ground = color ? hexAlpha(color, 0.6) : t.mode === "dark" ? "rgba(241,236,228,0.5)" : "#625B6C"
  return (
    <Svg width={width} height={(width * 48) / 64} viewBox="0 0 64 48" fill="none">
      <Path d="M4 44h56" stroke={ground} strokeWidth={stroke / 2} strokeLinecap="round" />
      <Path d={w.d} stroke={ink} strokeWidth={stroke} strokeLinecap="round" />
      {hold && <Circle cx={w.cx} cy={w.cy} r={4} fill={ink} />}
    </Svg>
  )
}

// A hold-colour dot; black gets a ring so it shows on dark paper.
export function ColourDot({ hex, size = 10 }: { hex: string; size?: number }) {
  const t = usePaper()
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2, backgroundColor: hex,
        borderWidth: 1, borderColor: t.mode === "dark" ? "rgba(241,236,228,0.35)" : "rgba(18,16,20,0.18)",
      }}
    />
  )
}
