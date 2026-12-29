import { Mono } from "@/components/paper/Type"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { numberText, stepBy, typedNumber, typedUnit, type NumberRule } from "@/utils/blockForm"
import { Ionicons } from "@expo/vector-icons"
import React, { createContext, useContext, useEffect, useRef, useState } from "react"
import { Platform, Pressable, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native"

// The "New block" form's rows and controls (canvas "New block form
// redesign", 2026-12-29; rules in docs/design-system.md §5): every setting
// is its name, one line that says what the current choice does, and one
// control on the right edge or under it. All controls are 44 tall.

// Which page the rows are drawn on: the Mac's has a little more air.
export const WidePageContext = createContext(false)

const NAME = { fontFamily: font.bold, fontSize: 17, lineHeight: 21, letterSpacing: -0.1 } as const
const HELP = { fontFamily: font.body, fontSize: 13, lineHeight: 18 } as const

/** A box with a longer text in it. */
export function useTextBox() {
  const wide = useContext(WidePageContext)
  return {
    box: { marginTop: 12, borderRadius: 16, paddingHorizontal: wide ? 16 : 14, paddingTop: wide ? 14 : 12, paddingBottom: wide ? 14 : 12 },
    text: { fontFamily: font.body, fontSize: wide ? 16 : 15, lineHeight: wide ? 24 : 22 },
  } as const
}

// ─── One setting ─────────────────────────────────────────────────────────────

export function Setting({ title, help, optional, num, sub, first, control, children }: {
  title: string
  help?: string | null
  optional?: boolean
  /** Its place in an order: "01". */
  num?: string
  /** Belongs to the setting above it (the limit's "How long"). */
  sub?: boolean
  /** First of its section: no hairline above. */
  first?: boolean
  control?: React.ReactNode
  children?: React.ReactNode
}) {
  const t = usePaper()
  const pad = useContext(WidePageContext) ? 16 : 14
  return (
    <View style={{ paddingTop: sub ? 0 : pad, paddingBottom: pad, borderTopWidth: first || sub ? 0 : 1, borderTopColor: t.hairline }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16, minHeight: 40 }}>
        {!!num && <Mono color={t.muted} style={{ width: 18 }}>{num}</Mono>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 8 }}>
            <Text style={[NAME, sub && { fontSize: 13, lineHeight: 18 }, { color: t.ink }]}>{title}</Text>
            {optional && <Mono size={10} color={t.muted}>optional</Mono>}
          </View>
          {!!help && <Text style={[HELP, { marginTop: 3, color: t.textMuted }]}>{help}</Text>}
        </View>
        {control}
      </View>
      {children}
    </View>
  )
}

/** "!" in ink: something needs the coach (no red in this design). */
export function Bang({ size = 16 }: { size?: number }) {
  const t = usePaper()
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.ink, alignItems: "center", justifyContent: "center" }}
    >
      <Text style={{ fontFamily: font.bold, fontSize: size - 5, lineHeight: size, color: t.paper }}>!</Text>
    </View>
  )
}

// ─── Buttons ─────────────────────────────────────────────────────────────────

/** Outlined pill, 44 tall ("Choose", "Write one"); `filled`: the safe answer of a question. */
export function PillButton({ label, onPress, accessibilityLabel, filled, quiet, height = 44, style }: {
  label: string
  onPress: () => void
  accessibilityLabel?: string
  filled?: boolean
  quiet?: boolean
  height?: number
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} style={style}>
      {({ pressed }) => (
        <View
          style={{
            minHeight: height, borderRadius: height / 2, paddingHorizontal: 18, borderWidth: 1.5,
            borderColor: quiet ? t.outline : t.ink, backgroundColor: filled ? t.ink : pressed ? t.inputFill : "transparent",
            alignItems: "center", justifyContent: "center", opacity: filled && pressed ? 0.85 : 1,
          }}
        >
          <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 14, lineHeight: 18, color: filled ? t.paper : t.ink }}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

/** The current choice of a long list, opening it under the row. */
export function ChoicePill({ title, label, dot, open, onPress }: {
  title: string
  label: string
  dot?: string | null
  open: boolean
  onPress: () => void
}) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}: ${label}`} accessibilityState={{ expanded: open }}>
      {({ pressed }) => (
        <View
          style={{
            height: 44, borderRadius: 22, paddingLeft: 16, paddingRight: 12, borderWidth: 1.5, borderColor: t.ink,
            flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: pressed ? t.inputFill : "transparent",
          }}
        >
          {!!dot && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: dot }} />}
          <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 14, lineHeight: 18, color: t.ink }}>{label}</Text>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={t.ink} />
        </View>
      )}
    </Pressable>
  )
}

// ─── Numbers ─────────────────────────────────────────────────────────────────

// Held down, a − or + keeps going.
const HOLD_AFTER_MS = 420
const HOLD_EVERY_MS = 110

function StepButton({ icon, off, onStep, label }: { icon: "remove" | "add"; off: boolean; onStep: () => void; label: string }) {
  const t = usePaper()
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null)
  const repeat = useRef<ReturnType<typeof setInterval> | null>(null)
  const held = useRef(false)
  function stop() {
    if (wait.current) clearTimeout(wait.current)
    if (repeat.current) clearInterval(repeat.current)
    wait.current = repeat.current = null
  }
  useEffect(() => stop, [])
  return (
    <Pressable
      disabled={off}
      onPressIn={() => {
        stop()
        held.current = false
        wait.current = setTimeout(() => {
          held.current = true
          repeat.current = setInterval(onStep, HOLD_EVERY_MS)
        }, HOLD_AFTER_MS)
      }}
      onPressOut={stop}
      onPress={() => { if (!held.current) onStep() }}
      // VoiceOver changes the number on the value itself (swipe up / down).
      accessibilityElementsHidden
      importantForAccessibility="no"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 44, height: 41, alignItems: "center", justifyContent: "center", opacity: off ? 0.28 : pressed ? 0.5 : 1 })}
    >
      <Ionicons name={icon} size={20} color={t.ink} />
    </Pressable>
  )
}

/** − value + in one pill. The value can also be typed: press it. */
export function NumberPill({ title, value, rule, onChange }: {
  title: string
  value: number
  rule: NumberRule
  onChange: (next: (value: number) => number) => void
}) {
  const t = usePaper()
  // While it's typed: the text, and the number it had before.
  const [typing, setTyping] = useState<{ text: string; from: number } | null>(null)
  const shown = numberText(value, rule.unit)
  const say = `${shown.num} ${shown.unit}`.trim()
  const step = (d: 1 | -1) => onChange((v) => stepBy(rule, v, d))
  // Beside what's typed: how it's read, unless it says so itself ("90 s").
  const unit = typing && !/[a-z]/i.test(typing.text) ? typedUnit(rule, typing.from, typing.text) : ""
  const numStyle = { fontFamily: font.title, fontSize: 21, color: t.ink, includeFontPadding: false, fontVariant: ["tabular-nums" as const] }
  return (
    <View style={{ height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: typing ? t.mintDeep : t.ink, flexDirection: "row", alignItems: "center" }}>
      <StepButton icon="remove" off={value <= rule.min} onStep={() => step(-1)} label={`Less: ${title}`} />
      {typing ? (
        <View style={{ minWidth: 62, height: 41, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}>
          <TextInput
            value={typing.text}
            autoFocus
            selectTextOnFocus
            onChangeText={(text) => {
              setTyping({ ...typing, text })
              const n = typedNumber(text, rule, typing.from)
              onChange(() => n ?? typing.from)
            }}
            onBlur={() => setTyping(null)}
            onSubmitEditing={() => setTyping(null)}
            keyboardType={rule.unit === "s" ? "numbers-and-punctuation" : "number-pad"}
            returnKeyType="done"
            maxLength={7}
            accessibilityLabel={unit ? `${title}, ${unit === "s" ? "seconds" : "minutes"}` : title}
            style={{ ...numStyle, width: Math.max(34, typing.text.length * 12 + 8), height: 41, padding: 0, textAlign: "right" }}
          />
          {!!unit && <Text style={[HELP, { color: t.textMuted }]}>{unit}</Text>}
        </View>
      ) : (
        <Pressable
          onPress={() => setTyping({ text: shown.num === "None" ? "0" : shown.num, from: value })}
          accessibilityRole="adjustable"
          accessibilityLabel={title}
          accessibilityValue={{ text: say }}
          accessibilityHint="Double-tap to type it"
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
          style={{ minWidth: 62, height: 41, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}
        >
          <Text style={numStyle}>{shown.num}</Text>
          {!!shown.unit && <Text style={[HELP, { color: t.textMuted }]}>{shown.unit}</Text>}
        </Pressable>
      )}
      <StepButton icon="add" off={value >= rule.max} onStep={() => step(1)} label={`More: ${title}`} />
    </View>
  )
}

// ─── Texts ───────────────────────────────────────────────────────────────────

// React Native grows a multiline field with its text on iOS and Android; the
// web build needs its height set.
export function useWebGrowth(min: number, extra: number) {
  const [height, setHeight] = useState(min)
  if (Platform.OS !== "web") return { style: { minHeight: min } as ViewStyle, props: {} as Partial<TextInputProps> }
  return {
    style: { height: Math.max(min, height) } as ViewStyle,
    props: { onContentSizeChange: (e) => setHeight(Math.ceil(e.nativeEvent.contentSize.height) + extra) } as Partial<TextInputProps>,
  }
}

/** A box that grows with what's written: the page scrolls, never the box. */
export function GrowBox({ label, value, onChangeText, placeholder, minHeight = 92, onCaret }: {
  label: string
  value: string
  onChangeText: (text: string) => void
  placeholder: string
  minHeight?: number
  /** Where the caret is, as it moves. */
  onCaret?: (at: number) => void
}) {
  const t = usePaper()
  const { box, text } = useTextBox()
  const [focused, setFocused] = useState(false)
  const grow = useWebGrowth(minHeight, 3)
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={t.muted}
      multiline
      scrollEnabled={false}
      accessibilityLabel={label}
      selectionColor={t.mintDeep}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onSelectionChange={onCaret && ((e) => onCaret(e.nativeEvent.selection.start))}
      {...grow.props}
      style={[box, text, { borderWidth: 1.5, borderColor: focused ? t.mintDeep : t.ink, color: t.ink, textAlignVertical: "top" }, grow.style]}
    />
  )
}

/** One line with its own small label (the question, the example answer). */
export function LineBox({ label, optional, value, onChangeText, placeholder, autoFocus }: {
  label: string
  optional?: boolean
  value: string
  onChangeText: (text: string) => void
  placeholder: string
  autoFocus?: boolean
}) {
  const t = usePaper()
  const [focused, setFocused] = useState(false)
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
        <Text style={{ fontFamily: font.bold, fontSize: 13, lineHeight: 18, color: t.ink }}>{label}</Text>
        {optional && <Mono size={10} color={t.muted}>optional</Mono>}
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        accessibilityLabel={label}
        selectionColor={t.mintDeep}
        autoFocus={autoFocus}
        returnKeyType="done"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          height: 48, paddingHorizontal: 14, borderWidth: 1.5, borderRadius: 16, borderColor: focused ? t.mintDeep : t.ink,
          fontFamily: font.body, fontSize: 15, color: t.ink,
        }}
      />
    </View>
  )
}
