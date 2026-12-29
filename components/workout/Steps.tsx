import { usePageSize } from "@/components/home/day/pageSize"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { noteParts, slideAt, type NoteChip } from "@/utils/blockNotes"
import { moreBelow } from "@/utils/freeSession"
import { Ionicons } from "@expo/vector-icons"
import { LinearGradient } from "expo-linear-gradient"
import React, { useEffect, useRef, useState } from "react"
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, Text, View } from "react-native"

// The coach's steps, easy to read (Federico 2026-12-12: "too much text is
// hard to read, play with the font weight"): the key phrase in ExtraBold
// ink, the rest in Archivo Light.
//   StepDeck: before a part, one step per card to swipe (like Project
//     bouldering's strategy): big light type, every card as tall as the
//     longest, the next card peeking at the edge, dots and a hint under it.
//   StepList: while the part runs, the same steps as a short numbered list
//     (mono 01, 02…) split by hairlines, colour chips under a step.

const SIDE = 24
const GAP = 12

function StepText({ step, words, size, lineHeight }: { step: string; words?: string[]; size: number; lineHeight: number }) {
  const t = usePaper()
  return (
    <Text style={{ fontFamily: font.light, fontSize: size, lineHeight, color: t.ink }}>
      {noteParts(step, words).map((p, j) =>
        p.key ? <Text key={j} style={{ fontFamily: font.bold }}>{p.text}</Text> : <Text key={j}>{p.text}</Text>
      )}
    </Text>
  )
}

export function StepList({ steps, words, chips, style }: {
  steps: string[]
  words?: string[]
  chips?: Record<number, NoteChip[]>
  style?: object
}) {
  const t = usePaper()
  return (
    <View style={[{ paddingHorizontal: SIDE }, style]}>
      {steps.map((s, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 14, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: t.hairline }}>
          {steps.length > 1 && (
            <Text style={{ marginTop: 6, fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.2, color: t.muted }}>
              {String(i + 1).padStart(2, "0")}
            </Text>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <StepText step={s} words={words} size={18} lineHeight={26} />
            {!!chips?.[i]?.length && <Chips chips={chips[i]} />}
          </View>
        </View>
      ))}
    </View>
  )
}

// How tall the fade over cut-off steps is (Federico 2026-12-23: "larger,
// more visible"): about three lines, solid paper at its foot, with an arrow.
const FADE = 96

// The StepList of a running part, scrolling when it's longer than its room:
// while there's more to read, the steps fade into the paper with an arrow
// down; at the end the fade goes. With no `maxHeight` it takes the room left.
export function StepScroll({ maxHeight, ...list }: {
  steps: string[]
  words?: string[]
  chips?: Record<number, NoteChip[]>
  maxHeight?: number
}) {
  const t = usePaper()
  const [content, setContent] = useState(0)
  const [viewport, setViewport] = useState(0)
  const [y, setY] = useState(0)
  const more = moreBelow(content, viewport, y)
  const clear = `${t.paper}00`
  return (
    <View style={maxHeight ? { maxHeight } : { flex: 1 }}>
      <ScrollView
        style={maxHeight ? { flexGrow: 0 } : { flex: 1 }}
        contentContainerStyle={{ paddingTop: 12 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onLayout={(e) => setViewport(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => setContent(h)}
        onScroll={(e) => setY(e.nativeEvent.contentOffset.y)}
      >
        <StepList {...list} />
      </ScrollView>
      {more && (
        <LinearGradient
          pointerEvents="none"
          colors={[clear, `${t.paper}D9`, t.paper]}
          locations={[0, 0.55, 0.8]}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: FADE, alignItems: "center", justifyContent: "flex-end" }}
        >
          <Ionicons name="chevron-down" size={22} color={t.ink} />
        </LinearGradient>
      )}
    </View>
  )
}

// Route colours under a step: a hold dot and the name in an outlined pill;
// a colour to leave alone is dashed and crossed out.
export function Chips({ chips }: { chips: NoteChip[] }) {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
      {chips.map((c) => (
        <View
          key={c.label}
          accessible
          accessibilityLabel={c.struck ? `Not ${c.label}` : c.label}
          style={{
            height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: t.outline, borderStyle: c.struck ? "dashed" : "solid",
            flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12,
          }}
        >
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.color }} />
          <Text
            style={{
              fontFamily: font.bold, fontSize: 13, color: c.struck ? t.muted : t.ink,
              textDecorationLine: c.struck ? "line-through" : "none",
            }}
          >
            {c.label}
          </Text>
        </View>
      ))}
    </View>
  )
}

export function StepDeck({ steps, words, eyebrow, hint = "Swipe for the next step", index: shown, style }: {
  steps: string[]
  words?: string[]
  /** The mono line on each card; default "Step 1 of 3". */
  eyebrow?: (i: number, n: number) => string
  hint?: string | null
  /** The card on show, when something else picks it (the coach writing it). */
  index?: number
  style?: object
}) {
  const t = usePaper()
  const { width } = usePageSize()
  const [swiped, setIndex] = useState(0)
  const [heights, setHeights] = useState<Record<number, number>>({})
  const list = useRef<ScrollView>(null)
  const n = steps.length
  const index = Math.max(0, Math.min(n - 1, shown ?? swiped))
  const tallest = steps.reduce((h, _, i) => Math.max(h, heights[i] ?? 0), 0)
  const cardW = Math.min(width, 640) - SIDE * 2 - (n > 1 ? 24 : 0)
  useEffect(() => {
    if (shown != null) list.current?.scrollTo({ x: index * (cardW + GAP), animated: true })
  }, [shown, index, cardW])
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(slideAt(e.nativeEvent.contentOffset.x, cardW + GAP, n))
  const label = (i: number) => (eyebrow ? eyebrow(i, n) : `Step ${i + 1} of ${n}`)
  const card = (s: string, i: number, measure = false) => (
    <View
      key={i}
      accessible
      accessibilityLabel={`${label(i)}. ${s.replace(/\*/g, "")}`}
      onLayout={measure ? (e) => { const height = Math.ceil(e.nativeEvent.layout.height); setHeights((h) => (h[i] === height ? h : { ...h, [i]: height })) } : undefined}
      style={{
        width: cardW, minHeight: measure ? undefined : tallest || undefined, borderRadius: 26, borderWidth: 1.5, borderColor: t.outline,
        backgroundColor: t.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.55)", padding: 22,
      }}
    >
      <Text style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: t.muted }}>{label(i)}</Text>
      <View style={{ marginTop: 14 }}>
        <StepText step={s} words={words} size={25} lineHeight={33} />
      </View>
    </View>
  )
  return (
    <View style={style}>
      {/* Every card as tall as the longest: measured once off screen. */}
      <View pointerEvents="none" style={{ position: "absolute", opacity: 0, left: 0, top: 0 }}>
        {steps.map((s, i) => card(s, i, true))}
      </View>
      <ScrollView
        ref={list}
        horizontal
        snapToInterval={cardW + GAP}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onEnd}
        contentContainerStyle={{ paddingHorizontal: SIDE, gap: GAP }}
        accessibilityLabel={`${n} cards, swipe for the next one`}
      >
        {steps.map((s, i) => card(s, i))}
      </ScrollView>
      {n > 1 && (
        <View style={{ marginTop: 18, alignItems: "center", gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {steps.map((_, i) => (
              <View key={i} style={{ width: i === index ? 20 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? t.ink : t.hairline }} />
            ))}
          </View>
          {!!hint && (
            <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.3, textTransform: "uppercase", color: t.muted }}>{hint}</Text>
          )}
        </View>
      )}
    </View>
  )
}
