import { BlockPickerModal, SCLibraryContext, type Block } from "@/components/workoutBlocks"
import { usePaper } from "@/theme/paper/PaperThemeProvider"
import { WIDE_FORM } from "@/utils/blockForm"
import React, { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react"
import { AccessibilityInfo, Animated, Modal, Pressable, StyleSheet, useWindowDimensions } from "react-native"
import { SafeAreaProvider } from "react-native-safe-area-context"
import { PhonePage } from "./PhonePage"
import type { BlockFormRequest } from "./types"
import { useBlockForm } from "./useBlockForm"
import { WidePage } from "./WidePage"

// The "New block" form (canvas "New block form redesign", 2026-12-29; rules in
// docs/design-system.md §5). The block picker says what to open
// (BlockPickerModal's onOpenForm); the page that holds the picker draws it:
// BlockFormLayer over a builder, AddBlockModal with the picker on a phone.

/** Whose workout the block goes in. */
export interface BlockFor {
  /** Their name; null: nobody in particular (a library workout). */
  athlete: string | null
  /** Their flash colour; null: not set. Left out: nobody in particular. */
  flash?: string | null
  /** The athlete is changing their own workout. */
  you?: boolean
}

interface FormProps extends BlockFor {
  /** The workout it goes in, beside the form on the Mac. */
  workout?: Block[]
  onClose: () => void
}

/** What Android's back button does while the form is open. */
interface FormHandle { back: () => void }

function BlockForm({ request, athlete, flash, you, workout, onClose, ref }: FormProps & { request: BlockFormRequest; ref?: Ref<FormHandle> }) {
  const { width } = useWindowDimensions()
  // A library block is everybody's.
  const shared = request.mode === "edit"
  const f = useBlockForm({
    request, athlete: shared ? null : athlete, flash: shared ? undefined : flash, you: !shared && you, onLeave: onClose, onSaved: onClose,
  })
  useImperativeHandle(ref, () => ({ back: f.leave }))
  const [shown] = useState(() => new Animated.Value(0))
  useEffect(() => { Animated.timing(shown, { toValue: 1, duration: 140, useNativeDriver: true }).start() }, [shown])
  return (
    <Animated.View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { opacity: shown }]}>
      {width >= WIDE_FORM && request.mode !== "log" ? <WidePage f={f} workout={workout} /> : <PhonePage f={f} />}
    </Animated.View>
  )
}

// A second click on "Add to workout" or "Back to the workout" would land on
// what's under the form: Send to Sam, or Back, which closes the workout.
const REST_MS = 500

/** Last inside a builder: the form over all of it, while there's one to show. */
export function BlockFormLayer({ request, ...form }: FormProps & { request: BlockFormRequest | null }) {
  const [last, setLast] = useState(request)
  const [resting, setResting] = useState(false)
  if (request !== last) {
    setLast(request)
    setResting(!request)
  }
  useEffect(() => {
    if (!resting) return
    const id = setTimeout(() => setResting(false), REST_MS)
    return () => clearTimeout(id)
  }, [resting])
  if (request) return <BlockForm key={request.block.id} request={request} {...form} />
  return resting ? <Pressable accessible={false} focusable={false} style={StyleSheet.absoluteFill} /> : null
}

interface PickerProps {
  /** `made`: written in the form, not picked from the library. */
  onAdd: (block: Block, made?: boolean) => void
  initialTab?: "library" | "new"
  allowSaveToLibrary?: boolean
  /** Part of a session already done: the form only asks what it was and how long. */
  log?: boolean
}

/** "Add a block" on a phone: the library and the block types full screen, and the form over them. */
export function AddBlockModal({ visible, onClose, ...rest }: PickerProps & FormProps & { visible: boolean }) {
  const page = useRef<FormHandle>(null)
  // Opens afresh every time, whatever was left behind the last one.
  const [opened, setOpened] = useState(0)
  const [was, setWas] = useState(visible)
  if (visible !== was) {
    setWas(visible)
    if (visible) setOpened((n) => n + 1)
  }
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => page.current?.back()}>
      <AddBlockPage key={opened} ref={page} onClose={onClose} {...rest} />
    </Modal>
  )
}

function AddBlockPage({ onAdd, onClose, initialTab, allowSaveToLibrary, log, ref, ...form }: PickerProps & FormProps & { ref: Ref<FormHandle> }) {
  const [request, setRequest] = useState<BlockFormRequest | null>(null)
  const open = useRef<FormHandle>(null)
  useImperativeHandle(ref, () => ({ back: () => (open.current ? open.current.back() : onClose()) }))
  // Adding closes the whole page: the form stays on it while it slides away.
  const added = useRef(false)
  const show = (next: BlockFormRequest | null) => { if (!added.current) setRequest(next) }
  return (
    // A Modal is its own window: without this its insets are 0 and the top of
    // the page sits under the status bar.
    <SafeAreaProvider>
      <SCLibraryContext.Provider value={null}>
        <BlockPickerModal
          onAdd={(block, made) => { added.current = true; onAdd(block, made) }}
          onClose={onClose}
          onOpenForm={show}
          initialTab={initialTab}
          allowSaveToLibrary={allowSaveToLibrary}
          log={log}
        />
        {request && <BlockForm key={request.block.id} ref={open} request={request} {...form} onClose={() => show(null)} />}
      </SCLibraryContext.Provider>
    </SafeAreaProvider>
  )
}

// ─── Where the new block landed ──────────────────────────────────────────────

const RING_MS = 3200
const RING_OUT_MS = 600

/** The block just made in the form, for a moment: its id, to ring it and scroll to it. */
export function useJustMade(): [string | null, (block: Block) => void] {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    if (!id) return
    const over = setTimeout(() => setId(null), RING_MS)
    return () => clearTimeout(over)
  }, [id])
  return [id, (block) => {
    setId(block.id)
    AccessibilityInfo.announceForAccessibility(`${block.blockName} added to the workout`)
  }]
}

/** A mint ring over the block it's put in, gone after a moment. */
export function NewBlockRing({ radius, outset = 0 }: { radius: number; outset?: number }) {
  const t = usePaper()
  const [shown] = useState(() => new Animated.Value(1))
  useEffect(() => {
    const fade = Animated.timing(shown, { toValue: 0, delay: RING_MS - RING_OUT_MS, duration: RING_OUT_MS, useNativeDriver: true })
    fade.start()
    return () => fade.stop()
  }, [shown])
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute", left: -outset, right: -outset, top: 0, bottom: 0, borderRadius: radius, borderWidth: 3, borderColor: t.mintDeep, opacity: shown,
      }}
    />
  )
}
