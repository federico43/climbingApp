import { BlockIntro } from "@/components/BlockIntro"
import { MonoLink, MonoText } from "@/components/home/day/parts"
import { Options, StartBar, usePaper } from "@/components/paper"
import { HoldDot, RichLine, SectionLabel } from "@/components/paper/PaperRows"
import { PaperSheet } from "@/components/paper/PaperSheet"
import { useSheet } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { Ionicons } from "@expo/vector-icons"
import { BoulderLevelOptions } from "@/components/ProjectPickerModal"
import { ConsumeAuth } from "@/components/auth-context"
import type { Attempt } from "@/hooks/WorkoutHook"
import { getSessions, getUsers } from "@/services/BoulderGraphService"
import { findBlockRuns } from "@/utils/blockHistory"
import { fourByFourScreen } from "@/utils/blockIntro"
import { useBlockTimer, useRestPause } from "@/utils/blockTimer"
import { useHeaderRest } from "@/components/workout/useHeaderRest"
import { colourIndex, colourLabel } from "@/utils/boulderColours"
import {
  attemptGrades, authoredGrades, fitGrades, liveStepDown, pendingStepDowns, suggestNextFourByFour,
  type FourByFourSuggestion,
} from "@/utils/progression/fourByFour"
import { FOUR_BY_FOUR_RULES } from "@/utils/progression/profiles"
import AsyncStorage from "@react-native-async-storage/async-storage"
import React, { useEffect, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native"
import { shared_stylesSheet, TopBar } from "@/utils/BlockStyles"
import { useNextBlockLabel, useNextBlockSub } from "@/utils/blockNav"

// 4×4 power-endurance protocol: N sets of M boulders, resting between sets.
// Each boulder slot has its own colour (block.boulderGrades); each set logs
// how many boulders were topped plus the slot colours climbed (scData.grades).
//
// Phases: preview (colours) → active (which set) → rest (timer + tops) →
//         …repeat… → review.
//
// Progression (spec §3.3, utils/progression/fourByFour.ts): on a fresh start
// the suggested colours are preloaded with a banner that stays until the
// athlete overrides it by picking one colour for every boulder (the coach
// already approved the colours in the editor, so there's no "planned" option). In session, a fall in
// sets 1–2 lowers one boulder for the remaining sets (liveStepDown).

type Phase = "preview" | "active" | "rest" | "review"

// The "one set = all the boulders, logged once" line shows until the athlete
// has logged their first set on this device (an athlete once logged every
// boulder as if it were a set).
const INTRO_SEEN_KEY = "fourByFour.introSeen"

interface Props {
  block: any
  logAttempt: (attempt: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => void
  restTimeRemaining: number | null
  startRestTimer: (duration: number) => void
  attempts: Attempt[]
  goToNextBlock: () => void
  goToPreviousBlock?: () => void
}

export function FourByFourBlock({
  block,
  logAttempt,
  restTimeRemaining,
  startRestTimer,
  attempts,
  goToNextBlock,
  goToPreviousBlock,
}: Props) {
  const t = usePaper()
  const shared_styles = useSheet(shared_stylesSheet)
  const nextLabel = useNextBlockLabel("Continue")
  const nextSub = useNextBlockSub()
  const sets: number = block.sets ?? 4
  const bouldersPerSet: number = block.bouldersPerSet ?? 4
  const restTime: number = block.restTime ?? 240
  const attemptsDone = attempts.length
  const isLastSet = attemptsDone + 1 >= sets

  // Revisiting a finished block lands on review. Resuming mid-block (grade
  // already chosen) skips the preview straight to the active set.
  const [phase, setPhase] = useState<Phase>(() =>
    attemptsDone >= sets ? "review" : attemptsDone > 0 ? "active" : "preview"
  )
  // The slot colours being climbed. Resuming → the last logged set's, plus a
  // step-down the log shows was owed (app closed right after a fall); fresh
  // → the coach's colours until the suggestion loads (empty = athlete picks).
  const [grades, setGrades] = useState<string[]>(() => {
    let g = attemptGrades(attempts[attempts.length - 1], bouldersPerSet)
    if (!g) return authoredGrades(block) ?? []
    if (attemptsDone < sets) {
      for (let k = pendingStepDowns(attempts, bouldersPerSet); k > 0; k--) {
        const step = liveStepDown(g)
        if (!step) break
        g = step.grades
      }
    }
    return g
  })
  // Shown on the next set after a live step-down.
  const [stepNotice, setStepNotice] = useState<string | null>(null)
  // True once the athlete chose to pick one colour themselves.
  const [pickOwn, setPickOwn] = useState(false)
  // The set screen's colour picker is open (change colours mid-session).
  const [editColours, setEditColours] = useState(false)
  // True once the athlete chose to pick each boulder's colour separately.
  const [perBoulder, setPerBoulder] = useState(false)
  const [tops, setTops] = useState<number>(bouldersPerSet)
  const blockTimer = useBlockTimer()
  const rest = useRestPause()
  const { User } = ConsumeAuth()
  const [showIntro, setShowIntro] = useState(false)
  useEffect(() => {
    AsyncStorage.getItem(INTRO_SEEN_KEY).then((v) => setShowIntro(v !== "1")).catch(() => {})
  }, [])
  const introLine = `One set = all ${bouldersPerSet} boulders, back to back. Log it once, when the whole set is done — not after each boulder.`

  const [suggestion, setSuggestion] = useState<FourByFourSuggestion | null>(null)
  const [suggestionReady, setSuggestionReady] = useState(attemptsDone > 0)
  useEffect(() => {
    if (attemptsDone > 0) return   // not applied on resume
    let cancelled = false
    Promise.all([getSessions(), User?.$id ? getUsers(User.$id) : Promise.resolve(null)])
      .then(([sessions, user]) => {
        if (cancelled) return
        const runs = findBlockRuns(sessions, { type: "four_by_four", blockName: block.blockName, libraryBlockId: block.libraryBlockId })
        const sug = suggestNextFourByFour(runs, {
          bouldersPerSet, flashLevel: (user as any)?.flashLevel, authored: authoredGrades(block),
        })
        if (!sug) return
        setSuggestion(sug)
        setGrades(sug.grades)
      })
      .catch(console.error)
      .finally(() => { if (!cancelled) setSuggestionReady(true) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Override: the athlete picks one colour for every boulder (Start waits
  // for the pick). The banner goes with it.
  function declineSuggestion() {
    setSuggestion(null)
    setGrades([])
    setPickOwn(true)
  }
  // Each boulder its own colour: start from what's picked (blank slots if nothing yet).
  function choosePerBoulder() {
    setGrades((g) => (g.length === bouldersPerSet ? g : Array.from({ length: bouldersPerSet }, () => "")))
    setPerBoulder(true)
  }
  function chooseOneForAll() {
    setGrades([])
    setPerBoulder(false)
  }
  function setSlot(slot: number, value: string) {
    setGrades((g) => {
      const next = g.length === bouldersPerSet ? [...g] : Array.from({ length: bouldersPerSet }, () => "")
      next[slot] = value
      return next
    })
  }
  const ready = grades.length === bouldersPerSet && grades.every((g) => !!g)

  function startSetRest() {
    setTops(bouldersPerSet)
    startRestTimer(restTime)
    setPhase("rest")
  }

  // The rest's clock is the header's pill (one timer per screen, restyle
  // canvas "4x4 · rest"); tapping it pauses the rest like the old ring did.
  useHeaderRest({ active: phase === "rest", total: restTime, remaining: restTimeRemaining, rest })

  function logSet() {
    // The set is logged as completed; `tops` is the real metric (in scData).
    // `level` = the hardest slot, for anything that reads one colour per attempt.
    const hardest = grades.reduce((a, b) => (colourIndex(b) > colourIndex(a) ? b : a), grades[0])
    const set = attemptsDone + 1
    logAttempt({ success: true, level: hardest, scData: { tops, set, grades } })
    setStepNotice(null)
    if (showIntro) {
      setShowIntro(false)
      AsyncStorage.setItem(INTRO_SEEN_KEY, "1").catch(() => {})
    }
    // Fell in set 1–2 → one boulder one colour easier for the remaining sets.
    if (!isLastSet && tops < bouldersPerSet && set <= FOUR_BY_FOUR_RULES.earlyFallSets) {
      const step = liveStepDown(grades)
      if (step) {
        setGrades(step.grades)
        setStepNotice(`Fell in set ${set} — boulder ${step.slot + 1} is now ${colourLabel(step.grades[step.slot])} for the rest of the sets.`)
      }
    }
    setPhase(isLastSet ? "review" : "active")
  }

  // ── Preview ───────────────────────────────────────────────────────────────
  // Restyle canvas (board "4x4 · the block starts", Federico 2026-12-12):
  // the name is just "4x4" with the rest of it ("Power endurance") small;
  // the boulders as rows with a hold dot ("Up" beside the one that went up);
  // last time folded, he opens it when he wants it.
  if (phase === "preview") {
    return (
      <BlockIntro
        {...fourByFourScreen(block)}
        onBack={goToPreviousBlock}
        onStart={() => { blockTimer.start(); setPhase("active") }}
        startDisabled={!ready}
      >
        {showIntro && <RichLine text={introLine} style={{ marginBottom: 22 }} />}

        {!suggestionReady ? (
          <ActivityIndicator color={t.ink} />
        ) : (ready && !pickOwn) ? (
          <BouldersInSet
            grades={grades}
            suggestion={suggestion}
            onChange={() => { setSuggestion(null); setPickOwn(true); setPerBoulder(true) }}
            onOwn={declineSuggestion}
          />
        ) : perBoulder ? (
          <>
            {/* The athlete picks each boulder's colour separately. */}
            <SectionLabel>Colour of each boulder</SectionLabel>
            <SlotPicker count={bouldersPerSet} grades={grades} onPick={setSlot} />
            <MonoLink label="Same colour for every boulder" onPress={chooseOneForAll} style={{ marginTop: 12 }} />
          </>
        ) : (
          // No colours set (or the athlete overrode them): one colour for every boulder.
          <WhatGrade
            value={ready && grades.every((x) => x === grades[0]) ? grades[0] : null}
            onPick={(v) => setGrades(fitGrades([v], bouldersPerSet) ?? [])}
            onEach={choosePerBoulder}
          />
        )}
      </BlockIntro>
    )
  }

  // ── Active — which set ──────────────────────────────────────────────────────
  // One button for the whole set: the boulders are a reference list, not
  // things to log one by one (board "4x4 · set 1 of 4: climb these 4").
  if (phase === "active") {
    const setNo = attemptsDone + 1
    return (
      <View style={shared_styles.screen}>
        <TopBar title={`Set ${setNo} of ${sets}`} l2={`Climb these ${bouldersPerSet}, back to back`} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 22, paddingBottom: 16 }}>
          <SetBars done={attemptsDone} total={sets} />
          {showIntro && <RichLine text={introLine} style={{ marginTop: 18 }} />}
          {ready && (
            <>
              <View style={{ marginTop: 10 }}><BoulderList grades={grades} big /></View>
              <MonoLink label="Change colours" onPress={() => setEditColours(true)} style={{ marginTop: 18 }} />
            </>
          )}
          {!!stepNotice && <RichLine text={stepNotice} size={16} style={{ marginTop: 18 }} />}
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
          <StartBar label="Set done" sub={`All ${bouldersPerSet} boulders`} icon="checkmark" onPress={startSetRest} />
        </View>
        <PaperSheet
          visible={editColours}
          onClose={() => setEditColours(false)}
          title="Colour of each boulder"
          sub="For the rest of the sets"
          footer={<StartBar label="Done" icon="checkmark" onPress={() => setEditColours(false)} />}
        >
          <SlotPicker count={bouldersPerSet} grades={grades} onPick={setSlot} />
        </PaperSheet>
      </View>
    )
  }

  // ── Rest — how many tops, the rest's clock in the header ───────────────────
  if (phase === "rest") {
    const setNo = attemptsDone + 1
    return (
      <View style={shared_styles.screen}>
        <TopBar title="How many did you top?" l2={`Set ${setNo} of ${sets} done · rest`} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 26, paddingBottom: 16 }}>
          <NumberBoxes count={bouldersPerSet} value={tops} onPick={setTops} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 10 }}>
            <MonoText size={9.5}>None</MonoText>
            <MonoText size={9.5}>{`All ${bouldersPerSet}`}</MonoText>
          </View>
          <SectionLabel style={{ marginTop: 34 }}>{`Set ${setNo}`}</SectionLabel>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            {grades.map((g, i) => {
              const opt = BoulderLevelOptions.find((o) => o.value === g)
              return (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: t.outline, paddingHorizontal: 12 }}>
                  <HoldDot color={opt?.color ?? t.outline} size={10} />
                  <Text style={{ fontFamily: font.bold, fontSize: 13, color: t.ink }}>{opt?.label ?? g}</Text>
                </View>
              )
            })}
          </View>
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
          <StartBar label="Save set" sub={isLastSet ? "Then the tops" : `On to set ${setNo + 1}`} icon="arrow-forward" onPress={logSet} />
        </View>
      </View>
    )
  }

  // ── Review — the tops are the result ────────────────────────────────────────
  const totalTops = attempts.reduce((sum, a) => sum + (a.scData?.tops ?? 0), 0)
  return (
    <View style={shared_styles.screen}>
      <TopBar title={`${totalTops} tops`} l2={`Of ${attempts.length * bouldersPerSet} · ${attempts.length} set${attempts.length !== 1 ? "s" : ""}`} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 26, paddingBottom: 16 }}>
        <SectionLabel>Tops per set</SectionLabel>
        <View style={{ marginTop: 4 }}>
          {attempts.map((a, i) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderTopColor: t.hairline }}>
              <Text style={{ width: 52, fontFamily: font.bold, fontSize: 17, color: t.ink }}>Set {i + 1}</Text>
              <View style={{ flex: 1, flexDirection: "row", gap: 6 }}>
                {(attemptGrades(a, bouldersPerSet) ?? []).map((g, j) => (
                  <HoldDot key={j} color={BoulderLevelOptions.find((o) => o.value === g)?.color ?? t.outline} size={12} />
                ))}
              </View>
              <Text style={{ fontFamily: font.black, fontSize: 17, color: t.ink }}>{a.scData?.tops ?? 0} / {bouldersPerSet}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}>
        <StartBar label={nextLabel} sub={nextSub ?? undefined} icon="arrow-forward" onPress={goToNextBlock} />
      </View>
    </View>
  )
}

// The two ways its first screen can start. The phone in the coach's form
// (components/blockForm/AthletePhone.tsx) shows them too.

/** The colours are known: the coach's, or the suggested ones. */
export function BouldersInSet({ grades, suggestion, onChange, onOwn }: {
  grades: string[]
  suggestion: FourByFourSuggestion | null
  onChange: () => void
  onOwn: () => void
}) {
  const changed = new Set(suggestion?.changed ?? [])
  const tag = suggestion?.direction === "increase" ? "Up" : suggestion?.direction === "decrease" ? "Down" : null
  return (
    <>
      <SectionLabel right={<MonoLink label="Change colours" onPress={onChange} />}>Boulders in each set</SectionLabel>
      <BoulderList grades={grades} tagged={changed} tag={tag} />
      {/* Progression suggestion — stays until the athlete overrides it
          (same persistent pattern as S&C and sequence). */}
      {!!suggestion && <MonoLink label="Choose my own colour" onPress={onOwn} style={{ marginTop: 16 }} />}
      {!!suggestion && suggestion.lastTime && <LastTime lastTime={suggestion.lastTime} note={suggestion.note} />}
    </>
  )
}

/** No colours yet: the athlete picks one for every boulder. */
export function WhatGrade({ value, onPick, onEach }: { value: string | null; onPick: (value: string) => void; onEach: () => void }) {
  return (
    <>
      <SectionLabel>What grade?</SectionLabel>
      <Options
        columns={3}
        label="What grade?"
        options={BoulderLevelOptions.map((g) => ({ key: g.value, label: g.label, dot: g.color }))}
        value={value}
        onChange={onPick}
        style={{ marginTop: 10 }}
      />
      <MonoLink label="Choose a colour for each boulder" onPress={onEach} style={{ marginTop: 16 }} />
    </>
  )
}

// A folded row (board "4x4 · the block starts"): "Last time", the short
// value in mono and a chevron; open, the suggestion's note under it.
function LastTime({ lastTime, note }: { lastTime: string; note: string }) {
  const t = usePaper()
  const [open, setOpen] = useState(false)
  const value = lastTime.replace(/^Last time:\s*/i, "").replace(/\.$/, "").replace(" — ", " · ")
  return (
    <View style={{ marginTop: 26, borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.hairline }}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Last time: ${value}`}
        style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 }}
      >
        <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>Last time</Text>
        <MonoText size={10} lines={1} style={{ flex: 1, minWidth: 0 }}>{value}</MonoText>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={t.muted} />
      </Pressable>
      {open && <RichLine text={note} size={16} style={{ paddingBottom: 14 }} />}
    </View>
  )
}

function BoulderList({ grades, big, tagged, tag }: { grades: string[]; big?: boolean; tagged?: Set<number>; tag?: string | null }) {
  const t = usePaper()
  const size = big ? 20 : 17
  return (
    <View style={{ marginTop: 4 }}>
      {grades.map((g, i) => {
        const opt = BoulderLevelOptions.find((o) => o.value === g)
        return (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: big ? 14 : 12, borderTopWidth: i ? 1 : 0, borderTopColor: t.hairline }}>
            <HoldDot color={opt?.color ?? t.outline} size={big ? 16 : 14} />
            <Text style={{ flex: 1, fontFamily: font.bold, fontSize: size, color: t.ink }}>Boulder {i + 1}</Text>
            {!!tag && tagged?.has(i) && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                <Ionicons name={tag === "Up" ? "arrow-up" : "arrow-down"} size={12} color={t.mintText} />
                <MonoText size={9.5} color={t.mintText}>{tag}</MonoText>
              </View>
            )}
            <Text style={{ fontFamily: font.bold, fontSize: size - 1, color: t.ink }}>{opt?.label ?? g}</Text>
          </View>
        )
      })}
    </View>
  )
}

// One row of equal boxes per boulder, each box a colour dot; the picked one
// is ink with the dot ringed (board "4x4 · change colours").
function SlotPicker({ count, grades, onPick }: { count: number; grades: string[]; onPick: (slot: number, value: string) => void }) {
  const t = usePaper()
  return (
    <View>
      {Array.from({ length: count }).map((_, i) => {
        const picked = BoulderLevelOptions.find((o) => o.value === grades[i])
        return (
          <View key={i} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: t.hairline }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontFamily: font.bold, fontSize: 17, color: t.ink }}>Boulder {i + 1}</Text>
              <MonoText size={10.5} color={t.ink}>{picked?.label ?? "Pick a colour"}</MonoText>
            </View>
            <View accessibilityRole="radiogroup" accessibilityLabel={`Boulder ${i + 1}`} style={{ flexDirection: "row", gap: 6, marginTop: 10 }}>
              {BoulderLevelOptions.map((g) => {
                const sel = grades[i] === g.value
                return (
                  <Pressable
                    key={g.value}
                    onPress={() => onPick(i, g.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sel }}
                    accessibilityLabel={`Boulder ${i + 1}: ${g.label}`}
                    style={({ pressed }) => ({
                      flex: 1, minWidth: 0, height: 44, borderRadius: 14, borderWidth: 1.5,
                      borderColor: sel ? t.ink : t.outline, backgroundColor: sel ? t.ink : pressed ? t.inputFill : "transparent",
                      alignItems: "center", justifyContent: "center",
                    })}
                  >
                    <HoldDot color={g.color} size={16} ring={sel} />
                  </Pressable>
                )
              })}
            </View>
          </View>
        )
      })}
    </View>
  )
}

// Progress in equal segments: done = mint, now = ink, to come = faint.
function SetBars({ done, total }: { done: number; total: number }) {
  const t = usePaper()
  return (
    <View accessible accessibilityLabel={`${done} of ${total} sets done`} style={{ flexDirection: "row", gap: 6 }}>
      {Array.from({ length: total }).map((_, i) => (
        <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < done ? t.mintDeep : i === done ? t.ink : t.rail }} />
      ))}
    </View>
  )
}

// How many boulders were topped: equal boxes 0…n, the picked one ink.
function NumberBoxes({ count, value, onPick }: { count: number; value: number; onPick: (n: number) => void }) {
  const t = usePaper()
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Boulders topped" style={{ flexDirection: "row", gap: 8 }}>
      {Array.from({ length: count + 1 }, (_, i) => {
        const sel = i === value
        return (
          <Pressable
            key={i}
            onPress={() => onPick(i)}
            accessibilityRole="radio"
            accessibilityState={{ selected: sel }}
            accessibilityLabel={`${i} topped`}
            style={({ pressed }) => ({
              flex: 1, minWidth: 0, height: 72, borderRadius: 18, borderWidth: 1.5,
              borderColor: sel ? t.ink : t.outline, backgroundColor: sel ? t.ink : pressed ? t.inputFill : "transparent",
              alignItems: "center", justifyContent: "center",
            })}
          >
            <Text style={{ fontFamily: font.black, fontSize: 30, color: sel ? t.paper : t.ink }}>{i}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
