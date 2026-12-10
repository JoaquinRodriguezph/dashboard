import { Droplets, type LucideIcon } from 'lucide-react'
import type { Daily } from '../types'

// Categories for dailies. A daily with a category is shown in that category's
// own group, whatever its points. A daily without one is sorted into the
// difficulty tiers (see lib/tiers.ts).
//
// To add a category: add one entry here (and, for a new colour, a token in
// index.css). The picker in the add/edit form and the group on the Dailies
// card appear by themselves.

export interface Category {
  /** Saved on the daily, so never change it once it's in use. */
  id: string
  label: string
  icon: LucideIcon
  /** Text colour of the group's label, written out in full so Tailwind can see it. */
  className: string
}

export const CATEGORIES: Category[] = [{ id: 'hygiene', label: 'Hygiene', icon: Droplets, className: 'text-hygiene' }]

/** The daily's category, if it has one this version of the app knows. */
export const categoryOf = (d: Pick<Daily, 'category'>): Category | undefined => CATEGORIES.find((c) => c.id === d.category)

/** Dailies sorted into difficulty tiers: those without a (known) category. */
export const withoutCategory = (dailies: Daily[]): Daily[] => dailies.filter((d) => !categoryOf(d))

/**
 * One group per category that has dailies. Inside a group, like in a tier:
 * highest points first, and your own order among the same points (sort() keeps
 * the order of equal items).
 */
export function groupByCategory(dailies: Daily[]): { category: Category; dailies: Daily[] }[] {
  return CATEGORIES.map((category) => ({
    category,
    dailies: dailies.filter((d) => d.category === category.id).sort((a, b) => b.points - a.points),
  })).filter((g) => g.dailies.length > 0)
}
