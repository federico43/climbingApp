import { usePaper } from "@/components/paper"
import type { Art } from "@/utils/projectCoach"
import React from "react"
import Svg, { Path } from "react-native-svg"

// The drawings on the two-answer cards (Federico's design 2026-12-08,
// card-drawings.png / Player.dc.html art()): holds on a dotted wall, a move
// as a dotted arc, a link as a line through the holds, the eye for "were
// you aware", a check badge for done, a flag for a top, a dashed ring for
// the missing move. 220 × 110, drawn from the same numbers as the design.
// "You topped it" (Federico 2026-12-08, big drawn cards there too): the
// topped line with a dotted arrow from the top back to the start ("Climb it
// again"), and the summary sheet with a check ("Finish the block").

const f = (v: number) => Math.round(v * 10) / 10

function hold(cx: number, cy: number, w: number, h: number): string {
  const rx = w / 2, ry = h / 2, k = 0.56
  return `M${f(cx - rx)} ${f(cy)}` +
    ` C${f(cx - rx)} ${f(cy - ry * k)} ${f(cx - rx * k)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)}` +
    ` C${f(cx + rx * k)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - ry * k)} ${f(cx + rx)} ${f(cy)}` +
    ` C${f(cx + rx)} ${f(cy + ry * k * 0.9)} ${f(cx + rx * k)} ${f(cy + ry * 0.85)} ${f(cx)} ${f(cy + ry * 0.85)}` +
    ` C${f(cx - rx * k)} ${f(cy + ry * 0.85)} ${f(cx - rx)} ${f(cy + ry * k * 0.9)} ${f(cx - rx)} ${f(cy)} Z`
}

const circ = (cx: number, cy: number, r: number) => `M${f(cx - r)} ${f(cy)} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`
const line = (pts: number[][]) => pts.map((p, i) => `${i ? "L" : "M"}${p[0]} ${p[1]}`).join(" ")

let DOTS = ""
for (let y = 12, row = 0; y < 110; y += 24, row++) for (let x = 14 + (row % 2) * 14; x < 220; x += 28) DOTS += `${circ(x, y, 1.5)} `

interface Part { d: string; fill?: string; stroke?: string; sw?: number; dash?: string }

const R5 = [[36, 90], [76, 68], [114, 78], [152, 50], [188, 32]]
const A = [70, 74], B = [152, 40]
const EYE = "M64 55 Q 110 15 156 55 Q 110 95 64 55 Z"

function parts(kind: Art, dark: boolean): Part[] {
  const INK = dark ? "#F1ECE4" : "#121014"
  const MINT = dark ? "#8AD6A2" : "#2F9E63"
  const BLUE = dark ? "#7C93FF" : "#4B6BFF"
  const GREY = dark ? "rgba(241,236,228,0.45)" : "rgba(18,16,20,0.4)"
  const TEX = dark ? "rgba(241,236,228,0.12)" : "rgba(18,16,20,0.10)"
  const WHITE = dark ? "#0E0C12" : "rgba(255,255,255,0.92)"
  const tex: Part = { d: DOTS, fill: TEX }
  const H5 = (p: number[], c: string): Part => ({ d: hold(p[0], p[1], 28, 19), fill: c })
  const big = (p: number[], c: string): Part => ({ d: hold(p[0], p[1], 34, 23), fill: c })
  const ring = (p: number[], c: string): Part => ({ d: circ(p[0], p[1], 11), fill: WHITE, stroke: c, sw: 3.5, dash: "4 5" })
  const badge: Part[] = [{ d: circ(192, 24, 14), fill: MINT }, { d: "M185 24.5 l5 5 l9.5 -10", stroke: "#121014", sw: 3.5 }]
  switch (kind) {
    case "single": return [tex, { d: `M${A[0]} ${A[1]} Q 104 18 ${B[0]} ${B[1]}`, stroke: MINT, sw: 4, dash: "0.1 9" }, H5(A, INK), big(B, MINT)]
    case "link": return [tex, { d: line(R5), stroke: BLUE, sw: 4.5 }, H5(R5[0], INK), H5(R5[1], INK), H5(R5[2], INK), H5(R5[3], INK), big(R5[4], BLUE)]
    case "watchYes": return [
      tex, { d: EYE, fill: WHITE, stroke: INK, sw: 4 }, { d: circ(110, 55, 15), fill: MINT }, { d: circ(110, 55, 6), fill: dark ? "#0E0C12" : INK },
      { d: "M110 16 v-8 M78 24 l-6 -6 M142 24 l6 -6", stroke: MINT, sw: 4 },
    ]
    case "watchNo": return [
      tex, { d: EYE, fill: dark ? "rgba(14,12,18,0.7)" : "rgba(255,255,255,0.7)", stroke: GREY, sw: 4 },
      { d: circ(110, 55, 13), fill: dark ? "rgba(241,236,228,0.2)" : "rgba(18,16,20,0.18)" }, { d: "M78 88 L142 22", stroke: INK, sw: 4.5 },
    ]
    case "allMoves": return [tex, { d: line(R5.slice(0, 4)), stroke: MINT, sw: 4 }, H5(R5[0], MINT), H5(R5[1], MINT), H5(R5[2], MINT), H5(R5[3], MINT), ...badge]
    case "oneMissing": return [tex, { d: line(R5.slice(0, 4)), stroke: BLUE, sw: 4 }, H5(R5[0], INK), H5(R5[1], INK), ring(R5[2], BLUE), H5(R5[3], INK)]
    case "went": return [tex, { d: line([A, B]), stroke: MINT, sw: 4.5 }, H5(A, INK), big(B, MINT), ...badge]
    case "notYet": return [tex, { d: line([A, [111, 57]]), stroke: GREY, sw: 4, dash: "0.1 9" }, H5(A, INK), big(B, INK)]
    case "topped": return [
      tex, { d: line(R5), stroke: MINT, sw: 4.5 }, H5(R5[0], INK), H5(R5[1], INK), H5(R5[2], INK), H5(R5[3], INK), big(R5[4], MINT),
      { d: "M188 22 V4", stroke: INK, sw: 3 }, { d: "M188 4 L205 9.5 L188 15 Z", fill: MINT, stroke: INK, sw: 2 },
    ]
    case "fell": return [
      tex, { d: line(R5.slice(0, 3)), stroke: BLUE, sw: 4.5 }, { d: line([R5[2], R5[3]]), stroke: BLUE, sw: 4, dash: "0.1 9" },
      H5(R5[0], INK), H5(R5[1], INK), H5(R5[2], INK), ring(R5[3], BLUE),
    ]
    case "again": return [
      tex, { d: line(R5), stroke: MINT, sw: 4.5 }, H5(R5[0], MINT), H5(R5[1], INK), H5(R5[2], INK), H5(R5[3], INK), big(R5[4], MINT),
      { d: "M168 18 Q 96 -14 38 73", stroke: INK, sw: 4, dash: "0.1 9" }, { d: "M49.2 68.6 L38 73 L37.7 61.0", stroke: INK, sw: 4 },
    ]
    case "finish": return [
      tex, { d: "M88 12 H132 Q140 12 140 20 V94 Q140 102 132 102 H88 Q80 102 80 94 V20 Q80 12 88 12 Z", fill: WHITE, stroke: INK, sw: 4 },
      { d: "M92 28 H112", stroke: INK, sw: 4 }, { d: "M92 46 H128", stroke: MINT, sw: 6 }, { d: "M92 62 H128 M92 78 H116", stroke: GREY, sw: 4 },
      { d: circ(142, 18, 14), fill: MINT }, { d: "M135 18.5 l5 5 l9.5 -10", stroke: "#121014", sw: 3.5 },
    ]
  }
}

// The tint behind a drawing: green for doing it, blue for links and falls,
// grey for "not really" / "not yet" and for finishing the block.
export function artTint(kind: Art, dark: boolean): string {
  if (kind === "link" || kind === "oneMissing" || kind === "fell") return dark ? "rgba(124,147,255,0.16)" : "rgba(75,107,255,0.13)"
  if (kind === "watchNo" || kind === "notYet" || kind === "finish") return dark ? "rgba(241,236,228,0.06)" : "rgba(18,16,20,0.06)"
  return dark ? "rgba(138,214,162,0.14)" : "rgba(47,158,99,0.14)"
}

// `width` 220 by default; the big cards pass the room they have, so the
// drawing grows with the card.
export function CardArt({ kind, width = 220 }: { kind: Art; width?: number }) {
  const t = usePaper()
  const list = parts(kind, t.mode === "dark")
  return (
    <Svg width={width} height={width / 2} viewBox="0 0 220 110" fill="none">
      {list.map((p, i) => (
        <Path
          key={i}
          d={p.d}
          fill={p.fill ?? "none"}
          stroke={p.stroke ?? "none"}
          strokeWidth={p.sw ?? 0}
          strokeDasharray={p.dash}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  )
}
