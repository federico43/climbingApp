import { ScreenTop, type ScreenTopAction } from "@/components/paper/ScreenTop"
import { paperSheet, useC, usePaperScope, useSheet } from "@/theme/paper/legacy"
import { Ionicons } from "@expo/vector-icons"
import { useRouter } from "expo-router"
import React from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"

// Back button + title for screens opened from Settings, the coach tools…
// In Paper Mint it's the Home-style top (components/paper/ScreenTop.tsx,
// canvas "App screens in the Home style" 2026-12-12): Back, the screen's
// name in mono, level 1 with the side melt, a thin level 2. Screens pass
// `hero` (what the screen is for, "the name should guide") and `name`; an
// older call with only title / subtitle shows the title as level 1 and the
// subtitle as level 2. The parent handles the top safe area (SafeAreaView
// edges top), so nothing here touches the iOS bar.
export function SubScreenHeader({
  title,
  subtitle,
  right,
  onBack,
  name,
  hero,
  l2,
  l2Lines,
  action,
  back,
  onL2,
}: {
  title: string
  subtitle?: string
  right?: React.ReactNode
  /** Default: router.back(). */
  onBack?: () => void
  /** Paper: the screen's name in mono next to Back. */
  name?: string
  /** Paper: level 1 (default: the title). */
  hero?: string
  /** Paper: level 2 (default: the subtitle). */
  l2?: string | null
  l2Lines?: number
  action?: ScreenTopAction
  back?: "back" | "close" | "none"
  onL2?: () => void
}) {
  const C = useC()
  const styles = useSheet(stylesSheet)
  const P = usePaperScope()
  const router = useRouter()
  const back_ = onBack ?? (() => router.back())

  if (P) {
    return (
      <ScreenTop
        name={name}
        hero={hero ?? title}
        l2={l2 === undefined ? subtitle : l2}
        l2Lines={l2Lines}
        right={right}
        action={action}
        back={back}
        onBack={back_}
        onL2={onL2}
      />
    )
  }

  return (
    <View style={styles.header}>
      <Pressable onPress={back_} style={styles.backBtn} hitSlop={10}>
        <Ionicons name="chevron-back" size={20} color={C.textSecondary} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  )
}

const stylesSheet = paperSheet((C) => StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 12,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: C.surfaceHigh, alignItems: "center", justifyContent: "center",
  },
  title: { fontSize: 24, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: C.textSecondary, fontWeight: "500" },
}))
