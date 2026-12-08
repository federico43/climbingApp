import { Mono, usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { moveTag, type MoveState } from "@/utils/projectGuide"
import { Text, View } from "react-native"

// The project's moves in a row (canvas 2026-12-07): S 1 2 3 … T. Done =
// mint, stuck = dashed outline, not tried = plain outline, the move on now
// = a thick mint ring. `size` 30 on cards, bigger on the go screen.
export function MovesStrip({ moves, now, sent, size = 30, label }: {
  moves: MoveState[]
  now?: number | null
  sent?: boolean
  size?: number
  label?: string
}) {
  const t = usePaper()
  const fs = Math.round(size * 0.38)
  const dot = (key: string, tag: string, state: MoveState | "top", on: boolean) => {
    const done = state === "done" || (state === "top" && sent)
    return (
      <View
        key={key}
        style={{
          width: size, height: size, borderRadius: size / 2,
          alignItems: "center", justifyContent: "center",
          backgroundColor: done ? t.mint : "transparent",
          borderWidth: on ? 3 : 1.5,
          borderStyle: state === "stuck" && !on ? "dashed" : "solid",
          borderColor: done ? t.mint : on ? t.mint : state === "stuck" ? t.ink : t.ghostBorder,
        }}
      >
        <Text style={{ fontFamily: font.mono, fontSize: fs, color: done ? t.onMint : state === "new" && !on ? t.label : t.ink }}>{tag}</Text>
      </View>
    )
  }
  const desc = moves.map((m, i) => `${i === 0 ? "start" : `move ${i}`} ${m === "done" ? "done" : m === "stuck" ? "not yet" : "not tried"}`).join(", ")
  return (
    <View accessible accessibilityLabel={`${label ? `${label}: ` : ""}${desc}${sent ? ", sent" : ""}`}>
      {!!label && <Mono style={{ marginBottom: 8 }}>{label}</Mono>}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: Math.max(4, Math.round(size * 0.2)) }}>
        {moves.map((m, i) => dot(String(i), moveTag(i), m, now === i))}
        {dot("top", "T", "top", now === moves.length)}
      </View>
    </View>
  )
}
