import { useState, type ReactNode } from 'react'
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
import { Flame, Sprout, Zap } from 'lucide-react'
import { AnimatedList } from '../../components/AnimatedList'
import { tierRange, type Tier } from '../../lib/tiers'
import type { Daily, TierThresholds } from '../../types'

const TIER_LOOK: Record<Tier, { label: string; icon: ReactNode; className: string }> = {
  hard: { label: 'Hard', icon: <Flame size={14} />, className: 'text-hard' },
  medium: { label: 'Medium', icon: <Zap size={14} />, className: 'text-accent' },
  easy: { label: 'Easy', icon: <Sprout size={14} />, className: 'text-muted' },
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

interface TierGroupProps {
  tier: Tier
  thresholds: TierThresholds
  /** This tier's dailies, already sorted (highest points first, then your order). */
  dailies: Daily[]
  /** Moves a daily to another one's spot (same points only, see reorderSamePoints). */
  onReorder: (movedId: string, targetId: string) => void
  /** Renders one row. `peers` are the dailies with the same points (the only ones it can swap with). */
  renderRow: (daily: Daily, peers: Daily[]) => ReactNode
}

/**
 * One difficulty tier: a small label ("🔥 Hard · 26+") and its dailies.
 *
 * Inside a tier, points decide the order, so dragging can only swap dailies
 * that have the SAME points. Each same-points group gets its own DndContext,
 * which makes that a physical limit: a drag can't even reach a daily with
 * different points. (A daily alone at its points has no drag handle at all.)
 */
export function TierGroup({ tier, thresholds, dailies, onReorder, renderRow }: TierGroupProps) {
  const look = TIER_LOOK[tier]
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

  return (
    <div role="group" aria-label={`${look.label} dailies`} className="mt-2 first:mt-0">
      <p className={`mb-0.5 flex items-center gap-1.5 px-1 text-xs font-semibold tracking-wide uppercase ${look.className}`}>
        {look.icon}
        {look.label}
        <span className="font-normal tracking-normal text-muted normal-case">· {tierRange(tier, thresholds)} pts</span>
      </p>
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
    </div>
  )
}
