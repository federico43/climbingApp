import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { useRouter } from "expo-router"
import type { ReactNode } from "react"
import { Pressable, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native"

// Small pieces of the day Home, in the type scale of docs/design-system.md §3:
// level 2 (thin spaced capitals), level 4 (mono capitals), links (mono,
// underlined, never blue), the outlined secondary button, the initial that
// opens Settings.

// Level 2: when / where, right under the name. Archivo 300, 16, +4 tracking.
export function Level2({ children, align = "left", style, lines = 2 }: {
  children: string
  align?: "left" | "center"
  style?: StyleProp<TextStyle>
  lines?: number
}) {
  const t = usePaper()
  return (
    <Text
      numberOfLines={lines}
      style={[
        {
          fontFamily: font.light, fontSize: 16, lineHeight: 24, letterSpacing: 4, textTransform: "uppercase",
          color: t.ink, textAlign: align,
          // The tracking trails the last letter: shift centred lines back by half of it.
          paddingLeft: align === "center" ? 4 : 0,
        },
        style,
      ]}
    >
      {children}
    </Text>
  )
}

// Level 4: mono capitals (labels, minutes, descriptions).
export function MonoText({ children, size = 10, color, style, lines }: {
  children: string
  size?: number
  color?: string
  style?: StyleProp<TextStyle>
  lines?: number
}) {
  const t = usePaper()
  return (
    <Text
      numberOfLines={lines}
      style={[{ fontFamily: font.mono, fontSize: size, letterSpacing: size >= 11 ? 1.4 : 1.2, textTransform: "uppercase", color: color ?? t.muted }, style]}
    >
      {children}
    </Text>
  )
}

// A link: ink mono capitals, underlined.
export function MonoLink({ label, onPress, style }: { label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="link" style={({ pressed }) => [{ alignSelf: "flex-start", opacity: pressed ? 0.6 : 1 }, style]}>
      <Text style={{ fontFamily: font.mono, fontSize: 11.5, letterSpacing: 1.4, textTransform: "uppercase", color: t.ink, textDecorationLine: "underline" }}>
        {label}
      </Text>
    </Pressable>
  )
}

// Secondary action: outlined, Archivo 700 15.
export function OutlineButton({ label, icon, onPress, compact, disabled, style }: {
  label: string
  icon?: keyof typeof Ionicons.glyphMap
  onPress: () => void
  compact?: boolean
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={compact ? 6 : 0}
      style={({ pressed }) => [
        {
          height: compact ? 40 : 48, borderRadius: compact ? 20 : 24, borderWidth: 1.5, borderColor: t.outline,
          paddingHorizontal: compact ? 14 : 18, flexDirection: "row", alignItems: "center", gap: 8,
          backgroundColor: pressed ? t.inputFill : "transparent",
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      {icon && <Ionicons name={icon} size={compact ? 15 : 18} color={t.ink} />}
      <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.ink }}>{label}</Text>
    </Pressable>
  )
}

// The athlete's initial, top right on every page: opens Settings (where
// Classes, My week and New sequence live now that Home has no tab bar).
export function InitialButton({ initial, style }: { initial: string; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  const router = useRouter()
  return (
    <Pressable
      onPress={() => router.push("/(tabs)/(buttonTabs)/settings" as any)}
      accessibilityRole="button"
      accessibilityLabel="Settings"
      hitSlop={8}
      style={({ pressed }) => [
        { width: 36, height: 36, borderRadius: 18, backgroundColor: t.paper, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 },
        style,
      ]}
    >
      <Text style={{ fontFamily: font.black, fontSize: 16, color: t.ink }}>{initial}</Text>
    </Pressable>
  )
}

// One thing on a day, as a row: the date block (or nothing), name and a line.
export function DayRow({ day, weekday, name, line, onPress, right }: {
  day?: string
  weekday?: string
  name: string
  line: string
  onPress?: () => void
  right?: ReactNode
}) {
  const t = usePaper()
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 14 }}>
      {day != null && (
        <View style={{ width: 44, alignItems: "center" }}>
          <Text style={{ fontFamily: font.black, fontSize: 32, lineHeight: 34, color: t.violet }}>{day}</Text>
          {!!weekday && <MonoText color={t.violet} style={{ letterSpacing: 1.4 }}>{weekday}</MonoText>}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 20, lineHeight: 24, color: t.ink }}>{name}</Text>
        <Text numberOfLines={1} style={{ fontFamily: font.body, fontSize: 14, lineHeight: 19, color: t.muted }}>{line}</Text>
      </View>
      {right}
    </View>
  )
  if (!onPress) return body
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}, ${line}`} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {body}
    </Pressable>
  )
}
