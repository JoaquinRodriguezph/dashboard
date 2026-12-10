import type { Daily, TierThresholds } from '../types'

// Points = difficulty. Dailies are grouped into tiers by their points:
//   Easy   up to mediumFrom − 1   (0 points counts as Easy too)
//   Medium mediumFrom … hardFrom − 1
//   Hard   hardFrom and up

export type Tier = 'hard' | 'medium' | 'easy'

/** Shown in this order: the hardest things first. */
export const TIER_ORDER: Tier[] = ['hard', 'medium', 'easy']

export const DEFAULT_TIERS: TierThresholds = { mediumFrom: 11, hardFrom: 26 }

export function tierOf(points: number, t: TierThresholds): Tier {
  if (points >= t.hardFrom) return 'hard'
  if (points >= t.mediumFrom) return 'medium'
  return 'easy'
}

/** "Easy 1–10 · Medium 11–25 · Hard 26+" style ranges, for labels and Settings. */
export function tierRange(tier: Tier, t: TierThresholds): string {
  if (tier === 'hard') return `${t.hardFrom}+`
  if (tier === 'medium') return `${t.mediumFrom}–${t.hardFrom - 1}`
  return `1–${t.mediumFrom - 1}`
}

/** Thresholds that make sense: Easy has at least 1, Hard starts above Medium, max 999. */
export function validTiers(t: TierThresholds): boolean {
  return Number.isInteger(t.mediumFrom) && Number.isInteger(t.hardFrom) && t.mediumFrom >= 2 && t.hardFrom > t.mediumFrom && t.hardFrom <= 999
}

/**
 * Groups dailies into tiers (Hard → Medium → Easy). Inside a tier they're sorted
 * by points, highest first; dailies with the SAME points keep your own order
 * (the order they're stored in, which drag-and-drop changes).
 * Empty tiers are left out.
 */
export function groupByTier(dailies: Daily[], t: TierThresholds): { tier: Tier; dailies: Daily[] }[] {
  const position = new Map(dailies.map((d, i) => [d.id, i]))
  return TIER_ORDER.map((tier) => ({
    tier,
    dailies: dailies
      .filter((d) => tierOf(d.points, t) === tier)
      .sort((a, b) => b.points - a.points || position.get(a.id)! - position.get(b.id)!),
  })).filter((g) => g.dailies.length > 0)
}

/**
 * Moves a daily one place up/down among dailies with the same points, or to
 * the spot where another one was dropped, and returns the full new stored order.
 * Only same-points dailies in the same group can swap: a different-points neighbour would just be
 * sorted back by points.
 */
export function reorderSamePoints(dailies: Daily[], movedId: string, targetId: string): Daily[] {
  const moved = dailies.find((d) => d.id === movedId)
  const target = dailies.find((d) => d.id === targetId)
  if (!moved || !target || moved.points !== target.points || moved.category !== target.category || movedId === targetId) return dailies
  // The slots (indexes in the stored list) these same-points dailies occupy stay
  // the same; only which daily sits in which slot changes.
  const peers = dailies.filter((d) => d.points === moved.points && d.category === moved.category)
  const slots = peers.map((p) => dailies.indexOf(p))
  const order = peers.filter((p) => p.id !== movedId)
  order.splice(peers.findIndex((p) => p.id === targetId), 0, moved)
  const next = [...dailies]
  slots.forEach((slot, i) => (next[slot] = order[i]))
  return next
}
