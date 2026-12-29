import { SectionRule } from "@/components/paper/PaperRows"
import { Grain } from "@/components/paper/Surface"
import { Mono } from "@/components/paper/Type"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { LinearGradient } from "expo-linear-gradient"
import React from "react"
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { BackButton, DeleteFromLibrary, FailedLine, LeaveQuestion, NameField, SaveButton, statusOf } from "./parts"
import { ForYou, HowItRuns, LogSettings, sectionTitles, WhatTheySee } from "./settings"
import type { BlockFormState } from "./useBlockForm"

// The form on a phone (and any window under 900): one page, one column, Back
// and Add always in sight at the top (docs/design-system.md §5).
export function PhonePage({ f }: { f: BlockFormState }) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const titles = sectionTitles(f)
  const edit = f.mode === "edit"
  const save = edit ? "Save" : "Add"
  return (
    <View style={{ flex: 1, backgroundColor: t.paper }}>
      <View style={{ paddingTop: insets.top, borderBottomWidth: 1.5, borderBottomColor: t.navRule }}>
        <View style={{ height: 60, flexDirection: "row", alignItems: "center", paddingHorizontal: 16 }}>
          <View style={{ width: 82, alignItems: "flex-start" }}>
            <BackButton label={edit ? "Cancel" : "Back"} chevron={!edit} onPress={f.leave} />
          </View>
          <View style={{ flex: 1, minWidth: 0, alignItems: "center" }}>
            <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontFamily: font.bold, fontSize: 16, lineHeight: 20, color: t.ink }}>{f.title}</Text>
            <Mono size={9.5} color={f.nameMissing ? t.ink : t.mintText} style={{ lineHeight: 13, marginTop: 1 }}>{statusOf(f)}</Mono>
          </View>
          <View style={{ width: 82, alignItems: "flex-end" }}>
            <SaveButton f={f} label={save} height={36} />
          </View>
        </View>
      </View>
      <FailedLine f={f} button={save} pad={16} />
      <KeyboardAvoidingView behavior="height" enabled={Platform.OS === "android"} style={{ flex: 1 }}>
        <ScrollView
          ref={f.scrollRef}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        >
          <View style={{ width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16 }}>
            <NameField f={f} />
            {f.mode === "log" ? <LogSettings f={f} /> : (
              <>
                <HowItRuns f={f} />
                <SectionRule style={{ marginTop: 12 }}>{titles.sees}</SectionRule>
                <WhatTheySee f={f} />
                <SectionRule style={{ marginTop: 12 }}>{titles.mine}</SectionRule>
                <ForYou f={f} />
              </>
            )}
            {edit && !!f.request.onDelete && <DeleteFromLibrary onPress={f.request.onDelete} />}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <LinearGradient pointerEvents="none" colors={[t.paper + "00", t.paper]} locations={[0, 0.7]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: insets.bottom + 22 }} />
      {f.leaving && <LeaveQuestion f={f} bottom={insets.bottom} />}
      <Grain />
    </View>
  )
}
