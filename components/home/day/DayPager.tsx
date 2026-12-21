import { usePaper } from "@/components/paper"
import { useWorkoutModalVisible } from "@/contexts/workoutOverlay"
import { useFocusEffect } from "@react-navigation/native"
import { setStatusBarStyle } from "expo-status-bar"
import { useCallback, useEffect, useState, type ReactNode, type RefObject } from "react"
import {
  Animated, Pressable, RefreshControl, ScrollView, useWindowDimensions, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// The day Home's pages (Today · Upcoming workouts), swiped sideways, with the page
// dots at the bottom (canvas Home1–Home6; Stats moved to the coach's athlete
// page, 2026-12-12), and Coach feedback third while there is some
// (2026-12-21). Each page scrolls on its own and pulls to refresh. A
// page's melt is drawn behind its scroll and moves with it, so it can run up
// under the status bar (where the scroll can't draw) and the letters stay in
// it. A page's footer (the Start bar) stays put above the dots.
//
// The status bar text is light while a page's melt is under it.

export interface DayPage {
  key: string
  name?: string           // for the page dots (screen readers)
  // A whole screen with its own scroll and safe area (the Videos page of an
  // "Online focused" Home): drawn as is, no scroll or melt around it.
  raw?: boolean
  // A function gets the height the page shows without scrolling (above the footer).
  content: ReactNode | ((viewport: number) => ReactNode)
  melt?: ReactNode        // drawn in screen coordinates, behind the page
  footer?: ReactNode
  footerHeight?: number
}

// Above the tab bar's bottom inset: the dots sit 18 up, the footer 16 above them.
const DOTS_BOTTOM = 18
const DOTS_H = 11
export const FOOTER_BOTTOM = DOTS_BOTTOM + DOTS_H + 16
const MELT_UNDER_STATUS = 40 // scrolled past this, the melt has left the status bar

export function DayPager({ pages, start = 0, refreshing, onRefresh, goTo }: {
  pages: DayPage[]
  // The page it opens on (Today; an "Online focused" Home has Videos left of it).
  start?: number
  refreshing: boolean
  onRefresh: () => void
  // Filled with a function that turns to a page (the Rest page's "See what's coming up").
  goTo?: RefObject<((page: number) => void) | null>
}) {
  const t = usePaper()
  const { width } = useWindowDimensions()
  const [scroller, setScroller] = useState<ScrollView | null>(null)
  const [page, setPage] = useState(start)
  const [scrolledPast, setScrolledPast] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!goTo) return
    goTo.current = (i: number) => scroller?.scrollTo({ x: i * width, animated: true })
  }, [goTo, scroller, width])

  const current = pages[page]
  const light = t.mode === "dark" || ((!!current?.melt || !!current?.raw) && !scrolledPast[current.key])
  // Under the workout overlay the overlay sets the status bar; set it again
  // when the overlay closes.
  const overlay = useWorkoutModalVisible()
  useFocusEffect(
    useCallback(() => {
      if (overlay) return
      setStatusBarStyle(light ? "light" : "dark", true)
      return () => setStatusBarStyle(t.mode === "dark" ? "light" : "dark", true)
    }, [light, t.mode, overlay])
  )

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = Math.round(e.nativeEvent.contentOffset.x / width)
    if (next !== page && next >= 0 && next < pages.length) setPage(next)
  }

  const onPast = useCallback((key: string, past: boolean) => {
    setScrolledPast((s) => (!!s[key] === past ? s : { ...s, [key]: past }))
  }, [])

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={setScroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        directionalLockEnabled
        contentOffset={{ x: start * width, y: 0 }}
        onLayout={() => { if (start > 0 && page === start) scroller?.scrollTo({ x: start * width, animated: false }) }}
        style={{ flex: 1 }}
      >
        {pages.map((p) => (
          <Page key={p.key} page={p} width={width} refreshing={refreshing} onRefresh={onRefresh} onPast={onPast} />
        ))}
      </ScrollView>
      <Dots page={page} names={pages.map((p) => p.name ?? p.key)} onGo={(i) => scroller?.scrollTo({ x: i * width, animated: true })} />
    </View>
  )
}

function Page({ page, width, refreshing, onRefresh, onPast }: {
  page: DayPage
  width: number
  refreshing: boolean
  onRefresh: () => void
  onPast: (key: string, past: boolean) => void
}) {
  const insets = useSafeAreaInsets()
  const [y] = useState(() => new Animated.Value(0))
  const [past, setPast] = useState(false)
  const [viewport, setViewport] = useState(0)
  const bottom = page.footer ? FOOTER_BOTTOM + (page.footerHeight ?? 64) + 24 : FOOTER_BOTTOM + 24
  const onScroll = Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
    useNativeDriver: true,
    listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const now = e.nativeEvent.contentOffset.y > MELT_UNDER_STATUS
      if (now !== past) {
        setPast(now)
        onPast(page.key, now)
      }
    },
  })
  if (page.raw) {
    return <View style={{ width, flex: 1 }}>{typeof page.content === "function" ? page.content(0) : page.content}</View>
  }
  return (
    <View style={{ width, flex: 1 }}>
      {page.melt && (
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, transform: [{ translateY: Animated.multiply(y, -1) }] }}>
          {page.melt}
        </Animated.View>
      )}
      <Animated.ScrollView
        style={{ flex: 1, marginTop: insets.top }}
        onLayout={(e) => setViewport(Math.round(e.nativeEvent.layout.height))}
        contentContainerStyle={{ paddingBottom: bottom }}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={page.melt ? "#F2F1F0" : undefined} />}
      >
        {typeof page.content === "function" ? (viewport > 0 ? page.content(Math.max(0, viewport - bottom)) : null) : page.content}
      </Animated.ScrollView>
      {page.footer && (
        <View style={{ position: "absolute", left: 16, right: 16, bottom: FOOTER_BOTTOM }}>{page.footer}</View>
      )}
    </View>
  )
}

function Dots({ page, names, onGo }: { page: number; names: string[]; onGo: (i: number) => void }) {
  const t = usePaper()
  const count = names.length
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: DOTS_BOTTOM, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10 }}>
      {Array.from({ length: count }, (_, i) => (
        <Pressable
          key={i}
          onPress={() => onGo(i)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={names[i] ?? `Page ${i + 1}`}
          accessibilityState={{ selected: i === page }}
        >
          <View style={{ height: DOTS_H, width: i === page ? 38 : DOTS_H, borderRadius: 6, backgroundColor: t.ink, opacity: i === page ? 1 : 0.28 }} />
        </Pressable>
      ))}
    </View>
  )
}
