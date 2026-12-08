import { Body, Mono, usePaper } from "@/components/paper"
import { MovesStrip } from "@/components/project/MovesStrip"
import { font } from "@/theme/paper/tokens"
import {
  goalMet, goalText, guideGoes, moveLabel, projectTitle, replay, sessionEvidence, TRY_LABEL,
  type BlockGuide, type GoLike,
} from "@/utils/projectGuide"
import { Text, View } from "react-native"

// A guided project session at a glance (the block's end, the workout
// summary, the coach's session view): the project, its moves after the
// session, what went, and the athlete's answers. `attempts`: the whole
// session's (the state is replayed from all of its goes). `compact`: the
// title, the goes and the moves only.
export function GuideSummary({ guide, attempts, showGoes, compact }: {
  guide: BlockGuide
  attempts: (GoLike & { type?: string })[]
  showGoes?: boolean
  compact?: boolean
}) {
  const t = usePaper()
  const goes = guideGoes(attempts).filter((a) => a.pg?.pid === guide.project.id)
  const st = replay(guide.base, goes, guide.project.id, false)
  const r = guide.reflection
  const evidence = sessionEvidence(st, guide.project.moves)
  if (compact) {
    return (
      <View style={{ gap: 6 }}>
        <Mono color={t.ink} numberOfLines={1}>{`${projectTitle(guide.project)} · ${st.goes} go${st.goes !== 1 ? "es" : ""}${st.sent ? " · sent" : ""}`}</Mono>
        <MovesStrip moves={st.moves} sent={st.sent} size={22} />
      </View>
    )
  }
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <Text style={{ fontFamily: font.title, fontSize: 22, color: t.ink, textTransform: "uppercase" }}>{projectTitle(guide.project)}</Text>
        <Mono>{st.goes} go{st.goes !== 1 ? "es" : ""}</Mono>
      </View>
      <MovesStrip moves={st.moves} sent={st.sent} />
      {guide.goal && (
        <Body weight={700} size={14}>
          Today&apos;s success: {goalText(guide.goal, guide.project.moves)}{goalMet(guide.goal, st) ? " · done" : " · not yet"}
        </Body>
      )}
      {evidence.map((l, i) => <Body key={i} muted size={14}>{l}</Body>)}
      {r && !r.skipped && (
        <View style={{ gap: 4, paddingTop: 8, borderTopWidth: 1, borderTopColor: t.hairline }}>
          {r.success != null && <Body size={14}><Text style={{ fontFamily: font.bold }}>A success:</Text> {r.success ? "yes" : "not really"}</Body>}
          {!!r.remember && <Body size={14}><Text style={{ fontFamily: font.bold }}>To remember:</Text> {r.remember}</Body>}
          {!!r.lesson && <Body size={14}><Text style={{ fontFamily: font.bold }}>Lesson:</Text> {r.lesson}</Body>}
        </View>
      )}
      {r?.skipped && <Body muted size={13.5}>Skipped the end-of-session questions.</Body>}
      {showGoes && goes.length > 0 && (
        <View style={{ gap: 2, paddingTop: 8, borderTopWidth: 1, borderTopColor: t.hairline }}>
          {goes.map((a, i) => <Body key={i} muted size={13}>{`${i + 1}. ${goLine(a.pg!, guide.project.moves)}`}</Body>)}
        </View>
      )}
    </View>
  )
}

// One go in words, for the coach: "Try 2 · change the focus on move 3: closer".
export function goLine(g: NonNullable<GoLike["pg"]>, moves: number): string {
  if (g.go === "link") {
    const from = g.from === 0 ? "From the start" : `From ${moveLabel(g.from).toLowerCase()}`
    if (g.fell == null) return `${from}`
    return g.fell >= moves ? `${from}: topped${g.from === 0 ? " (sent)" : ""}` : `${from}: off at ${moveLabel(g.fell).toLowerCase()}`
  }
  const what = g.go === "film" ? "Filmed" : TRY_LABEL[g.kind ?? "beta"]
  const feel = g.feel === "got" ? "got it" : g.feel === "closer" ? "closer" : g.feel === "not" ? (g.go === "film" ? "not yet" : "not closer") : "no answer"
  return `${moveLabel(g.move)} · ${what}: ${feel}`
}
