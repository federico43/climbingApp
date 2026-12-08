import { Body, Card, Mono, PosterHeadline, StartBar, Stepper, TextField } from "@/components/paper"
import { Chip, LinkText } from "@/components/project/GuideParts"
import { BoulderLevelOptions } from "@/utils/boulderColours"
import { DEFAULT_MOVES, MAX_MOVES, MAX_NAME, MIN_MOVES, moveWords, projectTitle, type ParkedProject } from "@/utils/projectGuide"
import { WALLS } from "@/utils/routeExploration"
import { useState } from "react"
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native"

// A new project (canvas P2): the colour, the wall, about how many moves
// (the start counts as one) and, if they like, a name. Or back to one of the
// projects they parked.

export interface SetupResult { colour: string; wall: string; moves: number; name: string }

export function ProjectSetup({ defaultColour, parked, onStart, onPickParked, onBack }: {
  defaultColour: string
  parked: ParkedProject[]
  onStart: (r: SetupResult) => void
  onPickParked: (p: ParkedProject) => void
  onBack?: () => void
}) {
  const [colour, setColour] = useState(defaultColour)
  const [wall, setWall] = useState("")
  const [moves, setMoves] = useState(DEFAULT_MOVES)
  const [name, setName] = useState("")

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {onBack && <LinkText label="Back" icon="chevron-back" onPress={onBack} />}
        <Mono>Project bouldering</Mono>
        <PosterHeadline size={64}>New project</PosterHeadline>
        <Body muted size={15} style={{ lineHeight: 21 }}>
          One boulder you can&apos;t do yet, to work over several sessions.
        </Body>

        <Card style={{ gap: 12 }}>
          <Mono>Colour</Mono>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {BoulderLevelOptions.map((o) => (
              <Chip key={o.value} label={o.label} dot={o.color} on={colour === o.value} onPress={() => setColour(o.value)} />
            ))}
          </View>
          <Mono style={{ marginTop: 6 }}>Wall</Mono>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {WALLS.map((w) => (
              <Chip key={w.key} label={w.label} on={wall === w.key} onPress={() => setWall(wall === w.key ? "" : w.key)} />
            ))}
          </View>
        </Card>

        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Mono>Moves, about</Mono>
              <Body muted size={13.5} style={{ marginTop: 4 }}>The start counts as one. A guess is fine.</Body>
            </View>
            <Stepper value={moves} onChange={setMoves} min={MIN_MOVES} max={MAX_MOVES} label="Moves" />
          </View>
          <TextField
            label="Name · optional"
            value={name}
            onChangeText={(v) => setName(v.slice(0, MAX_NAME))}
            placeholder="e.g. Blue cave"
            returnKeyType="done"
          />
        </Card>

        {parked.length > 0 && (
          <View style={{ gap: 8 }}>
            <Mono>Or go back to</Mono>
            {parked.map((p) => {
              const stuck = p.moves.findIndex((m) => m === "stuck")
              return (
                <Card key={p.project.id} style={{ paddingVertical: 12 }}>
                  <LinkText
                    muted={false}
                    icon="arrow-undo"
                    label={`${projectTitle(p.project)}${stuck >= 0 ? ` · ${moveWords(stuck)} left` : p.last?.sent ? " · sent" : ""}`}
                    onPress={() => onPickParked(p)}
                  />
                </Card>
              )
            })}
          </View>
        )}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, backgroundColor: "transparent" }}>
        <StartBar
          label="Start project"
          sub={colour ? `${projectTitle({ name: name.trim(), colour, wall })} · ${moves} moves` : "Pick the colour"}
          disabled={!colour}
          onPress={() => onStart({ colour, wall, moves, name: name.trim() })}
        />
      </View>
    </KeyboardAvoidingView>
  )
}
