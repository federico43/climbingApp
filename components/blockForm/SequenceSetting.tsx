import { Options } from "@/components/paper/Options"
import type { PlacedHold } from "@/components/SprayWallBuilder"
import { SprayWallViewer } from "@/components/SprayWallViewer"
import { RoutePickerSheet } from "@/components/workoutBlocks"
import { getSprayRoute, type SprayRouteRow, type SprayWallRow } from "@/services/BoulderGraphService"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { font } from "@/theme/paper/tokens"
import { availableVariations, parseVariations, VARIATION_LABEL, type VariationKey } from "@/utils/sequenceVariations"
import { isSprayBlock } from "@/utils/sprayBlocks"
import { Ionicons } from "@expo/vector-icons"
import React, { useEffect, useState } from "react"
import { Modal, Pressable, Text, View } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import { PillButton, Setting } from "./controls"
import type { BlockFormState, ChosenRoute } from "./useBlockForm"

// A sequence of the spray wall in the form: chosen from the list (or made
// there), shown with its holds, looked at full screen, changed or removed.

const WALL = require("@/assets/images/spraywall.jpg")

interface RouteFields {
  routeId?: string
  routeName?: string
  routeHolds?: string
  startingVariation?: VariationKey
  wallImageUri?: string
  wallWidth?: number
  wallHeight?: number
}

export const NO_SEQUENCE: RouteFields = {
  routeId: "", routeName: "", routeHolds: "", startingVariation: undefined, wallImageUri: undefined, wallWidth: undefined, wallHeight: undefined,
}

export function holdsOf(b: RouteFields): PlacedHold[] {
  try { return JSON.parse(b.routeHolds || "[]") } catch { return [] }
}
export function wallOf(b: RouteFields): { imageSource: any; naturalSize: { w: number; h: number } | null } {
  return {
    imageSource: b.wallImageUri ? { uri: b.wallImageUri } : WALL,
    naturalSize: b.wallWidth && b.wallHeight ? { w: b.wallWidth, h: b.wallHeight } : null,
  }
}

const routeOf = (row: SprayRouteRow): ChosenRoute => ({ id: row.$id, level: row.level ?? null, versions: parseVariations(row) })

export function SequenceSetting({ f, none, some, optional, first }: {
  f: BlockFormState
  /** What happens without one, and with one. */
  none: string
  some: string
  optional?: boolean
  first?: boolean
}) {
  const b = f.block as RouteFields & { type: string }
  const chosen = !!b.routeId
  const [picking, setPicking] = useState(false)

  // Its level and which versions it has (Easier / Original / Harder): just
  // picked, or read when the block already came with one.
  const { route, setRoute } = f
  const id = b.type === "sequence" ? b.routeId : undefined
  useEffect(() => {
    if (!id || route?.id === id) return
    let live = true
    getSprayRoute(id)
      .then((row) => { if (live) setRoute(routeOf(row)) })
      .catch(() => { /* only the original is offered */ })
    return () => { live = false }
  }, [id, route?.id, setRoute])
  // The spray-wall blocks always start on the original.
  const starts = id && route?.id === id && !isSprayBlock(f.finished) ? availableVariations(route.versions) : []

  function pick(route: SprayRouteRow, wall: SprayWallRow | null) {
    setRoute(routeOf(route))
    f.update({
      ...NO_SEQUENCE,
      routeId: route.$id, routeName: route.name, routeHolds: route.holds,
      ...(b.type === "sequence" ? { startingVariation: "original" } : {}),
      ...(wall?.imageUri ? { wallImageUri: wall.imageUri } : {}),
      ...(wall?.width && wall?.height ? { wallWidth: wall.width, wallHeight: wall.height } : {}),
    })
    setPicking(false)
  }

  return (
    <>
      <Setting
        first={first}
        title="Sequence"
        optional={optional}
        help={chosen ? some : none}
        control={<PillButton label={chosen ? "Change" : "Choose"} accessibilityLabel={chosen ? "Change the sequence" : "Choose a sequence"} onPress={() => setPicking(true)} />}
      >
        {chosen && <ChosenSequence b={b} onRemove={() => f.update({ ...NO_SEQUENCE })} />}
      </Setting>
      {starts.length > 1 && (
        <Setting title="Starting difficulty" help="The versions this sequence has.">
          <Options
            label="Starting difficulty"
            options={starts.map((k) => ({ key: k, label: VARIATION_LABEL[k] }))}
            value={b.startingVariation ?? "original"}
            onChange={(k) => f.update({ startingVariation: k })}
            style={{ marginTop: 12 }}
          />
        </Setting>
      )}
      <RoutePickerSheet visible={picking} onClose={() => setPicking(false)} onSelect={pick} />
    </>
  )
}

function ChosenSequence({ b, onRemove }: { b: RouteFields; onRemove: () => void }) {
  const t = usePaper()
  const [open, setOpen] = useState(false)
  const holds = holdsOf(b)
  const wall = wallOf(b)
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, padding: 8, borderWidth: 1.5, borderColor: t.ink, borderRadius: 16 }}>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`See ${b.routeName || "the sequence"} on the wall`}
        style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 }}
      >
        <View pointerEvents="none" style={{ width: 104, height: 76, borderRadius: 10, overflow: "hidden" }}>
          <SprayWallViewer {...wall} holds={holds} interactive={false} previewWidth={320} style={{ flex: 1 }} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontFamily: font.bold, fontSize: 15, lineHeight: 20, color: t.ink }}>{b.routeName || "Sequence"}</Text>
          <Text style={{ fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.textMuted }}>{`${holds.length} hold${holds.length === 1 ? "" : "s"} · See it`}</Text>
        </View>
      </Pressable>
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remove the sequence" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="close" size={20} color={t.ink} />
      </Pressable>

      <Modal visible={open} animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)}>
        <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: t.paper }}>
            <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 }}>
              <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="close" size={24} color={t.ink} />
              </Pressable>
              <Text numberOfLines={1} style={{ flex: 1, textAlign: "center", fontFamily: font.bold, fontSize: 16, lineHeight: 20, color: t.ink }}>{b.routeName || "Sequence"}</Text>
              <View style={{ width: 44 }} />
            </View>
            {open && <SprayWallViewer {...wall} holds={holds} style={{ flex: 1 }} freeGesture previewWidth={1200} />}
            <Text style={{ paddingVertical: 12, textAlign: "center", fontFamily: font.body, fontSize: 13, lineHeight: 18, color: t.textMuted }}>Pinch or double-tap to zoom</Text>
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </View>
  )
}
