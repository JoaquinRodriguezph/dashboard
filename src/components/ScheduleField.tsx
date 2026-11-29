import { useState } from 'react'
import { DAY_LETTERS, EVERY_DAY, WEEKDAYS } from '../lib/schedule'

// The value is a string of day numbers, e.g. "0123456" (every day) or "135"
// (Mon, Wed, Fri), so it fits TextForm's string values.
export const daysToValue = (days: number[]) => [...days].sort().join('')
export const valueToDays = (value: string) => [...value].map(Number)

const FULL_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

interface ScheduleFieldProps {
  value: string
  onChange: (value: string) => void
}

/**
 * When a daily is done: Every day · Weekdays · Custom. Custom shows seven
 * toggle chips (S M T W T F S). Each chip is a real toggle button with
 * aria-pressed, so screen readers say "Monday, pressed".
 */
export function ScheduleField({ value, onChange }: ScheduleFieldProps) {
  // Which button is chosen is remembered separately from the days: choosing
  // "Custom" while the days happen to be Mon–Fri must still show the day chips.
  const [mode, setMode] = useState<'every' | 'weekdays' | 'custom'>(() =>
    value === daysToValue(EVERY_DAY) ? 'every' : value === daysToValue(WEEKDAYS) ? 'weekdays' : 'custom',
  )
  const preset = mode
  const days = valueToDays(value)
  const choose = (next: 'every' | 'weekdays', daysForIt: number[]) => {
    setMode(next)
    onChange(daysToValue(daysForIt))
  }

  const chip = (active: boolean) =>
    `rounded-full border px-2.5 py-1 text-xs transition duration-150 active:scale-95 motion-reduce:transition-none ${
      active ? 'border-accent bg-accent-soft text-fg' : 'border-line text-muted hover:border-accent/50 hover:text-fg'
    }`

  const toggleDay = (d: number) => onChange(daysToValue(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]))

  return (
    <div className="px-1">
      <div role="group" aria-label="Schedule" className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm text-muted">Repeat</span>
        <button type="button" aria-pressed={preset === 'every'} onClick={() => choose('every', EVERY_DAY)} className={chip(preset === 'every')}>
          Every day
        </button>
        <button type="button" aria-pressed={preset === 'weekdays'} onClick={() => choose('weekdays', WEEKDAYS)} className={chip(preset === 'weekdays')}>
          Weekdays
        </button>
        <button
          type="button"
          aria-pressed={preset === 'custom'}
          // Custom starts from the current days (or Mon/Wed/Fri if it was "every day").
          onClick={() => {
            if (preset === 'every') onChange('135')
            setMode('custom')
          }}
          className={chip(preset === 'custom')}
        >
          Custom
        </button>
      </div>
      {preset === 'custom' && (
        <div role="group" aria-label="Days of the week" className="mt-2 flex gap-1">
          {DAY_LETTERS.map((letter, d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days.includes(d)}
              aria-label={FULL_NAMES[d]}
              onClick={() => toggleDay(d)}
              className={`inline-flex size-9 items-center justify-center rounded-full text-sm font-medium transition duration-150 active:scale-95 motion-reduce:transition-none ${
                days.includes(d) ? 'bg-accent text-accent-fg' : 'border border-line text-muted hover:border-accent/50 hover:text-fg'
              }`}
            >
              {letter}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
