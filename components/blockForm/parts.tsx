import { Mono } from "@/components/paper/Type"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { NAME_EXAMPLE } from "@/utils/blockForm"
import { Ionicons } from "@expo/vector-icons"
import React, { useContext, useEffect, useState } from "react"
import { ActivityIndicator, Animated, Pressable, Text, TextInput, View } from "react-native"
import { Bang, PillButton, useWebGrowth, WidePageContext } from "./controls"
import type { BlockFormState } from "./useBlockForm"

// What both of the form's pages share: the name on top, Add (or Save), Back,
// the line that says it couldn't be saved, and the question before leaving.

// ─── The name ────────────────────────────────────────────────────────────────

export function NameField({ f, autoFocus }: { f: BlockFormState; autoFocus?: boolean }) {
  const t = usePaper()
  const wide = useContext(WidePageContext)
  const [focused, setFocused] = useState(false)
  // The line's own height over the font's, so nothing is cut at the top.
  const line = wide ? 62 : 38
  const grow = useWebGrowth(line + 10, 0)
  const name = f.block.blockName
  const help = f.nameMissing ? "Give it a name first." : f.mode === "log" ? `The title in ${f.who.poss} past workouts.` : `${f.who.Name} ${f.who.does("sees", "see")} it as the title.`
  const helpLine = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 18, marginTop: wide ? 0 : 3, marginLeft: wide ? 6 : 0, flexShrink: 1 }}>
      {f.nameMissing && <Bang />}
      <Text
        accessibilityLiveRegion="polite"
        style={{ flexShrink: 1, fontFamily: f.nameMissing ? font.bold : font.body, fontSize: 13, lineHeight: 18, color: f.nameMissing ? t.ink : t.textMuted }}
      >
        {help}
      </Text>
    </View>
  )
  return (
    <View style={{ paddingTop: wide ? 24 : 16, paddingBottom: wide ? 30 : 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 21 }}>
        <Text style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 21, letterSpacing: -0.1, color: t.ink }}>Name</Text>
        <Mono size={10} color={t.ink}>required</Mono>
        {wide && helpLine}
      </View>
      {!wide && helpLine}
      <View style={{ marginTop: 6, borderBottomWidth: f.nameMissing ? 3 : 2, borderBottomColor: focused ? t.mintDeep : t.ink }}>
        {!name && (
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, justifyContent: "center" }}>
            <Text numberOfLines={1} style={{ fontFamily: font.light, fontSize: wide ? 48 : 30, lineHeight: line, color: t.muted }}>
              {NAME_EXAMPLE[f.block.type]}
            </Text>
          </View>
        )}
        <TextInput
          ref={f.nameRef}
          value={name}
          onChangeText={f.rename}
          autoFocus={autoFocus}
          multiline
          scrollEnabled={false}
          // Return ends it: a name has one line, however long it reads.
          submitBehavior="blurAndSubmit"
          returnKeyType="done"
          autoCorrect={false}
          spellCheck={false}
          accessibilityLabel={`Name, required. ${help}`}
          selectionColor={t.mintDeep}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...grow.props}
          style={[
            { fontFamily: font.title, fontSize: wide ? 56 : 34, lineHeight: line, color: t.ink, padding: 0, paddingTop: 5, paddingBottom: 5, includeFontPadding: false, textAlignVertical: "center" },
            grow.style,
          ]}
        />
      </View>
      {!!f.twin && !!f.request.onUse && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: wide ? 16 : 12, marginTop: wide ? 12 : 10 }}>
          <Text style={{ flexShrink: 1, flexGrow: wide ? 0 : 1, fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.textMuted }}>
            {`You already have “${f.twin.name}” in your library.`}
          </Text>
          <PillButton label="Use that one" onPress={() => { if (f.twin) f.request.onUse?.(f.twin) }} />
        </View>
      )}
    </View>
  )
}

// ─── Add / Save, Back ────────────────────────────────────────────────────────

export function SaveButton({ f, label, height }: { f: BlockFormState; label: string; height: number }) {
  const t = usePaper()
  const ready = f.named
  return (
    <Pressable
      onPress={f.save}
      disabled={f.saving}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={ready ? undefined : "It needs a name first"}
      accessibilityState={{ busy: f.saving, disabled: f.saving }}
    >
      {({ pressed }) => (
        <View
          style={{
            height, borderRadius: height / 2, paddingHorizontal: height > 40 ? 22 : 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center",
            borderColor: !ready ? t.outline : t.mode === "dark" ? t.mint : t.ink,
            backgroundColor: ready ? t.mint : pressed ? t.inputFill : "transparent", opacity: ready && pressed ? 0.85 : 1,
          }}
        >
          <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: height > 40 ? 15 : 14, lineHeight: 18, color: ready ? t.onMint : t.muted, opacity: f.saving ? 0 : 1 }}>{label}</Text>
          {f.saving && <ActivityIndicator size="small" color={t.onMint} style={{ position: "absolute" }} />}
        </View>
      )}
    </Pressable>
  )
}

export function BackButton({ label, chevron, onPress, underlined }: { label: string; chevron?: boolean; onPress: () => void; underlined?: boolean }) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ height: 44, flexDirection: "row", alignItems: "center", gap: 2, marginLeft: chevron ? -6 : 0, paddingRight: 8, opacity: pressed ? 0.55 : 1 })}
    >
      {chevron && <Ionicons name="chevron-back" size={22} color={t.ink} />}
      <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 15, lineHeight: 20, color: t.ink, textDecorationLine: underlined ? "underline" : "none" }}>{label}</Text>
    </Pressable>
  )
}

/** "12 min", or what's missing or happening instead. */
export function statusOf(f: BlockFormState): string {
  if (f.nameMissing) return "Name missing"
  if (f.saving) return f.mode === "edit" ? "Saving" : "Adding it"
  return `${f.exact ? "" : "About "}${f.minutes} min`
}

/** It couldn't be saved: what happened, what's safe, what to press. */
export function FailedLine({ f, button, pad }: { f: BlockFormState; button: string; pad: number }) {
  const t = usePaper()
  if (!f.failed) return null
  const what = `It wasn’t ${f.mode === "edit" ? "saved" : "added"}: ${f.failed === "offline" ? "no connection." : f.failed}`
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ flexDirection: "row", gap: 10, paddingHorizontal: pad, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.hairline }}>
      <Bang size={18} />
      <Text style={{ flex: 1, fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.ink }}>
        {`${what} Everything you wrote is still here. Press ${button} to try again.`}
      </Text>
    </View>
  )
}

export function DeleteFromLibrary({ onPress }: { onPress: () => void }) {
  const t = usePaper()
  return (
    <View style={{ marginTop: 24, paddingTop: 20, borderTopWidth: 1, borderTopColor: t.hairline, alignItems: "flex-start" }}>
      <PillButton label="Delete from library" quiet height={48} onPress={onPress} />
    </View>
  )
}

// ─── Leaving without saving ──────────────────────────────────────────────────

// Drawn over the page, not in a Modal of its own: the form already lives in
// one, and two closing at once strand a blank screen on iOS.
export function LeaveQuestion({ f, bottom }: {
  f: BlockFormState
  /** The phone's sheet stands on the home indicator. */
  bottom: number
}) {
  const t = usePaper()
  const wide = useContext(WidePageContext)
  const [shown] = useState(() => new Animated.Value(0))
  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: 180, useNativeDriver: true }).start()
  }, [shown])
  const edit = f.mode === "edit"
  const title = edit ? "Discard your changes?" : "Discard this block?"
  const text = edit
    ? "The block in your library stays as it was."
    : `${f.named ? `“${f.finished.blockName}”` : "It"} isn’t in the ${f.mode === "log" ? "session" : "workout"} yet.`
  return (
    <Animated.View
      accessibilityViewIsModal
      onAccessibilityEscape={f.stay}
      style={{
        position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: shown, backgroundColor: t.dim,
        justifyContent: wide ? "center" : "flex-end", alignItems: "center",
      }}
    >
      {/* Outside it: keep editing, nothing is lost. */}
      <Pressable onPress={f.stay} accessibilityElementsHidden importantForAccessibility="no" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
      <Animated.View
        style={[
          { backgroundColor: t.paper, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] },
          wide
            ? { width: 420, borderRadius: 28, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 24 }
            : { width: "100%", maxWidth: 640, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 16, paddingTop: 26, paddingBottom: bottom + 16 },
        ]}
      >
        <Text accessibilityRole="header" style={{ fontFamily: font.title, fontSize: wide ? 32 : 30, lineHeight: 36, color: t.ink }}>{title}</Text>
        <Text style={{ marginTop: 4, marginBottom: wide ? 22 : 20, fontFamily: font.body, fontSize: 15, lineHeight: 22, color: t.textMuted }}>{text}</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <PillButton label={edit ? "Discard them" : "Discard it"} height={48} onPress={f.discard} style={{ flex: 1 }} />
          <PillButton label="Keep editing" filled height={48} onPress={f.stay} style={{ flex: 1 }} />
        </View>
      </Animated.View>
    </Animated.View>
  )
}
