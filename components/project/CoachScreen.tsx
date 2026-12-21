import { StartBar, usePaper } from "@/components/paper"
import { RichLine, SectionLabel } from "@/components/paper/PaperRows"
import { PartHero } from "@/components/workout/WorkoutHero"
import { font } from "@/theme/paper/tokens"
import { NOTHING_YET, type Choice, type CoachEvent, type Screen } from "@/utils/projectCoach"
import { useState } from "react"
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import { artTint, CardArt } from "./CardArt"
import { HiSentence, MintBar, StrokeIcon } from "./CoachParts"

// One screen of the coach (Federico's design 2026-12-08, Player.dc.html):
// big type, one idea per screen, no subtitles on the options. A circle to
// tap (Film / Step back / End now), two big drawn cards for a two-answer
// question (a minor third as a link), a list of choices, or chips with a
// button under them. `onEvent` logs the tap; a film circle asks for the
// camera instead (`onFilm`).
//
// The options fill the room under the title (Federico 2026-12-08: "all the
// cards fill the empty space"). On a short phone (iPhone SE) the title,
// circle and cards are a size smaller, and if a long title still doesn't
// leave room for the options at their smallest, the screen scrolls instead
// of running under the session log.

// Under 700 pt tall: iPhone SE / 8 class.
const useCompact = () => useWindowDimensions().height < 700

export function CoachScreen({ screen, onEvent, onFilm }: {
  screen: Exclude<Screen, { kind: "summary" }>
  onEvent: (e: CoachEvent) => void
  onFilm: (e: CoachEvent) => void
}) {
  const t = usePaper()
  const compact = useCompact()
  const s = screen
  const top = compact ? 16 : 22
  // The question is the big name (restyle canvas, Project bouldering
  // boards, Federico 2026-12-12), left with the side melt; the eyebrow
  // ("Go 1 · 23:10 left") is level 2.
  return (
    <View style={{ flex: 1 }}>
    <PartHero title={s.title} l2={s.eyebrow} max={compact ? 48 : 58} />
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: compact ? 12 : 18, paddingBottom: 8 }}
      alwaysBounceVertical={false}
    >
      {s.kind === "circle" && !!s.body && (
        <RichLine text={s.body} />
      )}

      {s.kind === "recap" && (
        <>
          <SectionLabel style={{ marginTop: 8 }}>Last time</SectionLabel>
          <View style={{ marginTop: 10 }}>
            <HiSentence s={s.line} size={30} lineHeight={37} />
          </View>
          {!!s.remember && <RichLine text={`Remember *${s.remember}*.`} size={20} lineHeight={28} style={{ marginTop: 16 }} />}
          <View style={{ flex: 1, minHeight: 16 }} />
          <MintBar label="Let's go" onPress={() => onEvent(s.go)} />
        </>
      )}

      {s.kind === "circle" && (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, marginTop: 16 }}>
          <BigCircle
            size={compact ? 190 : 220}
            label={s.circle}
            caption={s.caption}
            film={!!s.film}
            onPress={() => (s.film ? onFilm(s.go) : onEvent(s.go))}
          />
          {s.skip && (
            <Pressable onPress={() => onEvent(s.skip!.event)} hitSlop={8} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12 }}>
              <Text style={{ fontFamily: font.body, fontSize: 16, color: t.ink, textDecorationLine: "underline" }}>{s.skip.label}</Text>
            </Pressable>
          )}
        </View>
      )}

      {s.kind === "cards" && (
        <View style={{ flex: 1, marginTop: top, gap: compact ? 10 : 12 }}>
          {s.cards.map((c) => <BigCard key={c.id} choice={c} compact={compact} onPress={() => onEvent(c.event)} />)}
          {s.minor && (
            <Pressable onPress={() => onEvent(s.minor!.event)} hitSlop={6} accessibilityRole="button" style={{ alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 12 }}>
              <Text style={{ fontFamily: font.body, fontSize: 16, color: t.textMuted, textDecorationLine: "underline" }}>{s.minor.label}</Text>
            </Pressable>
          )}
        </View>
      )}

      {s.kind === "choices" && (
        <View style={{ flex: 1, marginTop: top, gap: compact ? 8 : 10 }}>
          {s.choices.map((c) => <ChoiceRow key={c.id} choice={c} compact={compact} onPress={() => onEvent(c.event)} />)}
        </View>
      )}

      {s.kind === "chips" && <Chips key={`${s.title}|${s.eyebrow}`} screen={s} top={top} onEvent={onEvent} />}
    </ScrollView>
    </View>
  )
}

function BigCircle({ size, label, caption, film, onPress }: { size: number; label: string; caption: string | null; film: boolean; onPress: () => void }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={caption ? `${label}, ${caption}` : label} style={{ width: size, height: size + 6 }}>
      {({ pressed }) => (
        <>
          <View style={{ position: "absolute", top: 6, width: size, height: size, borderRadius: size / 2, backgroundColor: dark ? "#2F9E63" : t.ink }} />
          <View
            style={{
              width: size, height: size, borderRadius: size / 2, backgroundColor: t.mint, alignItems: "center", justifyContent: "center", gap: 10,
              transform: [{ translateY: pressed ? 4 : 0 }],
            }}
          >
            {film && <StrokeIcon name="camera" size={40} color="#121014" />}
            <Text style={{ fontFamily: font.poster, fontSize: 40, lineHeight: 38, color: "#121014", textTransform: "uppercase", textAlign: "center", paddingTop: 4 }}>{label}</Text>
            {!!caption && <Text style={{ maxWidth: 150, fontFamily: font.body, fontSize: 15, lineHeight: 19, color: "#121014", textAlign: "center" }}>{caption}</Text>}
          </View>
        </>
      )}
    </Pressable>
  )
}

// A big card: the drawing grows with the room the card gets (measured), the
// label below it. The label wraps rather than shrinking (an iOS shrink-to-fit
// drew "Yes" tiny in Federico's test, 2026-12-08).
function BigCard({ choice, compact, onPress }: { choice: Choice; compact: boolean; onPress: () => void }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  const artW = box ? Math.max(100, Math.min(box.w - 12, (box.h - 12) * 2)) : 0
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={choice.label} style={{ flex: 1, minHeight: compact ? 124 : 150 }}>
      {({ pressed }) => (
        <View
          style={{
            flex: 1, padding: 12, borderRadius: 26, borderWidth: 1.5, gap: 10,
            borderColor: pressed ? t.ink : t.outline,
            backgroundColor: "transparent",
            transform: [{ scale: pressed ? 0.99 : 1 }],
          }}
        >
          <View
            onLayout={(e) => {
              const { width: w, height: h } = e.nativeEvent.layout
              setBox((b) => (b && Math.abs(b.w - w) < 1 && Math.abs(b.h - h) < 1 ? b : { w, h }))
            }}
            style={{ flex: 1, minHeight: compact ? 66 : 96, borderRadius: 18, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: choice.art ? artTint(choice.art, dark) : t.inputFill }}
          >
            {choice.art && artW > 0 && <CardArt kind={choice.art} width={artW} />}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 8, paddingBottom: 4 }}>
            <Text style={{ flex: 1, fontFamily: font.bold, fontSize: compact ? 20 : 22, lineHeight: compact ? 25 : 28, color: t.ink }} numberOfLines={2}>{choice.label}</Text>
            <StrokeIcon name="chevron" size={22} color={t.ink} />
          </View>
        </View>
      )}
    </Pressable>
  )
}

function ChoiceRow({ choice, compact, onPress }: { choice: Choice; compact: boolean; onPress: () => void }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  const sug = !!choice.suggested
  const min = compact ? 58 : 68
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={sug ? `${choice.label}, suggested` : choice.label} style={{ flex: 1, minHeight: min }}>
      {({ pressed }) => (
        <View
          style={{
            flex: 1, minHeight: min, paddingVertical: compact ? 8 : 12, paddingHorizontal: 16, borderRadius: 20, borderWidth: sug ? 2 : 1.5,
            borderColor: sug ? t.mintDeep : t.outline,
            backgroundColor: sug ? (dark ? "rgba(138,214,162,0.12)" : "rgba(138,214,162,0.18)") : "transparent",
            flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, opacity: pressed ? 0.8 : 1,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1, minWidth: 0 }}>
            {choice.icon && (
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#121014", alignItems: "center", justifyContent: "center" }}>
                <StrokeIcon name={choice.icon} size={22} color="#8AD6A2" />
              </View>
            )}
            <View style={{ flexShrink: 1, gap: 3 }}>
              <Text style={{ fontFamily: font.bold, fontSize: 19, lineHeight: 24, color: t.ink }}>{choice.label}</Text>
              {sug && <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1.3, color: t.mintText, textTransform: "uppercase" }}>Suggested</Text>}
            </View>
          </View>
          <StrokeIcon name="chevron" size={20} color={t.ink} />
        </View>
      )}
    </Pressable>
  )
}

function Chips({ screen, top, onEvent }: { screen: Extract<Screen, { kind: "chips" }>; top: number; onEvent: (e: CoachEvent) => void }) {
  const t = usePaper()
  // Fresh for every question (the parent keys this by the question).
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (id: string) => {
    if (screen.single) { setPicked([id]); return }
    // "Nothing yet" goes alone.
    if (id === NOTHING_YET) { setPicked((p) => (p.includes(id) ? [] : [id])); return }
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p.filter((x) => x !== NOTHING_YET), id]))
  }
  const disabled = screen.single && picked.length === 0
  const label = !screen.single && picked.length === 0 && screen.emptyCta ? screen.emptyCta : screen.cta
  return (
    <View style={{ paddingTop: top }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {screen.chips.map((c) => {
          const on = picked.includes(c.id)
          return (
            <Pressable
              key={c.id}
              onPress={() => toggle(c.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={c.label}
              style={{
                height: 44, minWidth: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, alignItems: "center", justifyContent: "center",
                borderColor: on ? t.ink : t.outline,
                backgroundColor: on ? t.ink : "transparent",
              }}
            >
              <Text style={{ fontFamily: font.bold, fontSize: 15, color: on ? t.paper : t.ink }}>{c.label}</Text>
            </Pressable>
          )
        })}
      </View>
      <StartBar
        label={label}
        icon="arrow-forward"
        disabled={disabled}
        onPress={() => { if (!disabled) onEvent(screen.event(picked)) }}
        style={{ marginTop: 22 }}
      />
    </View>
  )
}

// "Session log · 3 notes" and the last answer, at the bottom of every
// coaching screen.
export function LogStrip({ title, last, bottom }: { title: string; last: string; bottom: number }) {
  const t = usePaper()
  return (
    <View
      accessibilityLabel={`${title}. ${last}`}
      style={{
        position: "absolute", left: 16, right: 16, bottom, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 20,
        backgroundColor: t.paper, borderWidth: 1.5,
        borderColor: t.outline, flexDirection: "row", alignItems: "center", gap: 12,
      }}
    >
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "#121014", alignItems: "center", justifyContent: "center" }}>
        <StrokeIcon name="log" size={18} color="#8AD6A2" />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontFamily: font.mono, fontSize: 10, lineHeight: 14, letterSpacing: 1.4, color: t.label, textTransform: "uppercase" }} numberOfLines={1}>{title}</Text>
        <Text style={{ fontFamily: font.bodyBold, fontSize: 14, lineHeight: 20, color: t.ink }} numberOfLines={1}>{last}</Text>
      </View>
    </View>
  )
}
