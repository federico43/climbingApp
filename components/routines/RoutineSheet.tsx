import { usePaper } from "@/components/paper"
import { usePopupTurn } from "@/utils/popupTurn"
import React, { useEffect, useState } from "react"
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// The routines' bottom sheet (can't today, today's choice, the coach's
// nudge, the athlete picker). It waits its turn behind any other pop-up
// (utils/popupTurn.ts), clears the home indicator, never reaches under the
// status bar / notch, and rises above the keyboard (the Modal isn't resized
// by it), shrinking so its content stays in view.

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

export function RoutineSheet({ visible, onClose, children, footer, nested }: {
  visible: boolean
  onClose: () => void
  children: React.ReactNode
  // Pinned under the scrolling content (e.g. the main button).
  footer?: React.ReactNode
  // Opened from inside another pop-up that holds the turn (the coach's
  // routine editor): shows at once, on top of it.
  nested?: boolean
}) {
  const t = usePaper()
  // Read outside the Modal's own window: the screen's insets.
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const kb = useKeyboardHeight()
  const turn = usePopupTurn(visible && !nested)
  const shown = nested ? visible : turn
  return (
    <Modal visible={shown} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.55)" }]} onPress={onClose} accessibilityLabel="Close" />
        <View
          style={{
            backgroundColor: t.paper, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderWidth: 1, borderColor: t.cardBorder,
            paddingHorizontal: 18, paddingTop: 12, gap: 12,
            marginBottom: kb, paddingBottom: kb > 0 ? 12 : 12 + insets.bottom,
            maxHeight: height - kb - insets.top - 8,
          }}
        >
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.ringIdle, alignSelf: "center" }} />
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          {footer}
        </View>
      </View>
    </Modal>
  )
}
