import { Mono, usePaper } from "@/components/paper"
import { hexAlpha } from "@/components/paper/Cards"
import { useClassSchedule, type PackageInfo } from "@/utils/classScheduleStore"
import { font, radius, space } from "@/theme/paper/tokens"
import { Text, View } from "react-native"

// "5 classes left in your package", with one square per class of the
// package: filled = used, outlined = still yours (Federico's mock-up
// 2026-12-05). Nothing for athletes without a package.

const MAX_SQUARES = 16
const COLUMNS = 4
const SQUARE = 24

// `pkg`: show this package instead of the signed-in user's (the coach's view
// of an athlete's home passes theirs; null = no package).
export function ClassesCard({ pkg: given }: { pkg?: PackageInfo | null } = {}) {
  const t = usePaper()
  const own = useClassSchedule().pkg
  const pkg = given === undefined ? own : given
  if (!pkg) return null
  const total = Math.min(Math.max(pkg.total, pkg.left), MAX_SQUARES)
  const left = Math.min(Math.max(pkg.left, 0), total)
  const rows: number[][] = []
  for (let i = 0; i < total; i += COLUMNS) rows.push(Array.from({ length: Math.min(COLUMNS, total - i) }, (_, k) => i + k))
  const word = left === 1 ? "class" : "classes"
  return (
    <View
      style={{
        backgroundColor: t.card, borderRadius: radius.card, borderWidth: 1, borderColor: t.cardBorder,
        padding: space.cardPad + 4, flexDirection: "row", alignItems: "center", gap: 16,
      }}
      accessible
      accessibilityLabel={`${left} ${word} left in your package of ${pkg.total}`}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: font.bold, fontSize: 22, lineHeight: 28, color: t.ink, letterSpacing: -0.3 }}>
          <Text style={{ backgroundColor: hexAlpha(t.mint, t.mode === "dark" ? 0.4 : 0.85) }}>{`${left} ${word}`}</Text>
          {" left\nin your package"}
        </Text>
        {pkg.virtualTotal != null && pkg.virtualLeft != null && (
          <Mono style={{ marginTop: 6 }}>{`+ ${pkg.virtualLeft} virtual left`}</Mono>
        )}
      </View>
      <View style={{ gap: 6 }}>
        {rows.map((row, r) => (
          <View key={r} style={{ flexDirection: "row", gap: 6 }}>
            {row.map((i) => {
              const used = i < total - left
              return (
                <View
                  key={i}
                  style={{
                    width: SQUARE, height: SQUARE, borderRadius: 7, borderWidth: 1.5, borderColor: t.ink,
                    backgroundColor: used ? t.ink : "transparent",
                  }}
                />
              )
            })}
          </View>
        ))}
      </View>
    </View>
  )
}
