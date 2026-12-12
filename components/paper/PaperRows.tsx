import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import React from "react"
import { Pressable, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native"

// The pieces every screen in the Home style is made of (canvas "App screens
// in the Home style", 2026-12-12): rows straight on the paper split by
// hairlines (no cards), a mono label over each group, a section head with an
// ink rule, a setting's name and its one line of help (docs/design-system.md
// §5 "Forms and coach cards"), a dot in a hold colour.

// A mono label over a group of rows ("TRAINING", "THIS WEEK").
export function SectionLabel({ children, right, color, style }: {
  children: string
  right?: React.ReactNode
  color?: string
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }, style]}>
      <Text accessibilityRole="header" style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: color ?? t.muted, flexShrink: 1 }}>
        {children}
      </Text>
      {right}
    </View>
  )
}

// A section head: mono ink label over a 1.5 pt ink rule.
export function SectionRule({ children, right, style }: { children: string; right?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  return (
    <View style={[{ paddingBottom: 8, borderBottomWidth: 1.5, borderBottomColor: t.ink, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }, style]}>
      <Text accessibilityRole="header" style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: t.ink }}>{children}</Text>
      {right}
    </View>
  )
}

// One row on the paper: an optional piece on the left, the name (17/800),
// one line under it (13 muted, or mono), a mono value and/or a piece on the
// right, a chevron when it opens something. A hairline above it unless it's
// the first of its group.
export function PaperRow({
  name, line, monoLine, value, onPress, chevron, left, right, first, nameSize = 17, nameColor, lineColor, nameLines = 1, lineLines = 2,
  accessibilityLabel, style, pad = 14,
}: {
  name: string
  line?: string | null
  monoLine?: string | null
  value?: string | null
  onPress?: () => void
  chevron?: boolean
  left?: React.ReactNode
  right?: React.ReactNode
  first?: boolean
  nameSize?: number
  nameColor?: string
  lineColor?: string
  nameLines?: number
  lineLines?: number
  accessibilityLabel?: string
  style?: StyleProp<ViewStyle>
  pad?: number
}) {
  const t = usePaper()
  const showChevron = chevron ?? !!onPress
  const body = (pressed: boolean) => (
    <View
      style={[
        {
          flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: pad,
          borderTopWidth: first ? 0 : 1, borderTopColor: t.hairline, opacity: pressed ? 0.6 : 1,
        },
        style,
      ]}
    >
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={nameLines} style={{ fontFamily: font.bold, fontSize: nameSize, lineHeight: Math.round(nameSize * 1.24), color: nameColor ?? t.ink }}>
          {name}
        </Text>
        {!!line && (
          <Text numberOfLines={lineLines} style={{ marginTop: 2, fontFamily: font.body, fontSize: 13, lineHeight: 17, color: lineColor ?? t.muted }}>
            {line}
          </Text>
        )}
        {!!monoLine && (
          <Text numberOfLines={lineLines} style={{ marginTop: 4, fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: lineColor ?? t.muted }}>
            {monoLine}
          </Text>
        )}
      </View>
      {!!value && (
        <Text numberOfLines={1} style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: t.muted, maxWidth: "45%" }}>
          {value}
        </Text>
      )}
      {right}
      {showChevron && <Ionicons name="chevron-forward" size={18} color={t.muted} />}
    </View>
  )
  if (!onPress) return body(false)
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? [name, line, value].filter(Boolean).join(", ")}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  )
}

// A setting: its name (17/800) and one line that says what the current
// choice does (13 muted); the control goes under it (§5).
export function SettingName({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const t = usePaper()
  return <Text style={[{ fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: t.ink }, style]}>{children}</Text>
}
export function SettingHelp({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const t = usePaper()
  return <Text style={[{ marginTop: 4, fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.muted }, style]}>{children}</Text>
}

// A hold colour, small (never filling a button).
export function HoldDot({ color, size = 12, ring, style }: { color: string; size?: number; ring?: boolean; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
        ring && { borderWidth: 1.5, borderColor: t.paper },
        style,
      ]}
    />
  )
}

// A small round "+" (New sequence), outlined.
export function PlusCircle({ size = 32 }: { size?: number }) {
  const t = usePaper()
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: t.outline, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name="add" size={Math.round(size / 2)} color={t.ink} />
    </View>
  )
}

// Light body text with the key words heavy (Federico 2026-12-12: "play with
// the font weight"): *starred* parts in ExtraBold, the rest in Archivo Light.
export function RichLine({ text, size = 18, lineHeight, color, style, center }: {
  text: string
  size?: number
  lineHeight?: number
  color?: string
  style?: StyleProp<TextStyle>
  center?: boolean
}) {
  const t = usePaper()
  const parts = text.split(/(\*[^*]+\*)/g).filter(Boolean)
  return (
    <Text style={[{ fontFamily: font.light, fontSize: size, lineHeight: lineHeight ?? Math.round(size * 1.44), color: color ?? t.ink, textAlign: center ? "center" : "left" }, style]}>
      {parts.map((p, i) =>
        p.startsWith("*") && p.endsWith("*")
          ? <Text key={i} style={{ fontFamily: font.bold }}>{p.slice(1, -1)}</Text>
          : <Text key={i}>{p}</Text>
      )}
    </Text>
  )
}
