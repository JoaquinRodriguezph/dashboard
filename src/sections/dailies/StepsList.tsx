import { ExternalLink } from 'lucide-react'
import { CheckButton } from '../../components/CheckButton'
import type { Daily } from '../../types'
import { stepProgress } from './steps'

interface StepsListProps {
  daily: Daily
  checkedIds: string[]
  /** Whether the daily itself is ticked (all steps done, or ticked by hand). */
  dailyDone: boolean
  onCheck: (stepId: string, checked: boolean) => void
}

/**
 * The checklist shown in the popover (laptop) and the bottom sheet (phone).
 * The next unchecked step is highlighted, so it's always clear what to do now.
 */
export function StepsList({ daily, checkedIds, dailyDone, onCheck }: StepsListProps) {
  const { done, total, next } = stepProgress(daily, checkedIds)
  return (
    <div>
      <p className="mb-1 px-1 text-xs text-muted" aria-live="polite">
        {done}/{total} steps{dailyDone ? ` · Done, +${daily.points} pts` : ''}
      </p>
      <ul className="space-y-0.5">
        {(daily.steps ?? []).map((step) => {
          const checked = checkedIds.includes(step.id)
          const isNext = step.id === next?.id
          return (
            <li
              key={step.id}
              className={`flex items-center gap-1 rounded-lg pr-1 transition-colors ${isNext ? 'bg-accent-soft ring-1 ring-accent/40' : ''}`}
            >
              <CheckButton checked={checked} label={step.text} onChange={(c) => onCheck(step.id, c)} />
              {step.url ? (
                <a
                  href={step.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-w-0 flex-1 items-center gap-1.5 rounded py-2 text-sm hover:underline"
                >
                  <span className={checked ? 'text-muted line-through' : ''}>{step.text}</span>
                  <ExternalLink size={13} className="shrink-0 text-muted" aria-hidden />
                </a>
              ) : (
                <span onClick={() => onCheck(step.id, !checked)} className="min-w-0 flex-1 cursor-pointer py-2 text-sm select-none">
                  <span className={checked ? 'text-muted line-through' : ''}>{step.text}</span>
                </span>
              )}
              {isNext && <span className="shrink-0 text-[11px] font-semibold tracking-wide text-accent uppercase">Next</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
