import { scheduleOf } from './schedule'
import type { Daily } from '../types'

/**
 * What an average day of dailies is worth: each daily's points × the share of
 * the week it's scheduled on. (Without schedules, that's simply the total.)
 */
export function averageDayPoints(dailies: Pick<Daily, 'points' | 'scheduleDays'>[]): number {
  return Math.round(dailies.reduce((sum, d) => sum + (d.points ?? 0) * (scheduleOf(d).length / 7), 0))
}

/**
 * A sensible fixed daily target: 80% of an average day's dailies, rounded to
 * the nearest 5 (at least 10). Not 100%: a good day shouldn't require every
 * single thing, and To-Do tasks can make up the rest.
 */
export function suggestTarget(dailies: Pick<Daily, 'points' | 'scheduleDays'>[]): number {
  return Math.max(10, Math.round((averageDayPoints(dailies) * 0.8) / 5) * 5)
}

/** Whole points from 0 to 999 (what the number inputs accept). */
export function parsePoints(value: string): number | null {
  if (!/^\d{1,3}$/.test(value.trim())) return null
  return Number(value)
}
