// Free session's "Record video" (Federico 2026-12-23): the coach turns it on
// per block (`recordVideo`), and the athlete gets Project bouldering's green
// Film button while the block runs. Each clip is one attempt carrying its
// `videoId`; the note at the end stays its own attempt. Pure.

interface AttemptLike { videoId?: string; notes?: string }

/** The attempts that are clips filmed in the block. */
export const clipsOf = <A extends AttemptLike>(attempts: A[]): A[] => attempts.filter((a) => !!a.videoId)

export const clipsLabel = (n: number): string => `${n} clip${n === 1 ? "" : "s"}`

/** The line under the Film button. */
export const filmLine = (saved: number): string =>
  saved > 0 ? `${clipsLabel(saved)} saved for your coach` : "As many goes as you want"

export const FILM_MAX = 220 // Project bouldering's circle
export const FILM_MIN = 110

// The Film circle as big as its room allows. `beside`: how much width
// something next to it takes (the count-up dial of a block with no limit).
// The circle's hard offset (6) and the line under it (about 40) are left free.
export function filmSize(width: number, height: number, beside = 0): number {
  const fit = Math.min(width - 48 - (beside > 0 ? beside + 20 : 0), height - 58)
  return Math.round(Math.max(FILM_MIN, Math.min(FILM_MAX, fit)))
}

/** Is there more of a scrolling list below what shows? */
export const moreBelow = (content: number, viewport: number, y: number): boolean =>
  viewport > 0 && content - viewport - y > 8
