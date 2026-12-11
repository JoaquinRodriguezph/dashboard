import { useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { buttonClass } from '../../components/buttonStyles'
import { Card } from '../../components/Card'
import { Celebration } from '../../components/Celebration'
import { AnimatedList } from '../../components/AnimatedList'
import { pointsField } from '../../components/PointsBadge'
import { daysToValue, valueToDays } from '../../components/ScheduleField'
import { ProgressRing } from '../../components/ProgressRing'
import { TextForm, type TextField } from '../../components/TextForm'
import { tickFeedback } from '../../lib/feedback'
import { parsePoints } from '../../lib/score'
import { useCategoryOpen, useSettings } from '../../lib/settings'
import { EVERY_DAY, isScheduledOn, normalizeSchedule, scheduleLabel, scheduleOf, targetFor } from '../../lib/schedule'
import { CATEGORIES, categoryOf, groupByCategory, withoutCategory } from '../../lib/categories'
import { groupByTier, reorderSamePoints, tierOf, tierRange } from '../../lib/tiers'
import { useRemoteReload } from '../../lib/useRemoteReload'
import { useToday } from '../../lib/useToday'
import { normalizeUrl } from '../../lib/url'
import {
  DEFAULT_POINTS,
  addDaily,
  deleteDaily,
  getDailies,
  getDailyChecks,
  getStepChecks,
  history,
  onDataChange,
  setDailyChecked,
  setDailyOrder,
  setStepChecked,
  updateDaily,
} from '../../storage'
import type { Daily, DailyStep, DayRecord } from '../../types'
import { DailyRow } from './DailyRow'
import { MotivationLine } from './MotivationLine'
import { StepsEditor } from './StepsEditor'
import { DailyGroup, TIER_LOOK } from './DailyGroup'

function dailyFields(daily?: Daily): TextField[] {
  return [
    { name: 'title', placeholder: 'Task name', initial: daily?.title, required: true },
    {
      name: 'url',
      placeholder: 'Link (optional), e.g. duolingo.com',
      initial: daily?.url,
      type: 'url',
      validate: (v) => (v && !normalizeUrl(v) ? "That doesn't look like a web address" : null),
    },
    pointsField(daily?.points),
    {
      name: 'category',
      placeholder: 'Category',
      type: 'choice',
      initial: (daily && categoryOf(daily)?.id) ?? '',
      options: [{ value: '', label: 'By difficulty' }, ...CATEGORIES.map((c) => ({ value: c.id, label: c.label }))],
    },
    {
      name: 'schedule',
      placeholder: 'Schedule',
      type: 'weekdays',
      initial: daysToValue(daily ? scheduleOf(daily) : EVERY_DAY),
      validate: (v) => (v ? null : 'Pick at least one day'),
    },
  ]
}

/** Form values → what storage saves (points as a number, schedule as days or none). */
const toDailyInput = ({ title, url, points, category, schedule }: Record<string, string>) => ({
  title,
  url: normalizeUrl(url),
  points: parsePoints(points) ?? DEFAULT_POINTS,
  category: category || undefined,
  scheduleDays: normalizeSchedule(valueToDays(schedule)),
})

/** Under the title: how many dailies are done, and how far from the target. */
function progressLabel(done: number, total: number, score: number, target: number): string {
  const count = total > 0 ? `${done} of ${total} done` : 'No dailies yet'
  if (score >= target && score > 0) return `${count} · Target reached 🎉`
  return `${count} · ${target - score} pts to go`
}

/**
 * The Dailies card: today's score ring, and the dailies grouped by difficulty
 * (Hard → Medium → Easy, see lib/tiers.ts), then any categories such as Hygiene
 * (see lib/categories.ts). This file owns the data and the actions; DailyGroup
 * draws a tier or a category, and DailyRow draws one daily.
 */
export function Dailies() {
  const today = useToday()
  const [dailies, setDailies] = useState<Daily[]>([])
  const [doneIds, setDoneIds] = useState<string[]>([])
  const [stepChecks, setStepChecks] = useState<Record<string, string[]>>({}) // today's checked steps per daily
  const [loaded, setLoaded] = useState(false)
  const [managing, setManaging] = useState(false) // shows reorder/edit/delete buttons
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [celebrate, setCelebrate] = useState(0) // bump to fire the "target reached" burst
  const { settings } = useSettings()
  const [categoryIsOpen, toggleCategory] = useCategoryOpen()

  // Today's score lives in today's history record. It changes when a daily is
  // ticked here, but also when a To-Do task is completed elsewhere, so reload
  // it whenever storage says the history changed.
  const [record, setRecord] = useState<DayRecord | null>(null)
  const reachedBefore = useRef<boolean | null>(null) // null = not loaded yet
  useEffect(() => {
    const load = () =>
      history.getDay(today).then((r) => {
        setRecord(r)
        // Celebrate only the moment reachedAt first appears. On page load (or the
        // next day) it's just remembered, so a reload never celebrates again.
        const reachedNow = !!r?.reachedAt
        if (reachedBefore.current === false && reachedNow) setCelebrate((c) => c + 1)
        reachedBefore.current = reachedNow
      })
    reachedBefore.current = null
    void load()
    return onDataChange((key) => key === 'history' && void load())
  }, [today])
  const score = record?.score ?? 0

  // Loads tasks and today's checks together, and again whenever `today` changes
  // (at midnight), which clears the checks. The list renders only after the
  // first load, so nothing animates just because data arrived.
  const loadDailies = () =>
    void Promise.all([getDailies(), getDailyChecks(today), getStepChecks(today)]).then(([list, checks, steps]) => {
      setDailies(list)
      setDoneIds(checks)
      setStepChecks(steps)
      setLoaded(true)
    })
  useEffect(loadDailies, [today])
  useRemoteReload(['dailies', 'dailyChecks'], loadDailies)

  // Only today's dailies count (see lib/schedule.ts); the rest are hidden, or
  // shown under "Not today" in Edit mode so they can still be changed.
  const scheduled = dailies.filter((d) => isScheduledOn(d, today))
  const notToday = dailies.filter((d) => !isScheduledOn(d, today))
  const doneCount = scheduled.filter((d) => doneIds.includes(d.id)).length
  // The same calculation storage uses for today's record, so the ring always agrees.
  const target = targetFor(settings, dailies, today)

  /** In the Hard tier. Dailies in a category aren't in any tier. */
  const isHard = (d: Daily) => !categoryOf(d) && tierOf(d.points, settings.tiers) === 'hard'

  /** Flying points, bonus, buzz… for a daily that just became done (see lib/feedback.ts). */
  const feedback = (daily: Daily) =>
    void tickFeedback('daily', daily.id, document.querySelector(`[data-daily-id="${daily.id}"] [role=checkbox]`), isHard(daily))

  const toggle = async (daily: Daily, checked: boolean) => {
    setDoneIds(await setDailyChecked(today, daily.id, checked))
    if (checked) feedback(daily)
  }

  /** Ticking a step. If it was the last one, storage ticks the daily too (and adds its points). */
  const toggleStep = async (daily: Daily, stepId: string, checked: boolean) => {
    const result = await setStepChecked(today, daily.id, stepId, checked)
    setStepChecks(result.steps)
    setDoneIds(result.doneIds)
    if (result.autoTicked) feedback(daily)
  }

  const saveSteps = async (daily: Daily, steps: DailyStep[]) => {
    setDailies(await updateDaily(daily.id, { steps: steps.length ? steps : undefined }))
  }

  const handleAdd = async (values: Record<string, string>) => {
    setDailies(await addDaily(toDailyInput(values)))
    // Keep the form open so several tasks can be added in a row.
  }

  const handleEdit = async (id: string, values: Record<string, string>) => {
    setDailies(await updateDaily(id, toDailyInput(values)))
    setEditingId(null)
  }

  const handleDelete = async (daily: Daily) => {
    if (!window.confirm(`Delete "${daily.title}"?`)) return
    setDailies(await deleteDaily(daily.id))
  }

  /** Drag-and-drop or ↑/↓: swap places with a same-points daily. */
  const reorder = (movedId: string, targetId: string) => {
    const next = reorderSamePoints(dailies, movedId, targetId)
    if (next === dailies) return
    setDailies(next) // update the screen immediately…
    void setDailyOrder(next.map((d) => d.id)) // …and save in the background
  }

  /** One row: the edit form if it's being edited, otherwise the daily itself. */
  const renderRow = (daily: Daily, peers: Daily[], isToday: boolean) => {
    if (editingId === daily.id) {
      return (
        <div className="px-1 py-1">
          <TextForm fields={dailyFields(daily)} submitLabel="Save" onSubmit={(v) => handleEdit(daily.id, v)} onCancel={() => setEditingId(null)} />
          <StepsEditor
            steps={daily.steps ?? []}
            onChange={(steps) => saveSteps(daily, steps)}
            showHardHint={isHard(daily)}
          />
        </div>
      )
    }
    const i = peers.findIndex((p) => p.id === daily.id)
    const days = scheduleOf(daily)
    return (
      <DailyRow
        daily={daily}
        hard={isHard(daily)}
        done={doneIds.includes(daily.id)}
        onToggle={(checked) => toggle(daily, checked)}
        managing={managing}
        upId={peers[i - 1]?.id ?? null}
        downId={peers[i + 1]?.id ?? null}
        onMoveTo={(targetId) => reorder(daily.id, targetId)}
        onEdit={() => setEditingId(daily.id)}
        onDelete={() => handleDelete(daily)}
        canDrag={peers.length > 1}
        inactive={!isToday}
        // In Edit mode, dailies that aren't every day show their schedule.
        scheduleText={managing && days.length < 7 ? scheduleLabel(days) : undefined}
        checkedSteps={stepChecks[daily.id] ?? []}
        onStepCheck={(stepId, checked) => toggleStep(daily, stepId, checked)}
      />
    )
  }

  if (!loaded) return null

  return (
    <Card
      title="Dailies"
      variant="featured"
      leading={
        <div className="relative">
          <div data-points-target className="rounded-full">
            <ProgressRing value={score} max={target} unit="pts" label={`${score} of ${target} points today`} size={84} />
          </div>
          <Celebration trigger={celebrate} />
        </div>
      }
      meta={
        <>
          {progressLabel(doneCount, scheduled.length, score, target)}
          <MotivationLine />
        </>
      }
      actions={
        dailies.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setManaging((m) => !m)
              setEditingId(null)
            }}
            className={buttonClass('ghost')}
          >
            {managing ? 'Done' : 'Edit'}
          </button>
        )
      }
    >
      {dailies.length === 0 && !adding && (
        <p className="py-2 text-sm text-muted">No daily tasks yet. Add the things you want to do every day.</p>
      )}

      {groupByTier(withoutCategory(scheduled), settings.tiers).map((group) => (
        <DailyGroup
          key={group.tier}
          {...TIER_LOOK[group.tier]}
          note={`${tierRange(group.tier, settings.tiers)} pts`}
          dailies={group.dailies}
          onReorder={reorder}
          renderRow={(daily, peers) => renderRow(daily, peers, true)}
        />
      ))}

      {groupByCategory(scheduled).map(({ category, dailies: list }) => (
        <DailyGroup
          key={category.id}
          label={category.label}
          icon={category.icon}
          className={category.className}
          note={`${list.filter((d) => doneIds.includes(d.id)).length}/${list.length}`}
          // While editing it's always open: otherwise an edit form could be hidden inside.
          collapse={managing ? undefined : { open: categoryIsOpen(category.id), onToggle: () => toggleCategory(category.id) }}
          dailies={list}
          onReorder={reorder}
          renderRow={(daily, peers) => renderRow(daily, peers, true)}
        />
      ))}

      {/* Dailies not scheduled today: a quiet note, or (in Edit mode) the list itself so they can still be changed. */}
      {notToday.length > 0 &&
        (managing ? (
          <div role="group" aria-label="Not scheduled today" className="mt-3 border-t border-line pt-2">
            <p className="mb-0.5 px-1 text-xs font-semibold tracking-wide text-muted uppercase">Not today</p>
            <AnimatedList items={notToday} getKey={(d) => d.id} className="-mx-1">
              {(daily) => renderRow(daily, [daily], false)}
            </AnimatedList>
          </div>
        ) : (
          <p className="mt-2 px-1 text-xs text-muted">
            {notToday.length} more {notToday.length === 1 ? 'daily isn’t' : 'dailies aren’t'} scheduled today
          </p>
        ))}

      <div className="mt-2">
        {adding ? (
          <TextForm fields={dailyFields()} submitLabel="Add" onSubmit={handleAdd} onCancel={() => setAdding(false)} clearOnSubmit />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={buttonClass('ghost', 'md')}>
            <Plus size={16} /> Add task
          </button>
        )}
      </div>
    </Card>
  )
}
