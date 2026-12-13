import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useState } from "react"
import {
  Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View,
  type StyleProp, type ViewStyle,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// A quick question on the paper (restyle canvas: the check-in, the class
// sheets, Add video): the page dims, the sheet slides up with a handle, its
// question in level 3 with a mono line under it and an outlined close
// circle, then its content. Tap above it or Close to dismiss. Stays clear
// of the home indicator (bottom inset) and never taller than the screen
// under the iOS bar.

export function PaperSheet({ visible, onClose, title, sub, children, footer, scroll = true, style }: {
  visible: boolean
  onClose: () => void
  title?: string
  sub?: string
  children: React.ReactNode
  /** Pinned under the content (a Continue bar). */
  footer?: React.ReactNode
  scroll?: boolean
  style?: StyleProp<ViewStyle>
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      {visible && <SheetBody onClose={onClose} title={title} sub={sub} footer={footer} scroll={scroll} style={style}>{children}</SheetBody>}
    </Modal>
  )
}

function SheetBody({ onClose, title, sub, children, footer, scroll, style }: {
  onClose: () => void
  title?: string
  sub?: string
  children: React.ReactNode
  footer?: React.ReactNode
  scroll: boolean
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const { height, width } = useWindowDimensions()
  const [rise] = useState(() => new Animated.Value(height))
  useEffect(() => {
    Animated.spring(rise, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 14 }).start()
  }, [rise])

  const head = (title || sub) ? (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {!!title && <Text style={{ fontFamily: font.bold, fontSize: 21, lineHeight: 26, color: t.ink }}>{title}</Text>}
        {!!sub && (
          <Text style={{ marginTop: 6, fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: t.muted }}>
            {sub}
          </Text>
        )}
      </View>
      <Pressable
        onPress={onClose}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Close"
        style={({ pressed }) => ({
          width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: t.outline,
          alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1,
        })}
      >
        <Ionicons name="close" size={16} color={t.ink} />
      </Pressable>
    </View>
  ) : null

  const body = (
    <>
      {head}
      {children}
    </>
  )

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.mode === "dark" ? "rgba(0,0,0,0.6)" : "rgba(29,20,48,0.45)" }}
        />
        <Animated.View
          style={[
            {
              alignSelf: "center", width: Math.min(width, 640), maxHeight: height - insets.top - 24,
              borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: t.paper, overflow: "hidden",
              transform: [{ translateY: rise }],
            },
            style,
          ]}
        >
          <View style={{ alignItems: "center", paddingTop: 10 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.hairline }} />
          </View>
          {scroll ? (
            <ScrollView
              bounces={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 19, paddingBottom: footer ? 8 : insets.bottom + 24 }}
            >
              {body}
            </ScrollView>
          ) : (
            <View style={{ paddingHorizontal: 16, paddingTop: 19, paddingBottom: footer ? 8 : insets.bottom + 24 }}>{body}</View>
          )}
          {footer && <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: insets.bottom + 16 }}>{footer}</View>}
        </Animated.View>
      </View>
    </KeyboardAvoidingView>
  )
}
