import { useState, type FormEvent } from 'react'
import { Palmtree, Plus, Trash2 } from 'lucide-react'
import { buttonClass } from '../components/buttonStyles'
import { Card } from '../components/Card'
import { IconButton } from '../components/IconButton'
import { MAX_TITLE, noteRuns, runLabel, type DayNotes } from '../lib/dayNotes'
import { daysBetween } from '../lib/todos'
import { dayNotes } from '../storage'
import type { DateKey } from '../types'

const MAX_DAYS = 366

/** Statistics → Vacations: mark a range of days (past or future), and the list of them. */
export function Vacations({ notes, today }: { notes: DayNotes; today: DateKey }) {
  const [adding, setAdding] = useState(false)
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [title, setTitle] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Newest first, so upcoming trips are at the top.
  const trips = noteRuns(notes)
    .filter((r) => r.vacation)
    .reverse()

  const start = () => {
    setFrom(today)
    setTo(today)
    setTitle('')
    setError(null)
    setAdding(true)
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!from || !to) return setError('Pick both dates.')
    const length = daysBetween(from, to) + 1
    if (length < 1) return setError('The last day can’t be before the first day.')
    if (length > MAX_DAYS) return setError('That’s more than a year.')
    await dayNotes.addVacation(from, to, title)
    setAdding(false)
  }

  const dateInput = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="flex-1 text-xs text-muted">
      {label}
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 block w-full min-w-36 rounded-lg border border-line bg-surface px-2 py-1.5 text-base text-fg outline-none focus:border-accent sm:text-sm"
      />
    </label>
  )

  return (
    <Card title="Vacations" meta="Days off don’t break your streak">
      {trips.length > 0 && (
        <ul className="mb-2 max-h-64 space-y-0.5 overflow-y-auto">
          {trips.map((trip) => (
            <li key={trip.from} className="flex items-center gap-2 text-sm">
              <Palmtree size={16} className="shrink-0 text-vacation" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{trip.title ?? 'Vacation'}</span>
              <span className="shrink-0 text-muted">{runLabel(trip)}</span>
              <IconButton
                label={`Remove ${trip.title ?? 'vacation'}, ${runLabel(trip)}`}
                tone="danger"
                onClick={() =>
                  window.confirm(`Remove "${trip.title ?? 'Vacation'}" (${runLabel(trip)})? Those days will count toward your streak again.`) &&
                  void dayNotes.removeRange(trip.from, trip.to)
                }
              >
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <form
          onSubmit={save}
          onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
          className="flex flex-col gap-3 rounded-xl border border-line bg-bg/60 p-3"
        >
          <div className="flex flex-wrap gap-3">
            {dateInput('First day', from, (v) => {
              setFrom(v)
              if (v && v > to) setTo(v) // keep the range the right way round
            })}
            {dateInput('Last day', to, setTo)}
          </div>
          <input
            type="text"
            value={title}
            maxLength={MAX_TITLE}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional), e.g. Baguio trip"
            aria-label="Vacation title"
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none placeholder:text-muted focus:border-accent sm:text-sm"
          />
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className={buttonClass('ghost', 'md')}>
              Cancel
            </button>
            <button type="submit" className={buttonClass('primary', 'md')}>
              Save
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={start} className={buttonClass('ghost', 'md')}>
          <Plus size={16} /> Add vacation
        </button>
      )}
    </Card>
  )
}
