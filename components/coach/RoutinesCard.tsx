import { cardSheet } from "@/components/coach/styles"
import { RoutineEditor } from "@/components/coach/RoutineEditor"
import { usePaper } from "@/components/paper"
import { NudgeSheet } from "@/components/routines/NudgeSheet"
import { RoutineDots } from "@/components/routines/RoutineDots"
import type { AppUser, SessionRow, TrainingPlanRow } from "@/services/BoulderGraphService"
import { listRoutinesFor } from "@/services/routines"
import { font } from "@/theme/paper/tokens"
import { useC, useSheet } from "@/theme/paper/legacy"
import { pauseOn } from "@/utils/planPauses"
import { localDateStr } from "@/utils/planRotation"
import { boardItem, EVERY_LABEL, everyOf, isRunning, monthDay, type BoardItem, type RoutineRow } from "@/utils/routines"
import { Ionicons } from "@expo/vector-icons"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"

// Home routines on the coach's athlete page (docs/routines.md): each running
// routine with the last 14 days, why it stands where it does, and Nudge
// when it needs one; New gives one (the canvas, board R1). Tap a routine to
// change, end or delete it. All athletes at once: the Who did it board.

export function RoutinesCard({ athlete, plan, sessions }: {
  athlete: AppUser
  plan: TrainingPlanRow | null
  sessions: SessionRow[]
}) {
  const C = useC()
  const t = usePaper()
  const card = useSheet(cardSheet)
  const [routines, setRoutines] = useState<RoutineRow[] | null>(null)
  const [editing, setEditing] = useState<{ routine: RoutineRow | null } | null>(null)
  const [nudging, setNudging] = useState<BoardItem | null>(null)
  const today = localDateStr(new Date())

  const load = useCallback(() => {
    listRoutinesFor(athlete.$id).then(setRoutines).catch(() => setRoutines([]))
  }, [athlete.$id])
  useEffect(() => { setRoutines(null); load() }, [load])

  const name = athlete.username || "Athlete"
  const opts = { paused: (d: string) => !!pauseOn(plan?.pauses, d) }
  const running = (routines ?? []).filter((r) => isRunning(r, today))
  const ended = (routines ?? []).filter((r) => !isRunning(r, today))
  const items = running.map((r) => boardItem(r, name, sessions, today, opts))

  return (
    <View style={card.card}>
      <View style={card.headerRow}>
        <Text style={card.title}>Routines</Text>
        <Pressable style={card.primaryBtn} onPress={() => setEditing({ routine: null })} accessibilityLabel="New routine">
          <Ionicons name="add" size={16} color={C.bg} />
          <Text style={card.primaryBtnText}>New</Text>
        </Pressable>
      </View>

      {routines === null ? (
        <ActivityIndicator color={C.green} />
      ) : items.length === 0 ? (
        <Text style={card.empty}>
          No routine running. Give {name} one: mobility every other day, a short conditioning session on their own…
        </Text>
      ) : (
        items.map((it) => (
          <Pressable key={it.routine.$id} onPress={() => setEditing({ routine: it.routine })} accessibilityRole="button" accessibilityLabel={`${it.routine.name}, ${it.line}. Edit`}>
            {({ pressed }) => (
              <View style={{ gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: t.hairline, opacity: pressed ? 0.7 : 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: font.bold, fontSize: 16, color: t.ink }} numberOfLines={1}>
                      {it.routine.name} · {EVERY_LABEL[everyOf(it.routine)].toLowerCase()}
                    </Text>
                    <Text style={{ fontFamily: font.body, fontSize: 13, color: it.group === "nudge" ? t.pink : t.textMuted }} numberOfLines={2}>
                      {it.line}{it.due > 0 ? ` · ${it.done} of ${it.due} done` : ""}
                      {it.routine.until ? ` · until ${monthDay(it.routine.until)}` : ""}
                    </Text>
                  </View>
                  {it.group !== "track" && (
                    <Pressable
                      onPress={() => setNudging(it)}
                      accessibilityRole="button"
                      style={it.group === "nudge" ? card.primaryBtn : card.outlineBtn}
                    >
                      <Text style={it.group === "nudge" ? card.primaryBtnText : card.outlineBtnText}>{it.group === "nudge" ? "Nudge" : "Message"}</Text>
                    </Pressable>
                  )}
                </View>
                {!it.noDeal && <RoutineDots days={it.days} size={9} gap={3} />}
              </View>
            )}
          </Pressable>
        ))
      )}
      {ended.length > 0 && (
        <Text style={card.sub}>{ended.length} ended: {ended.slice(0, 3).map((r) => r.name).join(", ")}{ended.length > 3 ? "…" : ""}</Text>
      )}

      <RoutineEditor
        athlete={editing ? athlete : null}
        routine={editing?.routine ?? null}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load() }}
      />
      <NudgeSheet item={nudging} onClose={() => setNudging(null)} onNudged={load} />
    </View>
  )
}
