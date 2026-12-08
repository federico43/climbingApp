import { CardTitle, Mono, StartBar } from "@/components/paper"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { EFFORT_LABEL, EFFORTS, type Effort } from "@/utils/scProgression"
import { Ionicons } from "@expo/vector-icons"
import { Image } from "expo-image"
import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  ActivityIndicator, Animated, Keyboard, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View,
  type StyleProp, type ViewStyle,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

type IconName = React.ComponentProps<typeof Ionicons>["name"]

// The S&C block's new look (Federico's canvas, 2026-12-08): big photo, a
// paper card with lots of white space, one-word bottom bar, the rest time in
// the header, a number wheel to log, sheets that close with a swipe down.
// The shared pieces live here; the screens in components/sc/*.

/** The screen's bottom bar: the Intro's bar, one word, no line under it. */
export function ScFooter({ label, icon = "arrow-forward", onPress, disabled, children, paper }: {
  label: string; icon?: IconName; onPress: () => void; disabled?: boolean
  /** Something above the bar (a link). */
  children?: React.ReactNode
  /** Paper behind it (over a photo or a card). */
  paper?: boolean
}) {
  const t = usePaper()
  return (
    <View style={[styles.footer, paper && { backgroundColor: t.paper }]}>
      {children}
      <StartBar label={label} icon={icon} onPress={onPress} disabled={disabled} />
    </View>
  )
}

/** Mono label above a title ("Rest · round 2 next"). */
export function Kicker({ children, style, color }: { children: string; style?: StyleProp<any>; color?: string }) {
  const t = usePaper()
  return <Mono size={11} color={color ?? t.label} style={[{ lineHeight: 16 }, style]}>{children}</Mono>
}

/** Condensed uppercase title (the exercise name, "How did round 1 go?"). */
export function ScTitle({ children, size = 30, style, numberOfLines = 2 }: { children: string; size?: number; style?: StyleProp<any>; numberOfLines?: number }) {
  return <CardTitle size={size} numberOfLines={numberOfLines} style={style}>{children}</CardTitle>
}

/** Underlined text button, 44 pt tall ("Skip the warm-up", "Change"). */
export function Link({ label, onPress, icon, align = "flex-start", style }: {
  label: string; onPress: () => void; icon?: IconName; align?: "flex-start" | "center" | "flex-end"; style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={[{ minHeight: 44, justifyContent: "center", alignSelf: align }, style]}>
      {({ pressed }) => (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.6 : 1 }}>
          {!!icon && <Ionicons name={icon} size={18} color={t.ink} />}
          <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink, textDecorationLine: "underline" }}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

/** Outlined pill button (Pause, End early, Change it), 64 or 52 pt. */
export function OutlineButton({ label, icon, onPress, height = 64, strong, flex, disabled }: {
  label: string; icon?: IconName; onPress: () => void; height?: number; strong?: boolean; flex?: boolean; disabled?: boolean
}) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={flex ? { flex: 1 } : undefined} hitSlop={4}>
      {({ pressed }) => (
        <View
          style={{
            height, borderRadius: height / 2, borderWidth: strong ? 2 : 1.5, borderColor: strong ? t.ink : t.ghostBorder,
            flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 20,
            backgroundColor: pressed ? t.inputFill : "transparent", opacity: disabled ? 0.4 : 1,
          }}
        >
          {!!icon && <Ionicons name={icon} size={height > 56 ? 20 : 18} color={t.ink} />}
          <Text style={{ fontFamily: font.bold, fontSize: height > 56 ? 18 : 16, color: t.ink }} numberOfLines={1}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

/** An exercise photo: cover, white behind it, a spinner while it loads, an icon when there's none. */
export function ScPhoto({ uri, style, contain, position, icon = "barbell-outline" }: {
  uri?: string; style?: StyleProp<ViewStyle>; contain?: boolean; position?: string; icon?: IconName
}) {
  const t = usePaper()
  const [loading, setLoading] = useState(!!uri)
  useEffect(() => { setLoading(!!uri) }, [uri])
  return (
    <View style={[{ backgroundColor: "#FFFFFF", overflow: "hidden", alignItems: "center", justifyContent: "center" }, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit={contain ? "contain" : "cover"}
          contentPosition={position as any}
          onLoadEnd={() => setLoading(false)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Ionicons name={icon} size={40} color={t.mode === "dark" ? "#121014" : t.label} />
      )}
      {loading && <ActivityIndicator style={StyleSheet.absoluteFill} color="#4A3F55" />}
    </View>
  )
}

// Height of the on-screen keyboard (0 when closed), so a sheet sits above it.
function useKeyboardHeight() {
  const [h, setH] = useState(0)
  useEffect(() => {
    const ios = Platform.OS === "ios"
    const show = Keyboard.addListener(ios ? "keyboardWillChangeFrame" : "keyboardDidShow", (e) => setH(e.endCoordinates.height))
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setH(0))
    return () => { show.remove(); hide.remove() }
  }, [])
  return h
}

/**
 * A bottom sheet with no buttons of its own: a handle on top, as tall as its
 * content, closed by swiping it down (or tapping outside, or Android's back).
 * `scroll`: long content scrolls inside it, and only the top strip drags.
 * Safe area and keyboard respected.
 */
export function SwipeSheet({ visible, onClose, children, scroll, label }: {
  visible: boolean; onClose: () => void; children: React.ReactNode; scroll?: boolean; label?: string
}) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const kb = useKeyboardHeight()
  const { height: winH } = useWindowDimensions()
  const drag = useRef(new Animated.Value(0)).current
  const closing = useRef(false)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })
  useEffect(() => {
    if (visible) { closing.current = false; drag.setValue(0) }
  }, [visible, drag])

  const close = () => {
    if (closing.current) return
    closing.current = true
    Animated.timing(drag, { toValue: winH, duration: 180, useNativeDriver: Platform.OS !== "web" }).start(() => onCloseRef.current())
  }
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.9) {
          if (closing.current) return
          closing.current = true
          Animated.timing(drag, { toValue: winH, duration: 160, useNativeDriver: Platform.OS !== "web" }).start(() => onCloseRef.current())
        } else {
          Animated.spring(drag, { toValue: 0, useNativeDriver: Platform.OS !== "web", bounciness: 4 }).start()
        }
      },
      onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: Platform.OS !== "web" }).start(),
    }),
  ).current

  const handle = (
    <View style={styles.handleZone} {...(scroll ? pan.panHandlers : {})}>
      <View style={[styles.handle, { backgroundColor: t.ghostBorder }]} />
    </View>
  )
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={close} accessibilityLabel="Close" accessibilityRole="button" />
      <Animated.View
        accessibilityViewIsModal
        accessibilityLabel={label}
        {...(scroll ? {} : pan.panHandlers)}
        style={[
          styles.sheet,
          {
            backgroundColor: t.paper, paddingBottom: (kb > 0 ? 12 : insets.bottom) + 16, marginBottom: kb,
            maxHeight: winH - insets.top - 24 - kb, transform: [{ translateY: drag }],
          },
        ]}
      >
        {handle}
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 4 }}>
            {children}
          </ScrollView>
        ) : children}
      </Animated.View>
    </Modal>
  )
}

/**
 * The iOS-style number wheel: drag the column, the number in the band is the
 * one picked. Starts on `value`; `values` in order. Adjustable for
 * VoiceOver (swipe up / down).
 */
export function NumberWheel({ values, value, onChange, unit, itemHeight = 46, rows = 5, big = 52 }: {
  values: number[]; value: number; onChange: (v: number) => void; unit?: string; itemHeight?: number; rows?: number; big?: number
}) {
  const t = usePaper()
  const ref = useRef<ScrollView>(null)
  const at = Math.max(0, values.indexOf(value))
  const y = useRef(new Animated.Value(at * itemHeight)).current
  const last = useRef(at)
  const sized = useRef(false)
  const pad = itemHeight * Math.floor(rows / 2)
  const native = Platform.OS !== "web"
  const place = (i: number) => {
    ref.current?.scrollTo({ y: i * itemHeight, animated: false })
    last.current = i
  }
  // On mount, and when the value changes from outside.
  useLayoutEffect(() => {
    if (last.current !== at || !sized.current) place(at)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, itemHeight])
  const settle = (offset: number) => {
    const i = Math.max(0, Math.min(values.length - 1, Math.round(offset / itemHeight)))
    if (i !== last.current) {
      last.current = i
      onChange(values[i])
    }
  }
  const step = (d: number) => {
    const i = Math.max(0, Math.min(values.length - 1, at + d))
    last.current = i
    onChange(values[i])
    ref.current?.scrollTo({ y: i * itemHeight, animated: true })
  }
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={unit ? `How many ${unit}` : "Number"}
      accessibilityValue={{ text: `${value}${unit ? ` ${unit}` : ""}` }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === "increment" ? 1 : -1)}
      style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", height: itemHeight * rows }}
    >
      <View pointerEvents="none" style={[styles.band, { top: pad - 8, height: itemHeight + 16, backgroundColor: t.mode === "dark" ? "rgba(241,236,228,0.12)" : "rgba(18,16,20,0.10)" }]} />
      <Animated.ScrollView
        ref={ref as any}
        style={{ height: itemHeight * rows, width: 120, flexGrow: 0 }}
        contentContainerStyle={{ paddingVertical: pad }}
        showsVerticalScrollIndicator={false}
        snapToInterval={itemHeight}
        decelerationRate="fast"
        nestedScrollEnabled
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: native })}
        onContentSizeChange={() => { if (!sized.current) { sized.current = true; place(at) } }}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.y)}
        onScrollEndDrag={(e) => { if (Platform.OS === "web" || !e.nativeEvent.velocity?.y) settle(e.nativeEvent.contentOffset.y) }}
      >
        {values.map((v, i) => {
          const center = i * itemHeight
          const inputRange = [center - 2 * itemHeight, center - itemHeight, center, center + itemHeight, center + 2 * itemHeight]
          return (
            <Pressable key={v} onPress={() => step(i - at)} style={{ height: itemHeight, alignItems: "center", justifyContent: "center" }} importantForAccessibility="no">
              <Animated.Text
                style={{
                  fontFamily: font.title, fontSize: big, color: t.ink, includeFontPadding: false, fontVariant: ["tabular-nums"],
                  opacity: y.interpolate({ inputRange, outputRange: [0.2, 0.45, 1, 0.45, 0.2], extrapolate: "clamp" }),
                  transform: [{ scale: y.interpolate({ inputRange, outputRange: [0.46, 0.62, 1, 0.62, 0.46], extrapolate: "clamp" }) }],
                }}
              >
                {v}
              </Animated.Text>
            </Pressable>
          )
        })}
      </Animated.ScrollView>
      {!!unit && <Mono size={12} color={t.ink} style={{ marginLeft: 4, width: 64 }}>{unit}</Mono>}
    </View>
  )
}

/** Effort in three words; tapping the picked one clears it (optional). */
export function EffortPick({ value, onChange }: { value: Effort | null; onChange: (v: Effort | null) => void }) {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {EFFORTS.map((e) => {
        const on = value === e
        return (
          <Pressable
            key={e}
            onPress={() => onChange(on ? null : e)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Felt ${EFFORT_LABEL[e]}`}
            style={({ pressed }) => [
              styles.effort,
              { borderColor: on ? t.ink : t.ghostBorder, backgroundColor: on ? t.ink : pressed ? t.inputFill : "transparent" },
            ]}
          >
            <Text style={{ fontFamily: font.bold, fontSize: 15, color: on ? t.paper : t.ink }}>{EFFORT_LABEL[e]}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** A big choice card (Weights / Scale). */
export function OptionCard({ icon, title, line, selected, onPress }: {
  icon: IconName; title: string; line: string; selected: boolean; onPress: () => void
}) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${line}`}
      style={({ pressed }) => [
        styles.option,
        { backgroundColor: t.mode === "dark" ? "#1B1822" : "#FFFFFF", borderColor: selected ? t.ink : t.cardBorder, borderWidth: selected ? 2 : 1.5 },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Ionicons name={icon} size={30} color={t.ink} />
      <CardTitle size={26}>{title}</CardTitle>
      <Text style={{ fontFamily: font.body, fontSize: 14, lineHeight: 19, color: t.textMuted }}>{line}</Text>
    </Pressable>
  )
}

/** The white card colour of the new screens (cards on paper). */
export function useSheetColor() {
  const t = usePaper()
  return t.mode === "dark" ? "#1B1822" : "#FFFFFF"
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 4 },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(10,8,14,0.45)" },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 16 },
  handleZone: { height: 32, alignItems: "center", justifyContent: "center" },
  handle: { width: 40, height: 5, borderRadius: 3 },
  band: { position: "absolute", left: 24, right: 24, borderRadius: 18 },
  effort: { flex: 1, height: 48, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  option: { flex: 1, gap: 10, padding: 16, borderRadius: 24, alignItems: "flex-start" },
})
