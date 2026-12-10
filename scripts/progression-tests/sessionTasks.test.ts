// Tests for next-session tasks (utils/sessionTasks.ts — docs/session-tasks.md). Run:
//   node --import ./scripts/progression-tests/alias-hook.mjs scripts/progression-tests/sessionTasks.test.ts

import assert from "node:assert/strict"
import {
  addTask, amountLabel, COLUMN_SIZE, canAdd, closedTaskIds, editTask, EMPTY_TASKS, fillIntroBlock, isTaskIntroBlock, isTaskSlot, isTaskBlock, MAX_TEXT, newerList, parseSessionTasks, rebaseTasks,
  removeTasks, serializeSessionTasks, taskBlock, taskInsertIndex, tasksAllowedFor, triesLeft, withTaskBlocks,
  type SessionTaskList,
} from "@/utils/sessionTasks"

const day = "2026-11-22"
const one = addTask(EMPTY_TASKS, { text: "  Blue crux  ", mode: "tries", amount: 5 }, "a", day, 1)
const two = addTask(one, { text: "Drop knee", mode: "time", amount: 10 }, "b", day, 2)

// add: trimmed, two at most, empty text refused
assert.equal(one.tasks[0].text, "Blue crux")
assert.equal(two.tasks.length, 2)
assert.equal(canAdd(two), false)
assert.equal(addTask(two, { text: "Third", mode: "tries", amount: 3 }, "c", day, 3), two)
assert.equal(addTask(one, { text: "   ", mode: "tries", amount: 3 }, "c", day, 3), one)
assert.equal(addTask(EMPTY_TASKS, { text: "x".repeat(200), mode: "tries", amount: 3 }, "c", day, 3).tasks[0].text.length, MAX_TEXT)
// amounts clamped to the mode's range
assert.equal(addTask(EMPTY_TASKS, { text: "t", mode: "tries", amount: 99 }, "c", day, 3).tasks[0].amount, 20)
assert.equal(addTask(EMPTY_TASKS, { text: "t", mode: "time", amount: 1 }, "c", day, 3).tasks[0].amount, 5)

// remove
assert.deepEqual(removeTasks(two, ["a"], 9).tasks.map((t) => t.id), ["b"])
assert.equal(removeTasks(two, ["zzz"], 9), two)

// edit: same id and place, trimmed and clamped, no-ops kept as the same list
const edited = editTask(two, "a", { text: " Blue crux, left hand ", mode: "time", amount: 99 }, 10)
assert.deepEqual(edited.tasks.map((t) => [t.id, t.text, t.mode, t.amount]), [["a", "Blue crux, left hand", "time", 60], ["b", "Drop knee", "time", 10]])
assert.equal(edited.tasks[0].added, day)
assert.equal(edited.updatedAt, 10)
assert.equal(editTask(two, "a", { text: "Blue crux", mode: "tries", amount: 5 }, 10), two)
assert.equal(editTask(two, "a", { text: "  ", mode: "tries", amount: 5 }, 10), two)
assert.equal(editTask(two, "zzz", { text: "x", mode: "tries", amount: 5 }, 10), two)

// labels
assert.equal(amountLabel({ mode: "tries", amount: 1 }), "1 try")
assert.equal(amountLabel({ mode: "tries", amount: 5 }), "5 tries")
assert.equal(amountLabel({ mode: "time", amount: 10 }), "10 min")

// parse: round trip, junk, newer wins
assert.deepEqual(parseSessionTasks(serializeSessionTasks(two)), two)
assert.deepEqual(parseSessionTasks("nope"), EMPTY_TASKS)
assert.deepEqual(parseSessionTasks(null), EMPTY_TASKS)
assert.deepEqual(parseSessionTasks({ tasks: [{ id: 1, text: "x" }] }).tasks, [])
assert.equal(newerList(one, two), two)
assert.equal(newerList(two, one), two)
// PR #101 lists: minutes → time, no amount → tries, ticked dropped, only two kept
const old = parseSessionTasks({
  updatedAt: 5,
  tasks: [
    { id: "1", text: "Done one", doneOn: "2026-11-20" },
    { id: "2", text: "Hangs", unit: "min", amount: 3 },
    { id: "3", text: "Crux" },
    { id: "4", text: "Extra" },
  ],
})
assert.deepEqual(old.tasks.map((t) => [t.id, t.mode, t.amount]), [["2", "time", 5], ["3", "tries", 5]])

// task block
const tb = taskBlock(two.tasks[1])
assert.equal(tb.type, "project_bouldering")
assert.equal(tb.timeLimit, 10)
assert.equal(tb.reviewPrompts, false)
assert.equal(isTaskBlock(tb), true)
assert.equal("timeLimit" in taskBlock(two.tasks[0]), false)
assert.equal(isTaskBlock({ type: "project_bouldering" }), false)

// which workouts
const rows = (blocks: any[], planPart?: string) => ({ blocks: JSON.stringify(blocks), planPart })
const warm = { type: "constraint_warmup", blockName: "Warm" }
const proj = { type: "project_bouldering", blockName: "Project" }
const sc = { type: "strength_conditioning", blockName: "S&C" }
assert.equal(tasksAllowedFor(rows([sc, warm, proj])), true)
assert.equal(tasksAllowedFor(rows([sc])), false)                                   // no climbing
assert.equal(tasksAllowedFor(rows([warm], "sc")), false)
assert.equal(tasksAllowedFor(rows([proj], "homework")), false)                     // coach's homework
assert.equal(tasksAllowedFor(rows([{ ...proj, extraSession: { to: "sat" } }], "homework")), true)
assert.equal(tasksAllowedFor(rows([{ ...sc, extraSession: { to: "sat" } }], "homework")), false)
assert.equal(tasksAllowedFor(rows([{ ...proj, leftAsHomework: { on: true } }])), false)
assert.equal(tasksAllowedFor({ blocks: "{bad" }), false)
assert.equal(tasksAllowedFor(rows([{ type: "sequence", blockName: "Benchmark" }])), false)  // the plan's Benchmark
assert.equal(tasksAllowedFor(rows([warm, { type: "sequence", blockName: "Benchmark" }])), true)

// where: after the warm-up run, else before the first climbing block, else the end
assert.equal(taskInsertIndex([sc, warm, warm, proj, proj]), 3)
assert.equal(taskInsertIndex([sc, proj, warm]), 1)
assert.equal(taskInsertIndex([sc, warm]), 2)
assert.equal(taskInsertIndex([sc]), 1)

// plan redesign 2026-12-10: none on route exploration days (plan or not)…
const explo = { type: "route_exploration", blockName: "Route exploration" }
assert.equal(tasksAllowedFor(rows([explo, sc, proj])), false)
assert.equal(tasksAllowedFor(rows([explo])), false)
// …right before block 1, after the warm-up, the Technique drill and Fall practice…
const drill = { type: "free_session", blockName: "Feet use", planBlock: "feet_use" }
const fall = { type: "free_session", blockName: "Fall practice", planBlock: "fall_practice", skippable: true }
const oneOnOne = { type: "intervals", blockName: "1 on 1 off", kind: "warmup" }
const power = { type: "free_session", blockName: "Power boulders" }
const coord = { type: "free_session", blockName: "Coordination boulders" }
assert.equal(taskInsertIndex([warm, warm, warm, fall, proj, sc, proj]), 4)
assert.equal(taskInsertIndex([drill, fall, proj, sc]), 2)
assert.equal(taskInsertIndex([sc, warm, fall, proj]), 3)                          // S&C at the start
assert.equal(taskInsertIndex([oneOnOne, fall, power, sc, coord, proj]), 2)         // a Power day: before Power boulders
// …and the spray-wall blocks count as climbing (a Power day with 1 on 1 off gets them too)
assert.equal(tasksAllowedFor(rows([sc, oneOnOne, power, power, coord, coord])), true)
assert.equal(tasksAllowedFor(rows([drill, sc])), false)                            // a drill alone isn't a climbing block
const run = withTaskBlocks([sc, warm, proj], two)
assert.deepEqual(run.map((b) => b.blockName), ["S&C", "Warm", "Blue crux", "Drop knee", "Project"])
// never twice, nothing with no tasks
assert.equal(withTaskBlocks(run, two), run)
const plain = [warm, proj]
assert.equal(withTaskBlocks(plain, EMPTY_TASKS), plain)

// the first-time intro: only with no tasks and `intro`, once, then filled with the task
assert.equal(withTaskBlocks(plain, EMPTY_TASKS, { intro: true }).length, 3)
const introRun = withTaskBlocks([sc, warm, proj], EMPTY_TASKS, { intro: true })
assert.deepEqual(introRun.map((b) => b.blockName), ["S&C", "Warm", "Your first task", "Project"])
assert.equal(isTaskIntroBlock(introRun[2]), true)
assert.equal(withTaskBlocks(introRun, two), introRun)                                // never twice
assert.equal(withTaskBlocks([sc, warm, proj], two, { intro: true }).length, 5)        // tasks win over the intro
assert.equal(tasksAllowedFor(rows([introRun[2]])), false)
const filled = fillIntroBlock(introRun[2], two.tasks[0])
assert.equal(isTaskIntroBlock(filled), false)
assert.equal(isTaskSlot(filled), true)
assert.equal(filled.focusTask.id, "a")
assert.equal(fillIntroBlock(warm, two.tasks[0]), warm)
assert.deepEqual(closedTaskIds([{ ...filled, focusTask: { ...filled.focusTask, closed: true } }], new Set()), ["a"])

// closed: marked closed and not skipped
const done = run.map((b, i) => (i === 2 || i === 3 ? { ...b, focusTask: { ...b.focusTask, closed: true } } : b))
assert.deepEqual(closedTaskIds(done, new Set()), ["a", "b"])
assert.deepEqual(closedTaskIds(done, new Set([3])), ["a"])
assert.deepEqual(closedTaskIds(run, new Set()), [])

// tries left
assert.equal(triesLeft(tb.focusTask, 0), null)                                     // time mode
assert.equal(triesLeft(taskBlock(two.tasks[0]).focusTask, 3), 2)
assert.equal(triesLeft(taskBlock(two.tasks[0]).focusTask, 7), 0)

// the worst case fits the users.nextTasks column
let worst = EMPTY_TASKS
for (const id of ["lzz9x0abcde", "lzz9x0abcdf"]) worst = addTask(worst, { text: '"'.repeat(200), mode: "tries", amount: 20 }, id, day, 1795400000000)
assert.ok(serializeSessionTasks(worst).length < COLUMN_SIZE, `${serializeSessionTasks(worst).length}`)

// both edit it: a change made on an older copy is made again on the newer one
{
  const phone = addTask(EMPTY_TASKS, { text: "Blue crux", mode: "tries", amount: 5 }, "a", day, 10)
  const coach = addTask(phone, { text: "Drop knee", mode: "time", amount: 10 }, "b", day, 20)   // saved by the coach
  const remove = (l: SessionTaskList) => removeTasks(l, ["a"], 30)
  assert.equal(rebaseTasks(phone, phone, remove), null)                                    // nobody else changed it
  assert.equal(rebaseTasks(coach, phone, remove), null)                                    // the server's is older
  assert.deepEqual(rebaseTasks(phone, coach, remove)!.tasks.map((t) => t.id), ["b"])       // the coach's task stays
  const edit = (l: SessionTaskList) => editTask(l, "a", { text: "Blue crux, left", mode: "tries", amount: 5 }, 30)
  assert.deepEqual(rebaseTasks(phone, coach, edit)!.tasks.map((t) => t.text), ["Blue crux, left", "Drop knee"])
  // the change made earlier than the coach's save still wins over it
  const early = (l: SessionTaskList) => removeTasks(l, ["a"], 15)
  assert.equal(rebaseTasks(phone, coach, early)!.updatedAt, 21)
  // gone on the server meanwhile: the edit changes nothing, and nothing comes back
  const gone = removeTasks(coach, ["a"], 25)
  assert.equal(rebaseTasks(phone, gone, edit), gone)
}

const _typed: SessionTaskList = two
void _typed
console.log("sessionTasks: all tests passed")
