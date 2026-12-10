import { useEffect, useRef } from 'react'
import { animated, useSpring } from '@react-spring/web'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, ExternalLink, GripVertical, Pencil, Trash2 } from 'lucide-react'
import { CheckButton } from '../../components/CheckButton'
import { IconButton } from '../../components/IconButton'
import { PointsBadge } from '../../components/PointsBadge'
import { StrikeText } from '../../components/StrikeText'
import type { Daily } from '../../types'
import { stepProgress } from './steps'
import { StepsControl } from './StepsControl'

export interface DailyRowProps {
  daily: Daily
  /** In the Hard tier: stands out with a warm bar and a bolder title. */
  hard: boolean
  done: boolean
  onToggle: (checked: boolean) => void
  managing: boolean
  /** Neighbours with the same points to swap with (null = nothing to swap with that way). */
  upId: string | null
  downId: string | null
  onMoveTo: (targetId: string) => void
  onEdit: () => void
  onDelete: () => void
  /** Only when another daily has the same points (otherwise the points decide its place). */
  canDrag: boolean
  /** Not scheduled today: shown only in Edit mode, without a checkbox. */
  inactive?: boolean
  /** e.g. "Weekdays", shown as a small chip (in Edit mode). */
  scheduleText?: string
  /** Today's checked step ids for this daily. */
  checkedSteps: string[]
  onStepCheck: (stepId: string, checked: boolean) => void
}

/**
 * One daily. Briefly glows in the accent colour when you check it.
 * Hard dailies get a warm bar on the left and a bolder title, so they stand out.
 * Draggable by its grip handle (only the handle, so taps and scrolling elsewhere work normally).
 */
export function DailyRow({
  daily,
  hard,
  done,
  onToggle,
  managing,
  upId,
  downId,
  onMoveTo,
  onEdit,
  onDelete,
  canDrag,
  inactive,
  scheduleText,
  checkedSteps,
  onStepCheck,
}: DailyRowProps) {
  const [{ glow }, glowApi] = useSpring(() => ({ glow: 0 }))
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: daily.id,
    disabled: !canDrag,
  })

  // Glow whenever it becomes done: ticked by hand, or by finishing its last step.
  // (Not on the first render, so loading the page doesn't flash every done row.)
  const wasDone = useRef(done)
  useEffect(() => {
    if (done && !wasDone.current) glowApi.start({ from: { glow: 1 }, to: { glow: 0 }, config: { duration: 400 } })
    wasDone.current = done
  }, [done, glowApi])

  const handleToggle = (checked: boolean) => onToggle(checked)

  const hasSteps = !managing && !inactive && (daily.steps?.length ?? 0) > 0
  const next = hasSteps && !done ? stepProgress(daily, checkedSteps).next : null

  const titleClass = `block truncate text-base sm:text-lg ${hard ? 'font-medium' : ''}`

  return (
    <animated.div
      ref={setNodeRef}
      data-daily-id={daily.id}
      style={{
        backgroundColor: glow.to((g) => `color-mix(in oklab, var(--accent) ${g * 18}%, transparent)`),
        // dnd-kit moves rows with a transform while dragging and animates them into place.
        transform: CSS.Translate.toString(transform),
        transition,
      }}
      className={`flex items-center gap-1 rounded-xl border-l-[3px] px-1 transition-colors hover:bg-surface-hover/70 active:bg-surface-hover ${
        hard ? 'border-hard bg-hard/6' : 'border-transparent'
      } ${isDragging ? 'relative z-10 bg-surface shadow-lg ring-1 ring-accent/40' : ''} ${inactive ? 'opacity-60' : ''}`}
    >
      {canDrag ? (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Reorder "${daily.title}"`}
          title="Drag to reorder among dailies with the same points (or focus and press Space, then use arrow keys)"
          className={`-mr-1 inline-flex h-9 w-6 shrink-0 touch-none items-center justify-center rounded-md text-muted/60 transition-colors hover:bg-surface-hover hover:text-fg ${
            isDragging ? 'cursor-grabbing text-accent' : 'cursor-grab'
          }`}
        >
          <GripVertical size={16} />
        </button>
      ) : (
        // Keeps the checkboxes lined up when there's no handle (not needed in Edit mode: no checkboxes).
        !managing && <span className="-mr-1 w-6 shrink-0" aria-hidden />
      )}
      {/* In Edit mode there's no ticking (and a phone needs the room for the edit buttons). */}
      {!managing && !inactive && <CheckButton checked={done} label={daily.title} onChange={handleToggle} />}
      <div className={`min-w-0 flex-1 ${next ? 'py-1.5' : 'py-2.5'}`}>
        {daily.url ? (
          <a href={daily.url} target="_blank" rel="noopener noreferrer" className={`${titleClass} rounded hover:underline`}>
            <StrikeText struck={done}>{daily.title}</StrikeText>
          </a>
        ) : (
          <span onClick={() => !inactive && handleToggle(!done)} className={`${titleClass} ${inactive ? '' : 'cursor-pointer'} select-none`}>
            <StrikeText struck={done}>{daily.title}</StrikeText>
          </span>
        )}
        {/* The one thing to do now, so a vague daily never stalls. */}
        {next && (
          <span className="block truncate text-xs text-muted">
            Next: <span className="text-fg/80">{next.text}</span>
          </span>
        )}
      </div>
      {hasSteps && <StepsControl daily={daily} checkedIds={checkedSteps} dailyDone={done} onCheck={onStepCheck} />}
      {scheduleText && (
        <span className="hidden shrink-0 rounded-full border border-line px-1.5 py-0.5 text-[11px] leading-none text-muted sm:inline">
          {scheduleText}
        </span>
      )}
      <PointsBadge points={daily.points} muted={done} />

      {managing ? (
        <>
          <IconButton label="Move up" disabled={!upId} onClick={() => upId && onMoveTo(upId)}>
            <ArrowUp size={16} />
          </IconButton>
          <IconButton label="Move down" disabled={!downId} onClick={() => downId && onMoveTo(downId)}>
            <ArrowDown size={16} />
          </IconButton>
          <IconButton label="Edit" onClick={onEdit}>
            <Pencil size={16} />
          </IconButton>
          <IconButton label="Delete" tone="danger" onClick={onDelete}>
            <Trash2 size={16} />
          </IconButton>
        </>
      ) : (
        daily.url && (
          <a
            href={daily.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open link for ${daily.title}`}
            title={daily.url}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-hover hover:text-fg active:scale-90 motion-reduce:transition-none"
          >
            <ExternalLink size={16} />
          </a>
        )
      )}
    </animated.div>
  )
}
