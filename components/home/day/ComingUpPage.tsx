import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import { fitHero, type HeroFit } from "@/utils/heroFit"
import { sideMelt, type MeltBox } from "@/utils/meltShape"
import type { PickCard, UpcomingCard, UpcomingGroup } from "@/utils/upcoming"
import { Ionicons } from "@expo/vector-icons"
import { useState, type ReactNode } from "react"
import { ActivityIndicator, Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { DayPage } from "./DayPager"
import { HeroMelt } from "./HeroMelt"
import { HERO_PAD, heroCapOffset, HeroName } from "./HeroName"
import { usePageSize } from "./pageSize"
import { Level2, MonoText } from "./parts"

// Upcoming Workouts, the Home's second page (Federico 2026-12-12, canvas
// https://claude.ai/artifact/JhbdXNLdUFyjF2xpwZAtKG, boards 1 and 6): the
// page's name as level 1 with the melt sweeping in from the top, the plan's
// line under it, then one card per thing planned for the next 7 days from
// tomorrow (utils/upcoming.ts), grouped by week. The first card is outlined
// in ink. Tapping a card opens its day card (DaySheet). What the athlete told
// their coach shows on the card: "Short · 34 min", or struck through with
// Undo. Homework with no day comes last, with Pick a day.

const SIDE = 24
const CARD_SIDE = 16
// The title's first line starts here (content y; canvas 112 on a 54 pt inset).
const TITLE_TOP = 58
const TITLE = "Upcoming workouts"

export type CardStatus = { kind: "short"; minutes: number } | { kind: "cant" }

// Where the side melt touches a left-aligned name: the end of its first
// line, or, when the second line is much longer, the gap beside the first
// line (canvas Home7: "comes down the right into the gap next to line 1").
export function sideMeltBox(fit: HeroFit, left: number, capTop: number): { box: MeltBox; touch: number } {
  const [w0, w1] = fit.widths
  if (w1 != null && w1 > w0 + 40) {
    return { box: { width: 0, left: left + w0 + 16, right: left + w1, top: capTop + fit.lineHeight }, touch: 1 }
  }
  return { box: { width: 0, left, right: left + w0, top: capTop }, touch: 0.32 }
}

// The band's lower edge at the left: just under the status bar.
export const bandFor = (insetTop: number) => Math.max(24, insetTop - 12)

export function useComingUpPage({
  groups, statusOf, pick, invite, plan, onOpen, onUndo, onPick, onOpenPick, onPlan, onInvite, onHideInvite, footer,
}: {
  groups: UpcomingGroup[]
  statusOf: (card: UpcomingCard) => CardStatus | null
  pick: PickCard[]
  invite: boolean                // "Now you can train cardio", until they start
  plan: string | null            // "Week 4 of 6 · 19 days left"
  onOpen: (card: UpcomingCard) => void
  onUndo: (card: UpcomingCard) => Promise<void>
  onPick: (card: PickCard) => void      // its button: Pick a day, or Start when it's overdue
  onOpenPick: (card: PickCard) => void  // the card: what's in it
  onPlan: () => void
  onInvite: () => void
  onHideInvite: () => void
  footer?: ReactNode             // under the list (the next-session tasks when no card holds them)
}): DayPage {
  const t = usePaper()
  const { width } = usePageSize()
  const insets = useSafeAreaInsets()
  const fit = fitHero(TITLE, { maxWidth: Math.min(345, width - SIDE * 2), max: 66 })
  const heroTop = TITLE_TOP - HERO_PAD
  const capTop = insets.top + heroTop + heroCapOffset(fit)
  const { box, touch } = sideMeltBox(fit, SIDE, capTop)
  const melt = (
    <HeroMelt
      paths={sideMelt({ ...box, width }, bandFor(insets.top), touch)}
      width={width}
      height={Math.round(box.top + 60)}
    />
  )
  const empty = groups.length === 0 && pick.length === 0 && !invite

  const content = (
    <View>
      <HeroName fit={fit} style={{ marginTop: heroTop, marginLeft: SIDE - HERO_PAD, marginRight: SIDE - HERO_PAD }} />
      {plan ? (
        <Pressable
          onPress={onPlan}
          accessibilityRole="button"
          accessibilityLabel={`Your training plan: ${plan}`}
          hitSlop={8}
          style={({ pressed }) => ({
            marginTop: 7 - HERO_PAD, marginLeft: SIDE, marginRight: CARD_SIDE, flexDirection: "row", alignItems: "center", gap: 4,
            alignSelf: "flex-start", opacity: pressed ? 0.6 : 1,
          })}
        >
          {/* One line on most phones; a narrow one wraps it rather than cut it. */}
          <Level2 lines={2} style={{ flexShrink: 1 }}>{plan}</Level2>
          <Ionicons name="chevron-forward" size={18} color={t.ink} />
        </Pressable>
      ) : null}
      <View style={{ marginTop: plan ? 25 : 28, paddingHorizontal: CARD_SIDE, gap: 22 }}>
        {invite && <InviteCard onPress={onInvite} onHide={onHideInvite} />}
        {groups.map((g) => (
          <View key={g.label}>
            <MonoText style={{ marginLeft: SIDE - CARD_SIDE, marginBottom: 6 }}>{g.label}</MonoText>
            <View style={{ gap: 8 }}>
              {g.cards.map((c) => <DayCard key={c.key} card={c} status={statusOf(c)} onOpen={onOpen} onUndo={onUndo} />)}
            </View>
          </View>
        ))}
        {pick.length > 0 && (
          <View style={{ gap: 8 }}>
            {pick.map((p) => <PickDayCard key={p.key} card={p} onPick={onPick} onOpen={onOpenPick} />)}
          </View>
        )}
        {empty && (
          <Text style={{ fontFamily: font.body, fontSize: 16, lineHeight: 22, color: t.muted, marginHorizontal: SIDE - CARD_SIDE }}>
            Nothing planned for the next 7 days.
          </Text>
        )}
        {footer ? <View style={{ marginTop: 10, marginHorizontal: SIDE - CARD_SIDE }}>{footer}</View> : null}
      </View>
    </View>
  )
  return { key: "coming-up", name: "Upcoming workouts", melt, content }
}

// "17" over "THU": violet on the next one, muted on the rest.
function DateBlock({ day, weekday, color, size, faded }: { day: string; weekday: string; color: string; size: number; faded?: boolean }) {
  return (
    <View style={{ width: 44, alignItems: "center", opacity: faded ? 0.38 : 1 }}>
      <Text allowFontScaling={false} style={{ fontFamily: font.black, fontSize: size, lineHeight: size + 2, color }}>{day}</Text>
      <MonoText color={color} style={{ marginTop: 2 }}>{weekday}</MonoText>
    </View>
  )
}

function DayCard({ card, status, onOpen, onUndo }: {
  card: UpcomingCard
  status: CardStatus | null
  onOpen: (card: UpcomingCard) => void
  onUndo: (card: UpcomingCard) => Promise<void>
}) {
  const t = usePaper()
  const [busy, setBusy] = useState(false)
  const cant = status?.kind === "cant"
  const next = card.next && !cant
  const dateColor = cant ? t.ink : next ? t.violet : t.muted
  const chip = status?.kind === "short" ? `Short · ${status.minutes} min` : null

  async function undo() {
    if (busy) return
    setBusy(true)
    try { await onUndo(card) } finally { setBusy(false) }
  }

  return (
    <Pressable
      onPress={() => onOpen(card)}
      accessibilityRole="button"
      accessibilityLabel={[card.name, `${card.weekday} ${card.day}`, card.line, chip, cant ? "can't go, your coach knows" : null].filter(Boolean).join(", ")}
      style={({ pressed }) => ({
        minHeight: next ? 78 : 58, borderRadius: 20, borderWidth: next ? 2 : 1.5,
        borderColor: next ? t.ink : cant ? t.hairline : t.outline,
        flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 10, paddingRight: 16, paddingVertical: 8,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <DateBlock day={card.day} weekday={card.weekday} color={dateColor} size={next ? 28 : 24} faded={cant} />
      <View style={{ flex: 1, minWidth: 0 }}>
        {next && <MonoText color={t.violet} lines={1} style={{ marginBottom: 2 }}>{card.when}</MonoText>}
        <Text
          numberOfLines={1}
          style={{
            fontFamily: font.bold, fontSize: next ? 21 : 17, lineHeight: next ? 24 : 21,
            color: t.ink, opacity: cant ? 0.45 : 1, textDecorationLine: cant ? "line-through" : "none",
          }}
        >
          {card.name}
        </Text>
        <MonoText lines={1} style={{ marginTop: 3 }}>{cant ? "Can't go · your coach knows" : card.line}</MonoText>
      </View>
      {cant ? (
        <Pressable onPress={undo} disabled={busy} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Undo, I can go to ${card.name}`}>
          {busy ? <ActivityIndicator color={t.ink} /> : (
            <Text style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: 1.4, textTransform: "uppercase", color: t.ink, textDecorationLine: "underline" }}>Undo</Text>
          )}
        </Pressable>
      ) : chip ? (
        <View style={{ height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: t.ink, paddingHorizontal: 8, justifyContent: "center" }}>
          <MonoText size={9.5} color={t.ink} lines={1}>{chip}</MonoText>
        </View>
      ) : (
        <Ionicons name="chevron-forward" size={18} color={next ? t.ink : t.muted} />
      )}
    </Pressable>
  )
}

// Homework with no day: a dashed card, Pick a day (or Start once it's overdue).
function PickDayCard({ card, onPick, onOpen }: { card: PickCard; onPick: (card: PickCard) => void; onOpen: (card: PickCard) => void }) {
  const t = usePaper()
  const label = card.action === "pick" ? "Pick a day" : "Start"
  return (
    <Pressable
      onPress={() => onOpen(card)}
      accessibilityRole="button"
      accessibilityLabel={`${card.name}, ${card.line}`}
      style={({ pressed }) => ({
        minHeight: 58, borderRadius: 20, borderWidth: 1.5, borderStyle: "dashed", borderColor: t.ghostBorder,
        flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 10, paddingRight: 16, paddingVertical: 8,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 44, alignItems: "center" }}>
        <Ionicons name="calendar-outline" size={24} color={t.muted} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: t.ink }}>{card.name}</Text>
        <MonoText lines={1} style={{ marginTop: 3 }}>{card.line}</MonoText>
      </View>
      <Pressable
        onPress={() => onPick(card)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${card.name}`}
        hitSlop={6}
        style={({ pressed }) => ({
          height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: t.outline, paddingHorizontal: 14,
          flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: pressed ? t.inputFill : "transparent",
        })}
      >
        {card.action === "start" && <Ionicons name="play" size={13} color={t.ink} />}
        <Text style={{ fontFamily: font.bold, fontSize: 14, color: t.ink }}>{label}</Text>
      </Pressable>
    </Pressable>
  )
}

// The coach turned cardio on and the athlete hasn't started: the first card
// until they do (or hide it for a week).
function InviteCard({ onPress, onHide }: { onPress: () => void; onHide: () => void }) {
  const t = usePaper()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Now you can train cardio. Start your jump rope plan"
      style={({ pressed }) => ({
        minHeight: 58, borderRadius: 20, borderWidth: 2, borderColor: t.ink,
        flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 10, paddingRight: 16, paddingVertical: 8,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 44, alignItems: "center" }}>
        <Ionicons name="heart-outline" size={24} color={t.violet} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 21, color: t.ink }}>Now you can train cardio</Text>
        <MonoText lines={1} style={{ marginTop: 3 }}>Start your jump rope plan</MonoText>
      </View>
      <Pressable onPress={onHide} hitSlop={12} accessibilityRole="button" accessibilityLabel="Hide for a week">
        <Ionicons name="close" size={18} color={t.ink} />
      </Pressable>
    </Pressable>
  )
}
