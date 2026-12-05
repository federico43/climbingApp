import { usePaper } from "@/components/paper"
import { space } from "@/theme/paper/tokens"
import React, { useRef, useState } from "react"
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native"

// Home's two slides, swiped sideways, with the page dots just above the tab
// bar (Federico's mock-up 2026-12-05). Each slide scrolls up and down on its
// own and pulls to refresh. The dots sit over the bottom of the slides, so
// each one keeps DOTS_AREA of room at the end.

const DOTS_AREA = 56

export function HomePager({
  slides,
  refreshing,
  onRefresh,
}: {
  slides: React.ReactNode[]
  refreshing: boolean
  onRefresh: () => void
}) {
  const t = usePaper()
  const { width } = useWindowDimensions()
  const scroller = useRef<ScrollView>(null)
  const [page, setPage] = useState(0)

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = Math.round(e.nativeEvent.contentOffset.x / width)
    if (next !== page) setPage(next)
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        // A sideways swipe must not turn into a pull-to-refresh or a vertical scroll.
        directionalLockEnabled
        style={{ flex: 1 }}
      >
        {slides.map((slide, i) => (
          <View key={i} style={{ width }}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: DOTS_AREA }}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.mintDeep} colors={[t.mintDeep]} />}
            >
              {slide}
            </ScrollView>
          </View>
        ))}
      </ScrollView>
      <Dots page={page} count={slides.length} onGo={(i) => scroller.current?.scrollTo({ x: i * width, animated: true })} />
    </View>
  )
}

function Dots({ page, count, onGo }: { page: number; count: number; onGo: (i: number) => void }) {
  const t = usePaper()
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 18, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10 }}>
      {Array.from({ length: count }, (_, i) => (
        <Pressable key={i} onPress={() => onGo(i)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Slide ${i + 1} of ${count}`} accessibilityState={{ selected: i === page }}>
          <View style={{ height: 11, width: i === page ? 38 : 11, borderRadius: 6, backgroundColor: t.ink, opacity: i === page ? 1 : 0.28 }} />
        </Pressable>
      ))}
    </View>
  )
}
