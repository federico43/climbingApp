import type { Block } from "@/components/workoutBlocks"
import type { BlockRow } from "@/services/BoulderGraphService"
import { blockMinutes } from "@/utils/builderSpine"
import {
  extrasOf, finishedBlock, hasChanges, minutesAreExact, momentOf, momentsOf, sameName, stepAtCaret, whoFor, FORM_TITLE,
  type FormExtras, type Moment,
} from "@/utils/blockForm"
import { isNetworkError } from "@/utils/network"
import type { RouteVariations } from "@/utils/sequenceVariations"
import { useMemo, useRef, useState } from "react"
import { Keyboard, type ScrollView, type TextInput } from "react-native"
import type { BlockFormRequest } from "./types"

// Everything the form knows while it's open, for both pages (the phone's and
// the Mac's): the block being written, what's off for now, what the phone
// shows, saving it and leaving without saving.

export type BlockFormState = ReturnType<typeof useBlockForm>

function saveProblem(e: any): "offline" | string {
  return isNetworkError(e) ? "offline" : e?.message || "Something went wrong."
}

/** The chosen sequence's row, once it's loaded: its level and its versions. */
export interface ChosenRoute { id: string; level: number | null; versions: RouteVariations }

export function useBlockForm({ request, athlete, flash, you = false, onLeave, onSaved }: {
  request: BlockFormRequest
  /** Whose workout it is; null: nobody in particular. */
  athlete: string | null
  /** Their flash colour; null: not set. Undefined: nobody in particular. */
  flash?: string | null
  /** The athlete is changing their own workout. */
  you?: boolean
  onLeave: () => void
  onSaved: () => void
}) {
  const { mode } = request
  const [block, setBlock] = useState<Block>(request.block)
  const [extras, setExtras] = useState<FormExtras>(() => extrasOf(request.block))
  const [saveToLibrary, setSaveToLibrary] = useState(request.canSave)
  // What the athlete's phone shows (the Mac's page).
  const [moment, setMoment] = useState<Moment>("before")
  const [step, setStep] = useState(0)
  const [route, setRoute] = useState<ChosenRoute | null>(null)
  const [nameMissing, setNameMissing] = useState(false)
  const [twin, setTwin] = useState<BlockRow | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<"offline" | string | null>(null)
  const [leaving, setLeaving] = useState(false)
  // A second press before the first one shows.
  const busy = useRef(false)
  // The minutes come back when the limit is switched on again; the text being
  // written, for where the caret is.
  const lastLimit = useRef(0)
  const written = useRef<string | null>(null)
  const nameRef = useRef<TextInput>(null)
  const scrollRef = useRef<ScrollView>(null)

  const finished = useMemo(() => finishedBlock(block, extras, mode), [block, extras, mode])
  const minutes = mode === "log" ? finished.timeLimit ?? 0 : blockMinutes(finished)
  const named = !!finished.blockName

  function show(changed: Record<string, unknown>) {
    const next = momentOf(block.type, changed, moment)
    if (next) setMoment(next)
  }
  function update(fields: Record<string, unknown>) {
    setBlock((b) => ({ ...b, ...fields }) as Block)
    show(fields)
  }
  // A number moved from what it is now (a held button fires faster than renders).
  function change(field: string, next: (b: any) => number) {
    setBlock((b) => ({ ...b, [field]: next(b) }) as Block)
    show({ [field]: true })
  }

  function rename(text: string) {
    const name = text.replace(/\n/g, " ")
    setBlock((b) => ({ ...b, blockName: name }))
    setNameMissing(false)
    setTwin(mode === "new" ? sameName(request.library(), name) : null)
  }

  function write(text: string) {
    written.current = text
    update({ description: text })
  }
  function caret(at: number) {
    setStep(stepAtCaret(written.current ?? block.description ?? "", at))
    show({ description: true })
  }

  function setLimit(on: boolean, standard: number) {
    if (!on) lastLimit.current = block.timeLimit ?? 0
    update({ timeLimit: on ? lastLimit.current || standard : 0 })
  }

  async function save() {
    if (busy.current) return
    if (!named) {
      setNameMissing(true)
      scrollRef.current?.scrollTo({ y: 0, animated: true })
      nameRef.current?.focus()
      return
    }
    busy.current = true
    Keyboard.dismiss()
    setSaving(true)
    setFailed(null)
    const toLibrary = request.canSave && saveToLibrary
    try {
      await request.onSave(finished, toLibrary)
      // Still "saving" until the page is gone, so nothing flashes or is pressed twice.
      onSaved()
    } catch (e) {
      setFailed(saveProblem(e))
      setSaving(false)
      busy.current = false
    }
  }

  const changed = saveToLibrary !== request.canSave || hasChanges(finishedBlock(request.block, extrasOf(request.block), mode), finished)
  // Back, Cancel, or Android's back button.
  function leave() {
    if (saving) return
    if (leaving) { setLeaving(false); return }
    Keyboard.dismiss()
    if (changed) setLeaving(true)
    else onLeave()
  }

  return {
    request, mode, who: whoFor(athlete, you), flash,
    title: `${mode === "edit" ? "Edit" : "New"} ${FORM_TITLE[block.type]}`,
    block, extras, finished, named, twin,
    minutes, exact: minutesAreExact(finished, mode),
    update, change, rename, write, caret, setLimit,
    setExtras: (fields: Partial<FormExtras>) => setExtras((x) => ({ ...x, ...fields })),
    saveToLibrary, setSaveToLibrary,
    moment, setMoment, step, route, setRoute,
    phoneMoment: momentsOf(finished).some((m) => m.key === moment) ? moment : "before" as const,
    nameMissing, saving, failed, save,
    leaving, leave, stay: () => setLeaving(false), discard: onLeave,
    nameRef, scrollRef,
  }
}
