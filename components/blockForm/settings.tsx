import { Options } from "@/components/paper/Options"
import { PaperSwitch } from "@/components/paper/Inputs"
import { Mono } from "@/components/paper/Type"
import type { Block } from "@/components/workoutBlocks"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { ADAPTATIONS, ADAPTATION_COLOR, ADAPTATION_LABEL, resolveAdaptation } from "@/utils/adaptations"
import { pickBoulder, plansUse, withArticle, MAX_PER_SET, type NumberRule } from "@/utils/blockForm"
import { noteSteps } from "@/utils/blockNotes"
import { BoulderLevelOptions } from "@/utils/boulderColours"
import { COLOUR_RANGE_LABEL, WARMUP_PILLAR_LABEL } from "@/utils/progression/constraintWarmup"
import { intervalsDescription } from "@/utils/progression/intervals"
import { INTERVALS_RULES, type ColourRange, type WarmupPillar } from "@/utils/progression/profiles"
import { normalizeProjectBlock, PROJECT_MAX_TIME_MIN, PROJECT_MIN_TIME_MIN } from "@/utils/progression/projectBouldering"
import { EXPLORATION_BREATHING_MIN, EXPLORATION_PART_MIN, EXPLORATION_WARMUP_MIN } from "@/utils/routeExploration"
import { isSprayBlock, SPRAY_DEFAULT_REST_S, SPRAY_TIME_BLOCK_MINUTES, sprayShowsCoachNotes, spraySettings } from "@/utils/sprayBlocks"
import React, { useContext, useState } from "react"
import { Pressable, Text, View } from "react-native"
import { ChoicePill, GrowBox, INPUT_TEXT, LineBox, NumberPill, PillButton, Setting, WidePageContext } from "./controls"
import { SequenceSetting } from "./SequenceSetting"
import type { BlockFormState } from "./useBlockForm"

// The settings of every block type, in the form's three parts: how it runs,
// what the athlete sees, and what's for the coach. The text under a setting's
// name always says what its current choice does.

type Props = { f: BlockFormState }
type Of<T extends Block["type"]> = Extract<Block, { type: T }>

const MINUTES: NumberRule = { min: 1, max: 180, step: 5, unit: "min" }
const REST: NumberRule = { min: 0, max: 600, step: 30, unit: "s" }
// Where a rest of 0 isn't a choice: the block's own screen reads it as unset.
const REST_ALWAYS: NumberRule = { ...REST, min: 30 }

// ─── Shared rows ─────────────────────────────────────────────────────────────

function NumberRow({ f, field, read, rule, ...row }: Props & {
  field: string
  /** Its value now, with the block's own default. */
  read: (b: any) => number
  rule: NumberRule
  title: string
  help?: string
  num?: string
  sub?: boolean
  first?: boolean
}) {
  return (
    <Setting
      {...row}
      control={<NumberPill title={row.title} value={read(f.block)} rule={rule} onChange={(next) => f.change(field, (b) => next(read(b)))} />}
    />
  )
}

function TimeLimit({ f, off, on, standard = 20, first }: Props & {
  /** What happens without one. */
  off: string
  on?: (minutes: number) => string
  /** The minutes it starts at. */
  standard?: number
  first?: boolean
}) {
  const minutes = f.block.timeLimit ?? 0
  const has = minutes > 0
  return (
    <>
      <Setting
        first={first}
        title="Time limit"
        help={!has ? off : on ? on(minutes) : `The clock counts down from ${minutes} min.`}
        control={<PaperSwitch value={has} onValueChange={(v) => f.setLimit(v, standard)} label="Time limit" />}
      />
      {has && <NumberRow f={f} sub title="How long" field="timeLimit" read={(b) => b.timeLimit || standard} rule={MINUTES} />}
    </>
  )
}

/** A gym colour's dot: black is the ink, lifted a little on dark paper. */
function useDot(): (value: string | null | undefined) => string | undefined {
  const t = usePaper()
  return (value) => {
    const o = BoulderLevelOptions.find((x) => x.value === value)
    return o && t.mode === "dark" && o.color === "#1D1430" ? "#6E6680" : o?.color
  }
}

function BoulderColour({ f, field, none, some }: Props & {
  field: "grade" | "level"
  none: string
  some: (colour: string) => string
}) {
  const dot = useDot()
  const [open, setOpen] = useState(false)
  const value: string = (f.block as any)[field] ?? ""
  const picked = BoulderLevelOptions.find((o) => o.value === value)
  const theyPick = `${f.who.Name} ${f.who.does("picks", "pick")}`
  return (
    <Setting
      title="Boulder colour"
      help={picked ? some(picked.label.toLowerCase()) : none}
      control={<ChoicePill title="Boulder colour" label={picked?.label ?? theyPick} dot={dot(value)} open={open} onPress={() => setOpen((o) => !o)} />}
    >
      {open && (
        <Options
          label="Boulder colour"
          columns={3}
          dotSize={12}
          options={[{ key: "", label: theyPick, wide: true }, ...BoulderLevelOptions.map((o) => ({ key: o.value, label: o.label, dot: dot(o.value) }))]}
          value={picked ? value : ""}
          onChange={(k) => { f.update({ [field]: k }); setOpen(false) }}
          style={{ marginTop: 12 }}
        />
      )}
    </Setting>
  )
}

function Instructions({ f, first, title = "Instructions", required, help, placeholder, minHeight }: Props & {
  first?: boolean
  title?: string
  required?: boolean
  help?: string
  placeholder?: string
  minHeight?: number
}) {
  const { name, Name, does, you } = f.who
  const text = f.block.description ?? ""
  const steps = noteSteps(text).length
  // Some spray-wall blocks only show their own steps.
  const unread = !sprayShowsCoachNotes(f.finished)
  if (unread && !text.trim()) {
    return <Setting first={first} title={title} help={`This block has its own steps. ${Name} ${does("reads", "read")} those.`} />
  }
  return (
    <Setting
      first={first}
      title={title}
      optional={!required}
      help={unread ? `This block has its own steps, so ${name} ${does("doesn’t", "don’t")} see these.` : help ?? `${steps > 1 ? `${steps} steps.` : "One step per line."} ${Name} ${does("swipes", "swipe")} through them before Start.`}
    >
      <GrowBox
        label={title}
        value={text}
        onChangeText={f.write}
        onCaret={f.caret}
        placeholder={placeholder ?? (you ? "What will you do?" : `What should ${name} do?`)}
        minHeight={minHeight}
      />
    </Setting>
  )
}

/** What the block does with a chosen sequence, and without one. */
function sequenceHelp(f: BlockFormState): { none: string; some: string } {
  const { name, Name, they, does } = f.who
  const theyPick = `None yet. ${Name} ${does("picks", "pick")} one on the spray wall when ${they} get here.`
  if (isSprayBlock(f.finished)) return { none: theyPick, some: `First on the list when ${name} ${does("chooses", "choose")} what to climb.` }
  return {
    none: f.block.type === "sequence" ? theyPick : "None. Choose one to show its holds during the block.",
    some: `${Name} ${does("sees", "see")} its holds on the wall photo.`,
  }
}

// ─── How it runs ─────────────────────────────────────────────────────────────

export function HowItRuns({ f }: Props) {
  const b = f.block
  const { name, Name, poss, they, their, does } = f.who
  switch (b.type) {
    case "free_session": {
      const spray = isSprayBlock(f.finished)
      return (
        <>
          <TimeLimit first f={f} off={spray ? `Not set: it runs ${SPRAY_TIME_BLOCK_MINUTES} min.` : `No limit. The clock counts up until ${name} ${does("taps", "tap")} Done.`} />
          {spray && <NumberRow f={f} title="Rest" help="Between attempts." field="restTime" read={(x) => x.restTime || SPRAY_DEFAULT_REST_S} rule={REST_ALWAYS} />}
        </>
      )
    }
    case "project_bouldering":
      return (
        <>
          <NumberRow
            first f={f} title="Time" help={`${Name} ${does("works", "work")} one colour until it runs out.`}
            field="timeLimit" read={(x) => normalizeProjectBlock(x).timeLimit}
            rule={{ min: PROJECT_MIN_TIME_MIN, max: PROJECT_MAX_TIME_MIN, step: 5, unit: "min" }}
          />
          <NumberRow f={f} title="Rest" help="Between attempts." field="restTime" read={(x) => normalizeProjectBlock(x).restTime} rule={REST_ALWAYS} />
          <BoulderColour f={f} field="grade" none="When the block starts." some={(c) => `The project is ${withArticle(c)} boulder.`} />
        </>
      )
    case "constraint_warmup":
      return (
        <>
          <NumberRow
            first f={f} title="Boulders" help={`How many ${name} ${does("climbs", "climb")} with the constraint.`}
            field="targetAttempts" read={(x) => x.targetAttempts || 1} rule={{ min: 1, max: 20, step: 1 }}
          />
          <BoulderColour f={f} field="level" none="Any colour goes." some={(c) => `Only ${c} boulders.`} />
          <TimeLimit f={f} off="No limit. No clock on screen." standard={10} />
        </>
      )
    case "exploration_session":
      return (
        <TimeLimit
          first f={f} off={`No limit. ${Name} ${does("ends", "end")} it when ${they}’re done.`}
          on={(min) => `After ${min} min it ends with what’s logged.`}
        />
      )
    case "sequence": {
      const spray = isSprayBlock(f.finished)
      // Max bouldering goes by its minutes, however many attempts.
      const byTime = spray && spraySettings(f.finished).mode === "time"
      return (
        <>
          <SequenceSetting f={f} first {...sequenceHelp(f)} />
          {!byTime && <NumberRow f={f} title="Attempts" field="targetAttempts" read={(x) => x.targetAttempts || 5} rule={{ min: 1, max: 20, step: 1 }} />}
          <NumberRow
            f={f} title="Rest" help="Between attempts." field="restTime"
            read={(x) => (spray ? x.restTime || SPRAY_DEFAULT_REST_S : x.restTime ?? 120)} rule={spray ? REST_ALWAYS : REST}
          />
          <TimeLimit f={f} off={byTime ? `Not set: it runs ${SPRAY_TIME_BLOCK_MINUTES} min.` : "No limit. No clock on screen."} />
        </>
      )
    }
    case "four_by_four":
      return <FourByFour f={f} b={b} />
    case "intervals":
      return <Intervals f={f} b={b} />
    case "route_exploration": {
      const part = (n: string, title: string, help: string, field: string, standard: number, rule: Omit<NumberRule, "unit">) => (
        <NumberRow
          f={f} first={n === "01"} num={n} title={title} help={help} field={field}
          read={(x) => x[field] || standard} rule={{ ...rule, unit: "min" }}
        />
      )
      return (
        <>
          {part("01", "Warm-up", `Easy routes below ${poss} flash level.`, "warmupTime", EXPLORATION_WARMUP_MIN, { min: 1, max: 30, step: 1 })}
          {part("02", "Breathe", `To get ${their} head on the wall.`, "breathingTime", EXPLORATION_BREATHING_MIN, { min: 1, max: 10, step: 1 })}
          {part("03", "Explore", "The week’s new routes, logged one by one.", "timeLimit", EXPLORATION_PART_MIN, { min: 5, max: 90, step: 5 })}
          {part("04", "Project", "Back to the routes that didn’t go.", "projectTime", EXPLORATION_PART_MIN, { min: 5, max: 90, step: 5 })}
        </>
      )
    }
    default:
      return null
  }
}

function FourByFour({ f, b }: Props & { b: Of<"four_by_four"> }) {
  const t = usePaper()
  const dot = useDot()
  const own = f.extras.ownColours
  return (
    <>
      <NumberRow first f={f} title="Sets" field="sets" read={(x) => x.sets || 4} rule={{ min: 1, max: 10, step: 1 }} />
      <NumberRow
        f={f} title="Boulders per set" help={`${b.sets} × ${b.bouldersPerSet} = ${b.sets * b.bouldersPerSet} boulders.`}
        field="bouldersPerSet" read={(x) => x.bouldersPerSet || 4} rule={{ min: 1, max: MAX_PER_SET, step: 1 }}
      />
      <NumberRow f={f} title="Rest" help="Between sets." field="restTime" read={(x) => x.restTime ?? 240} rule={{ ...REST, max: 900 }} />
      <Setting
        title="Boulder colours"
        help={own ? "The first pick fills them all. Then change the ones that differ." : `One colour below ${f.who.poss} flash level, on every boulder.`}
      >
        <Options
          label="Boulder colours"
          options={[{ key: "auto", label: "Automatic" }, { key: "own", label: "I pick" }]}
          value={own ? "own" : "auto"}
          onChange={(k) => f.setExtras({ ownColours: k === "own" })}
          style={{ marginTop: 12 }}
        />
        {own && (
          <View style={{ marginTop: 8 }}>
            {Array.from({ length: b.bouldersPerSet }, (_, i) => {
              const picked = b.boulderGrades?.[i] ?? null
              return (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", minHeight: 44 }}>
                  <Mono color={t.muted} style={{ width: 26 }}>{String(i + 1).padStart(2, "0")}</Mono>
                  {BoulderLevelOptions.map((o) => {
                    const on = picked === o.value
                    return (
                      <Pressable
                        key={o.value}
                        onPress={() => f.update({ boulderGrades: pickBoulder(b.boulderGrades, i, o.value) })}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={`Boulder ${i + 1}: ${o.label}`}
                        style={{ flex: 1, maxWidth: 46, height: 44, alignItems: "center", justifyContent: "center" }}
                      >
                        <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: on ? t.ink : "transparent", alignItems: "center", justifyContent: "center" }}>
                          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: dot(o.value) }} />
                        </View>
                      </Pressable>
                    )
                  })}
                  <Text numberOfLines={1} style={{ width: 62, textAlign: "right", marginLeft: "auto", fontFamily: font.bold, fontSize: 13, lineHeight: 18, color: t.ink }}>
                    {BoulderLevelOptions.find((o) => o.value === picked)?.label ?? ""}
                  </Text>
                </View>
              )
            })}
          </View>
        )}
      </Setting>
      <TimeLimit f={f} off="No limit. No clock on screen." />
    </>
  )
}

function Intervals({ f, b }: Props & { b: Of<"intervals"> }) {
  const warmup = b.kind === "warmup"
  return (
    <>
      <Setting
        first
        title="Kind"
        help={warmup ? `It should never get hard. Always ${INTERVALS_RULES.warmupSeries} rounds.` : "Sets how the next one gets harder."}
      >
        <Options
          label="Kind"
          options={[{ key: "power_endurance", label: "Power endurance" }, { key: "warmup", label: "Warm-up" }]}
          value={b.kind ?? null}
          // Warm-up intervals are always 4 rounds (the coach's rule).
          onChange={(k) => f.update(k === "warmup" ? { kind: k, series: INTERVALS_RULES.warmupSeries } : { kind: k })}
          style={{ marginTop: 12 }}
        />
      </Setting>
      {!warmup && <NumberRow f={f} title="Rounds" field="series" read={(x) => x.series || 6} rule={{ min: 1, max: 30, step: 1 }} />}
      <NumberRow f={f} title="On the wall" field="workTime" read={(x) => x.workTime || 30} rule={{ min: 5, max: 600, step: 5, unit: "s" }} />
      <NumberRow f={f} title="Rest" help="Between rounds." field="restTime" read={(x) => x.restTime ?? 60} rule={{ min: 0, max: 600, step: 15, unit: "s" }} />
    </>
  )
}

// ─── What the athlete sees ───────────────────────────────────────────────────

export function WhatTheySee({ f, tall }: Props & {
  /** The Mac's page: how tall the Instructions start. */
  tall?: number
}) {
  const wide = useContext(WidePageContext)
  const b = f.block
  const { name, Name, poss, does, you } = f.who
  switch (b.type) {
    case "free_session":
      return (
        <>
          <Instructions first f={f} minHeight={tall} />
          <SequenceSetting f={f} optional {...sequenceHelp(f)} />
          {/* The spray-wall blocks have their own screens, with their own Film button and no question. */}
          {!isSprayBlock(f.finished) && (
            <>
              <Setting
                title="Record video"
                help={b.recordVideo ? `${Name} ${does("gets", "get")} a green Film button while the block runs.` : "No filming in this block."}
                control={<PaperSwitch value={!!b.recordVideo} onValueChange={(v) => f.update({ recordVideo: v })} label="Record video" />}
              />
              <QuestionAtTheEnd f={f} b={b} />
            </>
          )}
        </>
      )
    case "project_bouldering": {
      const asks = b.reviewPrompts !== false
      return (
        <>
          <Instructions first f={f} minHeight={tall} />
          <Setting
            title="Ask for review clips"
            help={asks
              ? you ? "Now and then you’re asked to film an attempt for your coach." : `Now and then ${name} is asked to film an attempt for you.`
              : you ? "You can still film, but you won’t be asked to." : `${Name} can still film, but isn’t asked to.`}
            control={<PaperSwitch value={asks} onValueChange={(v) => f.update({ reviewPrompts: v })} label="Ask for review clips" />}
          />
        </>
      )
    }
    case "constraint_warmup":
      return <Instructions first f={f} placeholder="What’s the constraint?" minHeight={tall} />
    case "exploration_session":
      return (
        <Instructions
          first f={f} minHeight={tall}
          help={b.description?.trim() ? undefined : `Leave it empty and ${name} ${does("reads", "read")} how the logger works.`}
        />
      )
    case "sequence":
      return <Instructions first f={f} placeholder={you ? "What will you focus on?" : `What should ${name} focus on?`} minHeight={tall} />
    case "four_by_four":
      return <Instructions first f={f} minHeight={tall} />
    case "intervals":
      return (
        <>
          <Setting first title="Instructions" help={`Written for you from the numbers ${wide ? "on the left" : "above"}.`}>
            <WrittenForYou text={intervalsDescription(b)} />
          </Setting>
          <Instructions f={f} title="Anything to add" help="Shown under the instructions." placeholder="e.g. Keep to one colour below your flash level" />
        </>
      )
    case "route_exploration": {
      const steps = noteSteps(b.description).length
      return (
        <Instructions
          first required f={f} minHeight={tall}
          help={steps
            ? `${steps} ${steps === 1 ? "step" : "steps"}, shown before Explore. *Stars* make words bold and {colour} becomes ${poss} flash colour.`
            : "Empty: the usual instructions are shown before Explore."}
        />
      )
    }
    default:
      return null
  }
}

function WrittenForYou({ text }: { text: string }) {
  const t = usePaper()
  return (
    <View style={{ marginTop: 12, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: t.hairline, borderRadius: 16 }}>
      <Text style={[INPUT_TEXT, { color: t.textMuted }]}>{text}</Text>
    </View>
  )
}

function QuestionAtTheEnd({ f, b }: Props & { b: Of<"free_session"> }) {
  const { Name, poss, does } = f.who
  const asks = f.extras.ask
  return (
    <Setting
      title="Question at the end"
      optional
      help={asks ? `Shown above ${poss} note box.` : `None. ${Name} ${does("gets", "get")} an empty note box.`}
      control={
        <PillButton
          label={asks ? "Remove" : "Write one"}
          accessibilityLabel={asks ? "Remove the question at the end" : "Write a question for the end"}
          onPress={() => { f.setExtras({ ask: !asks }); if (!asks) f.setMoment("end") }}
        />
      }
    >
      {asks && (
        <View style={{ gap: 14, marginTop: 12 }}>
          <LineBox label="Question" autoFocus={!b.notePrompt} value={b.notePrompt ?? ""} onChangeText={(v) => f.update({ notePrompt: v })} placeholder="e.g. What block did you try?" />
          <LineBox label="Example answer" optional value={b.noteExample ?? ""} onChangeText={(v) => f.update({ noteExample: v })} placeholder="e.g. The blue overhang, fell on the last move" />
        </View>
      )}
    </Setting>
  )
}

// ─── For the coach ───────────────────────────────────────────────────────────

// "General" is only what an unset block falls back to, and "Test" belongs to
// the tests: neither is a choice.
const TRAINS = ADAPTATIONS.filter((a) => a !== "general" && a !== "test")

export function ForYou({ f }: Props) {
  const wide = useContext(WidePageContext)
  const { block: b, who } = f
  const [open, setOpen] = useState(false)
  const now = resolveAdaptation(b)
  const trains = now === "general" || now === "test" ? null : now
  const shown = wide || open
  return (
    <>
      <Setting
        first
        title="Trains"
        help={trains ? `Its colour in the workout and in ${who.poss} stats.` : `Not set: it shows grey in the workout and in ${who.poss} stats.`}
        control={wide ? undefined : (
          <ChoicePill title="Trains" label={trains ? ADAPTATION_LABEL[trains] : "Choose"} dot={trains && ADAPTATION_COLOR[trains]} open={open} onPress={() => setOpen((o) => !o)} />
        )}
      >
        {shown && (
          <Options
            label="Trains"
            columns={2}
            dotSize={12}
            options={TRAINS.map((a) => ({ key: a as string, label: ADAPTATION_LABEL[a], dot: ADAPTATION_COLOR[a] }))}
            value={trains}
            // Pressing the picked one again clears it.
            onChange={(k) => { f.update({ adaptation: k === trains ? "general" : k }); setOpen(false) }}
            style={{ marginTop: 12 }}
          />
        )}
      </Setting>
      {f.request.canSave && (
        <Setting
          title="Save to library"
          help={!f.saveToLibrary ? "Only in this workout." : f.twin ? `There will be two called “${f.twin.name}”.` : "Kept in your library for other workouts and plans."}
          control={<PaperSwitch value={f.saveToLibrary} onValueChange={f.setSaveToLibrary} label="Save to library" />}
        />
      )}
      {b.type === "constraint_warmup" && !who.you && (f.mode === "edit" || (f.request.canSave && f.saveToLibrary)) && <PlansUse f={f} b={b} />}
    </>
  )
}

const DAYS: WarmupPillar[] = ["technique", "power", "strength_power_endurance", "fear_management"]
const RANGES = Object.keys(COLOUR_RANGE_LABEL) as ColourRange[]

// A constraint in the library can be picked by the plans' warm-ups.
function PlansUse({ f, b }: Props & { b: Of<"constraint_warmup"> }) {
  const { on, days, range } = plansUse(b, f.extras)
  function set(next: { days?: WarmupPillar[]; range?: ColourRange }) {
    f.setExtras({ plans: true })
    f.update({ rotation: { pillars: next.days ?? days, colours: next.range ?? range } })
  }
  return (
    <>
      <Setting
        title="Use in plans’ warm-ups"
        help={!on ? "Plans don’t use it." : days.length ? "Plans can pick it on these days, on these boulders." : "Pick at least one day, or plans won’t use it."}
        control={
          <PaperSwitch
            value={on}
            onValueChange={(v) => (v ? set({ days: days.length ? days : ["technique"] }) : f.setExtras({ plans: false }))}
            label="Use in plans’ warm-ups"
          />
        }
      />
      {on && (
        <>
          <Setting sub title="Days">
            <Options
              label="Days"
              columns={2}
              multi
              options={DAYS.map((d) => ({ key: d, label: WARMUP_PILLAR_LABEL[d] }))}
              value={days}
              onChange={(d) => set({ days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d] })}
              style={{ marginTop: 8 }}
            />
          </Setting>
          <Setting sub title="Boulders">
            <Options
              label="Boulders"
              columns={2}
              options={RANGES.map((r) => ({ key: r, label: COLOUR_RANGE_LABEL[r] }))}
              value={range}
              onChange={(r) => set({ range: r })}
              style={{ marginTop: 8 }}
            />
          </Setting>
        </>
      )}
    </>
  )
}

// ─── Log a session ───────────────────────────────────────────────────────────

// Something already done: only how long it took and what it was.
export function LogSettings({ f }: Props) {
  return (
    <>
      <NumberRow first f={f} title="How long" field="timeLimit" read={(b) => b.timeLimit || 20} rule={{ min: 5, max: 240, step: 5, unit: "min" }} />
      <Setting title="What you did" optional>
        <GrowBox label="What you did" value={f.block.description ?? ""} onChangeText={f.write} placeholder="Anything you want to remember" minHeight={114} />
      </Setting>
    </>
  )
}

export function sectionTitles(f: BlockFormState): { runs: string; sees: string; mine: string } {
  const { you, name, does } = f.who
  return { runs: "How it runs", sees: `What ${name} ${does("sees", "see")}`, mine: you ? "Your stats" : "For you" }
}
