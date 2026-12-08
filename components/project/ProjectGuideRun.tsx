import { BlockIntro } from "@/components/BlockIntro"
import { resetIntro } from "@/components/FeatureIntros"
import { ringFill, timerColor, TimerBar, TimerRing } from "@/components/IntervalVisuals"
import { Body, Card, CardTitle, Mono, StartBar, usePaper } from "@/components/paper"
import { useAuth } from "@/components/auth-context"
import VideoRecorder from "@/components/VideoRecorder"
import { BigRound, LinkText, Option, Question, TipCard } from "@/components/project/GuideParts"
import { GuideSummary } from "@/components/project/GuideSummary"
import { MovesStrip } from "@/components/project/MovesStrip"
import { ProjectRecap } from "@/components/project/ProjectRecap"
import { ProjectReflection } from "@/components/project/ProjectReflection"
import { ProjectSetup, type SetupResult } from "@/components/project/ProjectSetup"
import { useProjectGuideActions } from "@/contexts/WorkoutContext"
import { useBlockTimerAlert } from "@/hooks/useBlockTimerAlert"
import { usePauseClock } from "@/hooks/usePauseClock"
import type { Attempt } from "@/hooks/WorkoutHook"
import { useProjectRecord } from "@/services/projectGuide"
import { useC } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { minutesLabel } from "@/utils/blockIntro"
import { useNextBlockLabel } from "@/utils/blockNav"
import { useBlockTimer, useRestPause } from "@/utils/blockTimer"
import { colourIndex, shiftColour } from "@/utils/boulderColours"
import { normalizeProjectBlock, PROJECT_V2, resumedBlockStart } from "@/utils/progression/projectBouldering"
import {
  EASY_WAY, goalText, goEntry, goText, guideFor, guideGoes, moveLabel, moveWords, newProject, nextGo, projectTitle,
  replay, TRY_LABEL, type BlockGuide, type MoveState, type ParkedProject, type ProjectGo,
} from "@/utils/projectGuide"
import { saveVideoLocally } from "@/utils/saveVideo"
import { ID } from "appwrite"
import * as Haptics from "expo-haptics"
import React, { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native"

// The guided Project bouldering block (docs/project-guide.md, Federico
// 2026-12-07). Phases:
//   open  → the recap of last session (or a new project) / "keep going"
//   go    → what this go is about, the big Rest button
//   rest  → one question about the go (where did you come off / how did the
//           move go / any idea why / film it?), then what's next
//   timeUp → finish, or one more go
//   reflect → the 3 end-of-session questions (after the session's last
//             guided block only)
//   done  → the summary, Next
// Task blocks (next-session tasks) keep their own runtime.

type Phase = "open" | "setup" | "go" | "rest" | "timeUp" | "reflect" | "done"

interface Props {
  block: any
  logAttempt: (attempt: Omit<Attempt, "blockIndex" | "type" | "timestamp">) => void
  updateLastAttempt?: (patch: Partial<Omit<Attempt, "blockIndex" | "type" | "timestamp">>) => void
  undoLastAttempt?: () => void
  restTimeRemaining: number | null
  startRestTimer: (duration: number) => void
  attempts: Attempt[]       // this block's
  allAttempts: Attempt[]    // the whole workout's
  goToNextBlock: () => void
  goToPreviousBlock?: () => void
}

function clock(secs: number): string {
  const s = Math.abs(Math.round(secs))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

const fresh = (n: number): MoveState[] => Array.from({ length: n }, () => "new")

export function ProjectGuideRun({
  block, logAttempt, updateLastAttempt, undoLastAttempt, restTimeRemaining, startRestTimer,
  attempts, allAttempts, goToNextBlock, goToPreviousBlock,
}: Props) {
  const t = usePaper()
  const C = useC()
  const { height: screenH } = useWindowDimensions()
  const settings = normalizeProjectBlock(block)
  const limitSecs = settings.timeLimit * 60
  const restSecs = settings.restTime
  const blockTimer = useBlockTimer()
  const rest = useRestPause()
  const userId = useAuth().User?.$id ?? null
  const store = useProjectRecord(userId)
  const actions = useProjectGuideActions()
  const isLast = actions?.isLastGuideBlock ?? true
  const nextLabel = useNextBlockLabel("Continue")

  // The session so far: its project (on the block), its goes, and the state
  // replayed from them. The last go's question can only be answered from
  // its own block.
  const guide: BlockGuide | null = block?.guide?.project ? block.guide : null
  const sessionGoes = guideGoes(allAttempts)
  const blockGoes = guideGoes(attempts)
  const lastGo = sessionGoes[sessionGoes.length - 1]
  const lastBlockGo = blockGoes[blockGoes.length - 1]
  const openLast = !!lastGo && !!lastBlockGo && lastGo.timestamp === lastBlockGo.timestamp
  const state = guide ? replay(guide.base, sessionGoes, guide.project.id, openLast) : null
  const next = state ? nextGo(state) : null
  const moves = guide?.project.moves ?? 0
  const title = guide ? projectTitle(guide.project) : block.blockName || "Project bouldering"

  // The block clock, rebuilt from the goes when coming back (like v2).
  const [startedAt, setStartedAt] = useState<number | null>(() => resumedBlockStart(attempts.map((a) => a.timestamp)))
  const pause = usePauseClock()
  const pauseNow = pause.now
  const [now, setNow] = useState(Date.now())
  const secondsLeft = startedAt == null ? limitSecs : limitSecs - Math.floor((now - startedAt) / 1000)
  const [overtime, setOvertime] = useState(false)
  const [phase, setPhase] = useState<Phase>(() => {
    if (attempts.length === 0) return "open"
    if (secondsLeft <= 0) return isLast && guide && !guide.reflection ? "reflect" : "done"
    return state?.pending ? "rest" : "go"
  })
  const [showCamera, setShowCamera] = useState(false)
  const filmingRef = useRef(false)

  useBlockTimerAlert(
    startedAt != null && !overtime && (phase === "go" || phase === "rest") ? pause.real(startedAt + limitSecs * 1000) : null,
    title,
  )

  useEffect(() => {
    if (startedAt == null) return
    const id = setInterval(() => setNow(pauseNow()), 500)
    return () => clearInterval(id)
  }, [startedAt, pauseNow])

  // Time's up: asked between goes, never mid-rest.
  useEffect(() => {
    if (phase === "go" && startedAt != null && secondsLeft <= 0 && !overtime) setPhase("timeUp")
  }, [phase, startedAt, secondsLeft, overtime])

  // End of rest → the next go, once the go's question is answered.
  const pending = state?.pending ?? null
  useEffect(() => {
    if (phase === "rest" && restTimeRemaining === 0 && !pending) setPhase("go")
  }, [phase, restTimeRemaining, pending])

  function start() {
    blockTimer.start()
    if (startedAt == null) { pause.reset(); setStartedAt(Date.now()); setNow(Date.now()) }
    setPhase(state?.pending ? "rest" : "go")
  }

  // Set the session's project (all of its guided blocks). A switch after
  // goes on another project keeps that one for the end-of-session save.
  function pickProject(p: ParkedProject) {
    const g = guideFor(p)
    const earlier = guide && guide.project.id !== p.project.id && (state?.goes ?? 0) > 0
      ? [...(guide.earlier ?? []), { project: guide.project, base: guide.base, goal: guide.goal }]
      : guide?.earlier
    actions?.setGuide(earlier?.length ? { ...g, earlier } : g)
    if (startedAt == null) {
      blockTimer.start()
      pause.reset(); setStartedAt(Date.now()); setNow(Date.now())
    }
    setPhase("go")
  }

  function startNew(r: SetupResult) {
    const def = newProject({ id: ID.unique(), name: r.name, colour: r.colour, wall: r.wall, moves: r.moves, now: Date.now() })
    pickProject({ project: def, moves: fresh(def.moves), last: null })
  }

  function logGo(extra: { videoId?: string; reviewClip?: boolean } = {}) {
    if (!guide || !next) return
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {})
    logAttempt({ success: false, level: guide.project.colour, pbv: PROJECT_V2, pg: goEntry(next, guide.project.id), ...extra })
    if (overtime) setOvertime(false)
    startRestTimer(restSecs)
    setPhase("rest")
  }

  // An answer about the last go. A link from the start to the top is a send.
  function answer(patch: Partial<ProjectGo>) {
    const last = attempts[attempts.length - 1]
    if (!last?.pg || !guide) return
    const pg = { ...last.pg, ...patch }
    const sent = pg.go === "link" && pg.from === 0 && pg.fell != null && pg.fell >= moves
    updateLastAttempt?.({ pg, success: sent })
    Haptics.notificationAsync(
      sent || patch.feel === "got" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
    ).catch(() => {})
  }

  // Clear the last go's answers, to answer again.
  function changeAnswer() {
    const last = attempts[attempts.length - 1]
    if (!last?.pg) return
    const { fell: _f, feel: _e, idea: _i, film: _m, ...rest0 } = last.pg
    updateLastAttempt?.({ pg: rest0 as ProjectGo, success: false })
  }

  function undo() {
    undoLastAttempt?.()
    setPhase("go")
  }

  function film(forGo: boolean) {
    filmingRef.current = forGo
    setShowCamera(true)
  }

  function onVideo(uri: string) {
    setShowCamera(false)
    if (!guide || !next) return
    const review = filmingRef.current
    const rowId = ID.unique()
    saveVideoLocally(uri, "project_bouldering", {
      grade: guide.project.colour,
      projectId: guide.project.id,
      projectName: review ? `Review · ${title} · ${moveWords(next.move)}` : `${title} · go ${(state?.goes ?? 0) + 1}`,
      rowId,
    })
    logGo({ videoId: rowId, ...(review ? { reviewClip: true } : {}) })
  }

  function finishBlock() {
    setPhase(isLast && guide && !guide.reflection ? "reflect" : "done")
  }

  const timeBar = startedAt != null && (
    <TimerBar
      total={limitSecs}
      left={secondsLeft}
      text={secondsLeft > 0 ? clock(secondsLeft) : `+${clock(-secondsLeft)}`}
      paused={pause.paused}
      onTogglePause={phase === "go" || phase === "rest" ? pause.toggle : undefined}
    />
  )

  // ── Open ────────────────────────────────────────────────────────────────────

  if (phase === "open") {
    if (guide && state && next) {
      // The session's second block (or back to this one): carry on.
      const nt = goText(next, moves)
      return (
        <BlockIntro
          title={title}
          onBack={goToPreviousBlock}
          facts={[minutesLabel(settings.timeLimit), `${clock(restSecs)} rest`]}
          startLabel="Keep going"
          startSub={`Next · ${nt.title}`}
          onStart={start}
        >
          <Card style={{ gap: 10 }}>
            <MovesStrip moves={state.moves} now={next.move} sent={state.sent} label="Your project" />
            {!!guide.goal && <Body weight={700} size={15}>Today&apos;s success: {goalText(guide.goal, moves)}</Body>}
            <Body muted size={14.5}>{state.goes} go{state.goes !== 1 ? "es" : ""} so far this session. Same guide, same project.</Body>
          </Card>
        </BlockIntro>
      )
    }
    if (!store.ready && !store.record.current) {
      return <ActivityIndicator style={{ marginTop: 80 }} color={t.mintDeep} />
    }
    const current = store.record.current
    if (current) {
      return (
        <ProjectRecap
          project={current}
          onBack={goToPreviousBlock}
          onContinue={() => pickProject(current)}
          onNew={() => setPhase("setup")}
        />
      )
    }
  }

  if (phase === "open" || phase === "setup") {
    const flash = store.flash && colourIndex(store.flash) >= 0 ? shiftColour(store.flash, 1) : ""
    return (
      <ProjectSetup
        defaultColour={settings.grade || flash}
        parked={(store.record.parked ?? []).filter((p) => p.project.id !== guide?.project.id)}
        onStart={startNew}
        onPickParked={pickProject}
        onBack={phase === "setup" ? () => setPhase(guide ? "go" : "open") : goToPreviousBlock}
      />
    )
  }

  if (!guide || !state || !next) return null

  // ── Go ──────────────────────────────────────────────────────────────────────

  if (phase === "go") {
    const nt = goText(next, moves)
    const filmGo = next.go === "film"
    const big = screenH < 760 ? 170 : 210
    return (
      <View style={{ flex: 1 }}>
        {timeBar}
        <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.title, fontSize: 20, color: t.ink, textTransform: "uppercase" }}>{title}</Text>
            {!!guide.goal && <Mono numberOfLines={1} style={{ flexShrink: 1 }}>{`Success · ${goalText(guide.goal, moves)}`}</Mono>}
          </View>
          <MovesStrip moves={state.moves} now={next.move} sent={state.sent} />
        </View>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "space-evenly", paddingHorizontal: 20, paddingVertical: 12, gap: 14 }} showsVerticalScrollIndicator={false}>
          <View style={{ alignItems: "center", gap: 6 }}>
            <Mono>{`Go ${state.goes + 1}${next.tryN ? ` · try ${next.tryN} of ${next.tries}` : ""}`}</Mono>
            <CardTitle size={32} style={{ textAlign: "center" }}>{nt.title}</CardTitle>
            <Body muted size={15} style={{ textAlign: "center", lineHeight: 21 }}>{nt.how}</Body>
          </View>
          {next.easy && <TipCard title="Get there the easy way" text={EASY_WAY} />}
          <BigRound size={big} label={filmGo ? "Record" : "Rest"} icon={filmGo ? "videocam" : undefined} onPress={() => (filmGo ? film(true) : logGo())} />
          {filmGo ? (
            lastBlockGo?.pg?.go === "try" && lastBlockGo.timestamp === lastGo?.timestamp ? (
              <LinkText label="Don't film it" onPress={() => answer({ film: false })} />
            ) : null
          ) : (
            <LinkText label="Film this one" icon="videocam-outline" onPress={() => film(false)} />
          )}
        </ScrollView>
        <View style={styles.footer}>
          <LinkText label="Finish block" onPress={finishBlock} />
          {state.sent && <LinkText label="New project" icon="add" onPress={() => setPhase("setup")} muted={false} />}
        </View>
        {showCamera && (
          <View style={styles.camera}>
            <VideoRecorder onFinish={onVideo} onClose={() => setShowCamera(false)} />
          </View>
        )}
      </View>
    )
  }

  // ── Rest: one question, then what's next ─────────────────────────────────────

  if (phase === "rest") {
    const left = restTimeRemaining ?? 0
    const lastPg = lastGo?.pg
    const answered = !!lastPg && openLast && (lastPg.fell != null || lastPg.feel != null)
    return (
      <View style={{ flex: 1 }}>
        <View style={styles.restHeader}>
          <View style={{ flex: 1, gap: 2 }}>
            <Mono>{`Go ${state.goes} · ${title}`}</Mono>
            <CardTitle size={30}>Rest</CardTitle>
            <Mono color={t.ink}>{`${clock(Math.max(0, secondsLeft))} left on the block`}</Mono>
          </View>
          <TimerRing
            size={92}
            fill={ringFill(restSecs, left)}
            color={timerColor(C, left > 0 ? "rest" : "over")}
            seconds={left}
            text={left > 0 ? clock(left) : "go!"}
            paused={rest.paused}
            onTogglePause={left > 0 ? rest.toggle : undefined}
          />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }} showsVerticalScrollIndicator={false}>
          {pending ? (
            <PendingQuestion pending={pending} state={state} moves={moves} lastPg={lastPg} answer={answer} />
          ) : (
            <NextPreview state={state} next={next} moves={moves} lastPg={lastPg} />
          )}
        </ScrollView>
        <View style={styles.footer}>
          <View style={{ flexDirection: "row", gap: 16 }}>
            <LinkText label="Undo go" onPress={undo} />
            {answered && <LinkText label="Change answer" onPress={changeAnswer} />}
          </View>
          {!pending && (
            <Pressable onPress={() => setPhase("go")} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.pill, { borderColor: t.mint, opacity: pressed ? 0.7 : 1 }]}>
              <Text style={{ fontFamily: font.bodyBold, fontSize: 15, color: t.ink }}>{left > 0 ? "Skip rest" : "Next go"}</Text>
            </Pressable>
          )}
        </View>
      </View>
    )
  }

  // ── Time's up ───────────────────────────────────────────────────────────────

  if (phase === "timeUp") {
    return (
      <View style={{ flex: 1 }}>
        {timeBar}
        <View style={{ flex: 1, justifyContent: "center", padding: 20, gap: 12 }}>
          <Question eyebrow={title}>Time&apos;s up</Question>
          <Body muted size={16}>{`${state.goes} go${state.goes !== 1 ? "es" : ""} this session.`}</Body>
          <MovesStrip moves={state.moves} sent={state.sent} />
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 6, alignItems: "center" }}>
          <StartBar label="Finish block" sub={isLast ? "Next · 3 quick questions" : "Next · your project carries on"} icon="checkmark" onPress={finishBlock} />
          <LinkText label="One more go" onPress={() => { setOvertime(true); setPhase("go") }} />
        </View>
      </View>
    )
  }

  // ── The end-of-session questions ─────────────────────────────────────────────

  if (phase === "reflect") {
    return (
      <ProjectReflection
        project={guide.project}
        state={state}
        goal={guide.goal}
        nextLabel={nextLabel}
        onSave={(r) => {
          actions?.setReflection({ ...r, at: Date.now() })
          setPhase("done")
        }}
      />
    )
  }

  // ── Done ────────────────────────────────────────────────────────────────────

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Question eyebrow="Project bouldering">{isLast ? "Saved for next time" : "Block done"}</Question>
        {!isLast && <Body muted size={15}>Your project carries on in the next block, from where you are.</Body>}
        <Card><GuideSummary guide={guide} attempts={allAttempts} /></Card>
        {__DEV__ && <LinkText label="Dev · show the project guide intro again" onPress={() => resetIntro("project-guide")} />}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
        <StartBar label={nextLabel} icon="arrow-forward" onPress={goToNextBlock} />
      </View>
    </View>
  )
}

// The rest screen's question about the go just done.
function PendingQuestion({ pending, state, moves, lastPg, answer }: {
  pending: NonNullable<ReturnType<typeof replay>["pending"]>
  state: ReturnType<typeof replay>
  moves: number
  lastPg?: ProjectGo
  answer: (patch: Partial<ProjectGo>) => void
}) {
  const t = usePaper()
  if (pending.ask === "where") {
    const expected = pending.expected
    const others = Array.from({ length: moves - pending.from }, (_, i) => pending.from + i).filter((m) => m !== expected)
    const topLabel = pending.from === 0 ? "Top · sent it!" : "Top"
    return (
      <View style={{ gap: 12 }}>
        <Question eyebrow={pending.from === 0 ? "From the start" : `From ${moveWords(pending.from)}`}>Where did you come off?</Question>
        {expected < moves ? (
          <Option on label={`${moveLabel(expected)} · the one you were on`} onPress={() => answer({ fell: expected })} />
        ) : (
          <Option on label={topLabel} onPress={() => answer({ fell: moves })} />
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {others.map((m) => (
            <Option key={m} center label={moveLabel(m)} onPress={() => answer({ fell: m })} style={{ width: "31%" }} />
          ))}
          {expected < moves && <Option center label={topLabel} onPress={() => answer({ fell: moves })} style={{ width: "31%" }} />}
        </View>
      </View>
    )
  }
  if (pending.ask === "idea") {
    const m = pending.move
    return (
      <View style={{ gap: 12 }}>
        <Question eyebrow={`Off at ${moveWords(m)}`}>{m === 0 ? "Any idea why you can't get off the ground?" : `Any idea why you came off at ${moveWords(m)}?`}</Question>
        <Option label="I have an idea" sub="Your next go: try it" onPress={() => answer({ idea: true })} />
        <Option label="No idea" sub="We'll try 3 different ways, one change each" onPress={() => answer({ idea: false })} />
      </View>
    )
  }
  if (pending.ask === "feel") {
    const m = pending.move
    if (pending.film) {
      return (
        <View style={{ gap: 12 }}>
          <Question eyebrow="On video">{`Did ${moveWords(m)} go?`}</Question>
          <Option label="Got it" onPress={() => answer({ feel: "got" })} />
          <Option label="Not yet" sub="Your coach will see the clip" onPress={() => answer({ feel: "not" })} />
        </View>
      )
    }
    const kind = lastPg?.kind ?? "beta"
    const tryN = (state.work?.n ?? 0) + 1
    return (
      <View style={{ gap: 12 }}>
        <Question eyebrow={`Try ${tryN} of ${state.work?.tries.length || 3} · ${TRY_LABEL[kind]}`}>{`How did ${moveWords(m)} go?`}</Question>
        <Option label="Got it" onPress={() => answer({ feel: "got" })} />
        <Option label="Closer" sub="It felt easier or nearer" onPress={() => answer({ feel: "closer" })} />
        <Option label="Not closer" onPress={() => answer({ feel: "not" })} />
      </View>
    )
  }
  // film
  const m = pending.move
  const then = m + 1 < moves ? `go on from ${moveWords(m + 1)}` : "link it again from the start"
  return (
    <View style={{ gap: 12 }}>
      <Question eyebrow={`${moveLabel(m)} · 3 tries`}>Not yet. That&apos;s normal.</Question>
      <Body size={15.5} style={{ lineHeight: 22, color: t.ink }}>{`Film ${moveWords(m)} once for your coach, then skip it and ${then}.`}</Body>
      <Option on label="Film it" sub="Your next go goes on video" onPress={() => answer({ film: true })} />
      <Option label="Don't film it" sub={`Skip it and ${then}`} onPress={() => answer({ film: false })} />
    </View>
  )
}

// No question open: what the next go is.
function NextPreview({ state, next, moves, lastPg }: {
  state: ReturnType<typeof replay>
  next: ReturnType<typeof nextGo>
  moves: number
  lastPg?: ProjectGo
}) {
  const nt = goText(next, moves)
  const sentNow = lastPg?.go === "link" && lastPg.from === 0 && lastPg.fell != null && lastPg.fell >= moves
  const gotNow = lastPg?.feel === "got"
  return (
    <View style={{ gap: 12 }}>
      {sentNow ? (
        <Question eyebrow="From the start to the top">Sent it! 🎉</Question>
      ) : gotNow ? (
        <Question eyebrow={`${moveLabel(lastPg!.move)} · got it`}>Now link it</Question>
      ) : (
        <Question eyebrow="Next go">{nt.title}</Question>
      )}
      <Body size={15.5} style={{ lineHeight: 22 }}>
        {gotNow ? `From the start, through ${moveWords(lastPg!.move)}, and keep going.` : nt.how}
      </Body>
      {next.easy && <TipCard title="Get there the easy way" text={EASY_WAY} />}
      <MovesStrip moves={state.moves} now={next.move} sent={state.sent} />
    </View>
  )
}

const styles = StyleSheet.create({
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 },
  restHeader: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  pill: { borderRadius: 21, borderWidth: 1.5, paddingHorizontal: 22, height: 42, alignItems: "center", justifyContent: "center" },
  camera: { ...StyleSheet.absoluteFillObject, zIndex: 10, backgroundColor: "#000" },
})
