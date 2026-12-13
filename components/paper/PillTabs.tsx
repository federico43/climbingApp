import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { LinearGradient } from "expo-linear-gradient"
import React from "react"
import { Pressable, ScrollView, Text, View, type StyleProp, type ViewStyle } from "react-native"

// A page's sections as pill tabs (canvas "App screens in the Home style",
// batch 3a: the coach's athlete page): the Stats toggle's look (an outlined
// pill, the picked tab filled with ink), in one row that scrolls sideways
// when it's wider than the screen, with the paper fading over its right end.

export type PillTab<K extends string> = { key: K; label: string }

export function PillTabs<K extends string>({ tabs, value, onChange, fade = true, style }: {
  tabs: PillTab<K>[]
  value: K
  onChange: (key: K) => void
  /** The paper fading over the right end (off when it sits on a band). */
  fade?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const t = usePaper()
  const clear = t.mode === "dark" ? "rgba(14,12,18,0)" : "rgba(242,241,240,0)"
  return (
    <View style={style}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 40 }}>
        <View
          accessibilityRole="tablist"
          style={{ flexDirection: "row", gap: 2, padding: 4, borderRadius: 24, borderWidth: 1.5, borderColor: t.rail }}
        >
          {tabs.map((tab) => {
            const on = tab.key === value
            return (
              <Pressable
                key={tab.key}
                onPress={() => onChange(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={({ pressed }) => ({
                  height: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: "center",
                  backgroundColor: on ? t.ink : "transparent", opacity: pressed && !on ? 0.6 : 1,
                })}
              >
                <Text numberOfLines={1} style={{ fontFamily: font.bodyBold, fontSize: 14, color: on ? t.paper : t.ink }}>{tab.label}</Text>
              </Pressable>
            )
          })}
        </View>
      </ScrollView>
      {fade && (
        <LinearGradient
          pointerEvents="none"
          colors={[clear, t.paper]}
          locations={[0, 0.85]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 40 }}
        />
      )}
    </View>
  )
}
