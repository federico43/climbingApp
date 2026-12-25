import { colourName, homeProjects, MAX_NAME, type ProjectList } from "@/utils/projects"

// Clips a coach adds for an athlete (Federico, 2026-12-25): videos the
// athlete sent another way (WhatsApp…), uploaded from the coach's phone to
// give feedback on. Pure: no React Native imports. Tested in
// scripts/progression-tests/coachClips.test.ts.

export const MAX_COACH_CLIP_SEC = 180

export interface ClipOwner {
  $id: string
  userId: string
  key: string
}

// A clip's file is stored under whoever uploaded it (videos/<user id>/…, set
// by functions/videoPresign), so a clip the coach added is one that isn't
// under its athlete's id. A key of any other shape counts as the athlete's.
export function addedByCoach(clip: ClipOwner): boolean {
  const uploader = /^videos\/([^/]+)\/./.exec(clip.key ?? "")?.[1]
  return !!uploader && uploader !== clip.userId
}

// The athlete doesn't see a clip their coach added until its feedback is
// there. `withFeedback`: ids of the clips with feedback; while that isn't
// known yet, pass an empty set and those clips stay hidden.
export function visibleToAthlete<C extends ClipOwner>(clips: C[], withFeedback: ReadonlySet<string>): C[] {
  return clips.filter((c) => !addedByCoach(c) || withFeedback.has(c.$id))
}

// Whether a picked video is over the limit. Unknown length passes.
export function tooLong(durationMs: number | null | undefined): boolean {
  // Half a second of slack: a clip trimmed to 3:00 can report 3:00.2.
  return durationMs != null && Number.isFinite(durationMs) && durationMs > MAX_COACH_CLIP_SEC * 1000 + 500
}

export const WRITE_NAME = "write"

export interface NameChoice { key: string; label: string; dot?: string }

// "What are they climbing?": the athlete's open projects, last worked on
// first, then a name of the coach's own.
export function nameChoices(list: ProjectList): NameChoice[] {
  return [
    ...homeProjects(list).map((p) => ({ key: p.id, label: p.name || colourName(p.colour), dot: p.hex })),
    { key: WRITE_NAME, label: "Write a name" },
  ]
}

export interface ClipName { projectId?: string; projectName?: string; grade?: string }

// What the picked choice saves with the clip. Nothing picked, or an empty
// name: no name.
export function clipNameOf(list: ProjectList, choice: string | null, written: string): ClipName {
  if (choice === WRITE_NAME) {
    const name = written.trim().slice(0, MAX_NAME)
    return name ? { projectName: name } : {}
  }
  const project = homeProjects(list).find((p) => p.id === choice)
  if (!project) return {}
  return {
    projectId: project.id,
    projectName: project.name || colourName(project.colour),
    ...(project.colour ? { grade: project.colour } : {}),
  }
}
