import { PosterHeadline } from "@/components/paper"
import { fmtKg, ScaleStatusLine, useNow } from "@/components/scale/ScaleViews"
import { PhotoCardScreen } from "@/components/sc/ScSet"
import { Kicker, Link, OptionCard, OutlineButton, ScFooter, ScPhoto, ScTitle, useSheetColor } from "@/components/sc/ui"
import { scaleLive, setDemoPull, useScale, zeroScale } from "@/services/scale"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import type { WeightUnit } from "@/utils/scProgression"
import React from "react"
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"

// Edge Lifts' own screens (Federico's canvas, 2026-12-08): weights or the
// portable scale first, the scale's setup, "Last time you did 48 kg", the
// warm-up as rising columns, and the card between warm-up holds.

const MINT = "#8AD6A2"

export type EdgeHow = "weights" | "scale"

/** "How are you doing them today?" Weights or Scale, then Next. */
export function EdgeChoose({ name, photoUri, value, onChange, onNext }: {
  name: string; photoUri?: string; value: EdgeHow; onChange: (v: EdgeHow) => void; onNext: () => void
}) {
  return (
    <PhotoCardScreen photoUri={photoUri} position="50% 45%" footer={{ label: "Next", icon: "arrow-forward", onPress: onNext }}>
      <ScTitle size={30}>{name}</ScTitle>
      <Kicker style={{ marginTop: 18 }}>How are you doing them today?</Kicker>
      <View style={styles.options}>
        <OptionCard icon="barbell-outline" title="Weights" line="Lift a loading pin with plates." selected={value === "weights"} onPress={() => onChange("weights")} />
        <OptionCard icon="bluetooth" title="Scale" line="Pull on your portable scale." selected={value === "scale"} onPress={() => onChange("scale")} />
      </View>
    </PhotoCardScreen>
  )
}

/** "Last time you did 48 kg": use it, or change it. */
export function EdgeConfirm({ name, photoUri, how, weight, last, unit, sign, onChange, onUse }: {
  name: string; photoUri?: string; how?: EdgeHow; weight: number; last: number; unit: WeightUnit
  /** "+" for weight added (Max Hangs). */
  sign?: string
  onChange: () => void; onUse: () => void
}) {
  const t = usePaper()
  const { height } = useWindowDimensions()
  const small = height < 700
  const changed = weight !== last
  const n = `${sign ?? ""}${weight}`
  return (
    <PhotoCardScreen photoUri={photoUri} position="50% 45%" footer={{ label: `Use ${n} ${unit}`, icon: "arrow-forward", onPress: onUse }}>
      <Kicker>{how ? `${name} · ${how === "scale" ? "on the scale" : "with weights"}` : name}</Kicker>
      <ScTitle size={30} style={{ marginTop: 4 }}>{changed ? "Today you'll do" : "Last time you did"}</ScTitle>
      <View style={styles.bigRow} accessible accessibilityLabel={`${n} ${unit}`}>
        <PosterHeadline size={small ? 110 : 150} wordPerLine={false} numberOfLines={1}>{n}</PosterHeadline>
        <Text style={[styles.bigUnit, { color: t.ink }]}>{unit}</Text>
      </View>
      <Text style={[styles.line, { color: t.ink }]}>Today&apos;s warm-up and main set are built on it.</Text>
      <View style={{ alignSelf: "flex-start", marginTop: 14 }}>
        <OutlineButton label="Change it" icon="pencil" height={52} onPress={onChange} />
      </View>
    </PhotoCardScreen>
  )
}

export interface WarmupStep { weight: number; secs: number }

/** "Warm up first": the holds as columns rising with the weight. */
export function WarmupSummary({ name, photoUri, how, sets, unit, sides, restSecs, onStart, onSkip }: {
  name: string; photoUri?: string; how?: EdgeHow; sets: WarmupStep[]; unit: WeightUnit; sides: boolean; restSecs: number
  onStart: () => void; onSkip: () => void
}) {
  const t = usePaper()
  const { height } = useWindowDimensions()
  const small = height < 700
  const H = small ? 170 : 240
  const base = small ? 70 : 80
  const n = sets.length
  const rest = restSecs >= 60 && restSecs % 60 === 0 ? `${restSecs / 60} min` : `${restSecs} s`
  const fg = t.mode === "dark" ? t.ink : t.paper
  const colBg = t.mode === "dark" ? "#1D1A22" : t.ink
  return (
    <PhotoCardScreen photoUri={photoUri} position="50% 45%" footer={{ label: "Start", icon: "play", onPress: onStart, link: { label: "Skip the warm-up", onPress: onSkip } }}>
      <Kicker>{how ? `${name} · ${how === "scale" ? "on the scale" : "with weights"}` : name}</Kicker>
      <ScTitle size={small ? 32 : 40} style={{ marginTop: 4 }}>Warm up first</ScTitle>
      <Text style={[styles.line, { color: t.ink, marginTop: 8 }]}>
        {n} short holds{sides ? ", each side" : ""}, getting heavier. {rest} rest between them.
      </Text>
      <View style={[styles.stairs, { height: H }]}>
        {sets.map((s, i) => {
          const h = n > 1 ? base + (i * (H - base)) / (n - 1) : H
          return (
            <View
              key={i}
              accessible
              accessibilityLabel={`Warm-up ${i + 1}: ${s.weight > 0 ? `${s.weight} ${unit}` : "bodyweight"}, ${s.secs} seconds`}
              style={[styles.stair, { height: h, backgroundColor: colBg }]}
            >
              <Text style={[styles.stairKg, { color: MINT }]} numberOfLines={1} adjustsFontSizeToFit>
                {s.weight > 0 ? s.weight : "BW"}{s.weight > 0 && <Text style={styles.stairUnit}> {unit}</Text>}
              </Text>
              <Text style={[styles.stairSecs, { color: fg }]}>{s.secs} s</Text>
            </View>
          )
        })}
      </View>
    </PhotoCardScreen>
  )
}

/** The card between holds: what's next, with the photo whole (canvas EdgeWarmRest). */
export function NextCard({ photoUri, title, meta, cols }: {
  photoUri?: string; title: string; meta?: string; cols: { label: string; value: string }[]
}) {
  const t = usePaper()
  const sheet = useSheetColor()
  return (
    <View style={[styles.nextCard, { backgroundColor: sheet, borderColor: t.mode === "dark" ? "rgba(255,255,255,0.09)" : "rgba(18,16,20,0.10)" }]}>
      <ScPhoto uri={photoUri} style={styles.nextPhoto} contain />
      <View style={styles.nextName}>
        <Text style={[styles.nextTitle, { color: t.ink }]} numberOfLines={2}>{title}</Text>
        {!!meta && <Text style={[styles.nextMeta, { color: t.textMuted }]} numberOfLines={1}>{meta}</Text>}
      </View>
      <View style={styles.nextCols}>
        {cols.map((c, i) => (
          <React.Fragment key={c.label}>
            {i > 0 && <View style={{ width: 1, backgroundColor: t.hairline }} />}
            <View style={{ flexShrink: 1 }}>
              <Kicker>{c.label}</Kicker>
              <Text style={[styles.nextValue, { color: t.ink }]} numberOfLines={1} adjustsFontSizeToFit>{c.value}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>
    </View>
  )
}

/** A rest that shows the next hold (the time is the header's pill). */
export function NextRest({ kicker, title, card, footer, link }: {
  kicker: string; title: string; card: React.ReactNode; footer: { label: string; onPress: () => void }
  link?: { label: string; onPress: () => void }
}) {
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <Kicker>{kicker}</Kicker>
        <ScTitle size={30} style={{ marginTop: 4 }}>{title}</ScTitle>
        <View style={{ marginTop: 18, flex: 1 }}>{card}</View>
      </ScrollView>
      <ScFooter label={footer.label} icon="play-skip-forward" onPress={footer.onPress}>
        {!!link && <Link label={link.label} onPress={link.onPress} align="center" />}
      </ScFooter>
    </View>
  )
}

// ─── The scale's setup ──────────────────────────────────────────────────────

const STEPS = [
  { head: "Turn it on", line: "Set it to kg." },
  { head: "Hook it up", line: "Anchor, scale, then the edge." },
  { head: "Let go", line: "Nothing pulling on it." },
]

/** Three steps, then "Scale found" with the live number and Zero. */
export function ScaleSetup({ name, unit, onNext, onWeights }: {
  name: string; unit: WeightUnit; onNext: () => void; onWeights: () => void
}) {
  const t = usePaper()
  const s = useScale()
  const now = useNow(250)
  const live = scaleLive(s, now)
  const { height } = useWindowDimensions()
  const small = height < 700
  const fg = t.mode === "dark" ? t.ink : t.paper
  const colBg = t.mode === "dark" ? "#1D1A22" : t.ink
  const searching = s.status === "searching" || s.status === "starting" || s.status === "off"
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <Kicker>{`${name} · on the scale`}</Kicker>
        <ScTitle size={small ? 32 : 40} style={{ marginTop: 4 }}>Set up your scale</ScTitle>
        <View style={{ marginTop: 8, opacity: live ? 0.45 : 1 }}>
          {STEPS.map((st, i) => (
            <View key={st.head} style={[styles.step, { borderBottomColor: t.hairline, paddingVertical: small ? 10 : 14 }]}>
              <Text style={[styles.stepN, { color: t.ink }]}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.stepHead, { color: t.ink }]}>{st.head}</Text>
                <Text style={[styles.stepLine, { color: t.textMuted }]}>{st.line}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={{ flex: 1, minHeight: 16 }} />
        {live ? (
          <View style={[styles.found, { backgroundColor: colBg }]}>
            <View style={styles.foundHead}>
              <View style={styles.foundDot} />
              <Text style={[styles.foundTitle, { color: fg }]}>{s.demo ? "Demo scale found" : "Scale found"}</Text>
            </View>
            <View style={styles.foundRow}>
              <Text style={[styles.foundKg, { color: MINT }]} accessibilityLabel={`${fmtKg(s.kg ?? 0, unit)} ${unit} now`}>
                {fmtKg(s.kg ?? 0, unit)}<Text style={[styles.foundUnit, { color: fg }]}> {unit}</Text>
              </Text>
              <Pressable onPress={zeroScale} accessibilityRole="button" accessibilityLabel="Zero the scale" style={({ pressed }) => [styles.zero, { borderColor: fg }, pressed && { opacity: 0.7 }]}>
                <Text style={[styles.zeroText, { color: fg }]}>Zero</Text>
              </Pressable>
            </View>
            <Text style={[styles.foundLine, { color: fg }]}>Give it a pull: the number should move.</Text>
            {s.demo && (
              <Pressable onPressIn={() => setDemoPull(true)} onPressOut={() => setDemoPull(false)} style={[styles.demo, { borderColor: fg }]}>
                <Text style={[styles.foundLine, { color: fg, marginTop: 0 }]}>Demo scale: press and hold here to pull</Text>
              </Pressable>
            )}
          </View>
        ) : searching && s.at === 0 ? (
          <View style={[styles.looking, { backgroundColor: sheetFill(t.mode), borderColor: t.mode === "dark" ? "rgba(255,255,255,0.09)" : "rgba(18,16,20,0.10)" }]}>
            <ActivityIndicator size="large" color={t.ink} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.lookingTitle, { color: t.ink }]}>Looking for it…</Text>
              <Text style={[styles.stepLine, { color: t.textMuted }]}>Keep the phone close to the scale.</Text>
            </View>
          </View>
        ) : (
          <View style={[styles.looking, { flexDirection: "column", alignItems: "stretch", gap: 8, backgroundColor: sheetFill(t.mode), borderColor: t.mode === "dark" ? "rgba(255,255,255,0.09)" : "rgba(18,16,20,0.10)" }]}>
            <ScaleStatusLine s={s} now={now} unit={unit} />
          </View>
        )}
        <View style={{ height: 8 }} />
        <Link label="Use weights instead" onPress={onWeights} align="center" />
      </ScrollView>
      <ScFooter label="Next" icon="arrow-forward" onPress={onNext} disabled={!live} />
    </View>
  )
}

const sheetFill = (mode: string) => (mode === "dark" ? "#1B1822" : "#FFFFFF")

const styles = StyleSheet.create({
  options: { flexDirection: "row", gap: 10, marginTop: 10 },
  bigRow: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginTop: 14 },
  bigUnit: { fontFamily: font.title, fontSize: 44, lineHeight: 52, textTransform: "uppercase", marginBottom: 6 },
  line: { fontFamily: font.body, fontSize: 16, lineHeight: 23, marginTop: 10 },
  stairs: { flexDirection: "row", gap: 4, alignItems: "flex-end", marginTop: 16 },
  stair: {
    flex: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderBottomLeftRadius: 4, borderBottomRightRadius: 4,
    paddingVertical: 12, paddingHorizontal: 10, justifyContent: "space-between",
  },
  stairKg: { fontFamily: font.title, fontSize: 32, lineHeight: 32, textTransform: "uppercase" },
  stairUnit: { fontSize: 14 },
  stairSecs: { fontFamily: font.title, fontSize: 24, lineHeight: 26, textTransform: "uppercase" },
  nextCard: {
    padding: 12, borderRadius: 28, borderWidth: 1, flex: 1, maxHeight: 520,
    shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 15, shadowOffset: { width: 0, height: 14 }, elevation: 4,
  },
  nextPhoto: { flex: 1, minHeight: 140, borderRadius: 18 },
  nextName: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10, marginTop: 10 },
  nextTitle: { flex: 1, fontFamily: font.title, fontSize: 20, lineHeight: 21, textTransform: "uppercase" },
  nextMeta: { fontFamily: font.body, fontSize: 13 },
  nextCols: { flexDirection: "row", gap: 20, marginTop: 14 },
  nextValue: { fontFamily: font.title, fontSize: 44, lineHeight: 46, textTransform: "uppercase" },
  step: { flexDirection: "row", gap: 16, alignItems: "flex-start", borderBottomWidth: 1 },
  stepN: { fontFamily: font.poster, fontSize: 56, lineHeight: 50, width: 40, includeFontPadding: false },
  stepHead: { fontFamily: font.title, fontSize: 26, lineHeight: 28, textTransform: "uppercase" },
  stepLine: { fontFamily: font.body, fontSize: 15, lineHeight: 21, marginTop: 4 },
  found: { padding: 18, borderRadius: 24 },
  foundHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  foundDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: MINT },
  foundTitle: { fontFamily: font.title, fontSize: 24, textTransform: "uppercase" },
  foundRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 10 },
  foundKg: { fontFamily: font.poster, fontSize: 96, lineHeight: 86, includeFontPadding: false, fontVariant: ["tabular-nums"] },
  foundUnit: { fontFamily: font.title, fontSize: 28 },
  zero: { height: 48, paddingHorizontal: 22, borderRadius: 24, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  zeroText: { fontFamily: font.bold, fontSize: 16 },
  foundLine: { fontFamily: font.body, fontSize: 15, marginTop: 8, opacity: 0.75 },
  demo: { marginTop: 10, borderWidth: 1.5, borderStyle: "dashed", borderRadius: 14, padding: 10, alignItems: "center" },
  looking: { flexDirection: "row", alignItems: "center", gap: 14, padding: 18, borderRadius: 24, borderWidth: 1 },
  lookingTitle: { fontFamily: font.title, fontSize: 24, textTransform: "uppercase" },
})
