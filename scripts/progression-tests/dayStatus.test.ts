// Tests for "I can't today" / "Short on time" (utils/dayStatus.ts and the
// function's functions/aiProtocol/src/dayStatus.js). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/dayStatus.test.ts

import assert from "node:assert/strict"
import { dayStatusFor, parseDayStatus, shortOptions, shortVersion } from "@/utils/dayStatus"
import { applyDayStatus, dayStatusPush, parseEntries } from "../../functions/aiProtocol/src/dayStatus.js"

const empty = new Map<string, number[]>()
const warm = { type: "constraint_warmup", blockName: "Warm", timeLimit: 8 }
const pb = { type: "project_bouldering", blockName: "PB", timeLimit: 20, restTime: 60 }
const seq = { type: "sequence", blockName: "Max", timeLimit: 15 }
const sc = { type: "strength_conditioning", blockName: "S&C", rounds: 3, exercises: [] }
const free = { type: "free_session", blockName: "Free", timeLimit: 10 }

// ── short version: warm-up and first main block stay; S&C and free go first ──
const blocks = [warm, pb, seq, free, sc]
const v45 = shortVersion(blocks, empty, 45)
assert.ok(v45.blocks.includes(warm) && v45.blocks.includes(pb))
assert.ok(v45.dropped.includes(sc))
assert.ok(v45.minutes <= 45)
// order is kept
assert.deepEqual(v45.blocks, blocks.filter((b) => v45.blocks.includes(b)))
// too short for anything: only the protected ones are left
const v10 = shortVersion(blocks, empty, 10)
assert.deepEqual(v10.blocks, [warm, pb])
// plenty of time: nothing dropped
assert.equal(shortVersion(blocks, empty, 240).dropped.length, 0)
// later main blocks go before earlier ones
const two = shortVersion([warm, pb, seq, { ...pb, blockName: "PB2" }], empty, 45)
assert.ok(!two.blocks.some((b) => b.blockName === "PB2"))
assert.ok(shortOptions(blocks, empty).every((o) => o.version.dropped.length > 0))
assert.equal(shortOptions([warm, pb], empty).length, 0)

// ── parsing ──
assert.deepEqual(parseDayStatus("nope"), [])
assert.deepEqual(parseDayStatus(null), [])
const one = { day: "2026-12-10", ref: "w1", status: "cant" }
assert.deepEqual(parseDayStatus(JSON.stringify([one, { day: 3 }])), [one])
assert.equal(dayStatusFor([one as any], "2026-12-10", "w1")?.status, "cant")
assert.equal(dayStatusFor([one as any], "2026-12-11", "w1"), null)
assert.deepEqual(parseEntries("[1,{\"day\":\"2026-12-10\",\"ref\":\"a\",\"status\":\"short\"}]").length, 1)

// ── server: saving an entry ──
const today = "2026-12-10"
let r: any = applyDayStatus([], { day: today, ref: "w1", status: "cant", name: "Workout 12", note: " sick " }, today)
assert.equal(r.entry.status, "cant")
assert.equal(r.entry.note, "sick")
assert.equal(r.changed, true)
assert.equal(r.entries.length, 1)
// same again: saved, but no second push
const again: any = applyDayStatus(r.entries, { day: today, ref: "w1", status: "cant", name: "Workout 12", note: "sick" }, today)
assert.equal(again.changed, false)
assert.equal(again.entries.length, 1)
// changing to short replaces it
const short: any = applyDayStatus(r.entries, { day: today, ref: "w1", status: "short", minutes: 45, kept: 3, total: 5, name: "Workout 12" }, today)
assert.equal(short.changed, true)
assert.equal(short.entries.length, 1)
assert.equal(short.entry.kept, 3)
// Undo
const cleared: any = applyDayStatus(short.entries, { day: today, ref: "w1", status: "clear" }, today)
assert.equal(cleared.entry, null)
assert.equal(cleared.entries.length, 0)
// validation
assert.ok(applyDayStatus([], { day: "x", ref: "w1", status: "cant" }, today).error)
assert.ok(applyDayStatus([], { day: today, ref: "../w", status: "cant" }, today).error)
assert.ok(applyDayStatus([], { day: today, ref: "w1", status: "nope" }, today).error)
assert.ok(applyDayStatus([], { day: today, ref: "w1", status: "short" }, today).error)
assert.ok(applyDayStatus([], { day: "2026-12-05", ref: "w1", status: "cant" }, today).error) // too old
assert.ok(applyDayStatus([], { day: "2027-03-01", ref: "w1", status: "cant" }, today).error) // too far
assert.equal(applyDayStatus([], { day: "2026-12-14", ref: "w1", status: "cant" }, today).error, undefined)
// old entries are dropped, the list stays small
const old = { day: "2026-11-01", ref: "o", status: "cant" }
const many = Array.from({ length: 20 }, (_, i) => ({ day: "2026-12-12", ref: `r${i}`, status: "cant" }))
const trimmed: any = applyDayStatus([old, ...many] as any, { day: today, ref: "w9", status: "cant" }, today)
assert.ok(!trimmed.entries.some((e: any) => e.ref === "o"))
assert.ok(trimmed.entries.length <= 12)
assert.equal(trimmed.entries[trimmed.entries.length - 1].ref, "w9")

// ── the coach's push ──
const p1 = dayStatusPush(r.entry, "Ana", today)
assert.equal(p1.title, "Can't go")
assert.equal(p1.body, 'Ana can\'t do "Workout 12" today: "sick"')
const p2 = dayStatusPush(short.entry, "Ana", today)
assert.equal(p2.title, "Short on time")
assert.equal(p2.body, 'Ana has 45 min today for "Workout 12". Doing 3 of 5 blocks.')
assert.equal(dayStatusPush({ ...r.entry, day: "2026-12-11", note: undefined }, "", today).body, 'An athlete can\'t do "Workout 12" tomorrow.')

// Jump rope's short version: a few minutes, no blocks; a later day by its name.
const rope: any = applyDayStatus([], { day: "2026-12-18", ref: "jump-rope", status: "short", minutes: 6, name: "Jump rope" }, today)
assert.equal(rope.error, undefined)
assert.equal(rope.entry.minutes, 6)
assert.equal(rope.entry.kept, undefined)
assert.equal(dayStatusPush(rope.entry, "Ana", today).body, 'Ana has 6 min on Fri 18 Dec for "Jump rope".')
assert.ok(applyDayStatus([], { day: today, ref: "w1", status: "short", minutes: 0 }, today).error)
assert.equal(dayStatusPush({ ...r.entry, day: "2026-12-14", note: undefined }, "Ana", today).body, 'Ana can\'t do "Workout 12" on Mon 14 Dec.')

console.log("dayStatus: ok")
