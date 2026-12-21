import { CreateSequenceModal } from "@/components/AthleteSequenceCreator"
import { OutlineButton } from "@/components/home/day/parts"
import { Mono, Options, StartBar, TextField, usePaper } from "@/components/paper"
import { HoldDot, PaperRow, SettingHelp, SettingName } from "@/components/paper/PaperRows"
import { createSprayWall, uploadPhoto, type SprayWallRow } from "@/services/BoulderGraphService"
import { createGym, listSharedGyms, saveMyGym, updateGym, type Gym } from "@/services/gyms"
import { makeAndUploadPreview } from "@/services/wallPhotos"
import { font } from "@/theme/paper/tokens"
import { MAX_SCALE_STEPS, MIN_SCALE_STEPS, SCALE_KEYS } from "@/utils/boulderColours"
import {
  flashOnScale, GYM_NAME_MAX, GYM_SWATCHES, gymProblem, nextSwatch, SOUL_COLOURS, SOUL_GYM_ID, SOUL_GYM_NAME, type GymColour,
} from "@/utils/gymScale"
import { getGymState, setMyGym } from "@/utils/gymStore"
import { Ionicons } from "@expo/vector-icons"
import * as ImagePicker from "expo-image-picker"
import { useEffect, useState } from "react"
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native"
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context"

// "Set up your gym" (docs/own-gym.md, canvas https://claude.ai/artifact/1RHqC47CGptntBtQSDnEjK,
// Federico 2026-12-21): opened from the task on Today (or Settings › My gym).
//   1 Colours: pick a gym someone already set up (or Soul's), or build one:
//     its name, 2–8 colours easiest first, and your flash level on it.
//   2 Spray wall (optional): a photo of it, straight on, and its name.
//   3 First sequence (optional): the sequence builder on that wall.
// A full-screen page with its own safe area (a Modal is its own window).
// Saves no session: it's a one-time setup, not a workout.

type Step = "pick" | "build" | "wall" | "done"

export interface GymSetupProps {
  visible: boolean
  userId: string
  // The athlete's flash level now (kept by position on the new gym).
  flash: string | null
  // Edit this gym's name and colours (its owner, from Settings › My gym).
  edit?: Gym | null
  // With edit: the coach editing any gym (Settings › Gyms). Saves only the
  // gym, not the coach's own gym or flash level.
  admin?: boolean
  // Only the wall step (Settings › My gym › Add a wall).
  wallOnly?: Gym | null
  onClose: () => void
  // After the gym is saved (any step after that may still follow).
  onSaved?: () => void
}

const START_COLOURS: GymColour[] = [
  GYM_SWATCHES[0], GYM_SWATCHES[1], GYM_SWATCHES[3], GYM_SWATCHES[5],
].map((s) => ({ name: s.name, swatch: s.swatch }))

export function GymSetup(props: GymSetupProps) {
  return (
    <Modal visible={props.visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={props.onClose}>
      <SafeAreaProvider>
        {props.visible && <SetupPages {...props} />}
      </SafeAreaProvider>
    </Modal>
  )
}

function SetupPages({ userId, flash, edit, admin, wallOnly, onClose, onSaved }: GymSetupProps) {
  const t = usePaper()
  const insets = useSafeAreaInsets()
  // The wall's picture: as wide as the page, centred when it's capped by height.
  const { width: winW } = useWindowDimensions()
  const pageW = Math.min(winW, 640) - 32
  const fit = (ratio: number, maxH: number) => {
    const h = Math.min(pageW / ratio, maxH)
    return { width: Math.round(h * ratio), height: Math.round(h) }
  }
  const adminEdit = !!(admin && edit)
  const [step, setStep] = useState<Step>(wallOnly ? "wall" : edit ? "build" : "pick")
  const [gyms, setGyms] = useState<Gym[] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [name, setName] = useState(edit?.name ?? "")
  const [colours, setColours] = useState<GymColour[]>(edit?.colours ?? START_COLOURS)
  const [openSwatch, setOpenSwatch] = useState<number | null>(null)
  const [myFlash, setMyFlash] = useState<string | null>(null)
  const [gym, setGym] = useState<Gym | null>(wallOnly ?? edit ?? null)
  const [photo, setPhoto] = useState<{ uri: string; w?: number; h?: number } | null>(null)
  const [wallName, setWallName] = useState("Spray wall")
  const [wall, setWall] = useState<SprayWallRow | null>(null)
  const [saving, setSaving] = useState(false)
  const [building, setBuilding] = useState(false)

  useEffect(() => {
    if (step !== "pick" || gyms) return
    listSharedGyms().then(setGyms).catch(() => setGyms([]))
  }, [step, gyms])

  // The scale being picked on, for the flash level.
  const pickedGym = picked && picked !== SOUL_GYM_ID ? gyms?.find((g) => g.id === picked) ?? null : null
  const scale = step === "build" ? colours : picked === SOUL_GYM_ID ? SOUL_COLOURS : pickedGym?.colours ?? []
  useEffect(() => {
    setMyFlash((f) => (f && (SCALE_KEYS as readonly string[]).indexOf(f) < scale.length ? f : flashOnScale(flash, scale.length)))
  }, [scale.length, flash])

  const stepNo = step === "pick" || step === "build" ? 1 : step === "wall" ? 2 : 3
  const problem = step === "build" ? gymProblem(name, colours) : null

  async function saveColours() {
    if (saving) return
    setSaving(true)
    try {
      if (step === "build") {
        if (problem) return
        const saved = edit ? await updateGym(edit.id, name, colours) : await createGym(name, colours, userId)
        if (adminEdit) {
          // The coach's phone climbs there too (testing): show the new colours.
          if (getGymState().gymId === saved.id) setMyGym(saved)
          onSaved?.()
          return onClose()
        }
        await saveMyGym(userId, saved.id, flashOnScale(myFlash, saved.colours.length))
        setMyGym(saved)
        setGym(saved)
        onSaved?.()
        if (edit) return onClose()
        setStep("wall")
      } else if (picked === SOUL_GYM_ID) {
        await saveMyGym(userId, SOUL_GYM_ID, myFlash)
        setMyGym(null)
        onSaved?.()
        onClose()
      } else if (pickedGym) {
        await saveMyGym(userId, pickedGym.id, myFlash)
        setMyGym(pickedGym)
        setGym(pickedGym)
        onSaved?.()
        setStep("wall")
      }
    } catch (e: any) {
      Alert.alert("Couldn't save your gym", `${e?.message ?? "Unknown error"}\n\nCheck your connection and try again.`)
    } finally {
      setSaving(false)
    }
  }

  async function takePhoto(fromLibrary: boolean) {
    const perm = fromLibrary
      ? await ImagePicker.requestMediaLibraryPermissionsAsync()
      : await ImagePicker.requestCameraPermissionsAsync()
    if (!perm.granted) {
      Alert.alert("Permission needed", fromLibrary ? "Allow photo access to pick the wall's picture." : "Allow camera access to take the wall's picture.")
      return
    }
    const opts = { mediaTypes: ["images"] as ImagePicker.MediaType[], allowsEditing: false, quality: 0.85 }
    const result = fromLibrary ? await ImagePicker.launchImageLibraryAsync(opts) : await ImagePicker.launchCameraAsync(opts)
    const asset = result.canceled ? null : result.assets[0]
    if (asset) setPhoto({ uri: asset.uri, w: asset.width, h: asset.height })
  }

  async function saveWall() {
    if (!photo || !gym || saving) return
    setSaving(true)
    try {
      const [cloudUri, previewUri] = await Promise.all([uploadPhoto(photo.uri), makeAndUploadPreview(photo.uri)])
      const row = await createSprayWall(wallName.trim() || "Spray wall", cloudUri, photo.w, photo.h, previewUri, { gymId: gym.id, ownerId: userId })
      setWall(row)
      onSaved?.()
      setStep("done")
    } catch (e: any) {
      Alert.alert("Couldn't save the wall", `${e?.message ?? "Unknown error"}\n\nCheck your connection and try again.`)
    } finally {
      setSaving(false)
    }
  }

  function back() {
    if (step === "build" && !edit) return setStep("pick")
    if (step === "pick" || step === "build" || wallOnly) return onClose()
    // The gym is saved by now: back from the wall closes; from done, back to the wall.
    if (step === "wall") return onClose()
    setStep("wall")
  }

  const title = adminEdit ? "Edit gym" : edit ? "Your gym" : wallOnly ? "Add a wall" : "Set up your gym"
  const showSegments = !edit && !wallOnly

  // ─── Pages ────────────────────────────────────────────────────────────────

  const pickPage = (
    <>
      <Hero text={"Your gym's\ncolours"} />
      <SettingHelp>Is your gym already here? Pick it. Otherwise build it in a minute.</SettingHelp>
      <Mono style={{ marginTop: 22 }}>Gyms already set up</Mono>
      {gyms === null ? (
        <ActivityIndicator style={{ marginTop: 20 }} color={t.mintDeep} />
      ) : (
        <View style={{ marginTop: 4 }}>
          {[{ id: SOUL_GYM_ID, name: SOUL_GYM_NAME, colours: SOUL_COLOURS }, ...gyms].map((g, i) => (
            <PaperRow
              key={g.id}
              first={i === 0}
              name={g.name}
              left={<Ionicons name={picked === g.id ? "radio-button-on" : "radio-button-off"} size={22} color={t.ink} />}
              right={<Dots colours={g.colours} />}
              onPress={() => setPicked(g.id)}
              chevron={false}
              accessibilityLabel={`${g.name}, ${g.colours.map((c) => c.name).join(", ")}`}
            />
          ))}
          <PaperRow name="My gym isn't here" line="Build it: its name and colours." onPress={() => setStep("build")} right={<Ionicons name="add" size={22} color={t.ink} />} chevron={false} />
        </View>
      )}
      {!!picked && scale.length > 0 && <FlashPick scale={scale} value={myFlash} onChange={setMyFlash} gymName={picked === SOUL_GYM_ID ? SOUL_GYM_NAME : pickedGym?.name ?? ""} />}
    </>
  )

  const buildPage = (
    <>
      <TextField label="Gym name" value={name} onChangeText={setName} placeholder="The gym you go to" maxLength={GYM_NAME_MAX} style={{ marginTop: 6 }} />
      <SettingName style={{ marginTop: 22 }}>Colours, easiest to hardest</SettingName>
      <SettingHelp>{`${MIN_SCALE_STEPS} to ${MAX_SCALE_STEPS}. The order is the difficulty: use the arrows to move one. Tap a dot to change its colour.`}</SettingHelp>
      {!!edit && <SettingHelp style={{ marginTop: 6 }}>{"Levels go by place: whoever is on the 3rd colour stays on the 3rd, whatever it's called."}</SettingHelp>}
      <View style={{ marginTop: 12 }}>
        {colours.map((c, i) => (
          <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: t.hairline, paddingVertical: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Text style={{ fontFamily: font.mono, fontSize: 10.5, color: t.muted, width: 20 }}>{String(i + 1).padStart(2, "0")}</Text>
              <Pressable onPress={() => setOpenSwatch(openSwatch === i ? null : i)} accessibilityRole="button" accessibilityLabel={`Colour of ${c.name || `step ${i + 1}`}`} hitSlop={8}>
                <HoldDot color={c.swatch} size={22} ring={openSwatch === i} />
              </Pressable>
              <TextField
                value={c.name}
                onChangeText={(v) => setColours((cs) => cs.map((x, j) => (j === i ? { ...x, name: v } : x)))}
                placeholder="Name"
                maxLength={30}
                style={{ flex: 1 }}
                accessibilityLabel={`Name of colour ${i + 1}`}
              />
              <IconBtn icon="chevron-up" label="Move up" disabled={i === 0} onPress={() => setColours((cs) => swap(cs, i, i - 1))} />
              <IconBtn icon="chevron-down" label="Move down" disabled={i === colours.length - 1} onPress={() => setColours((cs) => swap(cs, i, i + 1))} />
              <IconBtn icon="close" label="Remove" disabled={colours.length <= MIN_SCALE_STEPS} onPress={() => { setOpenSwatch(null); setColours((cs) => cs.filter((_, j) => j !== i)) }} />
            </View>
            {openSwatch === i && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingTop: 12, paddingLeft: 30 }}>
                {GYM_SWATCHES.map((s) => (
                  <Pressable
                    key={s.swatch}
                    onPress={() => {
                      setColours((cs) => cs.map((x, j) => (j === i ? { name: x.name || s.name, swatch: s.swatch } : x)))
                      setOpenSwatch(null)
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={s.name}
                    hitSlop={6}
                  >
                    <HoldDot color={s.swatch} size={28} ring={s.swatch === c.swatch} />
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        ))}
      </View>
      {colours.length < MAX_SCALE_STEPS && (
        <Pressable onPress={() => { const s = nextSwatch(colours); setColours((cs) => [...cs, { name: s.name, swatch: s.swatch }]) }} accessibilityRole="button" hitSlop={8} style={{ alignSelf: "flex-start", marginTop: 10 }}>
          <Text style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: 1.3, textTransform: "uppercase", textDecorationLine: "underline", color: t.ink }}>Add a colour</Text>
        </Pressable>
      )}
      {!adminEdit && <FlashPick scale={colours} value={myFlash} onChange={setMyFlash} gymName={name.trim() || "your gym"} />}
    </>
  )

  const wallPage = (
    <>
      <Hero text={wallOnly ? "Another\nwall" : "Your\nspray wall"} />
      <SettingHelp>{wallOnly ? "Stand back, face the wall straight on, and get all of it in the picture." : "Optional. Stand back, face the wall straight on, and get all of it in the picture."}</SettingHelp>
      <View style={{ marginTop: 16, borderRadius: 14, overflow: "hidden", backgroundColor: t.mode === "dark" ? "#1F1B26" : "#2B2733", alignSelf: "center", alignItems: "center", justifyContent: "center", ...(photo?.w && photo?.h ? fit(photo.w / photo.h, 420) : { width: pageW, height: Math.min(Math.round(pageW * 4 / 3), 420) }) }}>
        {photo ? (
          <Image source={{ uri: photo.uri }} style={{ width: "100%", height: "100%" }} resizeMode="contain" accessibilityLabel="Your wall's picture" />
        ) : (
          <View style={{ position: "absolute", top: 16, left: 16, right: 16, bottom: 16, borderWidth: 2, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.5)", borderRadius: 6, alignItems: "center", justifyContent: "flex-end", paddingBottom: 12 }}>
            <Text style={{ fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.3, textTransform: "uppercase", color: "#E8E4EE" }}>Whole wall inside the frame</Text>
          </View>
        )}
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        <OutlineButton label={photo ? "Take it again" : "Take photo"} icon="camera" onPress={() => takePhoto(false)} style={{ flex: 1, justifyContent: "center" }} />
        <OutlineButton label="From photos" icon="images" onPress={() => takePhoto(true)} style={{ flex: 1, justifyContent: "center" }} />
      </View>
      {photo && <TextField label="Wall name" value={wallName} onChangeText={setWallName} maxLength={60} style={{ marginTop: 18 }} />}
    </>
  )

  const donePage = (
    <>
      <Hero text={"Your gym\nis ready"} />
      <SettingHelp>{`${gym?.name ?? "Your gym"} · ${gym?.colours.length ?? 0} colours · ${wall ? `wall “${wall.name}”` : "no wall yet"}. Your workouts use these colours from now on.`}</SettingHelp>
      {wall?.imageUri && (
        <Image source={{ uri: wall.previewUri || wall.imageUri }} style={{ ...fit(wall.width && wall.height ? wall.width / wall.height : 3 / 4, 360), alignSelf: "center", borderRadius: 14, marginTop: 16 }} resizeMode="cover" accessibilityLabel={`${wall.name}'s picture`} />
      )}
      <SettingHelp style={{ marginTop: 14 }}>{"A sequence is a boulder you draw on the wall's picture: start, moves, finish. Make one now, or later from Settings › New sequence."}</SettingHelp>
    </>
  )

  // ─── Footer ───────────────────────────────────────────────────────────────

  let footer: React.ReactNode = null
  if (step === "pick") {
    footer = <StartBar label={picked === SOUL_GYM_ID ? "Use Trepa's colours" : "Next · Spray wall"} sub={picked ? (myFlash ? "Colours and flash level" : "Pick your flash level") : "Pick a gym first"} disabled={!picked || !myFlash || saving} onPress={saveColours} />
  } else if (step === "build") {
    footer = <StartBar label={edit ? "Save" : "Next · Spray wall"} sub={problem ?? (myFlash || adminEdit ? `${colours.length} colours` : "Pick your flash level")} disabled={!!problem || (!myFlash && !adminEdit) || saving} onPress={saveColours} />
  } else if (step === "wall") {
    footer = (
      <View style={{ gap: 10 }}>
        <StartBar label="Save the wall" sub={photo ? wallName.trim() || "Spray wall" : "Take the picture first"} disabled={!photo || saving} onPress={saveWall} />
        {!wallOnly && <SkipLink label="Skip, I'll add it later" onPress={() => setStep("done")} />}
      </View>
    )
  } else {
    footer = (
      <View style={{ gap: 10 }}>
        {wall && <StartBar label="Make a first sequence" sub={wall.name} onPress={() => setBuilding(true)} />}
        <SkipLink label={wall ? "Finish, I'll do it later" : "Finish"} onPress={onClose} />
      </View>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.paper, paddingTop: insets.top }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, height: 44 }}>
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={{ flexDirection: "row", alignItems: "center", minWidth: 70 }}>
          <Ionicons name="chevron-back" size={20} color={t.ink} />
          <Text style={{ fontFamily: font.bold, fontSize: 15, color: t.ink }}>Back</Text>
        </Pressable>
        <Mono>{showSegments ? `${title} · ${stepNo} of 3` : title}</Mono>
        <View style={{ minWidth: 70 }} />
      </View>
      {showSegments && (
        <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 16, marginTop: 2 }}>
          {[1, 2, 3].map((n) => <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: n <= stepNo ? t.ink : t.rail }} />)}
        </View>
      )}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 24, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
          {step === "pick" ? pickPage : step === "build" ? buildPage : step === "wall" ? wallPage : donePage}
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12), maxWidth: 640, width: "100%", alignSelf: "center" }}>
          {saving ? <ActivityIndicator style={{ marginBottom: 8 }} color={t.mintDeep} /> : null}
          {footer}
        </View>
      </KeyboardAvoidingView>
      <CreateSequenceModal
        visible={building}
        athleteId={userId}
        onClose={() => setBuilding(false)}
        onSaved={() => { setBuilding(false); onClose() }}
      />
    </View>
  )
}

function Hero({ text }: { text: string }) {
  const t = usePaper()
  return (
    <Text style={{ fontFamily: font.black, fontSize: 44, lineHeight: 42, textTransform: "uppercase", color: t.ink, marginBottom: 8 }} accessibilityRole="header">
      {text}
    </Text>
  )
}

function Dots({ colours }: { colours: GymColour[] }) {
  return (
    <View style={{ flexDirection: "row", gap: 4, maxWidth: 140, flexWrap: "wrap", justifyContent: "flex-end" }}>
      {colours.map((c, i) => <HoldDot key={i} color={c.swatch} size={12} />)}
    </View>
  )
}

function FlashPick({ scale, value, onChange, gymName }: { scale: GymColour[]; value: string | null; onChange: (v: string) => void; gymName: string }) {
  return (
    <View style={{ marginTop: 22 }}>
      <SettingName>Your flash level</SettingName>
      <SettingHelp>{`The ${gymName} colour you flash most of the time.`}</SettingHelp>
      <Options
        label="Your flash level"
        style={{ marginTop: 12 }}
        columns={scale.length > 4 ? 3 : scale.length}
        options={scale.map((c, i) => ({ key: SCALE_KEYS[i] as string, label: c.name || `Colour ${i + 1}`, dot: c.swatch }))}
        value={value}
        onChange={onChange}
      />
    </View>
  )
}

function IconBtn({ icon, label, onPress, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={{ width: 32, height: 44, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.25 : 1 }}>
      <Ionicons name={icon} size={20} color={t.ink} />
    </Pressable>
  )
}

function SkipLink({ label, onPress }: { label: string; onPress: () => void }) {
  const t = usePaper()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={{ alignSelf: "center", paddingVertical: 8 }}>
      <Text style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: 1.3, textTransform: "uppercase", textDecorationLine: "underline", color: t.ink }}>{label}</Text>
    </Pressable>
  )
}

function swap<T>(list: T[], a: number, b: number): T[] {
  if (b < 0 || b >= list.length) return list
  const next = [...list]
  ;[next[a], next[b]] = [next[b], next[a]]
  return next
}
