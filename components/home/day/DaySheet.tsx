import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { itemName, sheetLine } from "@/utils/dayHome"
import type { DayItem } from "@/utils/dayPlan"
import { fitHero } from "@/utils/heroFit"
import { lipMelt } from "@/utils/meltShape"
import type { ColumnPart } from "@/utils/timeColumn"
import { useRouter } from "expo-router"
import { useEffect, useState, type ReactNode } from "react"
import { Animated, Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { HeroMelt } from "./HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "./HeroName"
import { Level2, MonoLink } from "./parts"
import { TimeColumn } from "./TimeColumn"

// A day opened from Coming up (canvas Home5b): a card swiped up over the
// dimmed week, its name as level 1 with a melt lip along the card's top
// edge, when and where, the session's column, and that day's actions
// ("I can't that day" / "Short on time", PR #148, go in `actions`).
// Swipe down, tap above it or go back to close.

const SIDE = 24
const LIP = 15
const CLOSE_AFTER = 110

export function DaySheet({ item, parts, today, actions, onClose }: {
  item: DayItem | null
  parts: ColumnPart[]
  today: string
  actions?: ReactNode
  onClose: () => void
}) {
  return (
    <Modal visible={!!item} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      {item && <SheetBody item={item} parts={parts} today={today} actions={actions} onClose={onClose} />}
    </Modal>
  )
}

function SheetBody({ item, parts, today, actions, onClose }: {
  item: DayItem
  parts: ColumnPart[]
  today: string
  actions?: ReactNode
  onClose: () => void
}) {
  const t = usePaper()
  const router = useRouter()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const top = Math.max(insets.top + 40, Math.round(height * 0.16))
  const fit = fitHero(itemName(item), { maxWidth: Math.min(345, width - SIDE * 2), max: 76 })
  const heroTop = 37 - HERO_PAD
  const capTop = heroTop + heroCapOffset(fit)
  const paths = lipMelt({ width, top: capTop, left: SIDE, right: SIDE + fit.widths[0] }, LIP)

  // The card slides up over the dimmed week; drag it down to close it.
  const [drag] = useState(() => new Animated.Value(height))
  useEffect(() => {
    Animated.spring(drag, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 14 }).start()
  }, [drag])
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > CLOSE_AFTER || g.vy > 1.2) onClose()
        else Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start()
      },
      onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start(),
    })
  )

  const columnH = Math.max(160, Math.min(340, height - top - 220 - (actions ? 150 : 40) - insets.bottom))

  return (
    <View style={{ flex: 1 }}>
      <Pressable style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.dim }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <Animated.View
        style={{
          position: "absolute", left: 0, right: 0, top, bottom: 0,
          borderTopLeftRadius: 30, borderTopRightRadius: 30, overflow: "hidden", backgroundColor: t.paper,
          transform: [{ translateY: drag }],
        }}
      >
        <View {...pan.panHandlers}>
          <HeroMelt paths={paths} width={width} height={Math.round(capTop + 50)} />
          <View style={{ position: "absolute", top: 10, alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.6)" }} />
          <View style={{ height: heroTop }} />
          <HeroName fit={fit} style={{ marginLeft: SIDE - HERO_PAD, marginRight: SIDE - HERO_PAD }} />
          <Level2 style={{ marginTop: 7 - HERO_PAD, marginHorizontal: SIDE }}>
            {item.done ? `${sheetLine(item, today)} · Done` : sheetLine(item, today)}
          </Level2>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: SIDE, paddingTop: 28, paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}>
          {item.workout && parts.length > 0 ? (
            <TimeColumn parts={parts} height={columnH} />
          ) : !item.workout ? (
            <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 22, color: t.muted }}>
              Your coach will add the workout for this class.
            </Text>
          ) : null}
          {item.atClass && (
            <MonoLink
              label="Change this class"
              onPress={() => {
                onClose()
                router.push("/(tabs)/(buttonTabs)/schedule" as any)
              }}
              style={{ marginTop: 22 }}
            />
          )}
          {actions && <View style={{ marginTop: 24, marginHorizontal: -8 }}>{actions}</View>}
        </ScrollView>
      </Animated.View>
    </View>
  )
}
