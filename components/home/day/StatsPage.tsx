import { ExplorationDetail, colourOf, shortDay } from "@/components/home/ExplorationDetail"
import { usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import type { SessionRow } from "@/services/BoulderGraphService"
import { font } from "@/theme/paper/tokens"
import { colourLabel } from "@/utils/boulderColours"
import { useClassSchedule } from "@/utils/classScheduleStore"
import { explorationDays, hardestTop, pointsDelta, wallsTopped, type ExplorationDay } from "@/utils/explorationStats"
import { fitHero } from "@/utils/heroFit"
import { buildStatusMessages, homeFocus, type HomeFocus } from "@/utils/homeStatus"
import { sideMelt } from "@/utils/meltShape"
import { homeProjects, projectMessages, type ProjectList } from "@/utils/projects"
import { formatPoints, WALLS } from "@/utils/routeExploration"
import { useMemo, useState } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { bandFor, sideMeltBox } from "./ComingUpPage"
import type { DayPage } from "./DayPager"
import { HeroMelt } from "./HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "./HeroName"
import { Level2, MonoLink, MonoText } from "./parts"

// Stats (canvas Home7 route exploration, Home8 project bouldering): a toggle
// between the two, the number or the project as level 1 with the melt,
// then the facts. It opens on the one the last session had; a pick holds
// until the next session is saved (as the old Home's toggle did).

const SIDE = 24
const BAR_MAX = 50
const plain = (s: string) => s.replace(/\*/g, "")

export function useStatsPage({ sessions, projects, today }: { sessions: SessionRow[]; projects: ProjectList; today: string }): DayPage {
  const t = usePaper()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const pkg = useClassSchedule().pkg

  const auto = useMemo(() => homeFocus(sessions) ?? "exploration", [sessions])
  const newest = useMemo(() => sessions.reduce((m, s) => (s.$createdAt > m ? s.$createdAt : m), ""), [sessions])
  const [picked, setPicked] = useState<{ focus: HomeFocus; newest: string } | null>(null)
  const focus = picked && picked.newest === newest ? picked.focus : auto

  const days = useMemo(() => explorationDays(sessions), [sessions])
  const last = days.length ? days[days.length - 1] : null
  const cards = useMemo(() => homeProjects(projects), [projects])
  const notes = useMemo(() => projectMessages(projects, Date.now()), [projects])
  const status = useMemo(() => {
    const m = buildStatusMessages({ today, sessions, workoutInProgress: false }).find((x) => x.key === "last")
    return m ? plain(m.text) : null
  }, [today, sessions])

  const project = cards[0] ?? null
  const hero = focus === "exploration"
    ? last ? `${formatPoints(last.points)} ${last.points === 1 ? "point" : "points"}` : "No points yet"
    : project ? project.name : "No project yet"
  const fit = fitHero(hero, { maxWidth: Math.min(345, width - SIDE * 2), max: 66 })
  const heroTop = 57 - HERO_PAD + 10
  const capTop = insets.top + heroTop + heroCapOffset(fit)
  const { box, touch } = sideMeltBox(fit, SIDE, capTop)
  const melt = (
    <HeroMelt paths={sideMelt({ ...box, width }, bandFor(insets.top) + 2, touch)} width={width} height={Math.round(box.top + 60)} />
  )

  const content = (
    <View>
      <Toggle value={focus} onChange={(f) => setPicked({ focus: f, newest })} />
      <HeroName fit={fit} style={{ marginTop: 10, marginLeft: SIDE - HERO_PAD, marginRight: SIDE - HERO_PAD }} />
      {focus === "exploration" ? (
        <Exploration days={days} last={last} status={status} />
      ) : (
        <Projects cards={cards} notes={notes.map((n) => plain(n.text))} />
      )}
      {pkg && (
        <View style={{ marginTop: 24, marginHorizontal: SIDE, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline, flexDirection: "row", alignItems: "baseline", gap: 8 }}>
          <Text style={{ fontFamily: font.black, fontSize: 26, color: t.ink }}>{pkg.left}</Text>
          <Text style={{ flex: 1, fontFamily: font.body, fontSize: 15, color: t.muted }}>
            {`${pkg.left === 1 ? "class" : "classes"} left in your package of ${pkg.total}`}
            {pkg.virtualTotal != null && pkg.virtualLeft != null ? ` · ${pkg.virtualLeft} virtual` : ""}
          </Text>
        </View>
      )}
    </View>
  )
  return { key: "stats", melt, content }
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
      style={{ marginTop: 4, marginLeft: 16, marginRight: 66, flexDirection: "row", gap: 4, padding: 4, borderRadius: 26, borderWidth: 1.5, borderColor: hexAlpha(t.mode === "dark" ? "#FFFFFF" : t.ink, 0.15), backgroundColor: t.paper }}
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

function Exploration({ days, last, status }: { days: ExplorationDay[]; last: ExplorationDay | null; status: string | null }) {
  const t = usePaper()
  const [open, setOpen] = useState(false)
  if (!last) {
    return (
      <View style={{ marginHorizontal: SIDE }}>
        <Level2 style={{ marginTop: 2 - HERO_PAD }}>After your first exploration</Level2>
        {!!status && <Sentence text={status} />}
      </View>
    )
  }
  const delta = pointsDelta(days)
  const shown = days.slice(-5)
  const peak = Math.max(1, ...shown.map((d) => d.points))
  const hardest = hardestTop(last)
  return (
    <View style={{ marginHorizontal: SIDE }}>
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
        <View style={{ marginTop: 22 }}>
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
      <View style={{ flexDirection: "row", marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.hairline }}>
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
      <ExplorationDetail days={days} visible={open} onClose={() => setOpen(false)} />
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

function Projects({ cards, notes }: { cards: ReturnType<typeof homeProjects>; notes: string[] }) {
  const t = usePaper()
  const [first, ...others] = cards
  if (!first) {
    return (
      <View style={{ marginHorizontal: SIDE }}>
        <Level2 style={{ marginTop: 2 - HERO_PAD }}>Pick one in Project bouldering</Level2>
        {notes.map((n) => <Sentence key={n} text={n} />)}
      </View>
    )
  }
  const sentence = (s: { pre: string; hi: string; post: string }) => `${s.pre}${s.hi}${s.post}`.replace(/\.$/, "")
  return (
    <View style={{ marginHorizontal: SIDE }}>
      <Level2 style={{ marginTop: 2 - HERO_PAD }}>{sentence(first.next)}</Level2>
      <MonoText style={{ marginTop: 8 }}>{[first.chip, first.keys ? `Keys: ${first.keys}` : null].filter(Boolean).join(" · ")}</MonoText>
      {notes.slice(0, 2).map((n) => <Sentence key={n} text={n} />)}
      {others.length > 0 && (
        <View style={{ marginTop: 28 }}>
          <MonoText>{others.length === 1 ? "Your other project" : "Your other projects"}</MonoText>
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
