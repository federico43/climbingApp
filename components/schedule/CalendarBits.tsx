import { ScreenTop } from "@/components/paper/ScreenTop"
import { K as C, KF } from "@/components/schedule/calTheme"
import { Hatch } from "@/components/schedule/WeekGrid"
import { Ionicons } from "@expo/vector-icons"
import React from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"

// Small pieces the athlete week (schedule.tsx) and the coach's Classes tab
// share, laid out like Google Calendar.

export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
export const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
const MONTHS = MONTHS_LONG.map((m) => m.slice(0, 3))

// "November 2026", or "Nov – Dec 2026" when the week spans two months.
export function monthTitle(dates: Date[]): string {
  const a = dates[0]
  const b = dates[dates.length - 1]
  if (a.getMonth() === b.getMonth()) return `${MONTHS_LONG[a.getMonth()]} ${a.getFullYear()}`
  return `${MONTHS[a.getMonth()]} – ${MONTHS[b.getMonth()]} ${b.getFullYear()}`
}

// "7 – 13 Dec", or "28 Dec – 3 Jan" across two months.
export function weekRange(dates: Date[]): string {
  const a = dates[0]
  const b = dates[dates.length - 1]
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`
}

// "NOVEMBER" (or "NOV – DEC") for the poster title.
export function monthName(dates: Date[]): string {
  const a = dates[0]
  const b = dates[dates.length - 1]
  return (a.getMonth() === b.getMonth() ? MONTHS_LONG[a.getMonth()] : `${MONTHS[a.getMonth()]} – ${MONTHS[b.getMonth()]}`).toUpperCase()
}

// The calendar's top on the paper (restyle 4a): Back (or nothing in a tab),
// the mono screen name, level 1 = what the week is (the athlete: their
// classes; the coach: This week / Next week), level 2 under it. Then the
// athlete's This week / Next week toggle (`toggle`), or the coach's ‹ ›
// with Today and the week's summary in mono.
// Only this week and next week exist (the coach plans one week ahead).
// With `onPast` (the coach), ‹ goes on back from this week to weeks gone
// by, up to `maxBack` weeks; `back` is how many weeks back is shown.
export function CalendarHeader({
  title, week, canNext, onWeek, onBack, right, summary, back = 0, maxBack = 0, onPast, name, hero, l2, toggle,
}: {
  title: string
  week: "this" | "next" | "past"
  canNext: boolean
  onWeek: (w: "this" | "next") => void
  onBack?: () => void
  right?: React.ReactNode
  summary?: string
  back?: number
  maxBack?: number
  onPast?: (back: number) => void
  // The mono name next to Back (default: the month).
  name?: string
  // Level 1 (default: This week / Next week / Last week).
  hero?: string
  // Level 2 (default: the summary, with the toggle).
  l2?: string
  // This week / Next week as a toggle instead of ‹ ›.
  toggle?: boolean
}) {
  const past = week === "past"
  const canPrev = week === "next" || (!!onPast && (past ? back < maxBack : maxBack > 0))
  const prev = () => (week === "next" ? onWeek("this") : onPast?.(past ? back + 1 : 1))
  const next = () => (past ? (back > 1 ? onPast?.(back - 1) : onWeek("this")) : onWeek("next"))
  const canGoNext = past || (week === "this" && canNext)
  const word = past ? (back === 1 ? "Last week" : `${back} weeks ago`) : week === "this" ? "This week" : "Next week"
  return (
    <View>
      <ScreenTop
        back={onBack ? "back" : "none"}
        onBack={onBack}
        name={name ?? title}
        hero={hero ?? word}
        l2={l2 ?? (toggle ? summary : undefined)}
        heroLines={1}
        right={right ? <View style={s.right}>{right}</View> : undefined}
      />
      <View style={s.nav}>
        {toggle ? (
          <WeekSwitch value={week === "next" ? "next" : "this"} onChange={onWeek} nextNote={canNext ? null : "Not out yet"} />
        ) : (
          <View style={s.navRow}>
            <NavCircle icon="chevron-back" label="Week before" disabled={!canPrev} onPress={prev} />
            <NavCircle icon="chevron-forward" label="Week after" disabled={!canGoNext} onPress={next} />
            {week !== "this" && (
              <Pressable style={({ pressed }) => [s.todayBtn, pressed && { opacity: 0.7 }]} onPress={() => onWeek("this")} accessibilityRole="button">
                <Text style={s.todayText}>Today</Text>
              </Pressable>
            )}
            {summary ? <Text style={s.summary} numberOfLines={2}>{summary}{!canNext && week === "this" ? " · next not out yet" : ""}</Text> : null}
          </View>
        )}
      </View>
    </View>
  )
}

function NavCircle({ icon, label, disabled, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.circle, disabled && { opacity: 0.35 }, pressed && { backgroundColor: C.surfaceHigh }]}
    >
      <Ionicons name={icon} size={18} color={C.ink} />
    </Pressable>
  )
}

// "Tuesday, Nov 12"
export const longDay = (dates: Date[], day: number) => `${DAYS_LONG[day]}, ${MONTHS[dates[day].getMonth()]} ${dates[day].getDate()}`

// This week / Next week, as pill tabs. `next` is null when next week can't be shown yet.
export function WeekSwitch({
  value,
  onChange,
  nextNote,
}: {
  value: "this" | "next"
  onChange: (w: "this" | "next") => void
  nextNote?: string | null // why next week is off (e.g. not published yet); null = on
}) {
  return (
    <View style={s.switch}>
      {(["this", "next"] as const).map((w) => {
        const off = w === "next" && !!nextNote
        const on = value === w
        return (
          <Pressable
            key={w}
            disabled={off}
            onPress={() => onChange(w)}
            style={[s.switchBtn, on && s.switchOn, off && { opacity: 0.4 }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: off }}
          >
            <Text style={[s.switchText, on && s.switchTextOn]}>{w === "this" ? "This week" : "Next week"}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export type LegendKey = "mine" | "open" | "full" | "pending" | "request" | "blocked"
const LEGEND: Record<LegendKey, { label: string; swatch: object; hatch?: "full" | "off" }> = {
  mine: { label: "Yours", swatch: { backgroundColor: C.green, borderWidth: 1, borderColor: "rgba(29,20,48,0.18)" } },
  open: { label: "Open", swatch: { backgroundColor: C.openBg, borderWidth: 1.5, borderColor: C.ink } },
  full: { label: "Full", swatch: { backgroundColor: C.surfaceHigh, borderWidth: 1, borderColor: C.outline }, hatch: "full" },
  pending: { label: "Pending", swatch: { borderWidth: 1.5, borderColor: C.greenDeep, borderStyle: "dashed" } },
  request: { label: "Has a request", swatch: { backgroundColor: C.green, borderWidth: 1, borderColor: C.ink, width: 12, height: 10 } },
  blocked: { label: "Coach away", swatch: { borderWidth: 1, borderColor: C.border }, hatch: "off" },
}

// What the colors mean, always on screen (new athletes don't read pop-ups).
export function Legend({ keys }: { keys: LegendKey[] }) {
  return (
    <View style={s.legend}>
      {keys.map((k) => (
        <View key={k} style={s.legendItem}>
          <View style={[s.swatch, LEGEND[k].swatch]}>{LEGEND[k].hatch && <Hatch strong={LEGEND[k].hatch === "full"} />}</View>
          <Text style={s.legendText}>{LEGEND[k].label}</Text>
        </View>
      ))}
    </View>
  )
}

// A Google-Calendar event detail row: icon on the left, text on the right.
export function DetailRow({ icon, text, sub, color }: { icon: keyof typeof Ionicons.glyphMap; text: string; sub?: string; color?: string }) {
  return (
    <View style={s.row}>
      <Ionicons name={icon} size={20} color={color ?? C.textSecondary} style={{ width: 24 }} />
      <View style={{ flex: 1 }}>
        <Text style={[s.rowText, color ? { color } : null]}>{text}</Text>
        {sub ? <Text style={s.rowSub}>{sub}</Text> : null}
      </View>
    </View>
  )
}

// One person in a class, with an optional action on the right (the coach's ×).
export function PersonRow({
  name, you, sub, subLow, tag, right,
}: { name: string; you?: boolean; sub?: string; subLow?: boolean; tag?: string; right?: React.ReactNode }) {
  return (
    <View style={s.person}>
      <View style={[s.avatar, you && { backgroundColor: C.green, borderColor: C.ink }]}>
        <Text style={[s.avatarText, you && { color: C.onMint }]}>{name[0]?.toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={[s.personName, { flex: 0, flexShrink: 1 }]} numberOfLines={1}>{you ? `${name} (you)` : name}</Text>
          {tag ? <Text style={s.personTag}>{tag}</Text> : null}
        </View>
        {sub ? <Text style={[s.rowSub, subLow && { color: C.ink, fontFamily: KF.bold }]}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  )
}

// An empty spot in a class.
export function OpenSpot({ label = "Free spot", onPress }: { label?: string; onPress?: () => void }) {
  return (
    <Pressable style={s.person} disabled={!onPress} onPress={onPress}>
      <View style={[s.avatar, s.avatarOpen, onPress && { borderColor: C.ink }]}>
        {onPress ? <Ionicons name="add" size={15} color={C.ink} /> : null}
      </View>
      <Text style={[s.personName, { color: onPress ? C.ink : C.textMuted }, onPress && s.openLink]}>{label}</Text>
    </Pressable>
  )
}

// Two-way choice like Google Calendar's "Does not repeat / Weekly on …".
export function RepeatChoice({
  every,
  onChange,
  everyLabel,
  everyOff,
}: {
  every: boolean
  onChange: (every: boolean) => void
  everyLabel: string
  everyOff?: string | null // why "every week" can't be picked
}) {
  const opt = (on: boolean, label: string, value: boolean, off?: string | null) => (
    <Pressable style={[s.radio, off ? { opacity: 0.45 } : null]} disabled={!!off} onPress={() => onChange(value)}>
      <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={20} color={on ? C.ink : C.textMuted} />
      <View style={{ flex: 1 }}>
        <Text style={s.rowText}>{label}</Text>
        {off ? <Text style={s.rowSub}>{off}</Text> : null}
      </View>
    </Pressable>
  )
  return (
    <View style={s.radioBox}>
      {opt(!every, "Just this week", false)}
      {opt(every, everyLabel, true, everyOff)}
    </View>
  )
}

const s = StyleSheet.create({
  right: { flexDirection: "row", alignItems: "center", gap: 8 },
  nav: { paddingHorizontal: 24, paddingTop: 14, paddingBottom: 10 },
  navRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  circle: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: C.outline, alignItems: "center", justifyContent: "center" },
  todayBtn: { height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: C.outline, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  todayText: { fontFamily: KF.bold, fontSize: 13, color: C.ink },
  summary: { flex: 1, textAlign: "right", fontFamily: KF.mono, fontSize: 9.5, lineHeight: 14, letterSpacing: 0.8, color: C.textMuted, textTransform: "uppercase" },
  switch: { flexDirection: "row", borderWidth: 1.5, borderColor: "rgba(29,20,48,0.14)", borderRadius: 26, padding: 4, gap: 4 },
  switchBtn: { flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  switchOn: { backgroundColor: C.ink },
  switchText: { fontFamily: KF.bold, fontSize: 13, color: C.ink },
  switchTextOn: { color: C.onInk },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 8, paddingHorizontal: 24, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.border },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 16, height: 12, borderRadius: 3, overflow: "hidden" },
  legendText: { fontFamily: KF.mono, fontSize: 9.5, letterSpacing: 1, color: C.textMuted, textTransform: "uppercase" },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  rowText: { fontFamily: KF.bold, fontSize: 15, color: C.textPrimary },
  rowSub: { fontFamily: KF.body, fontSize: 12.5, color: C.textMuted, marginTop: 2 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, borderTopWidth: 1, borderTopColor: C.border },
  avatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: C.outline, alignItems: "center", justifyContent: "center" },
  avatarOpen: { borderStyle: "dashed" },
  avatarText: { fontFamily: KF.black, fontSize: 13, color: C.ink },
  personTag: { fontFamily: KF.mono, fontSize: 8, letterSpacing: 0.8, textTransform: "uppercase", color: C.ink, borderWidth: 1.5, borderColor: C.outline, borderRadius: 9, paddingHorizontal: 6, paddingVertical: 2, overflow: "hidden" },
  personName: { flex: 1, fontFamily: KF.bold, fontSize: 15, color: C.textPrimary },
  openLink: { textDecorationLine: "underline" },
  radioBox: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.border, paddingVertical: 2 },
  radio: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
})
