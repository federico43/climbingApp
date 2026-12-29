import { keyLabel, type Entry, type Moment, type PlanId } from "@/utils/projectCoach"

// What the athlete chose in a Project bouldering block, for the coach's
// review (Federico 2026-12-25: "I want to see what they chose"): each time
// they stepped back, the questions they were asked and the answers they
// tapped, in order. Each carries the icon of the athlete's own "Your session"
// row, so the coach reads that row opened up (2026-12-29). Read from the
// block's log (utils/projectCoach.ts). Pure.

export interface ProjectChoice { ask: string; answer: string; icon: Moment["icon"]; tone: Moment["tone"] }
export interface ChoiceStep { title: string; choices: ProjectChoice[] }

const PLAN: Partial<Record<PlanId, string>> = {
  beta: "Try another beta",
  adjust: "Keep micro-adjusting",
  nextMove: "Work the next move",
  fromStart: "Climb from the start",
}

export function projectChoices(log: Entry[]): ChoiceStep[] {
  const steps: ChoiceStep[] = [{ title: "First go", choices: [] }]
  let backs = 0
  const add = (icon: Moment["icon"], ask: string, answer: string, tone: Moment["tone"] = "soft") => {
    steps[steps.length - 1].choices.push({ ask, answer, icon, tone })
  }
  for (let i = 0; i < log.length; i++) {
    const e = log[i]
    const next = log[i + 1]
    switch (e.k) {
      case "stepBack":
        backs++
        steps.push({ title: `Step back ${backs}`, choices: [] })
        break
      case "film":
        if (e.last) steps.push({ title: "Last go", choices: [] })
        add("film", "Film it", e.filmed ? "Filmed" : "Skipped", e.filmed ? "ink" : "soft")
        break
      case "single":
        // The move they picked comes right after.
        if (next?.k === "move") { add("move", "Worked on", `A single move: move ${next.n}`); i++ }
        else add("move", "Worked on", "A single move")
        break
      case "move": add("move", "Move", `Move ${e.n}`); break
      case "link": add("link", "Worked on", "A link of moves"); break
      case "aware":
        add("eye", "Aware of their body", e.yes ? "Yes" : "Not really")
        // The app sets this plan itself after a "Not really".
        if (!e.yes && next?.k === "plan" && next.plan === "fewTries") i++
        break
      case "keys": add("key", "Key to the move", e.keys.length ? e.keys.map(keyLabel).join(", ") : "Nothing yet", e.keys.length ? "mint" : "soft"); break
      case "plan": {
        const label = PLAN[e.plan]
        if (!label) break
        if (e.plan === "nextMove" && next?.k === "move") { add("plan", "Tries next", `${label}: move ${next.n}`); i++ }
        else add("plan", "Tries next", label)
        break
      }
      case "allMoves": add("link", "Has all the moves", "Yes"); break
      case "oneMissing":
        if (next?.k === "missing") { add("fall", "Has all the moves", `No, move ${next.n} is missing`); i++ }
        else add("fall", "Has all the moves", "One is missing")
        break
      case "fell":
        if (next?.k === "missing") { add("fall", "Result", `Fell on move ${next.n}`); i++ }
        else add("fall", "Result", "Fell on a move")
        break
      case "fellBefore":
        if (next?.k === "missing") { add("fall", "Result", `Fell on move ${next.n}, before move ${e.n}`); i++ }
        else add("fall", "Result", `Fell before move ${e.n}`)
        break
      case "missing": add("fall", "Result", `Fell on move ${e.n}`); break
      case "pastMove": add("check", "Result", `Got past move ${e.n}`, "mint"); break
      case "went": add("check", "Did it go", "Yes, it went", "mint"); break
      case "notYet": add("wait", "Did it go", "Not yet"); break
      case "topped": add("flag", "Result", "Topped it", "mint"); break
      case "again": add("flag", "After the top", "Climbed it again"); break
      case "other": add("move", "Worked on", "Something else"); break
    }
  }
  return steps.filter((s) => s.choices.length > 0)
}
