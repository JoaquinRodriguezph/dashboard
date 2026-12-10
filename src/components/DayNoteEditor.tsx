import { useState, type FormEvent } from 'react'
import { Palmtree, Pencil } from 'lucide-react'
import { MAX_TITLE } from '../lib/dayNotes'
import { dayNotes } from '../storage'
import type { DateKey, DayNote } from '../types'
import { buttonClass } from './buttonStyles'
import { IconButton } from './IconButton'
import { Switch } from './Switch'

/**
 * A day's title and vacation switch: shown as text, with a small form to edit.
 * Used on the Statistics page and under the To-Do calendar.
 * Give it key={date}, so picking another day closes the form.
 */
export function DayNoteEditor({ date, note }: { date: DateKey; note: DayNote | undefined }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const [vacation, setVacation] = useState(false)

  const edit = () => {
    setTitle(note?.title ?? '')
    setVacation(!!note?.vacation)
    setEditing(true)
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    await dayNotes.set(date, { title, vacation })
    setEditing(false)
  }

  if (editing) {
    return (
      <form
        onSubmit={save}
        onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
        className="my-2 flex flex-col gap-3 rounded-xl border border-line bg-bg/60 p-3"
      >
        <input
          type="text"
          value={title}
          maxLength={MAX_TITLE}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title, e.g. Baguio trip"
          aria-label="Day title"
          autoFocus
          className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none placeholder:text-muted focus:border-accent sm:text-sm"
        />
        <Switch label="Rest / vacation day" hint="Doesn’t break your streak or count as missed" checked={vacation} onChange={setVacation} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setEditing(false)} className={buttonClass('ghost', 'md')}>
            Cancel
          </button>
          <button type="submit" className={buttonClass('primary', 'md')}>
            Save
          </button>
        </div>
      </form>
    )
  }

  if (!note) {
    return (
      <button type="button" onClick={edit} className={`${buttonClass('ghost')} -ml-1.5`}>
        <Pencil size={14} /> Add title or vacation
      </button>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        {note.title && <p className="min-w-0 font-semibold break-words">{note.title}</p>}
        {note.vacation && (
          <span className="inline-flex items-center gap-1 rounded-full bg-vacation/30 px-2 py-0.5 text-xs font-medium">
            <Palmtree size={12} aria-hidden /> Vacation day
          </span>
        )}
      </div>
      <IconButton label="Edit day title or vacation" onClick={edit}>
        <Pencil size={16} />
      </IconButton>
    </div>
  )
}
