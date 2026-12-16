import { onInk, paperSheet } from "@/theme/paper/legacy"
import { font } from "@/theme/paper/tokens"
import { StyleSheet } from "react-native"

// Shared look of the coach dashboard's cards (docs/coach-dashboard.md).
// In a component: `const card = useSheet(cardSheet)`.
// Paper (canvas "App screens in the Home style", batch 3a, Federico
// 2026-12-12: "todo súper bien"): no cards. Each one is a section straight
// on the paper: its mono name over a 1.5 pt ink rule (headerRow), rows split
// by hairlines, outlined pills, the main action in ink.
export const cardSheet = paperSheet((C, P) => StyleSheet.create({
  card: P
    ? { gap: 14 }
    : { backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 16, gap: 12 },
  headerRow: P
    ? {
      flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10,
      minHeight: 30, paddingBottom: 8, borderBottomWidth: 1.5, borderBottomColor: P.ink,
    }
    : { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: P
    ? { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: P.ink, flexShrink: 1 }
    : { fontSize: 13, fontWeight: "800", color: C.textSecondary, textTransform: "uppercase", letterSpacing: 0.8 },
  sub: P
    ? { fontFamily: font.body, fontSize: 13, lineHeight: 18, color: P.textMuted }
    : { fontSize: 12, color: C.textSecondary },
  empty: P
    ? { fontFamily: font.body, fontSize: 15, lineHeight: 21, color: P.textMuted }
    : { fontSize: 13, color: C.textMuted },
  link: P
    ? { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.4, textTransform: "uppercase", color: P.ink, textDecorationLine: "underline" }
    : { fontSize: 13, fontWeight: "700", color: C.green },
  // The main action: an ink pill.
  primaryBtn: P
    ? {
      flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start",
      backgroundColor: P.ink, borderRadius: 999, paddingHorizontal: 18, minHeight: 44, justifyContent: "center",
    }
    : {
      flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start",
      backgroundColor: C.green, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7,
    },
  primaryBtnText: P
    ? { fontFamily: font.bodyBold, fontSize: 15, color: onInk(P) }
    : { fontSize: 12.5, fontWeight: "800", color: C.bg },
  outlineBtn: P
    ? {
      flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "center",
      borderWidth: 1.5, borderColor: P.outline, borderRadius: 999, paddingHorizontal: 14, minHeight: 40,
    }
    : {
      flexDirection: "row", alignItems: "center", gap: 5,
      borderWidth: 1, borderColor: C.green, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6,
    },
  outlineBtnText: P
    ? { fontFamily: font.bodyBold, fontSize: 15, color: P.ink }
    : { fontSize: 12.5, fontWeight: "700", color: C.green },
}))
