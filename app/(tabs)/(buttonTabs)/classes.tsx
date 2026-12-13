import { PaperSwitch, PaperThemeOverride, StartBar } from "@/components/paper"
import { useAuth } from "@/components/auth-context"
import { InitialButton } from "@/components/home/day/parts"
import { PaperScope } from "@/theme/paper/legacy"

import { Sheet, SheetButton, SheetOption } from "@/components/schedule/Sheet"
import { IntroButton } from "@/components/schedule/FeatureIntro"
import { ClassWorkouts } from "@/components/schedule/ClassWorkouts"
import { SpotlightTour, TourSpot } from "@/components/schedule/SpotlightTour"
import { GridBlock, HOUR_HEIGHT, WeekGrid } from "@/components/schedule/WeekGrid"
import { CalendarHeader, DetailRow, Legend, OpenSpot, PersonRow, longDay, monthName, weekRange } from "@/components/schedule/CalendarBits"
import {
  BlockedTime, CAPACITY, CHANGE_DEADLINE_H, GymClass, LOW_SESSIONS, CLASS_HOURS, CLASSES_PER_DAY, GRID_END, GRID_START, MAX_BIG_DAYS, MAX_CLASSES_PER_DAY, WEEK_DAYS,
  dateOf, formatTime, mondayOf, slotKey, startFromOffset, weekDates, weekdayOf, ymd,
} from "@/utils/classSchedule"
import {
  addAthletePackage, addAthletesToClass, addNextClass, addPastClassWith, logVirtualClass, removeVirtualClass, showPastWeek, setClassRoster, setSeriesSlot, answerRequest, refreshClassSchedule, reloadClassSchedule, blockDay, blockTime, moveBlock, moveNextClass, classStarted, resizeBlock, pendingRequests, planProblem, planWeek, publishWeek, removeNextClass, unblock,
  unblockDay, useClassSchedule, type ClassRequest, type PlanProblem, type Slot,
} from "@/utils/classScheduleStore"
import { K as C, KF, WIDE } from "@/components/schedule/calTheme"
import { Ionicons } from "@expo/vector-icons"
import { useFocusEffect } from "expo-router"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

const PROBLEM: Record<PlanProblem, string> = {
  past: "That time has already gone by",  // or the class has already started
  max: `This day already has ${MAX_CLASSES_PER_DAY} classes`,
  bigDays: `Only ${MAX_BIG_DAYS} days a week can have ${MAX_CLASSES_PER_DAY} classes`,
  overlap: "Overlaps another class",
  blocked: "You blocked this time",
  late: `Classes end by ${GRID_END}:00`,
}

type SheetState =
  | { kind: "slot"; day: number; start: number }
  | { kind: "day"; day: number }
  | { kind: "class"; id: string }
  | { kind: "block"; block: BlockedTime }
  | { kind: "requests" }
  | { kind: "request"; key: string }
  | { kind: "packages" }
  | { kind: "package"; athleteId: string }
  | { kind: "addAthlete"; classId: string }
  | { kind: "pastClass"; day: number; start: number }   // log a class that happened, pick who came
  | { kind: "virtual"; athleteId: string }
  | null

// How many weeks back the coach can go to correct who came.
const MAX_BACK = 8

// Coach tab: this week as it stands (who's in each class, read only), and
// next week to plan (2 classes a day, 3 on up to 2 days), block the times you
// can't teach, answer athletes' requests, add packages. A planned week is a
// draft on the phone until it's published. If this week wasn't published in
// time, it can still be planned and published (from now on).
// On the paper since the restyle (batch 4a, 2026-12-12): level 1 is the
// week, the rows under it go to sessions left and the requests, and the
// Publish bar shows only while the week has something to publish.
// The calendar's palette (calTheme K) is the light paper only, so the shared
// Paper pieces on it (screen top, bars, switches, sheets) are forced light
// too, also when the phone is in dark mode.
export default function ClassesScreen() {
  return (
    <PaperThemeOverride mode="light">
      <PaperScope>
        <ClassesScreenBody />
      </PaperScope>
    </PaperThemeOverride>
  )
}

const todayLabel = () => new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })

function ClassesScreenBody() {
  const { User, userName } = useAuth()
  const initial = (userName || User?.email || "?").trim().charAt(0).toUpperCase() || "?"
  const st = useClassSchedule()
  useFocusEffect(useCallback(() => { refreshClassSchedule() }, []))
  // Next week from Saturday, when the coach is reminded to plan it.
  const [week, setWeek] = useState<"this" | "next" | "past">(() => (weekdayOf(new Date()) >= 5 ? "next" : "this"))
  useEffect(() => { if (week !== "past") planWeek(week) }, [week])
  // A week gone by: only who came can change (no planning, no publishing).
  const isPast = week === "past"
  const goWeek = (w: "this" | "next") => { setWeek(w); setSheet(null); showPastWeek(0) }
  const goPast = (back: number) => { setWeek("past"); setSheet(null); showPastWeek(back) }
  // Coaches can always plan both weeks (classes already started stay put).
  const live = isPast || (week === "this" && !st.thisOpen)
  const pastWeekStart = useMemo(() => {
    const d = mondayOf(new Date())
    d.setDate(d.getDate() - 7 * Math.max(1, st.pastBack))
    return ymd(d)
  }, [st.pastBack])
  const weekStart = isPast ? pastWeekStart : live ? st.thisWeek.weekStart : st.nextWeekStart
  const classes = isPast ? st.past?.classes ?? [] : live ? st.thisWeek.classes : st.nextClasses
  const blocks = isPast ? st.past?.blocks ?? [] : live ? st.thisWeek.blocks : st.blocks
  // A class that already happened: the coach fixes who came (no pushes).
  const happened = (c: Slot) => isPast || classStarted(c)
  const dates = useMemo(() => weekDates(dateOf(weekStart || "2000-01-03")), [weekStart])
  const [sheet, setSheet] = useState<SheetState>(null)
  // A new package: sessions and weeks to use them.
  // `virtual`: virtual sessions bought on their own (0 = none).
  const [pkgForm, setPkgForm] = useState({ total: 8, virtual: 0, weeks: 4 })
  const [pkgQuery, setPkgQuery] = useState("")
  const requests = pendingRequests(st)
  const gridRequests = requests.filter((r) => r.weekStart === weekStart)
  const dayBlocked = (d: number) => blocks.some((b) => b.day === d && b.all)
  // Requests drawn on the grid: who's asking to join a class (or a new time)
  // and who's asking to leave one.
  const at = (c: Slot, s?: Slot) => !!s && c.day === s.day && c.start === s.start
  const joining = (c: GymClass) => gridRequests.filter((r) => r.kind !== "skip" && at(c, r.to))
  const leaving = (c: GymClass) => gridRequests.filter((r) => at(c, r.from))
  const newTimes = gridRequests.filter((r) => !classes.some((c) => at(c, r.to)))
  const dayName = (d: number) => `${WEEK_DAYS[d]} ${dates[d].getDate()}`

  const renderDay = (day: number) => {
    if (dayBlocked(day)) {
      return <GridBlock start={GRID_START} hours={GRID_END - GRID_START} tone="blocked" text="Blocked" onPress={live ? undefined : () => setSheet({ kind: "day", day })} />
    }
    return (
      <>
        {blocks.filter((b) => b.day === day).map((b, i) => live ? (
          <GridBlock key={`b${i}`} start={b.start} hours={b.end - b.start} tone="blocked" text="Blocked" />
        ) : (
          <GridBlock
            key={`b${i}`}
            start={b.start}
            hours={b.end - b.start}
            tone="blocked"
            text="Blocked"
            onPress={() => setSheet({ kind: "block", block: b })}
            onDrop={(days, hours) => {
              const to = clampDay(b.day + days)
              const start = Math.max(GRID_START, Math.min(GRID_END - (b.end - b.start), b.start + hours))
              const problem = moveBlock(b, to, start)
              if (problem) Alert.alert("Can't move it there", problem === "class" ? "There's a class at that time." : "That day is blocked.")
            }}
            onResize={(start, end) => {
              if (resizeBlock(b, start, end)) Alert.alert("Can't stretch it there", "There's a class at that time.")
            }}
          />
        ))}
        {newTimes.filter((r) => r.to.day === day).map((r) => (
          <GridBlock
            key={`r${r.key}`}
            start={r.to.start}
            tone="pending"
            text={`${formatTime(r.to.start)}?\n${r.who}`}
            onPress={() => setSheet({ kind: "request", key: r.key })}
          />
        ))}
        {classes.filter((c) => c.day === day).map((c) => (
          <GridBlock
            key={c.id}
            start={c.start}
            tone={c.roster.length >= CAPACITY ? "full" : "open"}
            seats={{ booked: c.roster.length, cap: CAPACITY }}
            tag={joining(c).length + leaving(c).length ? `${joining(c).length + leaving(c).length} req` : undefined}
            label={`${dayName(c.day)}, ${formatTime(c.start)} to ${formatTime(c.start + CLASS_HOURS)}, ${c.roster.length} of ${CAPACITY} booked${joining(c).length + leaving(c).length ? `, ${joining(c).length + leaving(c).length} requests` : ""}`}
            text={[
              inSeries(c) ? `${formatTime(c.start)} ↻` : formatTime(c.start),
              // Sessions left next to each name: the coach's at-a-glance check.
              ...c.roster.map((n, i) => (c.ids?.[i] && st.left[c.ids[i]] ? `${n} ${st.left[c.ids[i]].left}` : n)),
              ...joining(c).map((r) => `·+${r.who}`),
              ...leaving(c).map((r) => `·−${r.who}`),
            ].join("\n")}
            onPress={() => setSheet({ kind: "class", id: c.id })}
            onDrop={live ? undefined : (days, hours) => {
              const start = Math.max(GRID_START, Math.min(GRID_END - CLASS_HOURS, c.start + hours))
              const problem = moveNextClass(c.id, clampDay(c.day + days), start)
              if (problem) Alert.alert("Can't move it there", PROBLEM[problem])
            }}
          />
        ))}
      </>
    )
  }

  const slot = sheet?.kind === "slot" ? sheet : null
  const slotProblem = slot && !isPast ? planProblem(st.nextClasses, slot.day, slot.start) : null
  // A time gone by: log a class that happened there but wasn't planned.
  const slotGone = !!slot && (isPast || slotProblem === "past")
  const pastSlot = sheet?.kind === "pastClass" ? sheet : null
  // A class already sits in (part of) this time: remove it before blocking.
  const slotHasClass = !!slot && st.nextClasses.some((c) => c.day === slot.day && c.start < slot.start + CLASS_HOURS && slot.start < c.start + CLASS_HOURS)
  const dayS = sheet?.kind === "day" ? sheet : null
  const cls = sheet?.kind === "class" ? classes.find((c) => c.id === sheet.id) ?? null : null
  const clsRequests = cls ? [...joining(cls), ...leaving(cls)] : []
  const req = sheet?.kind === "request" ? requests.find((r) => r.key === sheet.key) ?? null : null
  // "3 left", for an athlete's row; red when it's running out.
  const leftOf = (id?: string) => (id ? st.left[id] : undefined)
  const leftText = (id?: string) => {
    const p = leftOf(id)
    if (!p) return "No package"
    if (p.locked) return p.left <= 0 ? "No sessions left" : `Expired ${p.useBy}`
    // A split package: gym and virtual counted on their own.
    if (p.virtualTotal != null) return `${p.left} of ${p.total} gym · ${p.virtualLeft} of ${p.virtualTotal} virtual · use by ${p.useBy}`
    return `${p.left} of ${p.total} left · use by ${p.useBy}`
  }
  const wide = useWindowDimensions().width >= WIDE
  const leftLow = (id?: string) => { const p = leftOf(id); return !!p && (p.locked || p.left <= LOW_SESSIONS) }
  const lowCount = st.athletes.filter((a) => leftLow(a.id)).length
  // Recurring series (pre-fill): is this time in it, and its other days ("Wed").
  const inSeries = (c: { day: number; start: number }) => st.series.some((x) => x.day === c.day && x.start === c.start)
  const seriesPartners = (c: { day: number; start: number }) =>
    st.series.filter((x) => x.start === c.start && x.day !== c.day).sort((a, b) => a.day - b.day).map((x) => WEEK_DAYS[x.day]).join(" & ")
  const addTo = sheet?.kind === "addAthlete" ? classes.find((c) => c.id === sheet.classId) ?? null : null
  const [athleteQuery, setAthleteQuery] = useState("")
  // Athletes ticked in the "Add to" sheet, added together with one button.
  const [picked, setPicked] = useState<string[]>([])
  const pickKey = addTo ? addTo.id : pastSlot ? `${pastSlot.day}@${pastSlot.start}` : ""
  useEffect(() => { setPicked([]) }, [pickKey])
  // Gone by, it's a record of who came: no spot limit, no rest-day check.
  const gone = !addTo || happened(addTo)
  const freeSpots = addTo ? CAPACITY - addTo.roster.length : null
  // Add everyone ticked in one go (after one warning about classes on adjacent days).
  const confirmPicked = () => {
    const go = async () => {
      const saved = addTo
        ? await addAthletesToClass(addTo.id, picked)
        : await addPastClassWith(weekStart, pastSlot!.day, pastSlot!.start, picked)
      if (saved) setSheet(null)
    }
    const near = addTo && !gone
      ? st.athletes.filter((a) => picked.includes(a.id) && classes.some((c) => c.id !== addTo.id && c.ids?.includes(a.id) && adjacentOrSame(c.day, addTo.day)))
      : []
    if (near.length === 0) return go()
    Alert.alert(
      `${near.map((a) => a.name).join(", ")} ${near.length === 1 ? "has a class" : "have classes"} next to this day`,
      "Add anyway?",
      [{ text: "Cancel", style: "cancel" }, { text: "Add", onPress: go }],
    )
  }

  const openPackage = (athleteId: string) => openSheet({ kind: "package", athleteId })
  const openSheet = (next: NonNullable<SheetState>) => {
    if (!sheet) return setSheet(next)
    setSheet(null)
    // iOS won't present a sheet while the previous one is still closing.
    setTimeout(() => setSheet(next), 400)
  }
  // Virtual class sheet: the day it happened, as days before today (0 = today).
  const [virtualBack, setVirtualBack] = useState(0)
  const virtualDate = (back: number) => { const d = new Date(); d.setDate(d.getDate() - back); return d }
  const dayText = (d: Date) => {
    const back = Math.round((dateOf(ymd(new Date())).getTime() - dateOf(ymd(d)).getTime()) / 86400000)
    return back === 0 ? "Today" : back === 1 ? "Yesterday" : `${WEEK_DAYS[weekdayOf(d)]} ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
  }
  const virtualOf = sheet?.kind === "virtual" ? sheet.athleteId : null
  // Searchable list of every athlete's sessions left (sheet, or side panel).
  const packagesList = (
      <>
        <View style={s.search}>
          <Ionicons name="search" size={16} color={C.textMuted} />
          <TextInput
            value={pkgQuery}
            onChangeText={setPkgQuery}
            placeholder="Search athletes"
            placeholderTextColor={C.textMuted}
            style={s.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
        </View>
        {st.athletes
          .filter((a) => a.name.toLowerCase().includes(pkgQuery.trim().toLowerCase()))
          // Fewest sessions left first; athletes with no package last.
          .sort((x, y) => (leftOf(x.id)?.left ?? 999) - (leftOf(y.id)?.left ?? 999) || x.name.localeCompare(y.name))
          .map((a) => {
          const p = leftOf(a.id)
          const low = leftLow(a.id)
          return (
            <View key={a.id} style={s.req}>
              <View style={[s.leftBox, low && s.leftBoxLow]}>
                <Text style={[s.leftN, low && { color: C.onInk }]}>{p ? p.left : "–"}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.reqWho}>{a.name}</Text>
                <Text style={[s.reqText, low && { color: C.red }]}>{leftText(a.id)}</Text>
              </View>
              <Pressable
                style={[s.reqBtn, s.reqNo]}
                accessibilityLabel={`Virtual classes for ${a.name}`}
                onPress={() => { setVirtualBack(0); openSheet({ kind: "virtual", athleteId: a.id }) }}
              >
                <Text style={s.reqNoText}>Virtual</Text>
              </Pressable>
              <Pressable
                style={[s.reqBtn, s.reqNo]}
                onPress={() => openPackage(a.id)}
              >
                <Text style={s.reqNoText}>Add package</Text>
              </Pressable>
            </View>
          )
        })}
        {st.athletes.length === 0 && <Text style={s.names}>No athletes yet.</Text>}
        {st.athletes.length > 0 && pkgQuery.trim() !== "" && !st.athletes.some((a) => a.name.toLowerCase().includes(pkgQuery.trim().toLowerCase())) && (
          <Text style={s.names}>No athlete matches &ldquo;{pkgQuery.trim()}&rdquo;.</Text>
        )}
      </>
  )

  const requestRow = (r: ClassRequest) => (
    <View key={r.key} style={s.req}>
      <View style={{ flex: 1 }}>
        <Text style={s.reqWho}>{r.who}</Text>
        <Text style={s.reqText}>{r.text}</Text>
      </View>
      <Pressable style={[s.reqBtn, s.reqNo]} onPress={() => answerRequest(r, false)}>
        <Text style={s.reqNoText}>Decline</Text>
      </Pressable>
      <Pressable style={[s.reqBtn, s.reqYes]} onPress={() => answerRequest(r, true)}>
        <Text style={s.reqYesText}>Accept</Text>
      </Pressable>
    </View>
  )

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <SpotlightTour
          id="coach-classes-tour"
          ready={st.status === "ready"}
          steps={[
            { target: "c-left", title: "Sessions left", text: "Who's running out, fewest first. The number next to each name on the calendar is that athlete's sessions left." },
            { target: "c-grid", title: "Put athletes in classes", text: "Tap a class to see who's in it, Add athlete on a free spot, or × to take someone out. Athletes can also join a free spot themselves." },
            { target: "c-grid", title: "Plan the week", text: `Tap a free time to add a class or block it. Hold a class and drag it to move it. Up to ${CLASSES_PER_DAY} classes a day, or ${MAX_CLASSES_PER_DAY} on ${MAX_BIG_DAYS} days.` },
            { target: "c-grid", title: "Repeats every week", text: "In a class, turn on Repeats every week (↻). New weeks start with those classes; you still check each week before publishing." },
            { target: "c-requests", title: "Answer requests", text: `Moves, proposed times and late cancels (less than ${CHANGE_DEADLINE_H} h before) wait here. Unanswered ones are declined at class time.` },
            { target: "c-publish", title: "Publish", text: "Athletes see nothing until you publish. They get a notification when you do." },
            { target: "c-info", title: "See this again", text: "Tap here any time to replay this tour." },
          ]}
        />
        <TourSpot name="c-header">
        <CalendarHeader
          title={monthName(dates)}
          name={`Coach · ${todayLabel()}`}
          l2={weekRange(dates)}
          week={week}
          canNext
          onWeek={goWeek}
          back={st.pastBack}
          maxBack={MAX_BACK}
          onPast={goPast}
          right={<><TourSpot name="c-info"><IntroButton id="coach-classes-tour" /></TourSpot><InitialButton initial={initial} style={{ width: 40, height: 40, borderRadius: 20 }} /></>}
          summary={[
            `${classes.length} classes`,
            `${classes.reduce((n, c) => n + c.roster.length, 0)}/${classes.length * CAPACITY} spots`,
            `${classes.filter((c) => c.roster.length >= CAPACITY).length} full`,
            ...(wide ? [`${gridRequests.length} requests`] : []),
          ].join(" · ")}
        />
        </TourSpot>
        {!wide && <View style={s.top}>
          <TourSpot name="c-left">
          <Pressable style={({ pressed }) => [s.pkgRow, pressed && { opacity: 0.6 }]} onPress={() => { setPkgQuery(""); setSheet({ kind: "packages" }) }} accessibilityRole="button">
            <Text style={[s.pkgRowText, { flex: 1 }]}>Sessions left</Text>
            {lowCount > 0 && <Text style={s.lowBadge}>{lowCount} running low</Text>}
            <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
          </Pressable>
          </TourSpot>
          {requests.length > 0 && (
            <TourSpot name="c-requests">
            <Pressable style={({ pressed }) => [s.requests, pressed && { opacity: 0.6 }]} onPress={() => setSheet({ kind: "requests" })} accessibilityRole="button">
              <View style={s.reqCount}><Text style={s.reqCountText}>{requests.length}</Text></View>
              <Text style={[s.requestsText, { flex: 1 }]}>
                {requests.length} request{requests.length > 1 ? "s" : ""} waiting
              </Text>
              <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
            </Pressable>
            </TourSpot>
          )}
        </View>}
        <View style={{ flex: 1, flexDirection: "row" }}>
        <View style={{ flex: 1 }}>
        <TourSpot name="c-grid" style={{ flex: 1 }}>
        <WeekGrid
          dates={dates}
          today={week === "this" ? weekdayOf(new Date()) : -1}
          dimPast={week === "this"}
          offDays={DAYS.filter(dayBlocked)}
          onPressDay={live ? undefined : (day) => setSheet({ kind: "day", day })}
          onPressTime={isPast ? (day, y) => setSheet({ kind: "slot", day, start: startFromOffset(y, HOUR_HEIGHT) }) : live ? undefined : (day, y) => {
            if (dayBlocked(day)) return setSheet({ kind: "day", day })
            setSheet({ kind: "slot", day, start: startFromOffset(y, HOUR_HEIGHT) })
          }}
          onRefresh={reloadClassSchedule}
          renderDay={renderDay}
        />
        </TourSpot>
        <Legend keys={["open", "full", "request", "blocked"]} />
        {!live && (
          <TourSpot name="c-publish" style={s.footer}>
            {st.published ? (
              // Nothing to publish: one quiet line instead of the bar.
              <View style={s.published}>
                <Ionicons name="checkmark" size={14} color={C.greenText} />
                <Text style={s.publishedText}>Published · athletes notified</Text>
              </View>
            ) : (
              <>
                {/* Draft until published: athletes see nothing of it. */}
                <View style={s.draftTag}>
                  <Text style={s.draftText}>
                    {(week === "this" ? st.thisWeek.published : !!st.nextWeek) ? "Changes not published" : "Draft · athletes can't see it"}
                  </Text>
                </View>
                <StartBar
                  label={st.busy ? "Saving…" : week === "this" ? (st.thisWeek.published ? "Publish changes" : "Publish this week") : "Publish week"}
                  sub="Athletes get a notification"
                  icon="checkmark"
                  disabled={st.busy || st.status !== "ready"}
                  onPress={publishWeek}
                />
              </>
            )}
          </TourSpot>
        )}
        </View>
        {wide && (
          // Big screen: requests and sessions left stay open beside the week.
          <ScrollView style={s.side} contentContainerStyle={{ gap: 12, padding: 16 }} keyboardShouldPersistTaps="handled">
            {requests.length > 0 && (
              <TourSpot name="c-requests" style={{ gap: 10 }}>
                <Text style={s.sideTitle}>REQUESTS · {requests.length}</Text>
                {requests.map(requestRow)}
              </TourSpot>
            )}
            <TourSpot name="c-left" style={{ gap: 10 }}>
              <Text style={s.sideTitle}>SESSIONS LEFT{lowCount > 0 ? ` · ${lowCount} LOW` : ""}</Text>
            </TourSpot>
            {packagesList}
          </ScrollView>
        )}
        </View>
      </SafeAreaView>

      <Sheet
        visible={!!slot}
        title={slot ? `${dayName(slot.day)} · ${formatTime(slot.start)} – ${formatTime(slot.start + CLASS_HOURS)}` : ""}
        onClose={() => setSheet(null)}
      >
        {slot && slotGone && (
          <SheetOption
            title="Log a class that happened"
            detail="Someone came at this time but it wasn't in the planner"
            disabled={classes.some((c) => c.day === slot.day && c.start === slot.start)}
            onPress={() => {
              setSheet(null)
              setAthleteQuery("")
              // iOS won't present a sheet while the previous one is still closing.
              setTimeout(() => setSheet({ kind: "pastClass", day: slot.day, start: slot.start }), 400)
            }}
          />
        )}
        {slot && !isPast && (
          <>
            <SheetOption
              title="Add a class"
              detail={slotProblem ? PROBLEM[slotProblem] : "Athletes can sign up for it"}
              disabled={!!slotProblem}
              onPress={() => { addNextClass(slot.day, slot.start); setSheet(null) }}
            />
            <SheetOption
              title="Block this time"
              detail={slotHasClass ? "Remove the class here first" : "No classes or proposals here"}
              disabled={slotHasClass}
              onPress={() => { blockTime(slot.day, slot.start); setSheet(null) }}
            />
          </>
        )}
      </Sheet>

      <Sheet visible={!!dayS} title={dayS ? dayName(dayS.day) : ""} onClose={() => setSheet(null)}>
        {dayS && dayBlocked(dayS.day) ? (
          <SheetOption title="Unblock the day" onPress={() => { unblockDay(dayS.day); setSheet(null) }} />
        ) : dayS ? (
          <SheetOption
            title="Block the whole day"
            detail={st.nextClasses.some((c) => c.day === dayS.day) ? "Remove its classes first" : "No classes or proposals this day"}
            disabled={st.nextClasses.some((c) => c.day === dayS.day)}
            onPress={() => { blockDay(dayS.day); setSheet(null) }}
          />
        ) : null}
      </Sheet>

      <Sheet
        visible={sheet?.kind === "block"}
        title="Blocked time"
        subtitle={sheet?.kind === "block" ? `${dayName(sheet.block.day)} · ${formatTime(sheet.block.start)} – ${formatTime(sheet.block.end)}` : ""}
        onClose={() => setSheet(null)}
      >
        <SheetButton kind="line" label="Unblock" onPress={() => { if (sheet?.kind === "block") unblock(sheet.block); setSheet(null) }} />
      </Sheet>

      <Sheet visible={!!cls} title={cls ? longDay(dates, cls.day) : ""} onClose={() => setSheet(null)}>
        {cls && (
          <>
            <DetailRow icon="time-outline" text={`${formatTime(cls.start)} – ${formatTime(cls.start + CLASS_HOURS)}`} />
            {/* Recurring series: this time pre-fills every new week. */}
            {!isPast && <View style={s.seriesRow}>
              <Ionicons name="repeat" size={20} color={inSeries(cls) ? C.ink : C.textMuted} style={{ width: 24 }} />
              <View style={{ flex: 1 }}>
                <Text style={s.reqWho}>Repeats every week</Text>
                <Text style={s.reqText}>
                  {inSeries(cls)
                    ? `Fills in every new week${seriesPartners(cls) ? ` · with ${seriesPartners(cls)}` : ""}. Remove it from a week if you can't.`
                    : "Turn on to fill this class in every new week"}
                </Text>
              </View>
              <PaperSwitch
                label="Repeats every week"
                value={inSeries(cls)}
                disabled={st.busy}
                onValueChange={(on) => { setSeriesSlot(cls, on) }}
              />
            </View>}
            <DetailRow
              icon="people-outline"
              text={`${cls.roster.length} of ${CAPACITY} climbers`}
              sub={cls.roster.length >= CAPACITY ? "Full" : `${CAPACITY - cls.roster.length} free spot${CAPACITY - cls.roster.length === 1 ? "" : "s"}`}
            />
            <View>
              {cls.roster.map((n, i) => {
                const id = cls.ids?.[i]
                const fixed = !!id && !!st.athletes.find((a) => a.id === id)?.defaultClasses.includes(slotKey(cls))
                const canEdit = !!id && !classStarted(cls) && !isPast
                // Gone by: × marks them absent (off the class, session back).
                const canFix = !!id && happened(cls)
                return (
                  <PersonRow
                    key={`${n}${i}`}
                    name={n}
                    sub={id ? leftText(id) : undefined}
                    subLow={leftLow(id)}
                    tag={id ? (fixed ? "FIXED" : "DROP-IN") : undefined}
                    right={canEdit ? (
                      <Pressable
                        hitSlop={10}
                        accessibilityLabel={`Take ${n} out`}
                        disabled={st.busy}
                        onPress={() => Alert.alert(`Take ${n} out?`, `${n} gets a notification.`, [
                          { text: "Cancel", style: "cancel" },
                          { text: "Take out", style: "destructive", onPress: () => { setClassRoster(cls.id, id!, false) } },
                        ])}
                      >
                        <Ionicons name="close-circle" size={22} color={C.textMuted} />
                      </Pressable>
                    ) : canFix ? (
                      <Pressable
                        hitSlop={10}
                        accessibilityLabel={`Mark ${n} absent`}
                        disabled={st.busy}
                        onPress={() => Alert.alert(`${n} didn't come?`, `${n} comes off this class and gets the session back. No notification goes out.`, [
                          { text: "Cancel", style: "cancel" },
                          { text: "Mark absent", style: "destructive", onPress: () => { setClassRoster(cls.id, id!, false) } },
                        ])}
                      >
                        <Ionicons name="close-circle" size={22} color={C.textMuted} />
                      </Pressable>
                    ) : undefined}
                  />
                )
              })}
              {/* Gone by, there's always room for someone who came (even when it showed full). */}
              {Array.from({ length: Math.max(happened(cls) && savedClass(cls) ? 1 : 0, CAPACITY - cls.roster.length) }, (_, i) => (
                <OpenSpot
                  key={`o${i}`}
                  label={!savedClass(cls) ? "Free spot" : happened(cls) ? "Add someone who came" : "Add athlete"}
                  onPress={savedClass(cls) && (happened(cls) || !classStarted(cls)) ? () => {
                    setSheet(null)
                    setAthleteQuery("")
                    // iOS won't present a sheet while the previous one is still closing.
                    setTimeout(() => setSheet({ kind: "addAthlete", classId: cls.id }), 400)
                  } : undefined}
                />
              ))}
            </View>
            {!savedClass(cls) && <Text style={s.hint}>Publish the week to add athletes to this class.</Text>}
            {savedClass(cls) && (
              <ClassWorkouts
                classId={cls.id}
                date={ymd(dates[cls.day])}
                start={cls.start}
                names={cls.roster}
                ids={cls.ids?.length ? cls.ids : cls.athleteIds ?? []}
                editable={!happened(cls)}
              />
            )}
          </>
        )}
        {clsRequests.length > 0 && (
          <View>
            <Text style={s.reqTitle}>Requests</Text>
            {clsRequests.map(requestRow)}
          </View>
        )}
        {cls && happened(cls) && <Text style={s.hint}>Already happened: fix who came. Their sessions left update, and no notifications go out.</Text>}
        {!live && cls && !classStarted(cls) && <SheetButton kind="red" label="Remove class" onPress={() => { if (cls) removeNextClass(cls.id); setSheet(null) }} />}
        {!live && cls && !classStarted(cls) && cls.roster.length > 0 && <Text style={s.hint}>Its athletes get a notification.</Text>}
      </Sheet>

      <Sheet
        visible={!!addTo || !!pastSlot}
        title={addTo ? `Add to ${longDay(dates, addTo.day)}` : pastSlot ? `Who came ${longDay(dates, pastSlot.day)}?` : ""}
        subtitle={
          addTo ? `${formatTime(addTo.start)} – ${formatTime(addTo.start + CLASS_HOURS)} · ${happened(addTo) ? "already happened" : `${CAPACITY - addTo.roster.length} free spot${CAPACITY - addTo.roster.length === 1 ? "" : "s"}`}`
          : pastSlot ? `${formatTime(pastSlot.start)} – ${formatTime(pastSlot.start + CLASS_HOURS)} · not in the planner. Add more after.` : ""
        }
        onClose={() => setSheet(null)}
        footer={(addTo || pastSlot) ? (
          <SheetButton
            label={st.busy ? "Saving…" : picked.length === 0 ? "Pick who to add" : `Add ${picked.length} athlete${picked.length === 1 ? "" : "s"}`}
            disabled={st.busy || picked.length === 0}
            onPress={confirmPicked}
          />
        ) : undefined}
      >
        <View style={s.search}>
          <Ionicons name="search" size={16} color={C.textMuted} />
          <TextInput
            value={athleteQuery}
            onChangeText={setAthleteQuery}
            placeholder="Search athletes"
            placeholderTextColor={C.textMuted}
            style={s.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
        </View>
        {(addTo || pastSlot) && st.athletes
          .filter((a) => a.name.toLowerCase().includes(athleteQuery.trim().toLowerCase()))
          .map((a) => {
            const inIt = !!addTo?.ids?.includes(a.id)
            const on = picked.includes(a.id)
            // Never tick more athletes than there are free spots.
            const full = !on && !gone && freeSpots !== null && picked.length >= freeSpots
            return (
              <Pressable
                key={a.id}
                disabled={inIt || st.busy || full}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: inIt || full }}
                onPress={() => setPicked(on ? picked.filter((id) => id !== a.id) : [...picked, a.id])}
                style={({ pressed }) => [s.athlete, (inIt || full) && { opacity: 0.45 }, pressed && { opacity: 0.7 }]}
              >
                <PersonRow
                  name={a.name}
                  sub={leftText(a.id)}
                  subLow={leftLow(a.id)}
                  right={inIt
                    ? <Text style={s.hint}>In this class</Text>
                    : <Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={24} color={on ? C.ink : C.textMuted} />}
                />
              </Pressable>
            )
          })}
        {st.athletes.length === 0 && <Text style={s.names}>No athletes yet.</Text>}
      </Sheet>

      <Sheet
        visible={sheet?.kind === "requests"}
        title="Requests"
        subtitle="Declined on their own if you don't answer before the class."
        onClose={() => setSheet(null)}
      >
        {requests.map(requestRow)}
        {requests.length === 0 && <Text style={s.names}>All answered.</Text>}
      </Sheet>

      <Sheet
        visible={!!req}
        title={req ? `${dayName(req.to.day)} · ${formatTime(req.to.start)} – ${formatTime(req.to.start + CLASS_HOURS)}` : ""}
        subtitle="Proposed time · no class here yet. Accepting adds one."
        onClose={() => setSheet(null)}
      >
        {req && requestRow(req)}
      </Sheet>

      <Sheet
        visible={sheet?.kind === "packages"}
        title="Sessions left"
        subtitle="Fewest first. Add a package to renew."
        onClose={() => setSheet(null)}
      >
        {packagesList}
      </Sheet>

      <Sheet
        visible={!!virtualOf}
        title={virtualOf ? `Virtual classes · ${st.names[virtualOf] ?? "athlete"}` : ""}
        subtitle={virtualOf ? `${leftText(virtualOf)}. Usually you turn on Virtual class when you send the workout; log one here when there's no workout.` : ""}
        onClose={() => setSheet(null)}
      >
        {virtualOf && (
          <>
            <View style={s.stepRow}>
              <Text style={s.reqWho}>Day</Text>
              <View style={s.stepper}>
                <Pressable style={s.step} accessibilityLabel="Day before" onPress={() => setVirtualBack(Math.min(60, virtualBack + 1))}><Text style={s.reqNoText}>−</Text></Pressable>
                <Text style={s.stepValue}>{dayText(virtualDate(virtualBack))}</Text>
                <Pressable style={[s.step, virtualBack === 0 && { opacity: 0.4 }]} disabled={virtualBack === 0} accessibilityLabel="Day after" onPress={() => setVirtualBack(Math.max(0, virtualBack - 1))}><Text style={s.reqNoText}>+</Text></Pressable>
              </View>
            </View>
            {!leftOf(virtualOf) && <Text style={s.names}>No package yet, so this won&apos;t count against one.</Text>}
            <SheetButton
              label={st.busy ? "Saving…" : "Log virtual class"}
              disabled={st.busy}
              onPress={() => { logVirtualClass(virtualOf, ymd(virtualDate(virtualBack))) }}
            />
            <View>
              <Text style={s.reqTitle}>In this package</Text>
              {st.virtual
                .filter((v) => v.athleteId === virtualOf)
                .sort((x, y) => (x.date < y.date ? 1 : -1))
                .map((v) => (
                  <PersonRow
                    key={v.$id}
                    name={dayText(dateOf(v.date))}
                    sub={v.protocolId ? "Sent as a workout" : "Logged here"}
                    right={(
                      <Pressable
                        hitSlop={10}
                        accessibilityLabel="Remove this virtual class"
                        disabled={st.busy}
                        onPress={() => Alert.alert("Remove this virtual class?", "The session goes back to the package.", [
                          { text: "Cancel", style: "cancel" },
                          { text: "Remove", style: "destructive", onPress: () => { removeVirtualClass(v.$id) } },
                        ])}
                      >
                        <Ionicons name="close-circle" size={22} color={C.textMuted} />
                      </Pressable>
                    )}
                  />
                ))}
              {!st.virtual.some((v) => v.athleteId === virtualOf) && <Text style={s.names}>None logged yet.</Text>}
            </View>
          </>
        )}
      </Sheet>

      <Sheet
        visible={sheet?.kind === "package"}
        title={sheet?.kind === "package" ? `Package for ${st.names[sheet.athleteId] ?? "athlete"}` : ""}
        subtitle="Starts today"
        onClose={() => setSheet(null)}
      >
        {[
          { label: "Gym classes", value: `${pkgForm.total}`, step: (n: number) => setPkgForm({ ...pkgForm, total: Math.max(0, pkgForm.total + n) }) },
          { label: "Virtual classes", value: `${pkgForm.virtual}`, step: (n: number) => setPkgForm({ ...pkgForm, virtual: Math.max(0, pkgForm.virtual + n) }) },
          { label: "Use within", value: `${pkgForm.weeks} weeks`, step: (n: number) => setPkgForm({ ...pkgForm, weeks: Math.max(1, pkgForm.weeks + n) }) },
        ].map((row) => (
          <View key={row.label} style={s.stepRow}>
            <Text style={s.reqWho}>{row.label}</Text>
            <View style={s.stepper}>
              <Pressable style={s.step} onPress={() => row.step(-1)}><Text style={s.reqNoText}>−</Text></Pressable>
              <Text style={s.stepValue}>{row.value}</Text>
              <Pressable style={s.step} onPress={() => row.step(1)}><Text style={s.reqNoText}>+</Text></Pressable>
            </View>
          </View>
        ))}
        {pkgForm.total === 0 && pkgForm.virtual === 0 && (
          <Text style={s.names}>0 sessions takes them out of their classes and locks the app until you add a new package.</Text>
        )}
        {pkgForm.total === 0 && pkgForm.virtual > 0 && (
          <Text style={s.names}>Virtual only: they come out of their gym classes.</Text>
        )}
        <SheetButton
          label={st.busy ? "Saving…" : pkgForm.total === 0 && pkgForm.virtual === 0 ? "Set to 0 sessions" : "Add package"}
          disabled={st.busy}
          onPress={async () => {
            if (sheet?.kind !== "package") return
            const athleteId = sheet.athleteId
            const today = new Date()
            const useBy = new Date(today)
            useBy.setDate(today.getDate() + pkgForm.weeks * 7)
            const save = async () => {
              if (await addAthletePackage(athleteId, pkgForm.total, ymd(today), ymd(useBy), pkgForm.virtual || undefined)) setSheet(null)
            }
            if (pkgForm.total > 0 || pkgForm.virtual > 0) return save()
            Alert.alert("Set to 0 sessions?", `${st.names[athleteId] ?? "This athlete"} leaves their classes and can't use the app until you add a new package.`, [
              { text: "Cancel", style: "cancel" },
              { text: "Set to 0", style: "destructive", onPress: save },
            ])
          }}
        />
      </Sheet>
    </View>
  )
}

const DAYS = [0, 1, 2, 3, 4, 5, 6]
// A class saved on the server (a new one in the draft has no roster until published).
const savedClass = (c: { id: string }) => !c.id.startsWith("new")
const adjacentOrSame = (a: number, b: number) => a === b || Math.abs(a - b) === 1 || Math.abs(a - b) === 6
const clampDay = (d: number) => Math.max(0, Math.min(6, d))

const s = StyleSheet.create({
  search: {
    flexDirection: "row", alignItems: "center", gap: 8,
    borderWidth: 1.5, borderColor: C.outline, borderRadius: 23, paddingHorizontal: 14, height: 46,
  },
  searchInput: { flex: 1, fontFamily: KF.body, color: C.textPrimary, fontSize: 15, height: 46 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, gap: 12 },
  title: { fontSize: 28, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, fontWeight: "500", color: C.textSecondary, marginTop: 2 },
  top: { paddingHorizontal: 24, marginBottom: 6, borderBottomWidth: 1, borderBottomColor: C.border },
  requests: {
    flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11,
    borderTopWidth: 1, borderTopColor: C.border,
  },
  requestsText: { fontFamily: KF.bold, color: C.ink, fontSize: 17 },
  reqCount: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.green, borderWidth: 1.5, borderColor: C.ink, alignItems: "center", justifyContent: "center" },
  reqCountText: { fontFamily: KF.bold, fontSize: 13, color: C.ink },
  pkgRow: {
    flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11,
    borderTopWidth: 1, borderTopColor: C.border,
  },
  pkgRowText: { fontFamily: KF.bold, color: C.ink, fontSize: 17 },
  lowBadge: {
    fontFamily: KF.mono, fontSize: 9, letterSpacing: 0.8, textTransform: "uppercase", color: C.ink,
    borderWidth: 1.5, borderColor: C.ink, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4, overflow: "hidden",
  },
  leftBox: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: C.outline, alignItems: "center", justifyContent: "center" },
  leftBoxLow: { borderColor: C.ink, backgroundColor: C.ink },
  leftN: { fontSize: 20, fontWeight: "800", color: C.textPrimary, fontVariant: ["tabular-nums"] },
  stepRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 12 },
  step: { borderWidth: 1.5, borderColor: C.outline, borderRadius: 18, height: 36, justifyContent: "center", paddingHorizontal: 14 },
  stepValue: { minWidth: 70, textAlign: "center", fontFamily: KF.black, fontSize: 20, color: C.ink },
  athlete: { borderTopWidth: 1, borderTopColor: C.border },
  seriesRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  draftTag: { alignSelf: "flex-start", borderWidth: 1.5, borderStyle: "dashed", borderColor: C.dim, borderRadius: 12, paddingHorizontal: 10, height: 24, justifyContent: "center" },
  draftText: { fontFamily: KF.mono, fontSize: 9, letterSpacing: 0.8, textTransform: "uppercase", color: C.ink },
  published: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 },
  publishedText: { fontFamily: KF.mono, fontSize: 10, letterSpacing: 1.2, textTransform: "uppercase", color: C.greenText },
  side: { width: 360, flexGrow: 0, borderLeftWidth: 1, borderLeftColor: C.border },
  sideTitle: { fontFamily: KF.mono, fontSize: 10.5, color: C.ink, letterSpacing: 1.4, paddingBottom: 6, borderBottomWidth: 1.5, borderBottomColor: C.ink },
  footer: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10, gap: 10, backgroundColor: C.bg },
  names: { fontFamily: KF.body, fontSize: 14, color: C.textMuted, lineHeight: 20 },
  hint: { fontFamily: KF.body, fontSize: 12, color: C.textMuted, marginTop: -4 },
  req: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.border },
  reqTitle: { fontFamily: KF.mono, fontSize: 10.5, color: C.ink, textTransform: "uppercase", letterSpacing: 1.4, marginBottom: 2 },
  reqWho: { fontFamily: KF.bold, fontSize: 15, color: C.ink },
  reqText: { fontFamily: KF.body, fontSize: 13, color: C.textMuted, marginTop: 2, lineHeight: 18 },
  reqBtn: { borderRadius: 17, height: 34, justifyContent: "center", paddingHorizontal: 13 },
  reqNo: { borderWidth: 1.5, borderColor: C.outline },
  reqYes: { backgroundColor: C.ink },
  reqNoText: { fontFamily: KF.bold, fontSize: 13, color: C.ink },
  reqYesText: { fontFamily: KF.bold, fontSize: 13, color: C.onInk },
})
