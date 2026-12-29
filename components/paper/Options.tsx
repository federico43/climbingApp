import { onInk as onInkFor } from "@/theme/paper/legacy"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import React from "react"
import { Pressable, StyleProp, Text, View, ViewStyle } from "react-native"

// Options to pick from (docs/design-system.md §5 "Forms and coach cards", 2026-12-10): equal
// widths that fill the row — one row, or a grid of `columns` — never chips
// wrapping wherever their text ends. The picked one is filled with ink, the
// rest outlined. Label 13/800; an optional mono line under it (a preset's
// cycle, "PICK 1") and a colour dot before it (a movement pattern). A `wide`
// option takes a row of its own ("Sam picks" above the colours).

export interface Option<K extends string> {
  key: K
  label: string
  sub?: string
  dot?: string
  disabled?: boolean
  wide?: boolean
}

export function Options<K extends string>({
  options, value, onChange, columns, multi, label, dotSize = 8, style,
}: {
  options: Option<K>[]
  // The picked key (one), or the picked keys (multi). null: none picked.
  value: K | K[] | null
  onChange: (key: K) => void
  // Per row; default: all in one row.
  columns?: number
  multi?: boolean
  // What's being picked, read by VoiceOver ("Main blocks").
  label: string
  // 12 when the colour is the choice: the picked one gets a ring, so a dark
  // colour still shows on the ink fill.
  dotSize?: number
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  const onInk = onInkFor(t)
  const perRow = Math.max(1, columns ?? options.length)
  const rows: Option<K>[][] = []
  for (const o of options) {
    const last = rows[rows.length - 1]
    if (o.wide || !last || last[0].wide || last.length === perRow) rows.push([o])
    else last.push(o)
  }
  const picked = (k: K) => (Array.isArray(value) ? value.includes(k) : value === k)
  return (
    <View style={[{ gap: 8 }, style]} accessibilityRole={multi ? undefined : "radiogroup"} accessibilityLabel={label}>
      {rows.map((row, r) => {
        // A row where a mono line wraps: labels stay on one line across it.
        const top = row.some((o) => !!o.sub)
        return (
        <View key={r} style={{ flexDirection: "row", gap: 8 }}>
          {row.map((o) => {
            const on = picked(o.key)
            return (
              <Pressable
                key={o.key}
                onPress={() => onChange(o.key)}
                disabled={o.disabled}
                accessibilityRole={multi ? "checkbox" : "radio"}
                accessibilityState={multi ? { checked: on, disabled: o.disabled } : { selected: on, disabled: o.disabled }}
                accessibilityLabel={o.sub ? `${o.label}, ${o.sub}` : o.label}
                style={{ flex: 1 }}
              >
                {({ pressed }) => (
                  <View
                    style={{
                      flex: 1, minHeight: 44, borderRadius: 14, borderWidth: 1.5,
                      borderColor: on ? t.ink : t.outline,
                      backgroundColor: on ? t.ink : pressed ? t.inputFill : "transparent",
                      paddingHorizontal: 8, paddingVertical: top ? 10 : 8, gap: 3,
                      alignItems: "center", justifyContent: top ? "flex-start" : "center",
                      opacity: o.disabled ? 0.35 : 1,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {o.dot && (
                        <View
                          style={[
                            { width: dotSize, height: dotSize, borderRadius: dotSize / 2, backgroundColor: o.dot },
                            on && dotSize > 8 && { borderWidth: 1.5, borderColor: onInk },
                          ]}
                        />
                      )}
                      <Text style={{ fontFamily: font.bold, fontSize: 13, lineHeight: 17, color: on ? onInk : t.ink, textAlign: "center", flexShrink: 1 }}>
                        {o.label}
                      </Text>
                    </View>
                    {!!o.sub && (
                      <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 0.8, textTransform: "uppercase", color: on ? onInk : t.label, textAlign: "center" }}>
                        {o.sub}
                      </Text>
                    )}
                  </View>
                )}
              </Pressable>
            )
          })}
          {/* Keeps the last row's cells as wide as the others. */}
          {row.length < perRow && !row[0].wide && Array.from({ length: perRow - row.length }, (_, i) => <View key={`gap-${i}`} style={{ flex: 1 }} />)}
        </View>
        )
      })}
    </View>
  )
}
