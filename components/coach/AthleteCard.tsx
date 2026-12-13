import { onInk, paperSheet, usePaperScope, useSheet } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { Options } from "@/components/paper/Options"
import { SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { BoulderLevelOptions } from "@/components/ProjectPickerModal"
import { cardSheet } from "@/components/coach/styles"
import { EdgeLiftMaxSection } from "@/components/coach/EdgeLiftMaxSection"
import { HangMaxSection } from "@/components/coach/HangMaxSection"
import { AppUser, CheckinRow, getCheckinForToday, getSessionsByUserId, getUsers, setFlashLevel } from "@/services/BoulderGraphService"
import { colourLabel } from "@/utils/boulderColours"
import { DENSITY_FLASHES_FOR_COLOUR, densityFlashColour, densitySummary, latestDensityTest, type DensityClimb } from "@/utils/densityFlash"
import { useEffect, useState } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"

// Today's readiness check-in, the athlete's flash level (constraint
// warmups pick their colour range relative to it), Edge Lifts max and Max
// Hangs maxes (one per edge).
export function AthleteCard({ athlete, flashLevel, onPickFlashLevel, onHomeworkChanged }: {
  athlete: AppUser
  flashLevel: string | null
  onPickFlashLevel: (value: string) => void
  onHomeworkChanged?: () => void
}) {
  const card = useSheet(cardSheet)
  const styles = useSheet(stylesSheet)
  const P = usePaperScope()
  const [todayCheckin, setTodayCheckin] = useState<CheckinRow | null>(null)

  useEffect(() => {
    let cancelled = false
    setTodayCheckin(null)
    getCheckinForToday(athlete.$id).then((row) => { if (!cancelled) setTodayCheckin(row) })
    return () => { cancelled = true }
  }, [athlete.$id])

  return (
    <View style={card.card}>
      <View style={card.headerRow}><Text style={card.title}>Athlete</Text></View>
      {todayCheckin && (
        <View style={styles.checkinRow}>
          <Text style={styles.checkinLabel}>Today</Text>
          <Text style={styles.checkinStat}>Rest {todayCheckin.restRating}/5</Text>
          <Text style={styles.checkinStat}>Ate: {todayCheckin.ate ? "Yes" : "Not yet"}</Text>
        </View>
      )}
      {P ? (
        // Paper (§5): the setting's name, one line of help, the colours as
        // equal boxes with a dot (tap the picked one again to clear).
        <View>
          <SettingName style={{ marginTop: 8 }}>Flash level</SettingName>
          <SettingHelp>Hardest colour they reliably flash. Tap again to clear.</SettingHelp>
          <Options
            label="Flash level"
            columns={3}
            options={BoulderLevelOptions.map((g) => ({ key: g.value, label: g.label, dot: g.color }))}
            value={flashLevel}
            onChange={onPickFlashLevel}
            style={{ marginTop: 12 }}
          />
        </View>
      ) : (
      <View style={{ gap: 6 }}>
        <Text style={styles.label}>Flash level</Text>
        <Text style={card.sub}>Hardest colour they reliably flash. Tap again to clear.</Text>
        <View style={styles.chipWrap}>
          {BoulderLevelOptions.map((g) => {
            const sel = flashLevel === g.value
            return (
              <Pressable
                key={g.value}
                onPress={() => onPickFlashLevel(g.value)}
                style={[styles.gradeChip, sel && { backgroundColor: g.color, borderColor: g.color }]}
              >
                <View style={[styles.gradeDot, { backgroundColor: g.color }, sel && { backgroundColor: g.on }]} />
                <Text style={[styles.gradeText, sel && { color: g.on, fontWeight: "700" }]}>{g.label}</Text>
              </Pressable>
            )
          })}
        </View>
      </View>
      )}
      <View>
        <DensityFlashSuggestion athleteId={athlete.$id} flashLevel={flashLevel} onApply={onPickFlashLevel} />
      </View>
      <EdgeLiftMaxSection athlete={athlete} onHomeworkChanged={onHomeworkChanged} />
      <HangMaxSection athlete={athlete} onHomeworkChanged={onHomeworkChanged} />
    </View>
  )
}

// The flash colour the latest Density test gives (coach 2026-11-10: the
// hardest colour with DENSITY_FLASHES_FOR_COLOUR+ flashes), and the flashes
// per colour behind it. The coach applies it with a tap — never on its own.
function DensityFlashSuggestion({ athleteId, flashLevel, onApply }: {
  athleteId: string
  flashLevel: string | null
  onApply: (value: string) => void
}) {
  const styles = useSheet(stylesSheet)
  const card = useSheet(cardSheet)
  const [test, setTest] = useState<{ at: string; climbs: DensityClimb[] } | null>(null)
  useEffect(() => {
    let cancelled = false
    setTest(null)
    getSessionsByUserId(athleteId)
      .then((sessions) => { if (!cancelled) setTest(latestDensityTest(sessions)) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [athleteId])
  if (!test) return null

  const colour = densityFlashColour(test.climbs)
  const flashes = densitySummary(test.climbs)
    .filter((s) => s.flashes > 0)
    .map((s) => `${s.flashes} ${colourLabel(s.colour).toLowerCase()}`)
    .join(" · ")
  const date = new Date(test.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })
  return (
    <View style={styles.densityBox}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.densityTitle}>
          Density test {date}: {colour ? colourLabel(colour) : `no colour with ${DENSITY_FLASHES_FOR_COLOUR}+ flashes`}
        </Text>
        <Text style={card.sub}>Flashes: {flashes || "none"}</Text>
      </View>
      {colour && colour !== flashLevel && (
        <Pressable style={styles.applyBtn} onPress={() => onApply(colour)}>
          <Text style={styles.applyText}>Apply</Text>
        </Pressable>
      )}
    </View>
  )
}

// The athlete's flash level, shared by the card and the plan's Build.
// Re-reads the row rather than trusting the `athlete` prop: the roster is
// fetched once, so it'd show a stale level after a change. Tapping the
// selected colour again clears it.
export function useFlashLevel(athlete: AppUser): [string | null, (value: string) => void] {
  const [level, setLevel] = useState<string | null>(athlete.flashLevel ?? null)
  useEffect(() => {
    let cancelled = false
    setLevel(athlete.flashLevel ?? null)
    getUsers(athlete.$id).then((row: any) => { if (!cancelled && row) setLevel(row.flashLevel ?? null) })
    return () => { cancelled = true }
  }, [athlete.$id, athlete.flashLevel])

  async function pick(value: string) {
    const prev = level
    const next = value === prev ? null : value
    setLevel(next)
    try {
      await setFlashLevel(athlete.$id, next)
    } catch (e) {
      console.log(e)
      setLevel(prev)
      Alert.alert("Couldn't save flash level", "Does the `users` table have a `flashLevel` column in Appwrite yet?")
    }
  }
  return [level, pick]
}

const stylesSheet = paperSheet((C, P) => StyleSheet.create({
  checkinRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  checkinLabel: P
    ? { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: P.muted }
    : { fontSize: 12, fontWeight: "700", color: C.green },
  checkinStat: P ? { fontFamily: font.bold, fontSize: 15, color: P.ink } : { fontSize: 13.5, fontWeight: "600", color: C.textSecondary },
  label: { fontSize: 14, fontWeight: "700", color: C.textPrimary },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  gradeChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
  },
  gradeDot: { width: 9, height: 9, borderRadius: 5 },
  gradeText: { fontSize: 12.5, color: C.textSecondary },
  densityBox: P
    ? { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: P.hairline }
    : { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10 },
  densityTitle: P ? { fontFamily: font.bold, fontSize: 15, color: P.ink } : { fontSize: 13, fontWeight: "700", color: C.textPrimary },
  applyBtn: P
    ? { backgroundColor: P.ink, borderRadius: 999, paddingHorizontal: 16, minHeight: 36, justifyContent: "center" }
    : { backgroundColor: C.green, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  applyText: { fontSize: 13, fontWeight: "700", color: P ? onInk(P) : C.bg },
}))
