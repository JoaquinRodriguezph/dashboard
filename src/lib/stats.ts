import type { DateKey, HistoryDay } from '../types'

// Statistics maths, kept as plain functions so they're easy to test.
// They all take HistoryDay[] as returned by history.getRange(): one entry per
// day, oldest first, missed days included with score 0.

export interface Streaks {
  /** Days in a row with the target reached, ending today (or yesterday if today isn't reached yet). */
  current: number
  /** The longest such run ever. */
  best: number
  /** Missed days that a streak freeze saved (they don't break the streak, and don't add to it). */
  frozen: DateKey[]
}

/**
 * Walks through the days oldest first, counting runs of reached days.
 *
 * Streak freeze (when `freeze` is on): one per week (Sunday–Saturday), not
 * saved up. If a day is missed while a streak is going, the week's freeze is
 * used automatically and the streak carries on. It saves exactly one day:
 * two misses in a row still break it.
 *
 * Today doesn't break the streak until it's over: in the morning, before
 * you've reached today's target, yesterday's streak still counts.
 */
export function streaks(days: HistoryDay[], today: DateKey, { freeze = false } = {}): Streaks {
  let best = 0
  let run = 0
  let previousFrozen = false
  const frozen: DateKey[] = []
  const weeksUsed = new Set<DateKey>()

  for (const d of days) {
    if (d.date === today && !d.reached) break // today is still in progress
    if (d.reached) {
      run++
      previousFrozen = false
    } else {
      const week = weekOf(d.date)
      if (freeze && run > 0 && !previousFrozen && !weeksUsed.has(week)) {
        weeksUsed.add(week)
        frozen.push(d.date)
        previousFrozen = true
      } else {
        run = 0
        previousFrozen = false
      }
    }
    best = Math.max(best, run)
  }
  return { current: run, best, frozen }
}

/** The Sunday that starts the week of a "YYYY-MM-DD" date (also "YYYY-MM-DD"). */
export function weekOf(date: DateKey): DateKey {
  const [y, m, d] = date.split('-').map(Number)
  const day = new Date(y, m - 1, d)
  day.setDate(day.getDate() - day.getDay())
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}

export interface PeriodSummary {
  /** Days in the period so far (since history started). */
  days: number
  /** How many of those reached the target. */
  reached: number
  /** Total points. */
  total: number
  /** Average daily score, missed days counting as 0. */
  average: number
}

export function summarize(days: HistoryDay[]): PeriodSummary {
  const total = days.reduce((sum, d) => sum + d.score, 0)
  return {
    days: days.length,
    reached: days.filter((d) => d.reached).length,
    total,
    average: days.length > 0 ? Math.round(total / days.length) : 0,
  }
}

/** Heatmap colour level for a day. */
export type DayLevel = 'reached' | 'partial' | 'missed'

export function dayLevel(d: HistoryDay): DayLevel {
  if (d.reached) return 'reached'
  return d.score > 0 ? 'partial' : 'missed'
}
