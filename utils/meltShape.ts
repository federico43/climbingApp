// The melt on Home (canvas "MELT · la receta", Federico 2026-12-10): a soft
// mass falling from an edge and running into the level-1 name, with a
// violet → electric blue → ink gradient that is darkest where it touches the
// letters, a soft mint rim with a lilac halo outside it, and mint threads
// that fall like smoke into the letters. One per screen, only on level 1.
// Three shapes:
//   curtain — from the top of the screen into a centred name (Today)
//   side    — a band along the top edge, sweeping right and falling into the
//             end of the name's first line (Coming up, Stats)
//   lip     — a shallow lip along a sheet's top edge (the day card)
// This file only computes the paths (SVG path data), from the name's box, so
// the melt fits any name; components/home/day/HeroMelt.tsx draws them.
// Pure: no React Native imports. Tested in scripts/progression-tests/homeVisuals.test.ts.

export interface MeltBox {
  width: number      // the screen (or sheet) width
  top: number        // the first line's cap top (y), where the melt touches the letters
  left: number       // the first line's left edge (x)
  right: number      // the first line's right edge (x)
}

export interface MeltPaths {
  body: string        // the mass (fill with the gradient)
  rims: string[]      // its lower edges (mint rim)
  contacts: { x: number; y: number; w: number; h: number }[] // dark blur where it soaks into the letters
  threads: string[]   // smoke threads (stroke centre lines)
  bottom: number      // the gradient's end (ink), at the letters
}

// The mass runs far above the screen, so a pull-down (iOS bounce) shows more of it, not its edge.
const TOP = -400

const r = (n: number) => Math.round(n * 10) / 10
const pt = (x: number, y: number) => `${r(x)} ${r(y)}`

// Curtain from the top into a centred name (canvas Home1/Home2/Home3).
export function curtainMelt({ width: W, top, left, right }: MeltBox): MeltPaths {
  const w = Math.max(40, right - left)
  const y = top - 1                       // where it meets the letters
  const cL = left + 0.34 * w               // first touch
  const aL = left + 0.72 * w               // the arch (a gap where it lifts off)
  const aR = Math.min(right - 18, left + 0.87 * w)
  const aM = (aL + aR) / 2
  const cR = Math.min(W - 8, right - 6)    // last touch
  const Ly = y - 114                       // where the left edge leaves the screen
  const Ry = y - 72
  const X0 = -30
  const X1 = W + 31
  const leftCurve = `M${pt(X0, Ly)} C${pt(X0 + 0.31 * (cL - X0), Ly + 0.38 * (y - Ly))} ${pt(X0 + 0.705 * (cL - X0), Ly + 0.585 * (y - Ly))} ${pt(cL, y)}`
  const arch = `M${pt(aL, y)} C${pt(aL + 0.077 * (aR - aL), y - 22)} ${pt(aL + 0.27 * (aR - aL), y - 40)} ${pt(aM, y - 44)} C${pt(aR - 0.27 * (aR - aL), y - 40)} ${pt(aR - 0.077 * (aR - aL), y - 22)} ${pt(aR, y)}`
  const rightCurve = `M${pt(cR, y)} C${pt(cR + 0.24 * (X1 - cR), y - 0.38 * (y - Ry))} ${pt(cR + 0.62 * (X1 - cR), y - 0.7 * (y - Ry))} ${pt(X1, Ry)}`
  const body = [
    `M${pt(X0, TOP)} L${pt(X0, Ly)}`,
    `C${pt(X0 + 0.31 * (cL - X0), Ly + 0.38 * (y - Ly))} ${pt(X0 + 0.705 * (cL - X0), Ly + 0.585 * (y - Ly))} ${pt(cL, y)}`,
    `L${pt(cL, y + 12)} L${pt(aL, y + 12)} L${pt(aL, y)}`,
    `C${pt(aL + 0.077 * (aR - aL), y - 22)} ${pt(aL + 0.27 * (aR - aL), y - 40)} ${pt(aM, y - 44)}`,
    `C${pt(aR - 0.27 * (aR - aL), y - 40)} ${pt(aR - 0.077 * (aR - aL), y - 22)} ${pt(aR, y)}`,
    `L${pt(aR, y + 12)} L${pt(cR, y + 12)} L${pt(cR, y)}`,
    `C${pt(cR + 0.24 * (X1 - cR), y - 0.38 * (y - Ry))} ${pt(cR + 0.62 * (X1 - cR), y - 0.7 * (y - Ry))} ${pt(X1, Ry)}`,
    `L${pt(X1, TOP)} Z`,
  ].join(" ")
  // Two threads: one slanting into the first touch, one straight into the second.
  const t1End = cL + 0.6 * (aL - cL)
  const t2End = (aR + cR) / 2
  const threads = [
    `M${pt(t1End - 0.75 * w * 0.5, -30)} C${pt(t1End - 0.3 * w * 0.5, 40)} ${pt(t1End - 0.06 * w, y - 70)} ${pt(t1End, y + 6)}`,
    `M${pt(t2End - 6, -20)} C${pt(t2End - 12, 60)} ${pt(t2End + 4, y - 60)} ${pt(t2End, y + 4)}`,
  ]
  return {
    body,
    rims: [leftCurve, arch, rightCurve],
    contacts: [
      { x: cL, y: y - 18, w: Math.max(0, aL - cL), h: 24 },
      { x: aR, y: y - 18, w: Math.max(0, cR - aR), h: 24 },
    ],
    threads,
    bottom: y,
  }
}

// Coming up and Stats (canvas Home6/Home7): a band along the top edge that
// sweeps to the right and comes back down into the end of the name's first
// line ("comes down the right into the gap next to line 1"). `band`: where
// the band's lower edge leaves the left side of the screen. `touch`: how
// much of the box's width it touches, from the right.
export function sideMelt({ width: W, top, left, right }: MeltBox, band: number, touch = 0.32): MeltPaths {
  const w = Math.max(40, right - left)
  const y = top - 1
  const X0 = -30
  const X1 = W + 37
  const cR = Math.min(W - 12, right - 1)         // the last touch: the end of the line
  const cL = Math.max(left + 8, cR - Math.max(48, touch * w)) // the first touch
  const sweep = Math.min(W - 30, cR + Math.max(60, 0.48 * w)) // how far right the band swings before it falls
  const fall = `C${pt(X0 + 70, band - 0.5)} ${pt(sweep, band - 17)} ${pt(cL, y)}`
  const rise = `C${pt(cR + 0.31 * (X1 - cR), y - 27)} ${pt(cR + 0.69 * (X1 - cR), y - 17)} ${pt(X1, y - 52)}`
  const body = [
    `M${pt(X0, TOP)} L${pt(X0, band)}`,
    fall,
    `L${pt(cL, y + 10)} L${pt(cR, y + 10)} L${pt(cR, y + 2)}`,
    rise,
    `L${pt(X1, TOP)} Z`,
  ].join(" ")
  // Two smoke threads from the upper right into the letters.
  const m = (a: number) => cL + a * (cR - cL)
  return {
    body,
    rims: [`M${pt(X0, band)} ${fall}`, `M${pt(cR, y + 2)} ${rise}`],
    contacts: [{ x: cL - 2, y: y - 18, w: Math.max(0, cR - cL + 4), h: 24 }],
    threads: [
      `M${pt(cR + 0.32 * w, -18)} C${pt(cR + 0.28 * w, 30)} ${pt(m(0.7), y - 40)} ${pt(m(0.45), y + 2)}`,
      `M${pt(Math.min(W - 10, cR + 0.6 * w), 18)} C${pt(cR + 0.4 * w, 70)} ${pt(m(0.95), y - 30)} ${pt(m(0.8), y + 2)}`,
    ],
    bottom: y,
  }
}

// The day card (canvas Home5b): a shallow lip along the sheet's top edge
// that dips into the end of the title's first line. `band`: the lip's
// depth at the left edge (y, from the sheet's top).
export function lipMelt({ width: W, top, left, right }: MeltBox, band: number, touch = 0.49): MeltPaths {
  const w = Math.max(40, right - left)
  const y = top - 1
  const X0 = -30
  const X1 = W + 37
  const cR = Math.min(W - 12, right - 1)
  const cL = Math.max(left + 8, cR - Math.max(60, touch * w))
  const dip = `C${pt(X0 + 0.32 * (cL - X0), band + 8)} ${pt(X0 + 0.7 * (cL - X0), band - 12)} ${pt(cL, y)}`
  const back = `C${pt(cR + 0.31 * (X1 - cR), band + 4)} ${pt(cR + 0.67 * (X1 - cR), band + 8)} ${pt(X1, band + 3)}`
  const body = [
    `M${pt(X0, TOP)} L${pt(X0, band)}`,
    dip,
    `L${pt(cL, y + 10)} L${pt(cR, y + 10)} L${pt(cR, y + 1)}`,
    back,
    `L${pt(X1, TOP)} Z`,
  ].join(" ")
  const m = (a: number) => cL + a * (cR - cL)
  return {
    body,
    rims: [`M${pt(X0, band)} ${dip}`, `M${pt(cR, y + 1)} ${back}`],
    contacts: [{ x: cL - 2, y: y - 18, w: Math.max(0, cR - cL + 4), h: 24 }],
    // Threads run along the lip and turn down into the letters.
    threads: [
      `M${pt(-10, band - 3.5)} C${pt(cL * 0.8, band - 3)} ${pt(m(0.45) - 12, band + 4)} ${pt(m(0.45), y + 1)}`,
      `M${pt(W + 27, band - 10)} C${pt(cR + 0.5 * (W - cR), band - 8)} ${pt(m(0.85) + 14, band + 4)} ${pt(m(0.75), y + 1)}`,
    ],
    bottom: y,
  }
}
