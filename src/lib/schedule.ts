import { fromDateKey } from './dates'
import type { DateKey, Daily, Settings } from '../types'

// Weekday schedules for dailies. Days are numbered like JavaScript's getDay():
// 0 = Sunday … 6 = Saturday (weeks start on Sunday, like the weekly goal).

export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
export const WEEKDAYS = [1, 2, 3, 4, 5]
export const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** The days a daily is done on (every day if it has no schedule). */
export const scheduleOf = (d: Pick<Daily, 'scheduleDays'>): number[] => d.scheduleDays ?? EVERY_DAY

export function isScheduledOn(d: Pick<Daily, 'scheduleDays'>, date: DateKey): boolean {
  return scheduleOf(d).includes(fromDateKey(date).getDay())
}

/** "Every day", "Weekdays", "Weekends", or "Mon, Wed, Fri". */
export function scheduleLabel(days: number[]): string {
  const key = [...days].sort().join('')
  if (key === '0123456') return 'Every day'
  if (key === '12345') return 'Weekdays'
  if (key === '06') return 'Weekends'
  return [...days].sort().map((d) => DAY_NAMES[d]).join(', ')
}

/** Cleans a list of days: whole numbers 0–6, no repeats, sorted. Every day → undefined (= no schedule). */
export function normalizeSchedule(days: number[]): number[] | undefined {
  const clean = [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
  return clean.length === 7 ? undefined : clean
}

/** Points of the dailies scheduled on a date: today's "possible" score from dailies. */
export function scheduledPoints(dailies: Pick<Daily, 'points' | 'scheduleDays'>[], date: DateKey): number {
  return dailies.filter((d) => isScheduledOn(d, date)).reduce((sum, d) => sum + d.points, 0)
}

/**
 * The target for a day, from the current settings:
 *  - fixed:   dailyTarget
 *  - percent: targetPercent % of that day's scheduled points, rounded (at least 1)
 * Used by storage when it saves the day's record, and by the score ring, so both agree.
 */
export function targetFor(settings: Pick<Settings, 'targetMode' | 'dailyTarget' | 'targetPercent'>, dailies: Pick<Daily, 'points' | 'scheduleDays'>[], date: DateKey): number {
  if (settings.targetMode === 'fixed') return settings.dailyTarget
  return Math.max(1, Math.round((settings.targetPercent / 100) * scheduledPoints(dailies, date)))
}
