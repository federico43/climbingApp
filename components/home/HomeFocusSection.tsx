import { ExplorationCard } from "@/components/home/ExplorationCard"
import { ProjectsCard } from "@/components/home/ProjectsCard"
import { usePaper } from "@/components/paper"
import type { SessionRow } from "@/services/BoulderGraphService"
import { font } from "@/theme/paper/tokens"
import { homeFocus, type HomeFocus } from "@/utils/homeStatus"
import type { ProjectList } from "@/utils/projects"
import { useMemo, useState } from "react"
import { Pressable, Text, View } from "react-native"

// Under the rotating message on Home (Federico 2026-12-08): a toggle between
// Project bouldering (the project cards) and Route exploration (the points
// card). It opens on the one the last session had; a pick holds until the
// next session is saved.

const OPTIONS: { id: HomeFocus; label: string }[] = [
  { id: "project", label: "Project bouldering" },
  { id: "exploration", label: "Route exploration" },
]

export function HomeFocusSection({ sessions, list }: { sessions: SessionRow[]; list: ProjectList }) {
  const auto = useMemo(() => homeFocus(sessions) ?? "exploration", [sessions])
  const newest = useMemo(() => sessions.reduce((m, s) => (s.$createdAt > m ? s.$createdAt : m), ""), [sessions])
  const [picked, setPicked] = useState<{ focus: HomeFocus; newest: string } | null>(null)
  const shown = picked && picked.newest === newest ? picked.focus : auto

  return (
    <View style={{ gap: 12 }}>
      <FocusToggle value={shown} onChange={(focus) => setPicked({ focus, newest })} />
      {shown === "project" ? <ProjectsCard list={list} /> : <ExplorationCard sessions={sessions} />}
    </View>
  )
}

// Two pill tabs, the picked one filled with ink (like the coach's athlete tabs).
function FocusToggle({ value, onChange }: { value: HomeFocus; onChange: (f: HomeFocus) => void }) {
  const t = usePaper()
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 999, backgroundColor: t.card, borderWidth: 1, borderColor: t.cardBorder }}
    >
      {OPTIONS.map((o) => {
        const on = o.id === value
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => ({
              flex: 1, minHeight: 44, paddingHorizontal: 8, borderRadius: 999, alignItems: "center", justifyContent: "center",
              backgroundColor: on ? t.ink : pressed ? t.inputFill : "transparent",
            })}
          >
            <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 14, color: on ? t.paper : t.ink }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
