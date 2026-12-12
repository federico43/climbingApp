import { cardSheet } from "@/components/coach/styles"
import { ExplorationDetail, colourOf, shortDay } from "@/components/home/ExplorationDetail"
import { HERO_PAD, HeroName } from "@/components/home/day/HeroName"
import { Level2, MonoLink, MonoText } from "@/components/home/day/parts"
import { usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import type { AppUser, SessionRow } from "@/services/BoulderGraphService"
import { useSheet } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { colourLabel } from "@/utils/boulderColours"
import { useClassSchedule, type PackageInfo } from "@/utils/classScheduleStore"
import { explorationAnswers, explorationDays, hardestTop, pointsDelta, wallsTopped, type AnswerNote, type ChipCount, type ExplorationAnswers, type ExplorationDay } from "@/utils/explorationStats"
import { fitHero, type HeroFit } from "@/utils/heroFit"
import { homeFocus, lastClimbLine, type HomeFocus } from "@/utils/homeStatus"
import { localDateStr } from "@/utils/planRotation"
import { fallReasonLabel } from "@/utils/progression/projectBouldering"
import { homeProjects, parseProjectList, projectMessages, type ProjectCard } from "@/utils/projects"
import { formatPoints, WALLS, wentWellLabel } from "@/utils/routeExploration"
import { useMemo, useState } from "react"
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native"

// The athlete's climbing, first on their Stats tab. It was the third page of
// the athlete's Home (canvas Home7/Home8) until Federico moved all of it here
// (2026-12-12, mockup https://claude.ai/artifact/XetA4qkEAWx23j2evWtdEF):
// Route exploration (points per session, tops, hardest top, walls, and
// what they noticed after part 1: canvas BBjnWtB6Wmj2qyjmmD76aN) and
// Project bouldering (their project, what's next, its keys, the notes), then
// the classes left in their package. Same look as on Home (level 1 with the
// mint outline, the thin level 2 under it, mono labels), without the melt:
// the page already has its own behind the athlete's name. Words talk about
// the athlete ("Last climbed…", "their package").
//
// Phone: a toggle between the two, opening on the one their last session had;
// a pick holds until their next session. Wide: both side by side, then the
// package line. Reads nothing new: the sessions the page loaded, their row's
// projects (users.project) and the class store's packages.

const BAR_MAX = 50
// cardSheet on the paper: a section with no padding or border (batch 3a).
const CARD_PAD = 0
const plain = (s: string) => s.replace(/\*/g, "")

export function ClimbingStatsCard({ athlete, sessions, loading, wide }: {
  athlete: AppUser
  sessions: SessionRow[]
  loading: boolean
  wide: boolean
}) {
  const card = useSheet(cardSheet)
  const t = usePaper()
  const { width: screen } = useWindowDimensions()
  // A card's content width, once laid out (both cards are as wide on wide screens).
  const [inner, setInner] = useState(0)
  const onLayout = (e: LayoutChangeEvent) => setInner(Math.round(e.nativeEvent.layout.width) - 2 * CARD_PAD)
  const pkg = useClassSchedule().left[athlete.$id] ?? null

  const auto = useMemo(() => homeFocus(sessions) ?? "exploration", [sessions])
  const newest = useMemo(() => sessions.reduce((m, s) => (s.$createdAt > m ? s.$createdAt : m), ""), [sessions])
  const [picked, setPicked] = useState<{ focus: HomeFocus; newest: string } | null>(null)
  const focus = picked && picked.newest === newest ? picked.focus : auto

  const today = localDateStr(new Date())
  const days = useMemo(() => explorationDays(sessions), [sessions])
  const answers = useMemo(() => explorationAnswers(sessions), [sessions])
  const last = days.length ? days[days.length - 1] : null
  const projects = useMemo(() => parseProjectList(athlete.project), [athlete.project])
  const cards = useMemo(() => homeProjects(projects), [projects])
  const notes = useMemo(() => projectMessages(projects, Date.now(), "coach").map((n) => plain(n.text)), [projects])
  const status = useMemo(() => {
    const line = lastClimbLine(sessions, today, "coach")
    return line ? plain(line) : null
  }, [sessions, today])

  if (loading) {
    return <View style={card.card}><ActivityIndicator color={t.mintDeep} /></View>
  }

  // Before the first layout: a phone's card width (screen, page gutters, card padding).
  const room = inner > 0 ? inner : Math.max(200, screen - 48 - 2 * CARD_PAD)
  const fitOf = (name: string) => fitHero(name, { maxWidth: room, max: 66 })
  const exploreFit = fitOf(last ? `${formatPoints(last.points)} ${last.points === 1 ? "point" : "points"}` : "No points yet")
  const projectFit = fitOf(cards[0]?.name ?? "No project yet")
  const exploration = <Exploration days={days} last={last} status={status} wide={wide} answers={answers} room={room} />
  const project = <Projects cards={cards} notes={notes} />

  if (wide) {
    return (
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "stretch", gap: 14 }}>
          <View style={[card.card, { flex: 1, minWidth: 0, gap: 0 }]} onLayout={onLayout}>
            <View style={card.headerRow}><Text style={card.title}>Route exploration</Text></View>
            <Hero fit={exploreFit} top={4} />
            {exploration}
          </View>
          <View style={[card.card, { flex: 1, minWidth: 0, gap: 0 }]}>
            <View style={card.headerRow}><Text style={card.title}>Project bouldering</Text></View>
            <Hero fit={projectFit} top={4} />
            {project}
          </View>
        </View>
        {pkg && <PackageLine pkg={pkg} style={{ paddingHorizontal: 4 }} />}
      </View>
    )
  }

  return (
    <View style={[card.card, { gap: 0 }]} onLayout={onLayout}>
      <Toggle value={focus} onChange={(f) => setPicked({ focus: f, newest })} />
      <Hero fit={focus === "exploration" ? exploreFit : projectFit} top={10} />
      {focus === "exploration" ? exploration : project}
      {pkg && <PackageLine pkg={pkg} style={{ marginTop: 24, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline }} />}
    </View>
  )
}

// Level 1, its glow running into the card's padding so the letters line up
// with everything under them.
function Hero({ fit, top }: { fit: HeroFit; top: number }) {
  return <HeroName fit={fit} style={{ marginTop: top, marginHorizontal: -HERO_PAD }} />
}

// Two pill tabs, the picked one filled with ink.
function Toggle({ value, onChange }: { value: HomeFocus; onChange: (f: HomeFocus) => void }) {
  const t = usePaper()
  const options: { id: HomeFocus; label: string }[] = [
    { id: "exploration", label: "Route exploration" },
    { id: "project", label: "Project bouldering" },
  ]
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 26, borderWidth: 1.5, borderColor: hexAlpha(t.mode === "dark" ? "#FFFFFF" : t.ink, 0.15), backgroundColor: t.paper }}
    >
      {options.map((o) => {
        const on = o.id === value
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{ flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.ink : "transparent" }}
          >
            <Text numberOfLines={1} style={{ fontFamily: font.bodyBold, fontSize: 13, color: on ? t.paper : t.ink }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function Exploration({ days, last, status, wide, answers, room }: {
  days: ExplorationDay[]
  last: ExplorationDay | null
  status: string | null
  wide: boolean
  answers: ExplorationAnswers
  room: number // the card's content width
}) {
  const t = usePaper()
  const [open, setOpen] = useState(false)
  if (!last) {
    return (
      <View>
        <Level2 style={{ marginTop: 2 - HERO_PAD }}>After their first exploration</Level2>
        {!!status && <Sentence text={status} />}
      </View>
    )
  }
  const delta = pointsDelta(days)
  const shown = days.slice(-5)
  const peak = Math.max(1, ...shown.map((d) => d.points))
  const hardest = hardestTop(last)
  return (
    <View>
      <Level2 style={{ marginTop: 2 - HERO_PAD }}>{`Last session · ${shortDay(last.day)}`}</Level2>
      {delta != null && (
        <View style={{ alignSelf: "flex-start", marginTop: 8, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: delta > 0 ? hexAlpha(t.mint, t.mode === "dark" ? 0.3 : 0.6) : "transparent", borderWidth: delta > 0 ? 0 : 1, borderColor: t.outline }}>
          <MonoText size={10.5} color={t.ink}>
            {delta === 0 ? "Same as last time" : `${delta > 0 ? "▲" : "▼"} ${formatPoints(Math.abs(delta))} pts vs last time`}
          </MonoText>
        </View>
      )}
      {!!status && <Sentence text={status} />}
      {shown.length > 1 && (
        // On a wide card the bars keep a phone's spread rather than run across it.
        <View style={{ marginTop: 22, maxWidth: wide ? 430 : undefined }}>
          <MonoText>Points per session</MonoText>
          <View
            accessible
            accessibilityLabel={`Points per session: ${shown.map((d) => `${shortDay(d.day)} ${formatPoints(d.points)}`).join(", ")}`}
            style={{ flexDirection: "row", alignItems: "flex-end", gap: 10, marginTop: 8, borderBottomWidth: 1, borderBottomColor: t.hairline }}
          >
            {shown.map((d, i) => {
              const latest = i === shown.length - 1
              const h = d.points > 0 ? Math.max(4, Math.round((d.points / peak) * BAR_MAX)) : 3
              return (
                <View key={d.day} style={{ flex: 1, alignItems: "center", gap: 4 }}>
                  <Text style={{ fontFamily: latest ? font.bold : font.body, fontSize: 12, color: latest ? t.ink : t.muted }}>{formatPoints(d.points)}</Text>
                  <View style={{ width: 28, height: h, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: latest ? t.ink : t.rail }} />
                </View>
              )
            })}
          </View>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
            {shown.map((d, i) => (
              <MonoText key={d.day} size={9} color={i === shown.length - 1 ? t.ink : t.muted} lines={1} style={{ flex: 1, textAlign: "center", letterSpacing: 0.6 }}>
                {shortDay(d.day)}
              </MonoText>
            ))}
          </View>
        </View>
      )}
      <View style={{ flexDirection: "row", marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline, maxWidth: wide ? 560 : undefined }}>
        <Fact value={String(last.tops)} label={last.tops === 1 ? "Top" : "Tops"} />
        <Fact
          value={hardest ? colourLabel(hardest) : "–"}
          dot={hardest ? colourOf(t, hardest) : undefined}
          label="Hardest top"
          divider
        />
        <Fact value={`${wallsTopped(last)} of ${WALLS.length}`} label="Walls" divider />
      </View>
      <MonoLink label="See colours and walls" onPress={() => setOpen(true)} style={{ marginTop: 18 }} />
      <Noticed answers={answers} columns={room >= NOTICED_COLUMNS} />
      <ExplorationDetail days={days} visible={open} onClose={() => setOpen(false)} voice="coach" />
    </View>
  )
}

// What they noticed after part 1 over their last explorations (Federico
// 2026-12-12, canvas https://claude.ai/artifact/BBjnWtB6Wmj2qyjmmD76aN):
// for each question, every chip they picked with a bar for how many of
// those sessions it came up in (ink = went wrong, mint = went well), then
// their latest "Anything else?" note. Side by side when the card is wide
// enough. Nothing until they have answered once.
const NOTICED_COLUMNS = 556 // two lists of label 128 + bar + count, 24 apart
const CHIP_LABEL_W = 128

function Noticed({ answers, columns }: { answers: ExplorationAnswers; columns: boolean }) {
  const t = usePaper()
  const n = answers.sessions
  if (n === 0) return null
  const wrong = <ChipBars title="Went wrong" chips={answers.wrong} total={n} colour={t.ink} label={fallReasonLabel} note={answers.wrongNote} />
  const well = answers.wellSessions === 0 ? (
    <View>
      <GroupTitle title="Went well" />
      <Text style={{ marginTop: 6, fontFamily: font.body, fontSize: 14, lineHeight: 19, color: t.muted }}>Asked from their next exploration.</Text>
    </View>
  ) : (
    <ChipBars title="Went well" since={answers.wellSince} chips={answers.well} total={answers.wellSessions} colour={t.mint} label={wentWellLabel} note={answers.wellNote} />
  )
  return (
    <View style={{ marginTop: 24, paddingTop: 16, borderTopWidth: 1, borderTopColor: t.hairline }}>
      <MonoText>{`What they noticed · last ${n === 1 ? "session" : `${n} sessions`}`}</MonoText>
      {columns ? (
        <View style={{ flexDirection: "row", gap: 24, marginTop: 14 }}>
          <View style={{ flex: 1, minWidth: 0 }}>{wrong}</View>
          <View style={{ flex: 1, minWidth: 0 }}>{well}</View>
        </View>
      ) : (
        <View style={{ gap: 20, marginTop: 14 }}>
          {wrong}
          {well}
        </View>
      )}
    </View>
  )
}

function GroupTitle({ title, since }: { title: string; since?: string | null }) {
  const t = usePaper()
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
      <Text style={{ fontFamily: font.bold, fontSize: 15, lineHeight: 20, color: t.ink }}>{title}</Text>
      {!!since && <MonoText size={9.5}>{`since ${shortDay(since)}`}</MonoText>}
    </View>
  )
}

function ChipBars({ title, since, chips, total, colour, label, note }: {
  title: string
  since?: string | null
  chips: ChipCount[]
  total: number
  colour: string
  label: (key: string) => string
  note: AnswerNote | null
}) {
  const t = usePaper()
  const of = `of ${total === 1 ? "1 session" : `${total} sessions`}`
  return (
    <View>
      <GroupTitle title={title} since={since} />
      {chips.length === 0 ? (
        <Text style={{ marginTop: 6, fontFamily: font.body, fontSize: 14, lineHeight: 19, color: t.muted }}>Nothing picked</Text>
      ) : (
        <View style={{ marginTop: 6 }}>
          {chips.map((c) => (
            <View
              key={c.key}
              accessible
              accessibilityLabel={`${label(c.key)}: ${c.count} ${of}`}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 30 }}
            >
              <Text numberOfLines={1} style={{ width: CHIP_LABEL_W, fontFamily: font.body, fontSize: 15, lineHeight: 19, color: t.ink }}>{label(c.key)}</Text>
              <View style={{ flex: 1, flexDirection: "row", height: 10, borderRadius: 5, overflow: "hidden", backgroundColor: hexAlpha(t.ink, 0.08) }}>
                <View style={{ flex: c.count, borderRadius: 5, backgroundColor: colour }} />
                <View style={{ flex: Math.max(0, total - c.count) }} />
              </View>
              <Text style={{ width: 18, textAlign: "right", fontFamily: font.black, fontSize: 15, lineHeight: 19, color: t.ink }}>{String(c.count)}</Text>
            </View>
          ))}
        </View>
      )}
      {!!note && (
        <Text numberOfLines={4} style={{ marginTop: 8, fontFamily: font.body, fontSize: 14, lineHeight: 19, color: t.muted }}>
          {`“${note.text}” `}
          <Text style={{ fontFamily: font.mono, fontSize: 9.5, letterSpacing: 1, textTransform: "uppercase", color: t.muted }}>{shortDay(note.day)}</Text>
        </Text>
      )}
    </View>
  )
}

function Fact({ value, label, dot, divider }: { value: string; label: string; dot?: string; divider?: boolean }) {
  const t = usePaper()
  return (
    <View style={{ flex: 1, paddingLeft: divider ? 12 : 0, borderLeftWidth: divider ? 1 : 0, borderLeftColor: t.hairline }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {dot && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: dot }} />}
        <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.black, fontSize: 22, lineHeight: 26, color: t.ink }}>{value}</Text>
      </View>
      <MonoText size={9.5} style={{ letterSpacing: 1.4 }}>{label}</MonoText>
    </View>
  )
}

function Sentence({ text }: { text: string }) {
  const t = usePaper()
  return <Text style={{ marginTop: 18, fontFamily: font.body, fontSize: 16, lineHeight: 22, color: t.muted }}>{text}</Text>
}

function Projects({ cards, notes }: { cards: ProjectCard[]; notes: string[] }) {
  const t = usePaper()
  const [first, ...others] = cards
  if (!first) {
    return (
      <View>
        <Level2 style={{ marginTop: 2 - HERO_PAD }}>They pick one in Project bouldering</Level2>
        {notes.map((n) => <Sentence key={n} text={n} />)}
      </View>
    )
  }
  const sentence = (s: { pre: string; hi: string; post: string }) => `${s.pre}${s.hi}${s.post}`.replace(/\.$/, "")
  return (
    <View>
      <Level2 style={{ marginTop: 2 - HERO_PAD }}>{sentence(first.next)}</Level2>
      <MonoText style={{ marginTop: 8 }}>{[first.chip, first.keys ? `Keys: ${first.keys}` : null].filter(Boolean).join(" · ")}</MonoText>
      {notes.slice(0, 2).map((n) => <Sentence key={n} text={n} />)}
      {others.length > 0 && (
        <View style={{ marginTop: 28 }}>
          <MonoText>{others.length === 1 ? "Other project" : "Other projects"}</MonoText>
          {others.map((c) => (
            <View key={c.id} style={{ flexDirection: "row", gap: 14, alignItems: "flex-start", paddingVertical: 14 }}>
              <View style={{ width: 16, height: 16, borderRadius: 8, marginTop: 3, backgroundColor: c.hex }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: t.muted }}>{c.name}</Text>
                <MonoText style={{ marginTop: 4 }}>{sentence(c.next)}</MonoText>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

// "5 classes left in their package of 8 · 2 virtual".
function PackageLine({ pkg, style }: { pkg: PackageInfo; style?: StyleProp<ViewStyle> }) {
  const t = usePaper()
  return (
    <View style={[{ flexDirection: "row", alignItems: "baseline", gap: 8 }, style]}>
      <Text style={{ fontFamily: font.black, fontSize: 26, color: t.ink }}>{pkg.left}</Text>
      <Text style={{ flex: 1, fontFamily: font.body, fontSize: 15, color: t.muted }}>
        {`${pkg.left === 1 ? "class" : "classes"} left in their package of ${pkg.total}`}
        {pkg.virtualTotal != null && pkg.virtualLeft != null ? ` · ${pkg.virtualLeft} virtual` : ""}
      </Text>
    </View>
  )
}
