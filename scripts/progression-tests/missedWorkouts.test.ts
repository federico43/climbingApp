// Tests for the coach's "missed workout" push (functions/aiProtocol/src/missedWorkouts.js). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/missedWorkouts.test.ts

import assert from "node:assert/strict"
import { missedMessage, runMissedWorkouts, saidCantGo } from "@/functions/aiProtocol/src/missedWorkouts.js"

type Row = Record<string, any>

function fakeCtx(tables: Record<string, Row[] | null>, users: Record<string, Row>) {
  const claimed = new Set<string>()
  const pushes: { title: string; body: string; data: any }[] = []
  const unclaimed: string[] = []
  const ctx = {
    list: async (table: string, queries: any[]) => {
      const rows = tables[table]
      if (rows === null) return null
      return (rows ?? []).filter((r) => queries.every((q) => q.values.includes(r[q.attribute])))
    },
    q: { equal: (attribute: string, value: any) => ({ method: "equal", attribute, values: Array.isArray(value) ? value : [value] }) },
    getUserRow: async (id: string) => users[id] ?? null,
    pushCoaches: async (title: string, body: string, data: any) => { pushes.push({ title, body, data }) },
    claim: async (key: string) => (claimed.has(key) ? false : (claimed.add(key), true)),
    unclaim: async (key: string) => { claimed.delete(key); unclaimed.push(key) },
  }
  return { ctx, pushes, claimed, unclaimed }
}

const YESTERDAY = "2026-12-09"
const NOW = { ymd: "2026-12-10", hour: 9 }
const users = {
  ana: { $id: "ana", username: "anaBotero", role: "athlete" },
  off: { $id: "off", username: "Gone", role: "athlete", active: false },
  cant: { $id: "cant", username: "Pauli", role: "athlete", dayStatus: JSON.stringify([{ day: YESTERDAY, ref: "w-cant", status: "cant" }]) },
  short: { $id: "short", username: "Val09", role: "athlete", dayStatus: [{ day: YESTERDAY, ref: "w-short", status: "short" }] },
}
const protocol = [
  { $id: "w-class", athleteId: "ana", name: "Workout 12", plannedDate: YESTERDAY, plannedClassStart: 8 },
  { $id: "w-home", athleteId: "ana", name: "Jump rope", plannedDate: YESTERDAY, place: "home" },
  { $id: "w-done", athleteId: "ana", name: "Workout 11", plannedDate: YESTERDAY, plannedClassStart: 18.5 },
  { $id: "w-off", athleteId: "off", name: "W1", plannedDate: YESTERDAY },
  { $id: "w-cant", athleteId: "cant", name: "W2", plannedDate: YESTERDAY },
  { $id: "w-short", athleteId: "short", name: "W3", plannedDate: YESTERDAY, place: "gym" },
  { $id: "w-hw", athleteId: "ana", name: "Homework", plannedDate: YESTERDAY, planPart: "homework" },
  { $id: "w-lib", athleteId: "ana", name: "Saved", plannedDate: YESTERDAY, source: "library" },
  { $id: "w-today", athleteId: "ana", name: "Today's", plannedDate: "2026-12-10" },
]
const sessions = [{ $id: "s1", protocolId: "w-done" }]

// Messages.
assert.equal(missedMessage(users.ana, protocol[0]).body, "anaBotero didn't do Workout 12 yesterday (8:00 AM class). No session was saved for it.")
assert.equal(missedMessage(users.ana, protocol[1]).body, "anaBotero didn't do Jump rope yesterday (at home). No session was saved for it.")
assert.equal(saidCantGo(users.cant, YESTERDAY, "w-cant"), true)
assert.equal(saidCantGo(users.short, YESTERDAY, "w-short"), false)
assert.equal(saidCantGo({ dayStatus: "not json" }, YESTERDAY, "x"), false)

// One push per missed workout; done, homework, library, turned-off and "can't go" left out; "short" still counts.
{
  const { ctx, pushes } = fakeCtx({ protocol, workoutsession: sessions }, users)
  const report = await runMissedWorkouts(ctx, NOW)
  assert.equal(report.day, YESTERDAY)
  assert.deepEqual(pushes.map((p) => p.data.protocolId), ["w-class", "w-home", "w-short"])
  assert.equal(report.missed, 3)
  assert.equal(pushes[0].title, "Missed workout")
  assert.deepEqual(pushes[0].data, { type: "missed_workout", athleteId: "ana", protocolId: "w-class" })
  // A second run the same day sends nothing.
  const again = await runMissedWorkouts(ctx, { ...NOW, hour: 10 })
  assert.equal(again.missed, 0)
  assert.equal(pushes.length, 3)
}

// Before 8:00 nothing happens.
{
  const { ctx, pushes, claimed } = fakeCtx({ protocol, workoutsession: sessions }, users)
  await runMissedWorkouts(ctx, { ymd: "2026-12-10", hour: 7.5 })
  assert.equal(pushes.length, 0)
  assert.equal(claimed.size, 0)
}

// Appwrite didn't answer (or the column isn't there yet): the day's claim is
// given back so the next hour tries again.
{
  const { ctx, pushes, unclaimed } = fakeCtx({ protocol: null, workoutsession: sessions }, users)
  const report = await runMissedWorkouts(ctx, NOW)
  assert.equal(report.retry, true)
  assert.deepEqual(unclaimed, [`missed:${YESTERDAY}`])
  assert.equal(pushes.length, 0)
}
{
  const { ctx, pushes, unclaimed } = fakeCtx({ protocol, workoutsession: null }, users)
  const report = await runMissedWorkouts(ctx, NOW)
  assert.equal(report.retry, true)
  assert.deepEqual(unclaimed, [`missed:${YESTERDAY}`])
  assert.equal(pushes.length, 0)
}

console.log("missedWorkouts: all tests passed")
