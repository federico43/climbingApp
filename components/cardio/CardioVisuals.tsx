import { Facts, RichLine } from "@/components/paper/PaperRows"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import type { CardioProtocol } from "@/utils/cardio"
import { Ionicons } from "@expo/vector-icons"
import { Text, View, type StyleProp, type ViewStyle } from "react-native"

// Building blocks for the jump rope screens on the paper (restyle canvas,
// boards "Jump rope: today's session" and "saved, what's next", Federico
// 2026-12-12): the session as three facts (series · jump · rest) with one
// light line under them, and notes as rows split by hairlines.

type IconName = React.ComponentProps<typeof Ionicons>["name"]

export type CardioNote = { icon: IconName; text: string; tone?: "info" | "warn" }

/** Doubles, triples or a heavy rope: the extra the protocol asks for. */
export function protocolExtra(p: CardioProtocol): string | null {
  if (p.triplesOrHeavy) return "Use *triples or a heavy rope*."
  if (p.doublesEverySec) return `Do *doubles or crosses* every ${p.doublesEverySec} s.`
  return null
}

/** The session's three numbers, then "Jump 30 s, rest 20 s, 10 times." */
export function ProtocolFacts({ p, style }: { p: CardioProtocol; style?: StyleProp<ViewStyle> }) {
  const extra = protocolExtra(p)
  return (
    <View style={style}>
      <Facts
        items={[
          { value: String(p.series), label: "Series" },
          { value: `${p.workSec} s`, label: "Jump" },
          { value: `${p.restSec} s`, label: "Rest" },
        ]}
      />
      <RichLine
        text={`Jump *${p.workSec} s*, rest *${p.restSec} s*, *${p.series} ${p.series === 1 ? "time" : "times"}*.`}
        size={20}
        lineHeight={28}
        style={{ marginTop: 24 }}
      />
      {!!extra && <RichLine text={extra} size={20} lineHeight={28} style={{ marginTop: 8 }} />}
    </View>
  )
}

/** "10 × 30s on / 20s off · doubles every 10s": the next session, in one line. */
export function ProtocolLine({ text }: { text: string }) {
  const t = usePaper()
  return <Text style={{ fontFamily: font.bold, fontSize: 22, lineHeight: 28, color: t.ink }}>{text}</Text>
}

/** Notes as rows on the paper: a small icon and a light line; warnings heavy. */
export function NoteLines({ notes, style }: { notes: CardioNote[]; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  if (!notes.length) return null
  return (
    <View style={style}>
      {notes.map((n) => (
        <View
          key={n.text}
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: t.hairline }}
        >
          <Ionicons name={n.icon} size={18} color={t.ink} style={{ marginTop: 2 }} />
          <Text style={{ flex: 1, fontFamily: n.tone === "warn" ? font.bold : font.light, fontSize: 17, lineHeight: 24, color: t.ink }}>
            {n.text}
          </Text>
        </View>
      ))}
    </View>
  )
}
