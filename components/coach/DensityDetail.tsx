import { IconButton, Mono, PaperBackground, usePaper } from "@/components/paper"
import { SectionRule } from "@/components/paper/PaperRows"
import { colourOf } from "@/components/home/ExplorationDetail"
import { font, space } from "@/theme/paper/tokens"
import type { DensitySessionStat } from "@/utils/athleteStats"
import { colourLabel } from "@/utils/boulderColours"
import {
  DENSITY_FLASHES_FOR_COLOUR, densityByColour, densityByWall, densityFlashColour, densityGo, densityGoes, hardestOf, type DensityClimb,
} from "@/utils/densityFlash"
import { formatPoints, wallLabel } from "@/utils/routeExploration"
import { useState } from "react"
import { Modal, Pressable, ScrollView, Text, View } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

// A Density test in detail (Federico 2026-12-31). The coach opens it from the
// Density test panel on the Stats tab; the breakdown under the score is also
// what a past session shows for the block. A colour here only ever means a
// boulder colour.

const BAR_MAX = 64

export function DensityDetail({ tests, index, onPick, onClose }: {
  tests: DensitySessionStat[]   // oldest first
  index: number | null          // the test shown; null = closed
  onPick: (index: number) => void
  onClose: () => void
}) {
  // Keeps the last test drawn while the page slides away.
  const [shown, setShown] = useState(tests.length - 1)
  if (index != null && index !== shown) setShown(index)
  const at = Math.min(shown, tests.length - 1)
  const test = tests[at]
  return (
    <Modal visible={index != null} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      {/* A Modal sits outside the app's SafeAreaProvider: without its own, the
          header slides under the iOS status bar / notch. */}
      <SafeAreaProvider>
        <PaperBackground>
          <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
            <Head label={test.label} onClose={onClose} />
            <ScrollView contentContainerStyle={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: space.gutter, paddingBottom: 32, gap: 24 }}>
              <Score test={test} previous={tests[at - 1] ?? null} />
              {tests.length > 1 && <Tests tests={tests} at={at} onPick={onPick} />}
              {test.boulders.length > 0
                ? <DensityBreakdown climbs={test.boulders} />
                : <Line>This test has no colours saved, only its score.</Line>}
            </ScrollView>
          </SafeAreaView>
        </PaperBackground>
      </SafeAreaProvider>
    </Modal>
  )
}

function Head({ label, onClose }: { label: string; onClose: () => void }) {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: space.gutter, paddingTop: 8, paddingBottom: 14 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Mono color={t.label}>{label}</Mono>
        <Text style={{ fontFamily: font.title, fontSize: 30, color: t.ink }}>Density test</Text>
      </View>
      <IconButton icon="close" label="Close" onPress={onClose} />
    </View>
  )
}

function Line({ children }: { children: string }) {
  const t = usePaper()
  return <Text style={{ fontFamily: font.body, fontSize: 15, lineHeight: 21, color: t.textMuted }}>{children}</Text>
}

// The score, against the test before it, and what it was made of.
function Score({ test, previous }: { test: DensitySessionStat; previous: DensitySessionStat | null }) {
  const t = usePaper()
  const tops = test.boulders.filter((b) => b.sent)
  const flashes = tops.filter((b) => b.tries === 1).length
  const hardest = hardestOf(tops)
  const diff = previous ? Math.round((test.score - previous.score) * 10) / 10 : null
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", flexWrap: "wrap", gap: 10 }}>
        <Text style={{ fontFamily: font.black, fontSize: 56, lineHeight: 60, color: t.ink }}>{formatPoints(test.score)}</Text>
        <Text style={{ fontFamily: font.bold, fontSize: 20, lineHeight: 34, color: t.ink }}>{test.score === 1 ? "point" : "points"}</Text>
        {diff != null && (
          <View style={{ marginBottom: 8, borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: diff > 0 ? t.mint : "transparent", borderColor: diff > 0 ? t.mint : t.outline }}>
            <Mono color={diff > 0 ? t.onMint : t.ink}>{diff === 0 ? `Same as ${previous!.label}` : `${diff > 0 ? "▲" : "▼"} ${formatPoints(Math.abs(diff))} vs ${previous!.label}`}</Mono>
          </View>
        )}
      </View>
      {test.boulders.length > 0 && (
        <View style={{ flexDirection: "row", paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline }}>
          <Fact value={`${tops.length} of ${test.boulders.length}`} label="Sent" />
          <Fact value={String(flashes)} label={flashes === 1 ? "Flash" : "Flashes"} divider />
          <Fact value={hardest ? colourLabel(hardest) : "–"} dot={hardest ? colourOf(t, hardest) : undefined} label="Hardest" divider />
        </View>
      )}
    </View>
  )
}

function Fact({ value, label, dot, divider }: { value: string; label: string; dot?: string; divider?: boolean }) {
  const t = usePaper()
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 2, paddingLeft: divider ? 12 : 0, borderLeftWidth: divider ? 1 : 0, borderLeftColor: t.hairline }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {dot && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: dot }} />}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ flexShrink: 1, fontFamily: font.black, fontSize: 20, lineHeight: 26, color: t.ink }}>{value}</Text>
      </View>
      <Mono size={9.5} color={t.label}>{label}</Mono>
    </View>
  )
}

// Every test's score; tap one to read it. Starts at the newest.
function Tests({ tests, at, onPick }: { tests: DensitySessionStat[]; at: number; onPick: (index: number) => void }) {
  const t = usePaper()
  const peak = Math.max(1, ...tests.map((s) => s.score))
  const [scroller, setScroller] = useState<ScrollView | null>(null)
  return (
    <View style={{ gap: 10 }}>
      <SectionRule>All tests · tap one</SectionRule>
      <ScrollView ref={setScroller} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => scroller?.scrollToEnd({ animated: false })} contentContainerStyle={{ alignItems: "flex-end", gap: 6 }}>
        {tests.map((s, i) => {
          const on = i === at
          return (
            <Pressable
              key={i}
              onPress={() => onPick(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${s.label}, ${formatPoints(s.score)} points`}
              style={{ width: 56, alignItems: "center", gap: 4, paddingTop: 6 }}
            >
              <Text style={{ fontFamily: on ? font.bold : font.body, fontSize: 13, color: on ? t.ink : t.muted }}>{formatPoints(s.score)}</Text>
              <View style={{ width: 28, height: Math.max(4, Math.round((s.score / peak) * BAR_MAX)), borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: on ? t.ink : t.rail }} />
              <Mono size={9} color={on ? t.ink : t.muted} numberOfLines={1} style={{ letterSpacing: 0.6 }}>{s.label}</Mono>
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}

// Colours, walls, then each boulder in the order they climbed it.
export function DensityBreakdown({ climbs }: { climbs: DensityClimb[] }) {
  const t = usePaper()
  const colours = densityByColour(climbs)
  const walls = densityByWall(climbs)
  const flash = densityFlashColour(climbs)
  const most = Math.max(1, ...colours.map((c) => c.tried))
  return (
    <View style={{ gap: 24 }}>
      <View style={{ gap: 14 }}>
        <SectionRule>By colour</SectionRule>
        {colours.map((c) => {
          const hex = colourOf(t, c.key)
          return (
            <View key={c.key} accessible accessibilityLabel={`${colourLabel(c.key)}: ${c.sent} of ${c.tried} sent. ${densityGoes(c)}`} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontFamily: font.bold, fontSize: 17, color: t.ink }}>{colourLabel(c.key)}</Text>
                <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>{`${c.sent} of ${c.tried} sent`}</Text>
              </View>
              {/* As long as the boulders tried, filled up to the ones sent. */}
              <View style={{ width: `${(c.tried / most) * 100}%`, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: hex, overflow: "hidden" }}>
                <View style={{ width: `${(c.sent / c.tried) * 100}%`, height: "100%", backgroundColor: hex }} />
              </View>
              <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.textMuted }}>{densityGoes(c)}</Text>
            </View>
          )
        })}
        <Text style={{ fontFamily: font.body, fontSize: 15, lineHeight: 21, color: t.ink }}>
          <Text style={{ fontFamily: font.bold }}>Flash colour: </Text>
          {flash ? `${colourLabel(flash)}, the hardest with ${DENSITY_FLASHES_FOR_COLOUR} or more flashes.` : `no colour with ${DENSITY_FLASHES_FOR_COLOUR} or more flashes yet.`}
        </Text>
      </View>

      {walls.length > 0 && (
        <View>
          <SectionRule>By wall</SectionRule>
          {walls.map((w, i) => (
            <View key={w.key} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.hairline }}>
              <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 17, color: t.ink }}>{wallLabel(w.key)}</Text>
              <Text style={{ fontFamily: font.body, fontSize: 15, color: t.textMuted }}>{`${w.sent} of ${w.tried} sent`}</Text>
              <View style={{ width: 82, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                {w.hardest && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colourOf(t, w.hardest) }} />}
                <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.bold, fontSize: 15, color: t.ink }}>{w.hardest ? colourLabel(w.hardest) : "–"}</Text>
              </View>
            </View>
          ))}
          <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted, textAlign: "right" }}>Colour = hardest sent there</Text>
        </View>
      )}

      <View>
        <SectionRule>Every boulder, in order</SectionRule>
        {climbs.map((c, i) => (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.hairline }}>
            <Mono color={t.label} style={{ width: 22 }}>{String(i + 1).padStart(2, "0")}</Mono>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colourOf(t, c.colour) }} />
            <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 15, color: t.ink }}>{[colourLabel(c.colour), c.wall && wallLabel(c.wall)].filter(Boolean).join(" · ")}</Text>
            <Text style={{ fontFamily: c.sent ? font.bold : font.body, fontSize: 14, color: c.sent ? t.ink : t.textMuted }}>{densityGo(c)}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}
