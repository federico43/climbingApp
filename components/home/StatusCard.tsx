import { usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import { highlightParts, type StatusMessage } from "@/utils/homeStatus"
import { font, radius, space } from "@/theme/paper/tokens"
import { useEffect, useState } from "react"
import { Pressable, Text, View } from "react-native"
import Animated, { FadeIn, FadeOut, useReducedMotion } from "react-native-reanimated"

// The big rotating message at the top of slide 1 ("You last climbed 2 days
// ago, on Wednesday. …"). The key words sit on a green marker. With more
// than one message it changes every ROTATE_MS (not with Reduce Motion on), or
// on tap. `onPress` replaces the tap-to-change (the "you're training right
// now" one goes back to the workout).

const ROTATE_MS = 6000

export function StatusCard({ messages, onPress }: { messages: StatusMessage[]; onPress?: () => void }) {
  const t = usePaper()
  const [i, setI] = useState(0)
  const count = messages.length
  const key = messages.map((m) => m.key).join("|")
  const still = useReducedMotion()

  // Start again from the first message when the set of messages changes.
  useEffect(() => setI(0), [key])
  useEffect(() => {
    if (count < 2 || still) return
    const id = setInterval(() => setI((n) => (n + 1) % count), ROTATE_MS)
    return () => clearInterval(id)
  }, [count, key, still])

  const msg = messages[Math.min(i, count - 1)]
  if (!msg) return null
  const next = () => (onPress ? onPress() : count > 1 && setI((n) => (n + 1) % count))
  return (
    <Pressable onPress={next} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={msg.text.replace(/\*/g, "")}>
      <View
        style={{
          backgroundColor: t.card, borderRadius: radius.card, borderWidth: 1, borderColor: t.cardBorder,
          padding: space.cardPad + 6, minHeight: 190, justifyContent: "center",
        }}
      >
        <Animated.View key={msg.key} entering={FadeIn.duration(350)} exiting={FadeOut.duration(150)}>
          <Text style={{ fontFamily: font.bold, fontSize: 31, lineHeight: 39, color: t.ink, letterSpacing: -0.6 }}>
            {highlightParts(msg.text).map((p, n) =>
              p.hl ? (
                <Text key={n} style={{ backgroundColor: hexAlpha(t.mint, t.mode === "dark" ? 0.4 : 0.85) }}>{p.text}</Text>
              ) : (
                p.text
              )
            )}
          </Text>
        </Animated.View>
        {count > 1 && (
          <View style={{ flexDirection: "row", gap: 6, marginTop: 16 }}>
            {messages.map((m, n) => (
              <View key={m.key} style={{ width: n === i ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: t.ink, opacity: n === i ? 0.7 : 0.2 }} />
            ))}
          </View>
        )}
      </View>
    </Pressable>
  )
}
