import { usePaper } from "@/components/paper"
import { font } from "@/theme/paper/tokens"
import type { CoachSummary, Moment } from "@/utils/projectCoach"
import { Text, View } from "react-native"
import { HiSentence, StrokeIcon, Eyebrow, type IconKey } from "./CoachParts"

// The block's summary (Federico's design 2026-12-08, Flow-9c): one card
// with what to start with next time and the keys to keep in mind, then
// "Your session · N moments" as a row of icons. Also the coach's view of
// the block in the session history (compact).

export function CoachSummaryCard({ summary, compact }: { summary: CoachSummary; compact?: boolean }) {
  const t = usePaper()
  const dark = t.mode === "dark"
  return (
    <View
      style={{
        padding: compact ? 18 : 24, paddingVertical: compact ? 18 : 30, borderRadius: compact ? 22 : 28, gap: compact ? 12 : 22,
        backgroundColor: dark ? t.card : "#FFFFFF", borderWidth: 1, borderColor: dark ? t.cardBorder : "rgba(18,16,20,0.06)",
      }}
    >
      <HiSentence s={summary.sentence} size={compact ? 24 : 36} lineHeight={compact ? 30 : 43} />
      {!!summary.keys && (
        <Text style={{ fontFamily: font.body, fontSize: compact ? 16 : 22, lineHeight: compact ? 22 : 30, color: t.textMuted }}>
          Keep in mind <Text style={{ fontFamily: font.bold, color: t.ink }}>{summary.keys}</Text>.
        </Text>
      )}
    </View>
  )
}

const MOMENT_ICON: Record<Moment["icon"], IconKey> = {
  film: "film", move: "move", eye: "eye", key: "key", check: "check", link: "link", fall: "fall", flag: "flag", plan: "plan", wait: "wait",
}

// One moment's square: mint = it went, ink = filmed, quiet = the rest.
export function MomentSquare({ icon, tone, size = 30, label }: { icon: Moment["icon"]; tone: Moment["tone"]; size?: number; label?: string }) {
  const t = usePaper()
  const bg = tone === "mint" ? "#8AD6A2" : tone === "ink" ? "#121014" : t.mode === "dark" ? "rgba(241,236,228,0.10)" : "rgba(18,16,20,0.08)"
  const fg = tone === "mint" ? "#121014" : tone === "ink" ? "#8AD6A2" : t.ink
  return (
    <View accessible={!!label} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label} style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      <StrokeIcon name={MOMENT_ICON[icon]} size={size * 0.6} color={fg} />
    </View>
  )
}

export function MomentsRow({ moments, size = 30 }: { moments: Moment[]; size?: number }) {
  return (
    <View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
        <Eyebrow text="Your session" />
        <Eyebrow text={`${moments.length} ${moments.length === 1 ? "moment" : "moments"}`} />
      </View>
      <View style={{ marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {moments.map((m, i) => <MomentSquare key={i} icon={m.icon} tone={m.tone} size={size} label={m.text} />)}
      </View>
    </View>
  )
}
