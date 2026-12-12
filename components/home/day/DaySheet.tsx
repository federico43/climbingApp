import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { fitHero } from "@/utils/heroFit"
import { lipMelt } from "@/utils/meltShape"
import type { ColumnPart } from "@/utils/timeColumn"
import { useEffect, useState, type ReactNode } from "react"
import { Animated, Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { HeroMelt } from "./HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "./HeroName"
import { Level2, MonoLink, MonoText } from "./parts"
import { TimeColumn } from "./TimeColumn"

// A card swiped up over the dimmed page (canvas Home5b; Upcoming Workouts
// boards 2 and 4): its name as level 1 with a melt lip along the card's top
// edge, when and where, what it holds, the session's column (every part with
// what's in it and its minutes), a link, that day's actions ("I can't that
// day" / "Short on time", in `actions`) and anything else (`extra`: the
// next-session tasks on a climbing workout, the plan's grid).
// Swipe down, tap above it or go back to close.

const SIDE = 24
const LIP = 15
const CLOSE_AFTER = 110
const DETAIL_W = 170

export interface SheetModel {
  key: string
  name: string                 // level 1
  line: string                 // level 2: "Tomorrow · 8:00 AM · Trepa"
  total?: string | null        // under it: "5 blocks · about 78 min"
  parts: ColumnPart[]
  empty?: string | null        // instead of the column ("Your coach will add the workout for this class.")
  link?: { label: string; onPress: () => void } | null
}

export function DaySheet({ sheet, actions, extra, onClose }: {
  sheet: SheetModel | null
  actions?: ReactNode
  extra?: ReactNode
  onClose: () => void
}) {
  return (
    <Modal visible={!!sheet} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      {sheet && <SheetBody sheet={sheet} actions={actions} extra={extra} onClose={onClose} />}
    </Modal>
  )
}

function SheetBody({ sheet, actions, extra, onClose }: {
  sheet: SheetModel
  actions?: ReactNode
  extra?: ReactNode
  onClose: () => void
}) {
  const t = usePaper()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const top = Math.max(insets.top + 40, Math.round(height * 0.16))
  const fit = fitHero(sheet.name, { maxWidth: Math.min(345, width - SIDE * 2), max: 76 })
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

  const columnH = Math.max(160, Math.min(340, height - top - 240 - (actions ? 150 : 40) - insets.bottom))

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
          <Level2 style={{ marginTop: 7 - HERO_PAD, marginHorizontal: SIDE }}>{sheet.line}</Level2>
          {!!sheet.total && <MonoText style={{ marginTop: 6, marginHorizontal: SIDE }}>{sheet.total}</MonoText>}
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: SIDE, paddingTop: 24, paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}>
          {sheet.parts.length > 0 ? (
            <TimeColumn parts={sheet.parts} height={columnH} detailWidth={DETAIL_W} />
          ) : sheet.empty ? (
            <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 22, color: t.muted }}>{sheet.empty}</Text>
          ) : null}
          {sheet.link && <MonoLink label={sheet.link.label} onPress={sheet.link.onPress} style={{ marginTop: 22 }} />}
          {actions && <View style={{ marginTop: 24, marginHorizontal: -8 }}>{actions}</View>}
          {extra && <View style={{ marginTop: 32 }}>{extra}</View>}
        </ScrollView>
      </Animated.View>
    </View>
  )
}
