import { PosterHeadline } from "@/components/paper"
import { Kicker, Link, ScFooter, useSheetColor } from "@/components/sc/ui"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { useHeaderMenuAnchor, type Rect } from "@/utils/blockTimer"
import AsyncStorage from "@react-native-async-storage/async-storage"
import React, { useEffect, useRef, useState } from "react"
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Path } from "react-native-svg"

// The first time an athlete opens the new S&C (Federico, 2026-12-08, his
// call for this redesign): a "New look" card on the block's intro, then
// spotlights on the real set screen: ⋯ = Change exercise, then the load's
// Change. Seen once per phone.

const KEY = "sc.newLookSeen"

/** null while it's read. */
export function useNewLookSeen(): [boolean | null, () => void] {
  const [seen, setSeen] = useState<boolean | null>(null)
  useEffect(() => {
    let off = false
    AsyncStorage.getItem(KEY).then((v) => { if (!off) setSeen(v === "1") }).catch(() => { if (!off) setSeen(true) })
    return () => { off = true }
  }, [])
  const mark = () => {
    setSeen(true)
    AsyncStorage.setItem(KEY, "1").catch(() => {})
  }
  return [seen, mark]
}

// ─── Things the spotlights point at ─────────────────────────────────────────

const targets = new Map<string, View | null>()

/** A ref for a view the tour can point at ("load"). */
export function useTourTarget(key: string) {
  return (v: View | null) => {
    if (v) targets.set(key, v)
    else if (targets.get(key)) targets.delete(key)
  }
}

function measure(key: string): Promise<Rect | null> {
  const v = targets.get(key)
  if (!v) return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      v.measureInWindow((x, y, width, height) => resolve(width > 0 ? { x, y, width, height } : null))
    } catch {
      resolve(null)
    }
  })
}

// ─── The "New look" card (on the intro) ────────────────────────────────────

export function NewLookCard({ onShow, onSkip }: { onShow: () => void; onSkip: () => void }) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onSkip} statusBarTranslucent>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(10,8,14,0.42)" }]} />
      <View style={[styles.card, { backgroundColor: t.paper, paddingBottom: 10 + insets.bottom }]} accessibilityViewIsModal>
        <View style={[styles.handle, { backgroundColor: t.ghostBorder }]} />
        <View style={{ paddingHorizontal: 16 }}>
          <Kicker color={t.mintDeep}>New</Kicker>
          <PosterHeadline size={64} wordPerLine={false} style={{ marginTop: 6 }}>New look</PosterHeadline>
          <Text style={[styles.body, { color: t.ink }]}>Conditioning changed. Take a 20-second tour of what&apos;s new.</Text>
        </View>
        <ScFooter label="Show me" icon="arrow-forward" onPress={onShow} />
        <View style={{ marginTop: -8 }}>
          <Link label="Skip" onPress={onSkip} align="center" />
        </View>
      </View>
    </Modal>
  )
}

// ─── The spotlights (on the set screen) ─────────────────────────────────────

const STEPS = [
  { key: "menu", title: "Change exercise", body: "Busy machine? No bar free? Tap ⋯, then Change exercise." },
  { key: "load", title: "Change the load", body: "Too light or too heavy? Tap Change to fix it right here." },
] as const

export function ScTour({ onDone }: { onDone: () => void }) {
  const t = usePaper()
  const sheet = useSheetColor()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const measureMenu = useHeaderMenuAnchor()
  const [at, setAt] = useState(0)
  const [hole, setHole] = useState<Rect | null>(null)
  const [ready, setReady] = useState(false)
  const tries = useRef(0)

  // Find what the step points at, once the screen under it has laid out.
  useEffect(() => {
    let off = false
    setReady(false)
    tries.current = 0
    const find = () => {
      const step = STEPS[at]
      const p = step.key === "menu" ? measureMenu() : measure(step.key)
      p.then((r) => {
        if (off) return
        if (r || tries.current >= 4) {
          setHole(r)
          setReady(true)
        } else {
          tries.current += 1
          setTimeout(find, 250)
        }
      })
    }
    const id = setTimeout(find, 350)
    return () => { off = true; clearTimeout(id) }
  }, [at, measureMenu])

  const step = STEPS[at]
  const last = at === STEPS.length - 1
  const next = () => (last ? onDone() : setAt(at + 1))
  // A step with nothing to point at (another kind of screen) is skipped.
  useEffect(() => {
    if (ready && !hole) {
      if (last) onDone()
      else setAt((a) => a + 1)
    }
  }, [ready, hole, last, onDone])
  if (!ready || !hole) return null

  const pad = 6
  const h = { x: hole.x - pad, y: hole.y - pad, w: hole.width + pad * 2, hh: hole.height + pad * 2 }
  const below = h.y + h.hh + 260 < height - insets.bottom
  const cardTop = below ? h.y + h.hh + 16 : undefined
  const cardBottom = below ? undefined : height - h.y + 16
  const arrowLeft = Math.max(24, Math.min(width - 56, h.x + h.w / 2 - 9 - 16))
  // A round button gets a circle, anything else a rounded box.
  const r = Math.abs(h.w - h.hh) < 8 ? Math.min(h.w, h.hh) / 2 : Math.min(20, h.w / 2, h.hh / 2)
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDone} statusBarTranslucent>
      {/* The scrim with a hole where the thing is. */}
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Path d={scrimWithHole(h.x, h.y, h.w, h.hh, r)} fill="rgba(10,8,14,0.42)" fillRule="evenodd" />
      </Svg>
      <View
        pointerEvents="none"
        style={[styles.abs, { left: h.x, top: h.y, width: h.w, height: h.hh, borderRadius: r, borderWidth: 4, borderColor: "#8AD6A2" }]}
      />
      <View
        accessibilityViewIsModal
        style={[styles.tip, { backgroundColor: sheet, top: cardTop, bottom: cardBottom }]}
      >
        <View style={[styles.arrow, { backgroundColor: sheet, left: arrowLeft }, below ? { top: -9 } : { bottom: -9 }]} />
        <Kicker color={t.mintDeep}>{`New · ${at + 1} of ${STEPS.length}`}</Kicker>
        <Text style={[styles.tipTitle, { color: t.ink }]} accessibilityRole="header">{step.title}</Text>
        <Text style={[styles.tipBody, { color: t.ink }]}>{step.body}</Text>
        <View style={styles.tipRow}>
          <Pressable onPress={onDone} hitSlop={8} accessibilityRole="button" style={{ height: 44, justifyContent: "center" }}>
            <Text style={[styles.skip, { color: t.ink }]}>Skip</Text>
          </Pressable>
          <Pressable
            onPress={next}
            accessibilityRole="button"
            style={({ pressed }) => [styles.next, { backgroundColor: t.ink }, pressed && { opacity: 0.85 }]}
          >
            <Text style={[styles.nextText, { color: t.paper }]}>{last ? "Got it" : "Next"}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  )
}

/** The whole screen minus a rounded box (even-odd fill). */
function scrimWithHole(x: number, y: number, w: number, h: number, r: number) {
  const a = (tx: number, ty: number) => `A${r} ${r} 0 0 1 ${tx} ${ty}`
  return (
    "M-50 -50H5000V5000H-50Z " +
    `M${x + r} ${y}H${x + w - r}${a(x + w, y + r)}V${y + h - r}${a(x + w - r, y + h)}H${x + r}${a(x, y + h - r)}V${y + r}${a(x + r, y)}Z`
  )
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  card: { position: "absolute", left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, paddingBottom: 26 },
  handle: { width: 40, height: 5, borderRadius: 3, alignSelf: "center", marginBottom: 18 },
  body: { fontFamily: font.body, fontSize: 18, lineHeight: 25, marginTop: 10, marginBottom: 14 },
  tip: {
    position: "absolute", left: 16, right: 16, paddingTop: 18, paddingHorizontal: 18, paddingBottom: 14, borderRadius: 24,
    shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 18 }, elevation: 8,
  },
  arrow: { position: "absolute", width: 18, height: 18, transform: [{ rotate: "45deg" }] },
  tipTitle: { fontFamily: font.title, fontSize: 28, lineHeight: 30, marginTop: 6, textTransform: "uppercase" },
  tipBody: { fontFamily: font.body, fontSize: 16, lineHeight: 23, marginTop: 8 },
  tipRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 },
  skip: { fontFamily: font.bold, fontSize: 15, textDecorationLine: "underline" },
  next: { height: 44, paddingHorizontal: 20, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  nextText: { fontFamily: font.bold, fontSize: 16 },
})
