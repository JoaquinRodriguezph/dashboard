import { useState } from 'react'
import { CalendarDays, CheckCircle2, RotateCcw, Search, Trash2 } from 'lucide-react'
import { buttonClass } from '../../components/buttonStyles'
import { IconButton } from '../../components/IconButton'
import { PointsBadge } from '../../components/PointsBadge'
import { dayHeading, groupByCompletion, timeliness } from '../../lib/todos'
import type { DateKey, Todo } from '../../types'

const PAGE = 60

export interface CompletedActions {
  onRestore: (todo: Todo) => void
  onDelete: (todo: Todo) => void
}

/** One finished task: name, points, due date, on time or late. Also used in the calendar's day panel. */
export function CompletedRow({ todo, today, onRestore, onDelete }: CompletedActions & { todo: Todo; today: DateKey }) {
  const when = timeliness(todo, today)
  return (
    <li className="flex items-center gap-1 rounded-xl px-1 transition-colors hover:bg-surface-hover/70">
      <CheckCircle2 size={18} className="mx-1.5 shrink-0 text-done" aria-hidden />
      <div className="min-w-0 flex-1 py-2">
        <p className="text-sm break-words">{todo.text}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
          <PointsBadge points={todo.points} muted />
          {when ? (
            <span className="inline-flex items-center gap-1">
              <CalendarDays size={12} aria-hidden /> Due {when.due} ·{' '}
              <span className={when.daysLate > 0 ? 'font-medium text-danger' : 'font-medium text-done'}>
                {when.daysLate > 0 ? `${when.daysLate} day${when.daysLate === 1 ? '' : 's'} late` : 'on time'}
              </span>
            </span>
          ) : (
            <span>No due date</span>
          )}
        </div>
      </div>
      <IconButton label={`Restore "${todo.text}"`} onClick={() => onRestore(todo)}>
        <RotateCcw size={16} />
      </IconButton>
      <IconButton label={`Delete "${todo.text}" permanently`} tone="danger" onClick={() => onDelete(todo)}>
        <Trash2 size={16} />
      </IconButton>
    </li>
  )
}

/** To-Do → Completed: everything finished, grouped by the day it was finished, newest first. */
export function CompletedView({ todos, today, ...actions }: CompletedActions & { todos: Todo[]; today: DateKey }) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)

  const q = query.trim().toLowerCase()
  const done = todos.filter((t) => t.completed)
  const found = q ? done.filter((t) => t.text.toLowerCase().includes(q)) : done
  const groups = groupByCompletion(found, limit)

  if (done.length === 0) {
    return <p className="py-2 text-sm text-muted">Nothing here yet. Tasks you complete are kept here.</p>
  }

  return (
    <div>
      <label className="relative block">
        <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(PAGE)
          }}
          placeholder="Search completed tasks"
          aria-label="Search completed tasks"
          className="w-full rounded-lg border border-line bg-surface py-2 pr-3 pl-9 text-base outline-none placeholder:text-muted focus:border-accent sm:text-sm"
        />
      </label>
      <p className="mt-1.5 px-1 text-xs text-muted" aria-live="polite">
        {q ? `${found.length} of ${done.length} tasks` : `${done.length} completed`}
      </p>

      {groups.map(({ date, todos: list }) => (
        <section key={date} aria-label={dayHeading(date, today)} className="mt-3">
          <h3 className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">{dayHeading(date, today)}</h3>
          <ul className="-mx-1 mt-0.5">
            {list.map((t) => (
              <CompletedRow key={t.id} todo={t} today={today} {...actions} />
            ))}
          </ul>
        </section>
      ))}

      {found.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + PAGE)} className={`${buttonClass('ghost', 'md')} mt-2`}>
          Show more
        </button>
      )}
    </div>
  )
}
