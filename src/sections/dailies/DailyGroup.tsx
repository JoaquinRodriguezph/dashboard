import { useId, useState, type ReactNode } from 'react'
import { animated, useSpring } from '@react-spring/web'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { ChevronRight, Flame, Sprout, Zap, type LucideIcon } from 'lucide-react'
import { AnimatedList } from '../../components/AnimatedList'
import type { Tier } from '../../lib/tiers'
import type { Daily } from '../../types'

interface GroupLook {
  label: string
  icon: LucideIcon
  /** Text colour of the label. */
  className: string
}

export const TIER_LOOK: Record<Tier, GroupLook> = {
  hard: { label: 'Hard', icon: Flame, className: 'text-hard' },
  medium: { label: 'Medium', icon: Zap, className: 'text-accent' },
  easy: { label: 'Easy', icon: Sprout, className: 'text-muted' },
}

/** Dragging only moves up and down, never sideways. */
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 })

/** What screen readers hear during a drag (dnd-kit's defaults would read out ids). */
function announcements(dailies: Daily[]): Announcements {
  const title = (id: UniqueIdentifier) => dailies.find((d) => d.id === id)?.title ?? 'task'
  const position = (id: UniqueIdentifier) => dailies.findIndex((d) => d.id === id) + 1
  return {
    onDragStart: ({ active }) => `Picked up ${title(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${title(active.id)} is over position ${position(over.id)} of ${dailies.length}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${title(active.id)} dropped at position ${position(over.id)}.` : `${title(active.id)} dropped.`),
    onDragCancel: ({ active }) => `Moving ${title(active.id)} was cancelled.`,
  }
}

interface DailyGroupProps extends GroupLook {
  /** Small text after the label: "26+ pts", or "2/4" done. */
  note: string
  /** Makes the label a button that opens and closes the group. */
  collapse?: { open: boolean; onToggle: () => void }
  /** This group's dailies, already sorted (highest points first, then your order). */
  dailies: Daily[]
  /** Moves a daily to another one's spot (same points only, see reorderSamePoints). */
  onReorder: (movedId: string, targetId: string) => void
  /** Renders one row. `peers` are the dailies with the same points (the only ones it can swap with). */
  renderRow: (daily: Daily, peers: Daily[]) => ReactNode
}

/**
 * A difficulty tier or a category: a small label ("🔥 Hard · 26+ pts") and its dailies.
 *
 * Inside a group, points decide the order, so dragging can only swap dailies
 * that have the SAME points. Each same-points group gets its own DndContext,
 * which makes that a physical limit: a drag can't even reach a daily with
 * different points. (A daily alone at its points has no drag handle at all.)
 */
export function DailyGroup({ label, icon: Icon, className, note, collapse, dailies, onReorder, renderRow }: DailyGroupProps) {
  const listId = useId()
  const open = collapse?.open ?? true
  // Open/close: the same 0fr → 1fr height trick as CollapsibleCard.
  const { rows, opacity } = useSpring({ rows: open ? 1 : 0, opacity: open ? 1 : 0, config: { tension: 320, friction: 34 } })
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  // dnd-kit already slides rows while dragging, so the list's own FLIP slide is
  // paused during a drag and switched back on right after the drop has rendered.
  const [flip, setFlip] = useState(true)

  // Consecutive runs of the same points: [30, 30] [28] [26, 26, 26] …
  const runs: Daily[][] = []
  for (const d of dailies) {
    const last = runs[runs.length - 1]
    if (last && last[0].points === d.points) last.push(d)
    else runs.push([d])
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onReorder(String(active.id), String(over.id))
    requestAnimationFrame(() => setFlip(true))
  }

  const heading = (
    <>
      <Icon size={14} aria-hidden />
      {label}
      <span className="font-normal tracking-normal text-muted normal-case">· {note}</span>
    </>
  )
  const headingClass = `flex items-center gap-1.5 px-1 text-xs font-semibold tracking-wide uppercase ${className}`

  return (
    <div role="group" aria-label={`${label} dailies`} className="mt-2 first:mt-0">
      {collapse ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={collapse.onToggle}
          className={`${headingClass} min-h-9 w-full rounded-lg text-left transition-colors hover:bg-surface-hover/60 motion-reduce:transition-none`}
        >
          {heading}
          <ChevronRight
            size={14}
            aria-hidden
            className={`ml-auto text-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
          />
        </button>
      ) : (
        <p className={`mb-0.5 ${headingClass}`}>{heading}</p>
      )}
      <animated.div id={listId} inert={!open} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: rows.to((r) => `${r}fr`), opacity }}>
        {/* Clip only while moving, so popovers, drags and focus outlines aren't cut off. */}
        <animated.div style={{ minHeight: 0, minWidth: 0, overflow: rows.to((r) => (r < 1 ? 'hidden' : 'visible')) }}>
          {runs.map((peers) => (
            <DndContext
              key={peers[0].points}
              sensors={sensors}
              collisionDetection={closestCenter}
              modifiers={[verticalOnly]}
              accessibility={{ announcements: announcements(peers) }}
              onDragStart={() => setFlip(false)}
              onDragCancel={() => setFlip(true)}
              onDragEnd={onDragEnd}
            >
              <SortableContext items={peers.map((d) => d.id)} strategy={verticalListSortingStrategy}>
                <AnimatedList items={peers} getKey={(d) => d.id} className="-mx-1" flip={flip}>
                  {(daily) => renderRow(daily, peers)}
                </AnimatedList>
              </SortableContext>
            </DndContext>
          ))}
        </animated.div>
      </animated.div>
    </div>
  )
}
