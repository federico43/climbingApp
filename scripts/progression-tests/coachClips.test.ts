// Tests for the clips a coach adds for an athlete (utils/coachClips.ts). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/coachClips.test.ts

import assert from "node:assert/strict"
import { addedByCoach, clipNameOf, nameChoices, tooLong, visibleToAthlete, WRITE_NAME } from "@/utils/coachClips"
import { EMPTY_LIST, parseProjectList } from "@/utils/projects"

const clip = ($id: string, key: string) => ({ $id, userId: "ath", key });
{
  const own = clip("own", "videos/ath/1-ab.mp4")
  const coach = clip("coach", "videos/coach/2-cd.mp4")
  assert.equal(addedByCoach(own), false)
  assert.equal(addedByCoach(coach), true)
  // An id that only starts like the athlete's is someone else's.
  assert.equal(addedByCoach(clip("x", "videos/ath2/1.mp4")), true)
  // Unknown shapes count as the athlete's own: never hidden from them.
  assert.equal(addedByCoach(clip("x", "")), false)
  assert.equal(addedByCoach(clip("x", "old-file.mp4")), false)
  assert.equal(addedByCoach({ ...own, key: undefined as unknown as string }), false)

  // Hidden until there's feedback on it (or while feedback hasn't loaded).
  assert.deepEqual(visibleToAthlete([own, coach], new Set()).map((c) => c.$id), ["own"])
  assert.deepEqual(visibleToAthlete([own, coach], new Set(["own"])).map((c) => c.$id), ["own"])
  assert.deepEqual(visibleToAthlete([own, coach], new Set(["coach"])).map((c) => c.$id), ["own", "coach"])
}
{
  assert.equal(tooLong(180_000), false)
  assert.equal(tooLong(180_300), false)
  assert.equal(tooLong(181_000), true)
  assert.equal(tooLong(null), false)
  assert.equal(tooLong(undefined), false)
}
{
  const list = parseProjectList({
    v: 2,
    projects: [
      { id: "p1", name: "Black overhang", colour: "black", wall: "overhang", sessions: [] },
      { id: "p2", name: "Old one", colour: "blue", wall: "slab", sessions: [], topped: 1_700_000_000_000 },
    ],
  })
  // Open projects only, then the coach's own name.
  assert.deepEqual(nameChoices(list).map((c) => c.key), ["p1", WRITE_NAME])
  assert.deepEqual(nameChoices(EMPTY_LIST).map((c) => c.key), [WRITE_NAME])

  assert.deepEqual(clipNameOf(list, "p1", "ignored"), { projectId: "p1", projectName: "Black overhang", grade: "black" })
  assert.deepEqual(clipNameOf(list, WRITE_NAME, "  Yellow dyno "), { projectName: "Yellow dyno" })
  assert.deepEqual(clipNameOf(list, WRITE_NAME, "   "), {})
  assert.deepEqual(clipNameOf(list, null, "typed, then unpicked"), {})
  assert.equal(clipNameOf(list, WRITE_NAME, "x".repeat(80)).projectName?.length, 30)
}

console.log("coachClips: all tests passed")
