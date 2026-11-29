import type { DateKey } from '../types'

// About 1 in 8 ticks earns bonus points. Which ones is decided by a hash of
// (what was ticked + the date), not by Math.random(): ticking, unticking and
// re-ticking the same thing gives the same answer, so a bonus can't be
// "fished for", and tomorrow everything gets a fresh chance.

const CHANCE = 8

/** FNV-1a: a tiny, well-mixed string hash. */
function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** The bonus for ticking this item today: half its points (at least 5), or 0 if it's not a lucky one. */
export function bonusFor(kind: string, id: string, date: DateKey, points: number): number {
  if (points <= 0) return 0
  return hash(`${kind}:${id}:${date}`) % CHANCE === 0 ? Math.max(5, Math.round(points * 0.5)) : 0
}
