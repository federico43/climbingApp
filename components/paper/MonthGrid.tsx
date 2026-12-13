import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { dayKey, MONTH_NAMES, monthWeeks } from "@/utils/monthGrid"
import { Ionicons } from "@expo/vector-icons"
import { Pressable, Text, View } from "react-native"
import { MonoText } from "@/components/home/day/parts"

// A month on the paper (restyle canvas, board "Past workouts"): the month in
// mono with outlined ‹ › circles, mono weekday letters, then the days in
// circles: a marked day filled in ink, today ringed, days to come faded.
// Tap a marked day to open it.

const CELL = 36
const LETTERS = ["M", "T", "W", "T", "F", "S", "S"]

export function MonthGrid({ year, month, marked, today, onDay, onPrev, onNext, canNext = true }: {
  year: number
  month: number
  marked: Set<string>
  today: string                 // "YYYY-MM-DD"
  onDay: (date: string) => void
  onPrev: () => void
  onNext: () => void
  canNext?: boolean
}) {
  const t = usePaper()
  const weeks = monthWeeks(year, month)
  const arrow = (dir: "back" | "forward", onPress: () => void, enabled: boolean) => (
    <Pressable
      onPress={onPress}
      disabled={!enabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={dir === "back" ? "Previous month" : "Next month"}
      style={({ pressed }) => ({
        width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: t.outline,
        alignItems: "center", justifyContent: "center", opacity: !enabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={dir === "back" ? "chevron-back" : "chevron-forward"} size={16} color={t.ink} />
    </Pressable>
  )
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <MonoText size={10.5} color={t.ink} style={{ letterSpacing: 1.4 }}>{`${MONTH_NAMES[month]} ${year}`}</MonoText>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {arrow("back", onPrev, true)}
          {arrow("forward", onNext, canNext)}
        </View>
      </View>
      <View style={{ flexDirection: "row", marginTop: 16 }}>
        {LETTERS.map((l, i) => (
          <View key={i} style={{ flex: 1, alignItems: "center" }}>
            <MonoText size={10}>{l}</MonoText>
          </View>
        ))}
      </View>
      <View style={{ gap: 6, marginTop: 8 }}>
        {weeks.map((w, wi) => (
          <View key={wi} style={{ flexDirection: "row" }}>
            {w.map((d, di) => {
              if (d == null) return <View key={di} style={{ flex: 1 }} />
              const key = dayKey(year, month, d)
              const on = marked.has(key)
              const isToday = key === today
              const future = key > today
              return (
                <View key={di} style={{ flex: 1, alignItems: "center" }}>
                  <Pressable
                    onPress={() => onDay(key)}
                    disabled={!on}
                    accessibilityRole={on ? "button" : undefined}
                    accessibilityLabel={on ? `${d} ${MONTH_NAMES[month]}, trained. Open it` : `${d} ${MONTH_NAMES[month]}`}
                    style={({ pressed }) => ({
                      width: CELL, height: CELL, borderRadius: CELL / 2, alignItems: "center", justifyContent: "center",
                      backgroundColor: on ? t.ink : "transparent",
                      borderWidth: isToday && !on ? 2 : 0, borderColor: t.ink, opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <Text
                      style={{
                        fontFamily: on ? font.bold : font.body, fontSize: 15,
                        color: on ? t.paper : t.ink, opacity: future && !on ? 0.35 : 1,
                      }}
                    >
                      {d}
                    </Text>
                  </Pressable>
                </View>
              )
            })}
          </View>
        ))}
      </View>
    </View>
  )
}
