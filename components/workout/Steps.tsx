import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { noteParts, slideAt, type NoteChip } from "@/utils/blockNotes"
import React, { useState } from "react"
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, Text, useWindowDimensions, View } from "react-native"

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

export function StepDeck({ steps, words, eyebrow, hint = "Swipe for the next step", style }: {
  steps: string[]
  words?: string[]
  /** The mono line on each card; default "Step 1 of 3". */
  eyebrow?: (i: number, n: number) => string
  hint?: string | null
  style?: object
}) {
  const t = usePaper()
  const { width } = useWindowDimensions()
  const [index, setIndex] = useState(0)
  const [tallest, setTallest] = useState(0)
  const n = steps.length
  const cardW = Math.min(width, 640) - SIDE * 2 - (n > 1 ? 24 : 0)
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(slideAt(e.nativeEvent.contentOffset.x, cardW + GAP, n))
  const label = (i: number) => (eyebrow ? eyebrow(i, n) : `Step ${i + 1} of ${n}`)
  const card = (s: string, i: number, measure = false) => (
    <View
      key={i}
      accessible
      accessibilityLabel={`${label(i)}. ${s.replace(/\*/g, "")}`}
      onLayout={measure ? (e) => { const height = Math.ceil(e.nativeEvent.layout.height); setTallest((h) => Math.max(h, height)) } : undefined}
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
