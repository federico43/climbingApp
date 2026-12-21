import { Options, StartBar, usePaper } from "@/components/paper"
import { SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { PartHero } from "@/components/workout/WorkoutHero"
import { font } from "@/theme/paper/tokens"
import {
  colours, colourName, exactName, findProject, MAX_NAME, projectRows, wallName, WALLS, type ProjectList, type ProjectPick,
} from "@/utils/projects"
import { useState } from "react"
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { ColourDot, StrokeIcon, WallDrawing } from "./CoachParts"

// "Choose your project" (Federico's design 2026-12-08, Main.dc.html): the
// project's name (picked from the athlete's projects or a new one, in the
// "Your projects" sheet), its hold colour and wall angle, then Start
// project / Continue project.

export function ChooseProject({ list, initial, onStart }: {
  list: ProjectList
  initial: ProjectPick
  onStart: (pick: ProjectPick) => void
}) {
  const t = usePaper()
  const [pick, setPick] = useState<ProjectPick>(initial)
  const [sheet, setSheet] = useState(false)
  const hasName = !!pick.name.trim()
  const existing = (pick.pid ? findProject(list, pick.pid) : null) ?? (hasName ? exactName(list, pick.name) : null)
  const summary = `${colourName(pick.colour)} · ${wallName(pick.wall)}`

  // Restyle canvas (board "Choose your project", Federico 2026-12-12): the
  // screen's purpose as the big name, then the §5 settings on the paper:
  // the project's name as a field, its colour as equal boxes with the hold
  // dot, the wall angle as three drawn boxes; the ink bar.
  return (
    <View style={{ flex: 1 }}>
      <PartHero title="Choose your project" l2="Project bouldering" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 22, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <SettingName>Project name</SettingName>
        <SettingHelp>Choose a project or name a new one.</SettingHelp>
        <Pressable
          onPress={() => setSheet(true)}
          accessibilityRole="button"
          accessibilityLabel={hasName ? `Project name, ${pick.name}` : "Project name, choose a project or name a new one"}
          accessibilityHint="Opens your projects"
          style={({ pressed }) => ({
            marginTop: 10, height: 50, paddingHorizontal: 14, borderRadius: 14,
            backgroundColor: t.inputFill, flexDirection: "row", alignItems: "center", gap: 10, opacity: pressed ? 0.8 : 1,
          })}
        >
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: hasName ? font.bold : font.body, fontSize: hasName ? 16 : 15, color: hasName ? t.ink : t.muted }}>
            {hasName ? pick.name : "Choose a project or name a new one"}
          </Text>
          <StrokeIcon name="down" size={18} color={t.muted} />
        </Pressable>

        <SettingName style={{ marginTop: 22 }}>Colour</SettingName>
        <Options
          columns={3}
          label="Colour"
          options={colours().map((c) => ({ key: c.id, label: c.label, dot: c.hex }))}
          value={pick.colour}
          onChange={(id) => setPick((p) => ({ ...p, colour: id }))}
          style={{ marginTop: 10 }}
        />

        <SettingName style={{ marginTop: 22 }}>Wall angle</SettingName>
        <View accessibilityRole="radiogroup" accessibilityLabel="Wall angle" style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
          {WALLS.map((w) => {
            const on = pick.wall === w.id
            return (
              <Pressable
                key={w.id}
                onPress={() => setPick((p) => ({ ...p, wall: w.id }))}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={w.label}
                style={{
                  flex: 1, height: 74, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center", gap: 5,
                  borderColor: on ? t.ink : t.outline, backgroundColor: on ? t.ink : "transparent",
                }}
              >
                <WallDrawing wall={w.id} color={on ? t.paper : t.ink} />
                <Text style={{ fontFamily: font.bold, fontSize: 13, color: on ? t.paper : t.ink }}>{w.label}</Text>
              </Pressable>
            )
          })}
        </View>
      </ScrollView>

      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
        <StartBar
          label={hasName && existing ? "Continue project" : "Start project"}
          sub={summary}
          onPress={() => (hasName ? onStart({ ...pick, pid: existing?.id ?? null, name: pick.name.trim() }) : setSheet(true))}
        />
      </View>

      <ProjectSheet
        visible={sheet}
        list={list}
        current={existing?.id ?? null}
        onClose={() => setSheet(false)}
        onPick={(id) => {
          const p = findProject(list, id)
          if (p) setPick({ pid: p.id, name: p.name, colour: p.colour || pick.colour, wall: p.wall })
          setSheet(false)
        }}
        onCreate={(name) => {
          setPick((p) => ({ ...p, pid: null, name }))
          setSheet(false)
        }}
      />
    </View>
  )
}

// "Your projects": type a new name or pick one (Main.dc.html's sheet).
export function ProjectSheet({ visible, list, current, onClose, onPick, onCreate }: {
  visible: boolean
  list: ProjectList
  current: string | null
  onClose: () => void
  onPick: (id: string) => void
  onCreate: (name: string) => void
}) {
  const t = usePaper()
  const dark = t.mode === "dark"
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const [query, setQuery] = useState("")
  const q = query.trim()
  const rows = projectRows(list, q)
  const exact = q ? exactName(list, q) : null
  const close = () => { setQuery(""); onClose() }
  const create = () => {
    if (!q) return
    setQuery("")
    if (exact) onPick(exact.id)
    else onCreate(q.slice(0, MAX_NAME))
  }
  const line = dark ? "rgba(241,236,228,0.25)" : "rgba(18,16,20,0.22)"

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end" }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(5,4,8,0.45)" }]} onPress={close} accessibilityRole="button" accessibilityLabel="Close project list" />
        <View
          accessibilityViewIsModal
          style={{
            maxHeight: height - insets.top - 24, paddingTop: 10, paddingHorizontal: 16, paddingBottom: insets.bottom + 20,
            borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: dark ? t.paper : "#FBFAF8",
          }}
        >
          <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: dark ? "rgba(241,236,228,0.25)" : "rgba(18,16,20,0.2)" }} />
          <View style={{ marginTop: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Text accessibilityRole="header" style={{ fontFamily: font.poster, fontSize: 30, lineHeight: 30, paddingTop: 3, textTransform: "uppercase", color: t.ink }}>Your projects</Text>
            <Pressable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: t.ink, alignItems: "center", justifyContent: "center" }}
            >
              <StrokeIcon name="close" size={20} color={t.ink} />
            </Pressable>
          </View>

          <Text style={[styles.label, { color: t.label, marginTop: 18 }]}>Write a new name or pick one</Text>
          <View
            style={{
              marginTop: 8, height: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 2, flexDirection: "row", alignItems: "center", gap: 10,
              borderColor: q ? t.ink : line, backgroundColor: dark ? t.inputFill : "#FFFFFF",
            }}
          >
            <StrokeIcon name="search" size={20} color={t.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="e.g. Techo negro"
              placeholderTextColor={t.textMuted}
              maxLength={MAX_NAME}
              autoCorrect={false}
              autoCapitalize="sentences"
              returnKeyType="done"
              onSubmitEditing={create}
              accessibilityLabel="Write a new name or pick one"
              style={{ flex: 1, height: "100%", fontFamily: font.bold, fontSize: 16, color: t.ink, padding: 0 }}
            />
          </View>

          <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {!!q && !exact && (
              <Pressable
                onPress={create}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  marginTop: 12, minHeight: 56, paddingHorizontal: 16, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 12,
                  backgroundColor: dark ? "rgba(138,214,162,0.14)" : "rgba(47,158,99,0.12)", opacity: pressed ? 0.8 : 1,
                })}
              >
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.mint, alignItems: "center", justifyContent: "center" }}>
                  <StrokeIcon name="plus" size={18} color="#121014" width={2.5} />
                </View>
                <Text style={{ flex: 1, fontFamily: font.bold, fontSize: 16, color: t.mintText }} numberOfLines={2}>{`Create “${q}”`}</Text>
              </Pressable>
            )}

            {rows.length > 0 && (
              <>
                <Text style={[styles.label, { color: t.label, marginTop: 18 }]}>{q ? "Matching projects" : "Continue a project"}</Text>
                <View style={{ marginTop: 8, gap: 8 }}>
                  {rows.map((r) => {
                    const on = r.id === current
                    return (
                      <Pressable
                        key={r.id}
                        onPress={() => { setQuery(""); onPick(r.id) }}
                        accessibilityRole="button"
                        accessibilityLabel={`${r.name}, ${r.meta}`}
                        accessibilityState={{ selected: on }}
                        style={({ pressed }) => ({
                          minHeight: 64, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, borderWidth: 2,
                          flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.8 : 1,
                          borderColor: on ? t.mintDeep : dark ? t.cardBorder : "rgba(18,16,20,0.12)",
                          backgroundColor: on ? (dark ? "rgba(138,214,162,0.12)" : "rgba(47,158,99,0.12)") : dark ? t.card : "#FFFFFF",
                        })}
                      >
                        <ColourDot hex={r.hex} size={14} />
                        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                          <Text style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 22, color: t.ink }} numberOfLines={1}>{r.name}</Text>
                          <Text style={[styles.meta, { color: t.textMuted }]} numberOfLines={1}>{r.meta}</Text>
                        </View>
                        <WallDrawing wall={r.wall} width={40} hold={false} stroke={5} />
                      </Pressable>
                    )
                  })}
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  label: { fontFamily: font.mono, fontSize: 10.5, lineHeight: 14, letterSpacing: 1.5, textTransform: "uppercase" },
  meta: { fontFamily: font.mono, fontSize: 10.5, lineHeight: 14, letterSpacing: 1, textTransform: "uppercase" },
})
