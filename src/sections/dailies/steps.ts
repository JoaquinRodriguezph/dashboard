import type { Daily, DailyStep } from '../../types'

/** Progress through a daily's steps. Checks for steps that were since deleted are ignored. */
export function stepProgress(daily: Daily, checkedIds: string[]): { done: number; total: number; next: DailyStep | null } {
  const steps = daily.steps ?? []
  const done = steps.filter((s) => checkedIds.includes(s.id)).length
  return { done, total: steps.length, next: steps.find((s) => !checkedIds.includes(s.id)) ?? null }
}
