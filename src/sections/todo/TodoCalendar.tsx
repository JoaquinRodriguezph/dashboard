import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { animated, useSpring } from '@react-spring/web'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { buttonClass } from '../../components/buttonStyles'
import { DayNoteEditor } from '../../components/DayNoteEditor'
import { IconButton } from '../../components/IconButton'
import { pointsField } from '../../components/PointsBadge'
import { TextForm } from '../../components/TextForm'
import { addDaysKey, isInMonth, monthGrid, monthLabel, monthOf, shiftMonth, tasksByDay, type DayInfo, type MonthRef } from '../../lib/calendar'
import { noteRuns, runLabel, useDayNotes } from '../../lib/dayNotes'
import { fromDateKey, toDateKey } from '../../lib/dates'
import { parsePoints } from '../../lib/score'
import { DEFAULT_POINTS } from '../../storage'
import type { DateKey, DayNote, Todo } from '../../types'
import { CompletedRow } from './CompletedView'
import { TodoTaskList, type TodoActions } from './TodoTaskList'

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] // weeks start on Sunday, like the weekly goal

interface TodoCalendarProps extends TodoActions {
  todos: Todo[]
  /** The tasks to list as "due", sorted: unfinished ones, plus any just completed that are sliding away. */
  active: Todo[]
  today: DateKey
  onRestore: (todo: Todo) => void
  onAdd: (input: { text: string; dueDate?: DateKey; points: number }) => void
}

const longDate = (key: DateKey) => fromDateKey(key).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
const shortDate = (key: DateKey) => fromDateKey(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

/** What a screen reader hears for one day, e.g. "Tuesday, November 17, today, 2 tasks, 1 overdue day". */
function dayLabel(key: DateKey, today: DateKey, info: DayInfo | undefined, note: DayNote | undefined): string {
  const parts = [longDate(key)]
  if (note?.title) parts.push(note.title)
  if (note?.vacation) parts.push('vacation day')
  if (key === today) parts.push('today')
  if (info?.open) parts.push(`${info.open} open task${info.open === 1 ? '' : 's'}`)
  if (info?.done) parts.push(`${info.done} completed`)
  if (info?.overdue) parts.push('overdue')
  return parts.join(', ')
}

/**
 * The To-Do month calendar. Same data as the list view (the To-Do card passes
 * the tasks and the actions in), so anything changed here shows up there too.
 */
export function TodoCalendar({ todos, active, today, onAdd, onRestore, ...actions }: TodoCalendarProps) {
  const [selected, setSelected] = useState<DateKey>(today)
  const [month, setMonth] = useState<MonthRef>(() => monthOf(today))
  const [adding, setAdding] = useState(false)
  const days = monthGrid(month)
  const byDay = tasksByDay(todos, today)
  const notes = useDayNotes() ?? {}
  // The titled days and vacations in this month, listed under the calendar.
  const inMonth = days.filter((key) => isInMonth(key, month))
  const runs = noteRuns(notes).filter((r) => r.from <= inMonth[inMonth.length - 1] && r.to >= inMonth[0])

  // A short sideways slide when the month changes (skipped with reduce motion).
  const [slide, slideApi] = useSpring(() => ({ x: 0, opacity: 1 }))
  const goToMonth = (next: MonthRef, direction: number) => {
    setMonth(next)
    slideApi.start({ from: { x: direction * 24, opacity: 0 }, to: { x: 0, opacity: 1 }, config: { tension: 380, friction: 34 } })
  }

  const select = (key: DateKey) => {
    setSelected(key)
    setAdding(false)
    const m = monthOf(key)
    if (m.year !== month.year || m.month !== month.month) goToMonth(m, key > selected ? 1 : -1)
  }

  // Keyboard: arrows move a day / a week, Page Up/Down a month. Only the selected
  // day is in the Tab order ("roving tabindex"), so Tab jumps past the grid.
  const cellRefs = useRef(new Map<DateKey, HTMLButtonElement>())
  const focusAfterMove = useRef(false)
  useEffect(() => {
    if (!focusAfterMove.current) return
    focusAfterMove.current = false
    cellRefs.current.get(selected)?.focus()
  }, [selected, month])

  const onGridKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    let next: DateKey | null = step ? addDaysKey(selected, step) : null
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      // Same day number in the previous/next month (Jan 31 → Feb 28, the last day that exists).
      const d = fromDateKey(selected)
      const m = d.getMonth() + (e.key === 'PageDown' ? 1 : -1)
      const lastDay = new Date(d.getFullYear(), m + 1, 0).getDate() // day 0 = last day of the month before
      next = toDateKey(new Date(d.getFullYear(), m, Math.min(d.getDate(), lastDay)))
    }
    if (!next) return
    e.preventDefault()
    focusAfterMove.current = true
    select(next)
  }

  const due = active.filter((t) => t.dueDate === selected)
  const undated = active.filter((t) => !t.dueDate)
  const completed = todos.filter((t) => t.completed && t.completedOn === selected)
  const viewingToday = selected === today && month.year === monthOf(today).year && month.month === monthOf(today).month

  return (
    <div>
      {/* Month navigation */}
      <div className="mb-2 flex items-center gap-1">
        <IconButton label="Previous month" onClick={() => goToMonth(shiftMonth(month, -1), -1)}>
          <ChevronLeft size={18} />
        </IconButton>
        <p className="min-w-0 flex-1 text-center text-sm font-semibold" aria-live="polite">
          {monthLabel(month)}
        </p>
        <IconButton label="Next month" onClick={() => goToMonth(shiftMonth(month, 1), 1)}>
          <ChevronRight size={18} />
        </IconButton>
        <button
          type="button"
          onClick={() => select(today)}
          disabled={viewingToday}
          className={buttonClass('outline')}
        >
          Today
        </button>
      </div>

      <div className="grid grid-cols-7 text-center text-xs text-muted" aria-hidden>
        {WEEKDAYS.map((d, i) => (
          <span key={i} className="py-1">
            {d}
          </span>
        ))}
      </div>

      <animated.div
        style={slide}
        role="group"
        aria-label={`${monthLabel(month)}. Use the arrow keys to move between days.`}
        onKeyDown={onGridKey}
        className="grid grid-cols-7 gap-0.5"
      >
        {days.map((key) => {
          const info = byDay.get(key)
          const note = notes[key]
          const isSelected = key === selected
          const isToday = key === today
          const inMonth = isInMonth(key, month)
          const dots = Math.min(info?.open ?? 0, 3)
          return (
            <button
              key={key}
              ref={(el) => {
                if (el) cellRefs.current.set(key, el)
                else cellRefs.current.delete(key)
              }}
              type="button"
              tabIndex={isSelected ? 0 : -1}
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              aria-label={dayLabel(key, today, info, note)}
              title={note?.title ?? (note?.vacation ? 'Vacation day' : undefined)}
              onClick={() => select(key)}
              className={`relative flex h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg text-sm tabular-nums transition duration-150 active:scale-95 motion-reduce:transition-none ${
                isSelected
                  ? 'bg-accent font-semibold text-accent-fg'
                  : `${note?.vacation ? 'bg-vacation/25 hover:bg-vacation/40' : 'hover:bg-surface-hover'} ${isToday ? 'font-semibold ring-2 ring-accent ring-inset' : ''} ${
                      info?.overdue ? 'font-semibold text-danger' : inMonth ? '' : 'text-muted/70'
                    }`
              }`}
            >
              <span>{fromDateKey(key).getDate()}</span>
              {/* A little corner mark on days with a title */}
              {note?.title && (
                <span aria-hidden className={`absolute top-1 right-1 size-1.5 rounded-[2px] ${isSelected ? 'bg-accent-fg' : 'bg-vacation'}`} />
              )}
              {/* A filled green dot if something was completed that day, then up to three outlined
                  dots for unfinished tasks due (red once overdue), and a "+" for more. */}
              <span className="flex h-2 items-center gap-0.5" aria-hidden>
                {info?.done ? <span className={`size-2 rounded-full ${isSelected ? 'bg-accent-fg' : 'bg-done'}`} /> : null}
                {Array.from({ length: dots }, (_, i) => (
                  <span
                    key={i}
                    className={`size-1.5 rounded-full border-[1.5px] ${isSelected ? 'border-accent-fg' : info?.overdue ? 'border-danger' : 'border-accent'}`}
                  />
                ))}
                {(info?.open ?? 0) > 3 && <span className="text-[9px] leading-none font-bold">+</span>}
              </span>
            </button>
          )
        })}
      </animated.div>

      {/* Legend */}
      <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted" aria-hidden>
        {[
          ['size-2 bg-done', 'Completed'],
          ['size-1.5 border-[1.5px] border-accent', 'Due'],
          ['size-1.5 border-[1.5px] border-danger', 'Overdue'],
        ].map(([cls, label]) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className={`rounded-full ${cls}`} /> {label}
          </span>
        ))}
        {runs.some((r) => r.title) && (
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-[2px] bg-vacation" /> Titled
          </span>
        )}
        {runs.some((r) => r.vacation) && (
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-[3px] bg-vacation/40" /> Vacation
          </span>
        )}
      </div>

      {/* This month's titles, e.g. "Dec 20 – Dec 26  Baguio trip" */}
      {runs.length > 0 && (
        <ul className="mt-2 space-y-0.5">
          {runs.map((r) => (
            <li key={r.from}>
              <button
                type="button"
                onClick={() => select(r.from)}
                className="flex min-h-8 w-full items-baseline gap-2 rounded-lg px-2 py-1 text-left text-sm transition-colors hover:bg-surface-hover motion-reduce:transition-none"
              >
                <span className="shrink-0 text-xs text-muted tabular-nums">{runLabel(r)}</span>
                <span className="min-w-0 truncate">{r.title ?? 'Vacation'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* The selected day: what's due, then what was completed */}
      <div className="mt-4 border-t border-line pt-3">
        <p className="mb-1 px-1 text-sm font-medium">
          {shortDate(selected)}
          {selected === today && <span className="text-muted"> · Today</span>}
        </p>
        <div className="px-1">
          <DayNoteEditor key={selected} date={selected} note={notes[selected]} />
        </div>
        <p className="mt-2 px-1 text-xs font-semibold tracking-wide text-muted uppercase">Due</p>
        {due.length === 0 && !adding && <p className="px-1 py-1 text-sm text-muted">Nothing due this day.</p>}
        {/* key={selected}: another day is a fresh list, swapped instantly instead of every row animating out. */}
        <TodoTaskList key={selected} items={due} today={today} showDates={false} {...actions} />
        <div className="mt-1">
          {adding ? (
            <TextForm
              key={selected}
              fields={[{ name: 'text', placeholder: `Task for ${shortDate(selected)}`, required: true }, pointsField()]}
              submitLabel="Add"
              onSubmit={({ text, points }) => onAdd({ text, dueDate: selected, points: parsePoints(points) ?? DEFAULT_POINTS })}
              onCancel={() => setAdding(false)}
              clearOnSubmit
            />
          ) : (
            <button type="button" onClick={() => setAdding(true)} className={buttonClass('ghost', 'md')}>
              <Plus size={16} /> Add task for {shortDate(selected)}
            </button>
          )}
        </div>
      </div>

      {completed.length > 0 && (
        <div className="mt-3">
          <p className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">Completed</p>
          <ul className="-mx-1">
            {completed.map((t) => (
              <CompletedRow key={t.id} todo={t} today={today} onRestore={onRestore} onDelete={actions.onDelete} />
            ))}
          </ul>
        </div>
      )}

      {/* Tasks without a date, so nothing disappears in calendar view */}
      {undated.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="mb-1 px-1 text-sm font-medium">No date</p>
          <TodoTaskList items={undated} today={today} {...actions} />
        </div>
      )}
    </div>
  )
}
