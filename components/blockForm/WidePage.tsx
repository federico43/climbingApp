import { SectionRule } from "@/components/paper/PaperRows"
import { Grain } from "@/components/paper/Surface"
import { Mono } from "@/components/paper/Type"
import { BLOCK_LABELS, type Block } from "@/components/workoutBlocks"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { ADAPTATION_COLOR, resolveAdaptation } from "@/utils/adaptations"
import { FORM_HEAD, forYouColumn, momentsOf, wideLayout } from "@/utils/blockForm"
import { workoutMinutes } from "@/utils/builderSpine"
import { barTone } from "@/utils/timeColumn"
import React, { useRef } from "react"
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { AthletePhone } from "./AthletePhone"
import { WidePageContext } from "./controls"
import { BackButton, DeleteFromLibrary, FailedLine, LeaveQuestion, NameField, SaveButton, statusOf } from "./parts"
import { ForYou, HowItRuns, sectionTitles, WhatTheySee } from "./settings"
import type { BlockFormState } from "./useBlockForm"

// The form on the Mac (and an iPad on its side): the whole window. The
// workout with the new block in its place, the form in two columns, and the
// athlete's phone showing what's being written (Federico, 2026-12-29: "want
// mac version to make use of the big screen"). A smaller window drops the
// workout first, then the phone (wideLayout).
export function WidePage({ f, workout }: { f: BlockFormState; workout?: Block[] }) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const type = f.block.type
  const edit = f.mode === "edit"
  const blocks = edit ? undefined : workout
  const room = height - insets.top - insets.bottom
  const L = wideLayout(width, room, { workout: !!blocks, moments: momentsOf(f.finished).length > 0 })
  const save = edit ? "Save" : "Add to workout"
  const titles = sectionTitles(f)
  const back = <BackButton label={edit ? "Cancel" : "Back to the workout"} chevron={!edit} underlined={!edit} onPress={f.leave} />
  const total = blocks ? workoutMinutes(blocks) : 0
  // As tall as the window allows without scrolling.
  const runs = <Part title={titles.runs}><HowItRuns f={f} /></Part>
  const sees = <Part title={titles.sees}><WhatTheySee f={f} tall={room >= 980 ? 232 : 168} /></Part>
  const mine = (top: number) => <Part title={titles.mine} top={top}><ForYou f={f} /></Part>
  const left = forYouColumn(type) === "left"
  return (
    <WidePageContext.Provider value={true}>
      <View style={{ flex: 1, flexDirection: "row", backgroundColor: t.paper }}>
        {L.workout > 0 && blocks && <WorkoutColumn f={f} blocks={blocks} total={total} width={L.workout} back={back} />}

        <View style={{ width: L.form }}>
          <View style={{ paddingTop: insets.top, borderBottomWidth: 1.5, borderBottomColor: t.navRule }}>
            <View style={{ height: FORM_HEAD, flexDirection: "row", alignItems: "center", gap: 18, paddingHorizontal: L.pad }}>
              {!L.workout && <View style={{ marginRight: 10 }}>{back}</View>}
              <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: 14 }}>
                <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.bold, fontSize: 18, lineHeight: 22, color: t.ink }}>{f.title}</Text>
                <Mono numberOfLines={1} color={f.nameMissing ? t.ink : t.mintText}>{statusOf(f)}</Mono>
                {/* Without the workout's column, its minutes: where they fit beside the title. */}
                {!L.workout && !!blocks?.length && L.form >= 940 && <Mono numberOfLines={1} color={t.muted}>{`Workout ${total + f.minutes} min`}</Mono>}
              </View>
              <SaveButton f={f} label={save} height={44} />
            </View>
          </View>
          <FailedLine f={f} button={save} pad={L.pad} />
          <ScrollView
            ref={f.scrollRef}
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: L.pad, paddingBottom: insets.bottom + 24 }}
          >
            {/* On a new block there's nothing to do before its name. */}
            <NameField f={f} autoFocus={!f.request.block.blockName} />
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 48 }}>
              <View style={{ flex: 1, minWidth: 0 }}>{runs}{L.columns === 2 && left && mine(24)}</View>
              <View style={{ flex: 1, minWidth: 0 }}>{sees}{L.columns === 2 && !left && mine(24)}</View>
              {L.columns === 3 && <View style={{ flex: 1, minWidth: 0 }}>{mine(0)}</View>}
            </View>
            {edit && !!f.request.onDelete && <DeleteFromLibrary onPress={f.request.onDelete} />}
          </ScrollView>
        </View>

        {L.phone > 0 && <PhoneColumn f={f} width={L.phone} pad={L.phonePad} scale={L.scale} place={(blocks?.length ?? 0) + 1} />}
        {f.leaving && <LeaveQuestion f={f} bottom={insets.bottom} />}
        <Grain />
      </View>
    </WidePageContext.Provider>
  )
}

function Part({ title, top = 0, children }: { title: string; top?: number; children: React.ReactNode }) {
  return (
    <View>
      <SectionRule style={{ marginTop: top }}>{title}</SectionRule>
      {children}
    </View>
  )
}

// ─── The workout, with the new block in its place ────────────────────────────

function WorkoutColumn({ f, blocks, total, width, back }: { f: BlockFormState; blocks: Block[]; total: number; width: number; back: React.ReactNode }) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const list = useRef<ScrollView>(null)
  const tone = (b: Block) => barTone(ADAPTATION_COLOR[resolveAdaptation(b)], true, t.mode === "dark")
  const order = (i: number) => String(i + 1).padStart(2, "0")
  return (
    <View accessibilityLabel="The workout" style={{ width, borderRightWidth: 1, borderRightColor: t.hairline }}>
      <View style={{ paddingTop: insets.top, borderBottomWidth: 1.5, borderBottomColor: t.navRule }}>
        <View style={{ height: FORM_HEAD, justifyContent: "center", paddingHorizontal: 24 }}>{back}</View>
      </View>
      <ScrollView
        ref={list}
        // A long workout opens at its end, where the new block goes.
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 28, paddingBottom: insets.bottom + 28 }}
      >
        <SectionRule right={<Mono color={t.label}>{`${total} min`}</Mono>}>The workout</SectionRule>
        {blocks.map((b, i) => (
          <WorkoutRow key={b.id} meta={`${order(i)} · ${BLOCK_LABELS[b.type]}`} name={b.blockName || BLOCK_LABELS[b.type]} color={tone(b)} />
        ))}
        <WorkoutRow
          mine
          meta={`${order(blocks.length)} · ${BLOCK_LABELS[f.block.type]} · ${f.minutes} min`}
          name={f.finished.blockName}
          color={tone(f.finished)}
        />
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingTop: 14 }}>
          <Mono color={t.label}>With this block</Mono>
          <Mono color={t.label}>{`${total + f.minutes} min`}</Mono>
        </View>
      </ScrollView>
    </View>
  )
}

function WorkoutRow({ meta, name, color, mine }: { meta: string; name: string; color: string; mine?: boolean }) {
  const t = usePaper()
  return (
    <View
      style={[
        { flexDirection: "row", gap: 12 },
        mine
          ? { marginTop: 4, marginHorizontal: -12, paddingHorizontal: 10, paddingVertical: 12, borderWidth: 2, borderStyle: "dashed", borderColor: t.ink, borderRadius: 16 }
          : { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.hairline },
      ]}
    >
      <View style={{ width: 10, minHeight: 42, borderRadius: 5, backgroundColor: color }} />
      <View style={{ flex: 1, minWidth: 0, justifyContent: "center", gap: 3 }}>
        <Mono size={9.5} color={t.muted}>{meta}</Mono>
        <Text style={{ fontFamily: font.bold, fontSize: 16, lineHeight: 20, color: mine && !name ? t.muted : t.ink }}>{name || "Your new block"}</Text>
      </View>
    </View>
  )
}

// ─── What the athlete sees ───────────────────────────────────────────────────

function PhoneColumn({ f, width, pad, scale, place }: { f: BlockFormState; width: number; pad: number; scale: number; place: number }) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  const moments = momentsOf(f.finished)
  const dark = t.mode === "dark"
  return (
    <View style={{ width, borderLeftWidth: 1, borderLeftColor: t.hairline, backgroundColor: dark ? "rgba(255,255,255,0.05)" : "rgba(29,20,48,0.055)" }}>
      <View style={{ paddingTop: insets.top, borderBottomWidth: 1.5, borderBottomColor: t.navRule }}>
        <View style={{ height: FORM_HEAD, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: pad }}>
          <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: t.ink }}>{`On ${f.who.poss} phone`}</Text>
          <Mono size={10} numberOfLines={1} color={t.textMuted}>{width < 400 ? "Live" : "Changes as you write"}</Mono>
        </View>
      </View>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18, paddingHorizontal: pad, paddingBottom: insets.bottom }}>
        {moments.length > 0 && (
          <View accessibilityRole="tablist" style={{ flexDirection: "row", width: "100%", maxWidth: 393, gap: 2, padding: 3, borderRadius: 24, borderWidth: 1.5, borderColor: t.outline }}>
            {moments.map((m) => {
              const on = f.phoneMoment === m.key
              return (
                <Pressable
                  key={m.key}
                  onPress={() => f.setMoment(m.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  style={{ flex: 1, height: 41, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.ink : "transparent" }}
                >
                  <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 13, lineHeight: 17, color: on ? t.paper : t.ink }}>{m.label}</Text>
                </Pressable>
              )
            })}
          </View>
        )}
        <AthletePhone f={f} scale={scale} place={place} />
      </View>
    </View>
  )
}
