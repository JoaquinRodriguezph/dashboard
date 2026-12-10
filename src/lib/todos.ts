import { addDays, daysUntilSunday, fromDateKey, toDateKey } from './dates'
import type { DateKey, Todo } from '../types'

export type DueStatus = 'overdue' | 'today' | 'upcoming' | 'none'

/**
 * Whole days from `from` to `to` (both "YYYY-MM-DD"). Negative = in the past.
 * Uses Date.UTC so daylight-saving changes can't make a day 23 or 25 hours long.
 */
export function daysBetween(from: DateKey, to: DateKey): number {
  const [y1, m1, d1] = from.split('-').map(Number)
  const [y2, m2, d2] = to.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000)
}

export function dueStatus(due: DateKey | undefined, today: DateKey): DueStatus {
  if (!due) return 'none'
  const diff = daysBetween(today, due)
  return diff < 0 ? 'overdue' : diff === 0 ? 'today' : 'upcoming'
}

/**
 * "Today", "Tomorrow", "Fri, Nov 7", "2 days overdue" (year shown only if it's not this year).
 * For a completed task a past date is just a date: it isn't "overdue" any more.
 */
export function dueLabel(due: DateKey, today: DateKey, completed = false): string {
  const diff = daysBetween(today, due)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff < 0 && !completed) return `${-diff} day${diff === -1 ? '' : 's'} overdue`
  const date = fromDateKey(due)
  const sameYear = due.slice(0, 4) === today.slice(0, 4)
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

const GROUP_ORDER: Record<DueStatus, number> = { overdue: 0, today: 1, upcoming: 2, none: 3 }

/**
 * Open tasks: overdue (oldest first) → today → upcoming (soonest first) → no date
 * (in the order they were added). Completed tasks go last, most recently finished first.
 */
export function sortTodos(todos: Todo[], today: DateKey): Todo[] {
  const open = todos.filter((t) => !t.completed)
  const done = todos.filter((t) => t.completed)
  open.sort((a, b) => {
    const ga = GROUP_ORDER[dueStatus(a.dueDate, today)]
    const gb = GROUP_ORDER[dueStatus(b.dueDate, today)]
    if (ga !== gb) return ga - gb
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate)
    return a.createdAt.localeCompare(b.createdAt)
  })
  done.sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  return [...open, ...done]
}

/** For tasks completed before `completedOn` was saved: the local date of completedAt (or, failing that, createdAt). */
export function guessCompletedOn(t: Pick<Todo, 'completedAt' | 'createdAt'>): DateKey {
  for (const iso of [t.completedAt, t.createdAt]) {
    const date = new Date(iso ?? NaN)
    if (!Number.isNaN(date.getTime())) return toDateKey(date)
  }
  return toDateKey(new Date())
}

/** "Today", "Yesterday", "Mon, Dec 8" (with the year if it isn't this year). */
export function dayHeading(date: DateKey, today: DateKey): string {
  if (daysBetween(date, today) === 1) return 'Yesterday'
  return dueLabel(date, today, true)
}

/** Completed tasks grouped by the day they were completed, newest first, at most `limit` tasks. */
export function groupByCompletion(done: Todo[], limit = Infinity): { date: DateKey; todos: Todo[] }[] {
  const sorted = [...done].sort(
    (a, b) => (b.completedOn ?? '').localeCompare(a.completedOn ?? '') || (b.completedAt ?? '').localeCompare(a.completedAt ?? ''),
  )
  const groups = new Map<DateKey, Todo[]>()
  for (const t of sorted.slice(0, limit)) {
    const date = t.completedOn ?? guessCompletedOn(t)
    groups.set(date, [...(groups.get(date) ?? []), t])
  }
  return [...groups].map(([date, todos]) => ({ date, todos }))
}

/** For a completed task: its due date as text, and how many days late it was (0 or less = on time). null = no due date. */
export function timeliness(t: Todo, today: DateKey): { due: string; daysLate: number } | null {
  if (!t.dueDate || !t.completedOn) return null
  return { due: dueLabel(t.dueDate, today, true), daysLate: daysBetween(t.dueDate, t.completedOn) }
}

/** Quick-pick dates for the date field. */
export function quickDates(today: DateKey): { label: string; value: DateKey }[] {
  const t = fromDateKey(today)
  return [
    { label: 'Today', value: today },
    { label: 'Tomorrow', value: toDateKey(addDays(t, 1)) },
    // Weeks run Sunday–Saturday, so "next week" = the coming Sunday (a Sunday → 7 days later).
    { label: 'Next week', value: toDateKey(addDays(t, daysUntilSunday(t))) },
  ]
}
