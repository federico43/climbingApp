import { Body, Mono, usePaper } from "@/components/paper"
import { font, radius } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import React from "react"
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native"

type IconName = React.ComponentProps<typeof Ionicons>["name"]

// Small pieces of the guided Project block (canvas 2026-12-07), in Paper Mint.

// The big round button: "Rest" after a go, "Record" for the filmed one.
export function BigRound({ label, icon, size = 220, onPress }: { label: string; icon?: IconName; size?: number; onPress: () => void }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}>
      {({ pressed }) => (
        <View
          style={{
            width: size, height: size, borderRadius: size / 2, backgroundColor: t.mint,
            alignItems: "center", justifyContent: "center", gap: 4,
            transform: [{ scale: pressed ? 0.96 : 1 }],
            shadowColor: t.mint, shadowOpacity: t.mode === "dark" ? 0.35 : 0, shadowRadius: 24, shadowOffset: { width: 0, height: 0 },
          }}
        >
          {icon && <Ionicons name={icon} size={Math.round(size * 0.17)} color={t.onMint} />}
          <Text style={{ fontFamily: font.title, fontSize: Math.round(size * 0.15), color: t.onMint, textTransform: "uppercase" }}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

// One answer to a question: a tall row, mint when it's the suggested one.
export function Option({ label, sub, on, onPress, style, center }: {
  label: string
  sub?: string
  on?: boolean
  onPress: () => void
  style?: StyleProp<ViewStyle>
  center?: boolean
}) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={sub ? `${label}. ${sub}` : label} style={style}>
      {({ pressed }) => (
        <View
          style={{
            minHeight: 60, borderRadius: 18, borderWidth: 1.5, paddingHorizontal: 18, paddingVertical: 10,
            justifyContent: "center", alignItems: center ? "center" : "flex-start",
            borderColor: on ? t.mint : t.ghostBorder,
            backgroundColor: on ? t.mint : pressed ? t.inputFill : "transparent",
          }}
        >
          <Text style={{ fontFamily: font.bold, fontSize: 18, color: on ? t.onMint : t.ink }}>{label}</Text>
          {!!sub && <Text style={{ fontFamily: font.body, fontSize: 13.5, color: on ? t.onMint : t.textMuted, marginTop: 2 }}>{sub}</Text>}
        </View>
      )}
    </Pressable>
  )
}

// A big question, read from a step away.
export function Question({ eyebrow, children }: { eyebrow?: string; children: string }) {
  const t = usePaper()
  return (
    <View style={{ gap: 6 }}>
      {!!eyebrow && <Mono>{eyebrow}</Mono>}
      <Text accessibilityRole="header" style={{ fontFamily: font.title, fontSize: 30, lineHeight: 31, color: t.ink, textTransform: "uppercase" }}>{children}</Text>
    </View>
  )
}

// A mint-tinted note (the easy way up, a tip).
export function TipCard({ icon = "trending-up", title, text }: { icon?: IconName; title?: string; text: string }) {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", gap: 12, padding: 14, borderRadius: radius.input, backgroundColor: t.mode === "dark" ? "rgba(138,214,162,0.12)" : "rgba(47,158,99,0.09)" }}>
      <Ionicons name={icon} size={20} color={t.mintText} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {!!title && <Body weight={800} size={15}>{title}</Body>}
        <Body size={14.5} style={{ lineHeight: 20 }}>{text}</Body>
      </View>
    </View>
  )
}

// A small choice chip (colours, walls, quick words).
export function Chip({ label, on, onPress, dot }: { label: string; on?: boolean; onPress: () => void; dot?: string }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={label} hitSlop={4}>
      {({ pressed }) => (
        <View
          style={{
            flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 20, borderWidth: 1.5,
            paddingHorizontal: 13, paddingVertical: 9,
            borderColor: on ? t.mint : t.ghostBorder,
            backgroundColor: on ? t.mint : pressed ? t.inputFill : "transparent",
          }}
        >
          {!!dot && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot, borderWidth: 1, borderColor: "rgba(255,255,255,0.5)" }} />}
          <Text style={{ fontFamily: font.bodyBold, fontSize: 14, color: on ? t.onMint : t.ink }}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

// A plain text link under the main action.
export function LinkText({ label, icon, onPress, muted = true }: { label: string; icon?: IconName; onPress: () => void; muted?: boolean }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 }}>
        {icon && <Ionicons name={icon} size={16} color={muted ? t.textMuted : t.ink} />}
        <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: muted ? t.textMuted : t.ink }}>{label}</Text>
      </View>
    </Pressable>
  )
}
