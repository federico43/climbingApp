import { useAuth } from "@/components/auth-context"
import { RoutineEditor } from "@/components/coach/RoutineEditor"
import { Card, GhostButton, IconButton, MintButton, Mono, PaperScreen, PosterHeadline, usePaper } from "@/components/paper"
import { NudgeSheet } from "@/components/routines/NudgeSheet"
import { RoutineDots, RoutineLegend } from "@/components/routines/RoutineDots"
import { RoutineSheet } from "@/components/routines/RoutineSheet"
import {
  getAthletes, listActivePlans, listRecentSessions, type AppUser, type SessionRow, type TrainingPlanRow,
} from "@/services/BoulderGraphService"
import { listRunningRoutines } from "@/services/routines"
import { font } from "@/theme/paper/tokens"
import { isAccountActive, ROSTER_WINDOW_DAYS } from "@/utils/coachRoster"
import { pauseOn } from "@/utils/planPauses"
import { addDays, localDateStr } from "@/utils/planRotation"
import { freshReads } from "@/utils/readCache"
import { BOARD_DAYS, boardItem, inlineDay, sortBoard, type BoardItem, type RoutineRow } from "@/utils/routines"
import { useFocusEffect } from "@react-navigation/native"
import { useRouter } from "expo-router"
import { useCallback, useMemo, useState } from "react"
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from "react-native"

// Coach › Routines: "Who did it" (the canvas, board R4; docs/routines.md).
// Every athlete's running home routines in three groups — needs a nudge
// (missed without a word, or no deal yet), told you they can't, on track —
// with the last 14 days as dots, and a ready nudge (push or WhatsApp).
// Reads the same sessions as the coach dashboard (shared through the read
// cache), plus the routines still running.

const TRACK_SHOWN = 5

export default function RoutinesBoard() {
  const t = usePaper()
  const router = useRouter()
  const { role } = useAuth()
  const [routines, setRoutines] = useState<RoutineRow[] | null>(null)
  const [athletes, setAthletes] = useState<AppUser[]>([])
  const [sessions, setSessions] = useState<SessionRow[]>([])
  const [plans, setPlans] = useState<TrainingPlanRow[]>([])
  const [error, setError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [nudging, setNudging] = useState<BoardItem | null>(null)
  const [editing, setEditing] = useState<{ athlete: AppUser; routine: RoutineRow | null } | null>(null)
  const [picking, setPicking] = useState(false)
  const [allTrack, setAllTrack] = useState(false)
  const today = localDateStr(new Date())

  const load = useCallback(async () => {
    const day = localDateStr(new Date())
    // The same window as the coach dashboard's roster, so the read is shared.
    const since = new Date(addDays(day, -ROSTER_WINDOW_DAYS) + "T00:00:00").toISOString()
    try {
      const [r, a, s, p] = await Promise.all([
        listRunningRoutines(day),
        getAthletes(),
        listRecentSessions(since).catch(() => [] as SessionRow[]),
        listActivePlans().catch(() => [] as TrainingPlanRow[]),
      ])
      setRoutines(r)
      setAthletes(a)
      setSessions(s)
      setPlans(p)
      setError(false)
    } catch (e) {
      console.error(e)
      setError(true)
      setRoutines((prev) => prev ?? [])
    }
  }, [])

  useFocusEffect(useCallback(() => { if (role === "coach") load() }, [role, load]))

  async function refresh() {
    setRefreshing(true)
    freshReads()
    try { await load() } finally { setRefreshing(false) }
  }

  const items = useMemo(() => {
    const byId = new Map(athletes.map((a) => [a.$id, a]))
    const sessionsBy = new Map<string, SessionRow[]>()
    for (const s of sessions) {
      const uid = (s as any).userId as string
      const list = sessionsBy.get(uid)
      if (list) list.push(s)
      else sessionsBy.set(uid, [s])
    }
    // Plans come newest first — keep the first per athlete (its pauses).
    const planBy = new Map<string, TrainingPlanRow>()
    for (const p of plans) if (!planBy.has(p.athleteId)) planBy.set(p.athleteId, p)
    const since = addDays(today, -ROSTER_WINDOW_DAYS)
    return sortBoard((routines ?? [])
      .filter((r) => { const a = byId.get(r.athleteId); return !!a && isAccountActive(a) })
      .map((r) => boardItem(r, byId.get(r.athleteId)?.username || "Athlete", sessionsBy.get(r.athleteId) ?? [], today, {
        since,
        paused: (d) => !!pauseOn(planBy.get(r.athleteId)?.pauses, d),
      })))
  }, [routines, athletes, sessions, plans, today])

  const nudge = items.filter((i) => i.group === "nudge")
  const cant = items.filter((i) => i.group === "cant")
  const track = items.filter((i) => i.group === "track")
  const athleteOf = (id: string) => athletes.find((a) => a.$id === id) ?? null
  const pickable = athletes.filter(isAccountActive)

  return (
    <PaperScreen
      bottomPad={48}
      header={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>
          <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
          <Mono style={{ flex: 1 }}>Coach · routines</Mono>
          {role === "coach" && <MintButton compact icon="add" label="New" onPress={() => setPicking(true)} />}
        </View>
      }
      scrollProps={{
        refreshControl: <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.mintDeep} colors={[t.mintDeep]} />,
      }}
    >
      <View style={{ paddingTop: 10 }}>
        <PosterHeadline size={56} wordPerLine={false}>Who did it</PosterHeadline>
        {items.length > 0 && (
          <Mono color={t.ink} style={{ marginTop: 8 }}>{track.length} of {items.length} on track · last {BOARD_DAYS} days</Mono>
        )}
      </View>

      {role !== "coach" ? (
        <Text style={{ fontFamily: font.body, fontSize: 15, color: t.textMuted, marginTop: 24 }}>Only coaches can see this.</Text>
      ) : routines === null ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={t.mintDeep} />
      ) : items.length === 0 ? (
        <Card style={{ marginTop: 18, gap: 8 }}>
          <Text style={{ fontFamily: font.bold, fontSize: 17, color: t.ink }}>{error ? "Couldn't load the routines" : "No routines running"}</Text>
          <Text style={{ fontFamily: font.body, fontSize: 14, color: t.textMuted }}>
            {error
              ? "Pull down to try again."
              : "Give one with New, or from an athlete's page: mobility every other day, a short conditioning session on their own…"}
          </Text>
        </Card>
      ) : (
        <View style={{ gap: 10, marginTop: 14 }}>
          {nudge.length > 0 && (
            <Group title={`Needs a nudge · ${nudge.length}`} color={t.pink}>
              {nudge.map((it) => (
                <Row key={it.routine.$id} item={it} today={today} onOpen={() => { const a = athleteOf(it.routine.athleteId); if (a) setEditing({ athlete: a, routine: it.routine }) }}>
                  <MintButton compact label="Nudge" onPress={() => setNudging(it)} />
                </Row>
              ))}
            </Group>
          )}
          {cant.length > 0 && (
            <Group title={`Told you they can't · ${cant.length}`}>
              {cant.map((it) => (
                <Row key={it.routine.$id} item={it} today={today} onOpen={() => { const a = athleteOf(it.routine.athleteId); if (a) setEditing({ athlete: a, routine: it.routine }) }}>
                  <GhostButton compact label="Message" onPress={() => setNudging(it)} />
                </Row>
              ))}
            </Group>
          )}
          {track.length > 0 && (
            <Group title={`On track · ${track.length}`} color={t.mintText}>
              {(allTrack ? track : track.slice(0, TRACK_SHOWN)).map((it) => (
                <Row key={it.routine.$id} item={it} today={today} onOpen={() => { const a = athleteOf(it.routine.athleteId); if (a) setEditing({ athlete: a, routine: it.routine }) }}>
                  {it.due > 0 && <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted }}>{it.done} of {it.due}</Text>}
                </Row>
              ))}
              {track.length > TRACK_SHOWN && (
                <Pressable onPress={() => setAllTrack((v) => !v)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: "center" }}>
                  <Text style={{ fontFamily: font.bodyBold, fontSize: 14, color: t.textMuted }}>
                    {allTrack ? "Show fewer" : `+ ${track.length - TRACK_SHOWN} more`}
                  </Text>
                </Pressable>
              )}
            </Group>
          )}
          <View style={{ paddingHorizontal: 4, marginTop: 4 }}>
            <RoutineLegend />
          </View>
        </View>
      )}

      <NudgeSheet item={nudging} onClose={() => setNudging(null)} onNudged={load} />
      <RoutineEditor
        athlete={editing?.athlete ?? null}
        routine={editing?.routine ?? null}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load() }}
      />
      <RoutineSheet visible={picking} onClose={() => setPicking(false)}>
        <Mono>New routine for</Mono>
        <View>
          {pickable.map((a) => (
            <Pressable
              key={a.$id}
              onPress={() => { setPicking(false); setEditing({ athlete: a, routine: null }) }}
              accessibilityRole="button"
              accessibilityLabel={a.username || "Athlete"}
            >
              {({ pressed }) => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.hairline, opacity: pressed ? 0.6 : 1 }}>
                  <Avatar name={a.username || "?"} />
                  <Text style={{ fontFamily: font.bold, fontSize: 16, color: t.ink, flex: 1 }} numberOfLines={1}>{a.username || "Athlete"}</Text>
                </View>
              )}
            </Pressable>
          ))}
        </View>
      </RoutineSheet>
    </PaperScreen>
  )
}

function Group({ title, color, children }: { title: string; color?: string; children: React.ReactNode }) {
  return (
    <Card style={{ paddingVertical: 10, paddingHorizontal: 14 }}>
      <Mono color={color} style={{ paddingBottom: 6 }}>{title}</Mono>
      {children}
    </Card>
  )
}

function Avatar({ name }: { name: string }) {
  const t = usePaper()
  return (
    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.iconCircle, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontFamily: font.title, fontSize: 16, color: t.mint }}>{(name.trim()[0] ?? "?").toUpperCase()}</Text>
    </View>
  )
}

// "nudged today" / "nudged yesterday" / "nudged Thu": the coach's last
// nudge, when recent.
function nudgedLabel(iso: string | null | undefined, today: string): string | null {
  if (!iso) return null
  const day = localDateStr(new Date(iso))
  if (day < addDays(today, -6)) return null
  return `nudged ${inlineDay(day, today)}`
}

function Row({ item, today, onOpen, children }: { item: BoardItem; today: string; onOpen: () => void; children?: React.ReactNode }) {
  const t = usePaper()
  const nudged = nudgedLabel(item.routine.nudgedAt, today)
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: t.hairline }}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${item.athleteName}, ${item.routine.name}: ${item.line}. Edit the routine`} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Avatar name={item.athleteName} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }} numberOfLines={1}>{item.athleteName} · {item.routine.name}</Text>
          <Text style={{ fontFamily: font.body, fontSize: 13, color: t.textMuted }} numberOfLines={1}>
            {[item.line, nudged].filter(Boolean).join(" · ")}
          </Text>
          {!item.noDeal && <View style={{ marginTop: 4 }}><RoutineDots days={item.days} size={9} gap={3} /></View>}
        </View>
      </Pressable>
      {children}
    </View>
  )
}
