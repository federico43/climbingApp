import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { NOTHING_YET, type Choice, type CoachEvent, type Screen } from "@/utils/projectCoach"
import { useState } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import { artTint, CardArt } from "./CardArt"
import { CoachTitle, Eyebrow, HiSentence, MintBar, StrokeIcon } from "./CoachParts"

// One screen of the coach (Federico's design 2026-12-08, Player.dc.html):
// big type, one idea per screen, no subtitles on the options. A circle to
// tap (Film / Step back / End now), two big drawn cards for a two-answer
// question (a minor third as a link), a list of choices, or chips with a
// button under them. `onEvent` logs the tap; a film circle asks for the
// camera instead (`onFilm`).

export function CoachScreen({ screen, onEvent, onFilm }: {
  screen: Exclude<Screen, { kind: "summary" }>
  onEvent: (e: CoachEvent) => void
  onFilm: (e: CoachEvent) => void
}) {
  const t = usePaper()
  const s = screen
  return (
    <View style={{ flex: 1 }}>
      <Eyebrow text={s.eyebrow} mint={s.kind === "circle" && s.mint} style={{ marginBottom: 10 }} />
      <CoachTitle>{s.title}</CoachTitle>
      {s.kind === "circle" && !!s.body && (
        <Text style={{ marginTop: 12, fontFamily: font.body, fontSize: 17, lineHeight: 25, color: t.textMuted }}>{s.body}</Text>
      )}

      {s.kind === "recap" && (
        <>
          <View style={{ marginTop: 22, padding: 26, borderRadius: 28, backgroundColor: t.mode === "dark" ? t.card : "#FFFFFF", borderWidth: 1, borderColor: t.mode === "dark" ? t.cardBorder : "rgba(18,16,20,0.06)", gap: 18 }}>
            <Eyebrow text="Last time" />
            <HiSentence s={s.line} size={34} lineHeight={41} />
            {!!s.remember && (
              <Text style={{ fontFamily: font.body, fontSize: 22, lineHeight: 30, color: t.textMuted }}>
                Remember <Text style={{ fontFamily: font.bold, color: t.ink }}>{s.remember}</Text>.
              </Text>
            )}
          </View>
          <View style={{ flex: 1 }} />
          <MintBar label="Let's go" onPress={() => onEvent(s.go)} />
        </>
      )}

      {s.kind === "circle" && (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, marginTop: 16 }}>
          <BigCircle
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
        <View style={{ flex: 1, marginTop: 22, gap: 12 }}>
          {s.cards.map((c) => <BigCard key={c.id} choice={c} onPress={() => onEvent(c.event)} />)}
          {s.minor && (
            <Pressable onPress={() => onEvent(s.minor!.event)} hitSlop={6} accessibilityRole="button" style={{ alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 12 }}>
              <Text style={{ fontFamily: font.body, fontSize: 16, color: t.textMuted, textDecorationLine: "underline" }}>{s.minor.label}</Text>
            </Pressable>
          )}
        </View>
      )}

      {s.kind === "choices" && (
        <View style={{ flex: s.fill ? 1 : 0, marginTop: 22, gap: 10 }}>
          {s.choices.map((c) => <ChoiceRow key={c.id} choice={c} fill={s.fill} onPress={() => onEvent(c.event)} />)}
        </View>
      )}

      {s.kind === "chips" && <Chips key={`${s.title}|${s.eyebrow}`} screen={s} onEvent={onEvent} />}
    </View>
  )
}

function BigCircle({ label, caption, film, onPress }: { label: string; caption: string | null; film: boolean; onPress: () => void }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={caption ? `${label}, ${caption}` : label} style={{ width: 220, height: 226 }}>
      {({ pressed }) => (
        <>
          <View style={{ position: "absolute", top: 6, width: 220, height: 220, borderRadius: 110, backgroundColor: dark ? "#2F9E63" : t.ink }} />
          <View
            style={{
              width: 220, height: 220, borderRadius: 110, backgroundColor: t.mint, alignItems: "center", justifyContent: "center", gap: 10,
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

function BigCard({ choice, onPress }: { choice: Choice; onPress: () => void }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={choice.label} style={{ flex: 1, minHeight: 150 }}>
      {({ pressed }) => (
        <View
          style={{
            flex: 1, padding: 12, borderRadius: 26, borderWidth: 2, gap: 10,
            borderColor: pressed ? t.mintDeep : dark ? t.cardBorder : "rgba(18,16,20,0.10)",
            backgroundColor: dark ? t.card : "rgba(255,255,255,0.9)",
            transform: [{ scale: pressed ? 0.99 : 1 }],
          }}
        >
          <View style={{ flex: 1, minHeight: 96, borderRadius: 18, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: choice.art ? artTint(choice.art, dark) : t.inputFill }}>
            {choice.art && <CardArt kind={choice.art} />}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 8, paddingBottom: 4 }}>
            <Text style={{ flex: 1, fontFamily: font.body, fontSize: 24, lineHeight: 28, color: t.ink }} numberOfLines={1} adjustsFontSizeToFit>{choice.label}</Text>
            <StrokeIcon name="chevron" size={22} color={t.ink} />
          </View>
        </View>
      )}
    </Pressable>
  )
}

function ChoiceRow({ choice, fill, onPress }: { choice: Choice; fill: boolean; onPress: () => void }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  const sug = !!choice.suggested
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={sug ? `${choice.label}, suggested` : choice.label} style={{ flex: fill ? 1 : 0, minHeight: 68 }}>
      {({ pressed }) => (
        <View
          style={{
            flex: 1, minHeight: 68, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 20, borderWidth: 2,
            borderColor: sug ? t.mintDeep : dark ? t.cardBorder : "rgba(18,16,20,0.14)",
            backgroundColor: sug ? (dark ? "rgba(138,214,162,0.12)" : "rgba(47,158,99,0.10)") : dark ? t.card : "rgba(255,255,255,0.8)",
            flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, opacity: pressed ? 0.8 : 1,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1, minWidth: 0 }}>
            {choice.icon && (
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#121014", alignItems: "center", justifyContent: "center" }}>
                <StrokeIcon name={choice.icon} size={22} color="#8AD6A2" />
              </View>
            )}
            <Text style={{ flexShrink: 1, fontFamily: font.body, fontSize: 20, lineHeight: 24, color: t.ink }}>{choice.label}</Text>
          </View>
          {sug ? (
            <View style={{ height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: t.mint, justifyContent: "center" }}>
              <Text style={{ fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, color: "#121014", textTransform: "uppercase" }}>Suggested</Text>
            </View>
          ) : (
            <StrokeIcon name="chevron" size={20} color={t.ink} />
          )}
        </View>
      )}
    </Pressable>
  )
}

function Chips({ screen, onEvent }: { screen: Extract<Screen, { kind: "chips" }>; onEvent: (e: CoachEvent) => void }) {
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
    <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingTop: 22 }} showsVerticalScrollIndicator={false}>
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
                height: 44, minWidth: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 2, alignItems: "center", justifyContent: "center",
                borderColor: on ? t.mint : t.mode === "dark" ? "rgba(241,236,228,0.25)" : "rgba(18,16,20,0.22)",
                backgroundColor: on ? t.mint : "transparent",
              }}
            >
              <Text style={{ fontFamily: font.bodyBold, fontSize: 16, color: on ? "#121014" : t.ink }}>{c.label}</Text>
            </Pressable>
          )
        })}
      </View>
      <Pressable
        onPress={() => { if (!disabled) onEvent(screen.event(picked)) }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        style={({ pressed }) => ({
          marginTop: 22, height: 56, borderRadius: 28, backgroundColor: t.ink, alignItems: "center", justifyContent: "center",
          opacity: disabled ? 0.35 : pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ fontFamily: font.bodyBold, fontSize: 17, color: t.paper }}>{label}</Text>
      </Pressable>
    </ScrollView>
  )
}

// "Session log · 3 notes" and the last answer, at the bottom of every
// coaching screen.
export function LogStrip({ title, last, bottom }: { title: string; last: string; bottom: number }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  return (
    <View
      accessibilityLabel={`${title}. ${last}`}
      style={{
        position: "absolute", left: 16, right: 16, bottom, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 20,
        backgroundColor: dark ? "rgba(20,17,26,0.85)" : "rgba(255,255,255,0.72)", borderWidth: 1,
        borderColor: dark ? t.cardBorder : "rgba(18,16,20,0.08)", flexDirection: "row", alignItems: "center", gap: 12,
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
