import { K as C, KF, WIDE } from "@/components/schedule/calTheme"
import React, { useEffect, useState } from "react"
import { Ionicons } from "@expo/vector-icons"
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// Height of the on-screen keyboard (0 when closed), so a sheet can sit above it.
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

// Bottom sheet for the class screens. Hidden when `visible` is false.
export function Sheet({
  visible,
  title,
  subtitle,
  eyebrow,
  poster,
  onClose,
  children,
  footer,
}: {
  visible: boolean
  title: string
  subtitle?: string
  eyebrow?: string  // small mono line above, e.g. "YOUR FIXED CLASS"
  poster?: string   // big condensed headline, e.g. "WED 7:00"
  onClose: () => void
  children?: React.ReactNode
  footer?: React.ReactNode  // pinned under the scrolling list (e.g. a confirm button)
}) {
  const insets = useSafeAreaInsets()
  // Big screens: a panel on the right, so the calendar stays in view.
  const { width, height } = useWindowDimensions()
  const wide = width >= WIDE
  // With the keyboard open the sheet rises above it and shrinks to fit, so the
  // list stays visible and tappable (the Modal isn't resized by the keyboard).
  const kb = useKeyboardHeight()
  const lifted = !wide && kb > 0
  const liftStyle = lifted ? { marginBottom: kb, maxHeight: height - kb - insets.top - 8, paddingBottom: 12 } : null
  return (
    <Modal visible={visible} animationType={wide ? "fade" : "slide"} transparent onRequestClose={onClose}>
      <Pressable style={[s.scrim, wide && s.scrimWide]} onPress={onClose} />
      <View style={wide
        ? [s.sheet, s.side, { paddingTop: 20 + insets.top, paddingBottom: 20 + insets.bottom }]
        : [s.sheet, { paddingBottom: 20 + insets.bottom }, liftStyle]}>
        {!wide && <View style={s.grab} />}
        {eyebrow ? <Text style={s.eyebrow}>{eyebrow.toUpperCase()}</Text> : null}
        {poster ? <Text style={s.poster}>{poster}</Text> : null}
        <View style={s.head}>
          <Text style={[s.title, { flex: 1 }, poster ? s.titleSmall : null]}>{title}</Text>
          <Pressable hitSlop={8} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={({ pressed }) => [s.close, pressed && { backgroundColor: C.surfaceHigh }]}>
            <Ionicons name="close" size={18} color={C.ink} />
          </Pressable>
        </View>
        {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
        {/* Long lists (e.g. every athlete's package) scroll inside the sheet. */}
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{ gap: 12 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {footer}
      </View>
    </Modal>
  )
}

// A tall option button with a title and a line below.
export function SheetOption({
  title,
  detail,
  disabled,
  onPress,
}: {
  title: string
  detail?: string
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={({ pressed }) => [s.opt, disabled && { opacity: 0.35 }, pressed && { opacity: 0.8 }]}>
      <Text style={s.optTitle}>{title}</Text>
      {detail ? <Text style={s.optDetail}>{detail}</Text> : null}
    </Pressable>
  )
}

export function SheetButton({
  label,
  kind = "green",
  disabled,
  onPress,
}: {
  label: string
  kind?: "green" | "line" | "red"
  disabled?: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.btn, btn[kind], disabled && { opacity: 0.35 }, pressed && { opacity: 0.85 }]}
    >
      <Text style={[s.btnText, btnText[kind]]}>{label}</Text>
    </Pressable>
  )
}

// Paper (restyle 4a): the main action is the ink bar, the others outlined.
const btn = StyleSheet.create({
  green: { backgroundColor: C.ink },
  line: { borderWidth: 1.5, borderColor: C.outline },
  red: { borderWidth: 1.5, borderColor: C.ink },
})
const btnText = StyleSheet.create({
  green: { color: C.onInk },
  line: { color: C.ink },
  red: { color: C.ink },
})

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: C.dim },
  sheet: {
    backgroundColor: C.surface, borderTopLeftRadius: 30, borderTopRightRadius: 30,
    paddingHorizontal: 24, paddingTop: 10, gap: 12, maxHeight: "85%",
  },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  scrimWide: { backgroundColor: "rgba(29,20,48,0.25)" },
  side: {
    position: "absolute", right: 0, top: 0, bottom: 0, width: 420, maxHeight: "100%",
    borderTopRightRadius: 0, borderBottomLeftRadius: 30, borderLeftWidth: 1, borderLeftColor: C.border,
  },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(29,20,48,0.18)", alignSelf: "center", marginBottom: 6 },
  close: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: C.outline, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: KF.bold, fontSize: 26, lineHeight: 30, color: C.ink },
  titleSmall: { fontFamily: KF.bodyBold, fontSize: 15, lineHeight: 20, color: C.textMuted },
  eyebrow: { fontFamily: KF.mono, fontSize: 10.5, color: C.textMuted, letterSpacing: 1.4 },
  poster: { fontFamily: KF.black, fontSize: 30, lineHeight: 34, color: C.ink, marginTop: -4 },
  subtitle: { fontFamily: KF.body, fontSize: 13, lineHeight: 18, color: C.textMuted, marginTop: -6 },
  opt: { borderWidth: 1.5, borderColor: C.outline, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 14 },
  optTitle: { fontFamily: KF.bold, fontSize: 15, color: C.ink },
  optDetail: { fontFamily: KF.body, fontSize: 12.5, color: C.textMuted, marginTop: 2 },
  btn: { borderRadius: 28, minHeight: 52, paddingVertical: 14, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  btnText: { fontFamily: KF.bold, fontSize: 15 },
})
