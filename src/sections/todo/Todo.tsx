import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animated, useSpring } from '@react-spring/web'
import { Plus } from 'lucide-react'
import { buttonClass } from '../../components/buttonStyles'
import { CollapsibleCard } from '../../components/CollapsibleCard'
import { Tabs } from '../../components/Tabs'
import { TextForm } from '../../components/TextForm'
import { useCollapsible, useTodoView } from '../../lib/settings'
import { tickFeedback } from '../../lib/feedback'
import { dayHeading, dueStatus, sortTodos } from '../../lib/todos'
import { showUndo } from '../../lib/undo'
import { useReducedMotion } from '../../lib/useReducedMotion'
import { useToday } from '../../lib/useToday'
import {
  addTodo,
  completeTodo,
  deleteTodo,
  getTodos,
  onDataChange,
  restoreTodo,
  restoreWarning,
  updateTodo,
} from '../../storage'
import type { DateKey, Todo as TodoItem } from '../../types'
import { CompletedView } from './CompletedView'
import { TodoCalendar } from './TodoCalendar'
import { TodoTaskList, todoFields, toTodoInput, type TodoActions } from './TodoTaskList'

const VIEWS = [
  { id: 'list' as const, label: 'List' },
  { id: 'calendar' as const, label: 'Calendar' },
  { id: 'completed' as const, label: 'Completed' },
]

/** How long a finished task stays, ticked and struck through, before it slides away. */
const LEAVE_MS = 450

/** The header line: what matters today first, e.g. "2 due today · 1 overdue". */
function todoSummary(open: number, dueToday: number, overdue: number): ReactNode {
  if (open === 0) return 'Nothing to do'
  if (dueToday === 0 && overdue === 0) return `${open} open`
  return (
    <>
      {dueToday > 0 && `${dueToday} due today`}
      {dueToday > 0 && overdue > 0 && ' · '}
      {overdue > 0 && <span className="font-medium text-danger">{overdue} overdue</span>}
    </>
  )
}

/**
 * The To-Do card. It owns the task data and the actions (check, edit, delete,
 * add), and hands them to whichever view is showing: the list, the calendar or
 * the completed tasks. All of them read the same `todos`, so a change in one shows up in the other.
 */
export function Todo() {
  const [open, toggle] = useCollapsible('todo')
  const [view, setView] = useTodoView()
  const today = useToday()
  const reducedMotion = useReducedMotion()

  const [todos, setTodos] = useState<TodoItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState(false)
  // Tasks completed a moment ago: already saved as done, but still on screen
  // while the tick and the strike-through play.
  const [leaving, setLeaving] = useState<Set<string>>(new Set())
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  useEffect(() => {
    const load = () =>
      getTodos().then((t) => {
        setTodos(t)
        setLoaded(true)
      })
    void load()
    // Other parts of the page can add tasks too (e.g. Ideas → "Add to To-Do").
    return onDataChange((key) => key === 'todos' && void load())
  }, [])

  const openCount = todos.filter((t) => !t.completed).length
  const overdueCount = todos.filter((t) => !t.completed && dueStatus(t.dueDate, today) === 'overdue').length
  const dueTodayCount = todos.filter((t) => !t.completed && dueStatus(t.dueDate, today) === 'today').length

  const doneLeaving = (id: string) =>
    setLeaving((s) => {
      const next = new Set(s)
      next.delete(id)
      return next
    })

  /** Makes a completed task active again. Asks first if that would cost an earlier day its target. */
  const restore = async (t: TodoItem) => {
    const w = await restoreWarning(t.id)
    if (
      w &&
      !window.confirm(
        `Restoring this takes its points off ${dayHeading(w.date, today)}, which drops below its target (${w.before} → ${w.after} of ${w.target} pts). It could break your streak.\n\nRestore it anyway?`,
      )
    )
      return
    doneLeaving(t.id)
    setTodos(await restoreTodo(t.id))
  }

  // The same actions for every view.
  const actions: TodoActions = {
    onToggle: async (t, completed) => {
      if (!completed) return restore(t) // unticked again while it was still sliding away
      const origin = document.activeElement // the checkbox that was just clicked
      if (!reducedMotion) {
        setLeaving((s) => new Set(s).add(t.id))
        timers.current.push(window.setTimeout(() => doneLeaving(t.id), LEAVE_MS))
      }
      setTodos(await completeTodo(t.id))
      void tickFeedback('todo', t.id, origin)
      showUndo(`Completed “${t.text}”`, () => void restoreTodo(t.id).then(setTodos))
    },
    onUpdate: async (t, input) => setTodos(await updateTodo(t.id, input)),
    onDelete: async (t) => {
      const question = t.completed ? `Delete "${t.text}" permanently? (You keep the points it earned.)` : `Delete "${t.text}"?`
      if (!window.confirm(question)) return
      setTodos(await deleteTodo(t.id))
    },
  }
  const add = async (input: { text: string; dueDate?: DateKey; points: number }) => setTodos(await addTodo(input))

  // The view fades in slightly when you switch (like the Goals tabs).
  const [panelStyle, panelApi] = useSpring(() => ({ opacity: 1, y: 0 }))
  const switchView = (next: typeof view) => {
    if (next === view) return
    setView(next)
    setAdding(false)
    panelApi.start({ from: { opacity: 0, y: 6 }, to: { opacity: 1, y: 0 }, config: { tension: 380, friction: 32 } })
  }

  if (!loaded) return null

  // Active tasks, plus the ones sliding away. Those are sorted as if still open,
  // so a task doesn't jump to another place in the list before it leaves.
  const byId = new Map(todos.map((t) => [t.id, t]))
  const visible = sortTodos(
    todos.filter((t) => !t.completed || leaving.has(t.id)).map((t) => ({ ...t, completed: false })),
    today,
  ).map((t) => byId.get(t.id)!)

  return (
    <CollapsibleCard
      title="To-Do"
      open={open}
      onToggle={toggle}
      summary={todoSummary(openCount, dueTodayCount, overdueCount)}
    >
      <Tabs tabs={VIEWS} active={view} onChange={switchView} label="To-Do view" />

      <animated.div role="tabpanel" style={panelStyle} className="mt-3">
        {view === 'completed' ? (
          <CompletedView todos={todos} today={today} onRestore={restore} onDelete={actions.onDelete} />
        ) : view === 'calendar' ? (
          <TodoCalendar todos={todos} active={visible} today={today} onAdd={add} onRestore={restore} {...actions} />
        ) : (
          <>
            {visible.length === 0 && !adding && <p className="py-2 text-sm text-muted">Nothing to do. Add a task below.</p>}
            <TodoTaskList items={visible} today={today} {...actions} />
            <div className="mt-2">
              {adding ? (
                <TextForm
                  fields={todoFields()}
                  submitLabel="Add"
                  onSubmit={(v) => add(toTodoInput(v))}
                  onCancel={() => setAdding(false)}
                  clearOnSubmit
                />
              ) : (
                <button type="button" onClick={() => setAdding(true)} className={buttonClass('ghost', 'md')}>
                  <Plus size={16} /> Add task
                </button>
              )}
            </div>
          </>
        )}
      </animated.div>
    </CollapsibleCard>
  )
}
