import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import React from "react"
import { Pressable, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native"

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

// A search field on the paper: an outlined pill (46 tall), the magnifier,
// the text, and a clear button once something's typed (Workout library,
// Exercises).
export function SearchPill({ value, onChange, placeholder, style }: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  return (
    <View
      style={[
        { flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: t.outline, paddingHorizontal: 16 },
        style,
      ]}
    >
      <Ionicons name="search" size={18} color={t.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        accessibilityLabel={placeholder}
        returnKeyType="search"
        style={{ flex: 1, minWidth: 0, fontFamily: font.body, fontSize: 15, color: t.ink, paddingVertical: 0 }}
      />
      {!!value && (
        <Pressable onPress={() => onChange("")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={18} color={t.muted} />
        </Pressable>
      )}
    </View>
  )
}

// A group's head in a list of blocks: a short bar in the block's colour and
// its type in mono ("PROJECT BOULDERING").
export function GroupMark({ label, color, style }: { label: string; color: string; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 8 }, style]}>
      <View style={{ width: 8, height: 16, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: t.muted }}>{label}</Text>
    </View>
  )
}

// The ⋯ on a row the athlete owns (Edit / Delete): an outlined circle.
export function MoreButton({ onPress, label }: { onPress: () => void; label: string }) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: t.outline,
        alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name="ellipsis-horizontal" size={16} color={t.ink} />
    </Pressable>
  )
}

// Facts in a row under a hairline (board "Past workouts", Stats): each a big
// number (black 22) over a mono label, split by hairlines.
export function Facts({ items, style }: {
  items: { value: string; label: string; dot?: string }[]
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  return (
    <View style={[{ flexDirection: "row", paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline }, style]}>
      {items.map((f, i) => (
        <View
          key={f.label}
          accessible
          accessibilityLabel={`${f.value} ${f.label}`}
          style={{ flex: 1, minWidth: 0, paddingLeft: i ? 12 : 0, borderLeftWidth: i ? 1 : 0, borderLeftColor: t.hairline }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {f.dot && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: f.dot }} />}
            <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.black, fontSize: 22, lineHeight: 26, color: t.ink }}>{f.value}</Text>
          </View>
          <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.4, textTransform: "uppercase", color: t.muted }}>{f.label}</Text>
        </View>
      ))}
    </View>
  )
}
