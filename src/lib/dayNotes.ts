import { useEffect, useState } from 'react'
import { addDays, fromDateKey, toDateKey } from './dates'
import { dayNotes, onDataChange } from '../storage'
import type { DateKey, DayNote } from '../types'

// Day titles ("Baguio trip") and vacation days. Saved in storage as dayNotes.

export type DayNotes = Record<DateKey, DayNote>

export const MAX_TITLE = 60

/** Every day's note, kept up to date. null until loaded. */
export function useDayNotes(): DayNotes | null {
  const [notes, setNotes] = useState<DayNotes | null>(null)
  useEffect(() => {
    const load = () => void dayNotes.all().then(setNotes)
    load()
    return onDataChange((key) => key === 'dayNotes' && load())
  }, [])
  return notes
}

/** Days in a row with the same title and the same vacation flag, e.g. a trip. */
export interface NoteRun extends DayNote {
  from: DateKey
  to: DateKey
}

/** Groups notes into runs, oldest first. */
export function noteRuns(notes: DayNotes): NoteRun[] {
  const runs: NoteRun[] = []
  for (const date of Object.keys(notes).sort()) {
    const { title, vacation } = notes[date]
    const last = runs[runs.length - 1]
    if (last && last.title === title && !!last.vacation === !!vacation && toDateKey(addDays(fromDateKey(last.to), 1)) === date) last.to = date
    else runs.push({ from: date, to: date, title, vacation })
  }
  return runs
}

/** "Dec 20" or "Dec 20 – Jan 2, 2027" (the year only when it isn't this year). */
export function runLabel({ from, to }: Pick<NoteRun, 'from' | 'to'>): string {
  const thisYear = String(new Date().getFullYear())
  const fmt = (key: DateKey) =>
    fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(key.startsWith(thisYear) ? {} : { year: 'numeric' }) })
  return from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`
}
