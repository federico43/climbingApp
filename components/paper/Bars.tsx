import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font, radius, space } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { LinearGradient } from "expo-linear-gradient"
import React from "react"
import { Pressable, StyleProp, Text, View, ViewStyle } from "react-native"
import { MintButton, TextButton } from "./Buttons"
import { Mono } from "./Type"

/** Editor nav bar: Cancel · title + mono status · Save, with a rule beneath. */
export function NavBar({
  title, status, onCancel, onSave, saveLabel = "Save", saveDisabled, cancelLabel = "Cancel",
}: {
  title: string
  status?: string
  onCancel?: () => void
  onSave?: () => void
  saveLabel?: string
  saveDisabled?: boolean
  cancelLabel?: string
}) {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: space.gutter, paddingVertical: 10, borderBottomWidth: 1.5, borderBottomColor: t.navRule }}>
      <View style={{ flex: 1, alignItems: "flex-start" }}>{onCancel && <TextButton label={cancelLabel} onPress={onCancel} />}</View>
      <View style={{ alignItems: "center", flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 16, color: t.ink }}>{title}</Text>
        {status ? <Mono color={t.mintText} size={9.5}>{status}</Mono> : null}
      </View>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        {onSave && <MintButton compact label={saveLabel} onPress={onSave} disabled={saveDisabled} />}
      </View>
    </View>
  )
}

/** Dashed "+ Add block" bar. */
export function AddBar({ label, onPress, style }: { label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {({ pressed }) => (
        <View
          style={[
            {
              height: 58, borderRadius: radius.addBar, borderWidth: 2, borderStyle: "dashed", borderColor: t.addBarBorder,
              backgroundColor: t.addBarFill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
              opacity: pressed ? 0.75 : 1,
            },
            style,
          ]}
        >
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.mint, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="add" size={18} color={t.onMint} />
          </View>
          <Text style={{ fontFamily: font.bold, fontSize: 16, color: t.ink }}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

/** Pins its children to the bottom over a paper fade (sticky add bar, CTA). */
export function StickyFooter({ children, bottom = 16 }: { children: React.ReactNode; bottom?: number }) {
  const t = usePaper()
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space.gutter, paddingBottom: bottom }}>
      <LinearGradient pointerEvents="none" colors={[t.paper + "00", t.paper]} locations={[0, 0.55]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: -40 }} />
      {children}
    </View>
  )
}
