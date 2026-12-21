import { paperSheet, useC, usePaperScope, useSheet, onInk } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import {
  INACTIVE_STEPS, lastSessionLabel, planStatusLabel,
  type AthleteSummary, type RosterFilter,
} from "@/utils/coachRoster"
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useMemo, useRef, useState } from "react"
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native"

// Roster filter boxes on the paper: the gap, and the narrowest a box can be
// before its label ("Inactive 14d+" and the count) gets cut.
const CHIP_GAP = 8
const CHIP_MIN = 96

const ROW_HEIGHT = 64
const GROUP_HEIGHT = 30
// Paper (canvas batch 3a): a mono label with room above it.
const GROUP_HEIGHT_P = 50

// Paper: the list is split under two mono labels (the roster is already
// sorted homework first). Legacy: one plain list.
type Item = { kind: "group"; key: string; label: string } | { kind: "row"; key: string; a: AthleteSummary }

// The athlete list: instant search, quick filters, one row per athlete with
// a homework badge, plan status and days since the last session.
export function RosterList({
  list,
  counts,
  query,
  onQuery,
  filter,
  onFilter,
  inactiveDays,
  selectedId,
  onSelect,
  header,
  showChevron,
  refreshing,
  onRefresh,
}: {
  list: AthleteSummary[]
  counts: Record<RosterFilter, number>
  query: string
  onQuery: (q: string) => void
  filter: RosterFilter | null
  onFilter: (f: RosterFilter) => void
  inactiveDays: number
  selectedId: string | null
  onSelect: (id: string) => void
  header?: React.ReactElement
  showChevron: boolean
  refreshing: boolean
  onRefresh: () => void
}) {
  const C = useC()
  const P = usePaperScope()
  const styles = useSheet(stylesSheet)
  const listRef = useRef<FlatList<Item>>(null)
  const groupHeight = P ? GROUP_HEIGHT_P : GROUP_HEIGHT
  const items = useMemo<Item[]>(() => {
    const rows = list.map((a): Item => ({ kind: "row", key: a.id, a }))
    if (!P) return rows
    const pending = list.filter((a) => a.pendingHomework > 0)
    if (pending.length === 0 || pending.length === list.length) return rows
    return [
      { kind: "group", key: "g-hw", label: "Pending homework first" },
      ...rows.slice(0, pending.length),
      { kind: "group", key: "g-rest", label: "Everyone else" },
      ...rows.slice(pending.length),
    ]
  }, [list, P])
  const offsets = useMemo(() => {
    const out: number[] = []
    let y = 0
    for (const it of items) { out.push(y); y += it.kind === "group" ? groupHeight : ROW_HEIGHT }
    return out
  }, [items, groupHeight])
  // Bring the remembered / selected athlete into view.
  const selectedIndex = items.findIndex((it) => it.kind === "row" && it.a.id === selectedId)
  useEffect(() => {
    if (selectedIndex > 3) listRef.current?.scrollToIndex({ index: selectedIndex, viewPosition: 0.3, animated: false })
  }, [selectedIndex])

  // The Inactive chip cycles 7 → 14 → 30 → off.
  const nextInactive = INACTIVE_STEPS.find((d) => d > inactiveDays)
  const chips: { key: RosterFilter; label: string }[] = [
    { key: "homework", label: "Homework" },
    { key: "no_plan", label: "No plan" },
    { key: "inactive", label: `Inactive ${inactiveDays}d+` },
    // Accounts the coach turned off — only shown when there are some.
    ...(counts.deactivated > 0 || filter === "deactivated" ? [{ key: "deactivated" as const, label: "Deactivated" }] : []),
  ]
  // Equal boxes in one row while each has room for its label; else two
  // columns (the Mac's narrow roster pane, or four filters on a phone).
  const [chipsWidth, setChipsWidth] = useState(0)
  const perRow = chipsWidth > 0 && (chipsWidth - CHIP_GAP * (chips.length - 1)) / chips.length < CHIP_MIN ? 2 : chips.length
  const chipWidth = chipsWidth > 0 ? Math.floor((chipsWidth - CHIP_GAP * (perRow - 1)) / perRow) : undefined

  return (
    <FlatList
      ref={listRef}
      data={items}
      keyExtractor={(it) => it.key}
      getItemLayout={(_, index) => ({
        length: items[index]?.kind === "group" ? groupHeight : ROW_HEIGHT, offset: offsets[index] ?? 0, index,
      })}
      onScrollToIndexFailed={() => {}}
      keyboardShouldPersistTaps="handled"
      refreshing={refreshing}
      onRefresh={onRefresh}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={styles.head}>
          {header}
          <View style={styles.search}>
            <Ionicons name="search" size={16} color={C.textMuted} />
            <TextInput
              value={query}
              onChangeText={onQuery}
              placeholder={P ? "Search by name" : "Search athletes"}
              placeholderTextColor={C.textMuted}
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
            />
            {query.length > 0 && (
              <Pressable onPress={() => onQuery("")} hitSlop={8} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={16} color={C.textMuted} />
              </Pressable>
            )}
          </View>
          <View style={styles.chips} onLayout={P ? (e) => setChipsWidth(e.nativeEvent.layout.width) : undefined}>
            {chips.map((c) => {
              const on = filter === c.key
              return (
                <Pressable
                  key={c.key}
                  style={[styles.chip, P && chipWidth ? { flex: 0, width: chipWidth } : null, on && styles.chipOn]}
                  onPress={() => onFilter(c.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text numberOfLines={1} style={[styles.chipText, on && styles.chipTextOn]}>{c.label}</Text>
                  <Text style={[styles.chipCount, on && styles.chipTextOn]}>{counts[c.key]}</Text>
                </Pressable>
              )
            })}
          </View>
          {filter === "inactive" && (
            <Text style={styles.hint}>
              {nextInactive ? `Tap again for ${nextInactive}+ days` : "Tap again to clear"}
            </Text>
          )}
        </View>
      }
      ListEmptyComponent={<Text style={styles.empty}>{query || filter ? "No athletes match." : "No athletes yet."}</Text>}
      renderItem={({ item, index }) => {
        if (item.kind === "group") return <Text style={styles.group}>{item.label}</Text>
        const a = item.a
        const sel = a.id === selectedId
        const firstOfGroup = index === 0 || items[index - 1]?.kind === "group"
        return (
          <Pressable style={[styles.row, P && !firstOfGroup && styles.rowRule, sel && styles.rowSel]} onPress={() => onSelect(a.id)}>
            <View style={[styles.avatar, sel && styles.avatarSel]}>
              <Text style={[styles.avatarText, sel && styles.avatarTextSel]}>{a.name[0]?.toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, !a.active && styles.nameOff]} numberOfLines={1}>{a.name}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {a.active ? `${planStatusLabel(a)} · ${P ? "last " : ""}${lastSessionLabel(a)}` : "Deactivated"}
              </Text>
            </View>
            {a.pendingHomework > 0 && (
              P ? (
                // Pink = homework only. Urgent (overdue / missed) = filled,
                // the rest outlined, so it differs by fill, not hue.
                <View
                  style={[
                    styles.badge,
                    a.urgentHomework > 0
                      ? { backgroundColor: C.homework }
                      : { borderWidth: 1.5, borderColor: C.homework },
                  ]}
                  accessibilityLabel={`${a.pendingHomework} homework${a.urgentHomework > 0 ? ", overdue" : ""}`}
                >
                  <Text style={[styles.badgeText, { color: a.urgentHomework > 0 ? (P.mode === "dark" ? P.onMint : "#FFFFFF") : C.homework }]}>
                    {a.pendingHomework}
                  </Text>
                </View>
              ) : (
                <View style={[styles.badge, { backgroundColor: a.urgentHomework > 0 ? C.red : C.yellow }]}>
                  <Text style={styles.badgeText}>{a.pendingHomework}</Text>
                </View>
              )
            )}
            {showChevron && <Ionicons name="chevron-forward" size={P ? 18 : 16} color={P ? P.muted : C.textMuted} />}
          </Pressable>
        )
      }}
    />
  )
}

const stylesSheet = paperSheet((C, P) => StyleSheet.create({
  group: P
    ? {
      height: GROUP_HEIGHT_P, paddingTop: 26, fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4,
      textTransform: "uppercase", color: P.muted,
    }
    : {
      height: GROUP_HEIGHT, paddingHorizontal: 6, paddingTop: 10,
      fontSize: 10.5, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1.4, color: C.textSecondary,
    },
  content: P ? { paddingHorizontal: 24, paddingBottom: 110 } : { paddingHorizontal: 12, paddingBottom: 24 },
  head: P ? { gap: 12, paddingTop: 22, paddingBottom: 4 } : { gap: 10, paddingTop: 4, paddingBottom: 10 },
  search: P
    ? { flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 23, paddingHorizontal: 16, borderWidth: 1.5, borderColor: P.outline }
    : { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surfaceHigh, borderRadius: 12, paddingHorizontal: 12, height: 40 },
  searchInput: P
    ? { flex: 1, color: P.ink, fontFamily: font.body, fontSize: 15, height: 44, paddingVertical: 0 }
    : { flex: 1, color: C.textPrimary, fontSize: 14.5, height: 40 },
  // Paper: the filters as equal boxes in one row (§5 Options), picked = ink.
  chips: P ? { flexDirection: "row", flexWrap: "wrap", gap: CHIP_GAP } : { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: P
    ? {
      flex: 1, minWidth: 0, height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: P.outline,
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 4,
    }
    : {
      flexDirection: "row", alignItems: "center", gap: 6,
      borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
    },
  chipOn: P ? { backgroundColor: P.ink, borderColor: P.ink } : { backgroundColor: C.green, borderColor: C.green },
  chipText: P ? { flexShrink: 1, fontFamily: font.bold, fontSize: 13, color: P.ink } : { fontSize: 12.5, fontWeight: "600", color: C.textSecondary },
  chipCount: P ? { fontFamily: font.mono, fontSize: 10, color: P.muted } : { fontSize: 12, fontWeight: "800", color: C.textMuted },
  chipTextOn: { color: P ? onInk(P) : C.bg },
  hint: P ? { fontFamily: font.body, fontSize: 13, color: P.textMuted } : { fontSize: 11.5, color: C.textMuted },
  empty: { fontSize: 13.5, color: C.textMuted, textAlign: "center", paddingVertical: 24 },
  row: P
    ? { height: ROW_HEIGHT, flexDirection: "row", alignItems: "center", gap: 14 }
    : { height: ROW_HEIGHT, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, borderRadius: 12 },
  rowRule: { borderTopWidth: 1, borderTopColor: P?.hairline ?? C.border },
  rowSel: P ? {} : { backgroundColor: C.surfaceHigh },
  avatar: P
    ? { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: P.outline, alignItems: "center", justifyContent: "center" }
    : { width: 38, height: 38, borderRadius: 19, backgroundColor: C.surfaceHigh, alignItems: "center", justifyContent: "center" },
  avatarSel: P ? { backgroundColor: P.ink, borderColor: P.ink } : { backgroundColor: C.green },
  avatarText: P ? { fontFamily: font.black, fontSize: 16, color: P.ink } : { fontSize: 16, fontWeight: "800", color: C.green },
  avatarTextSel: { color: P ? onInk(P) : C.bg },
  name: P ? { fontFamily: font.bold, fontSize: 17, color: P.ink } : { fontSize: 15, fontWeight: "700", color: C.textPrimary },
  nameOff: { color: C.textMuted },
  meta: P
    ? { marginTop: 4, fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: P.muted }
    : { fontSize: 12, color: C.textSecondary, marginTop: 1 },
  badge: P
    ? { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" }
    : { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  badgeText: P ? { fontFamily: font.bold, fontSize: 13, color: C.bg } : { fontSize: 12, fontWeight: "800", color: C.bg },
}))
