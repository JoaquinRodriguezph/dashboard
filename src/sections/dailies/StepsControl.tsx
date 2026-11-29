import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ListChecks, X } from 'lucide-react'
import { IconButton } from '../../components/IconButton'
import { useCanHover } from '../../lib/useCanHover'
import type { Daily } from '../../types'
import { stepProgress } from './steps'
import { StepsList } from './StepsList'

const OPEN_DELAY = 350 // ms of hovering before the popover appears (so passing over it doesn't flash it)
const CLOSE_DELAY = 200 // ms after the pointer leaves, so moving from the button into the popover doesn't close it
const POPOVER_WIDTH = 288 // px (18rem)

interface StepsControlProps {
  daily: Daily
  checkedIds: string[]
  dailyDone: boolean
  onCheck: (stepId: string, checked: boolean) => void
}

/**
 * The "1/4 steps" button on a daily, and the checklist it opens.
 *
 * Laptop (a device that can hover):
 *   - hover the button → a popover appears after a short delay, and closes
 *     shortly after the pointer leaves both the button and the popover
 *   - click the button (or tick anything inside) → it's "pinned": it stays
 *     open until you click outside, press Escape, or click the button again
 *   - keyboard: Enter/Space opens it pinned and moves focus to the next step;
 *     Escape closes it and puts focus back on the button
 *
 * Phone (touch): tapping the button opens a bottom sheet (a native <dialog>).
 */
export function StepsControl({ daily, checkedIds, dailyDone, onCheck }: StepsControlProps) {
  const canHover = useCanHover()
  const { done, total } = stepProgress(daily, checkedIds)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDialogElement>(null)
  const timer = useRef<number | undefined>(undefined)

  // 'closed' | 'hover' (preview, closes when the pointer leaves) | 'pinned'
  const [popover, setPopover] = useState<'closed' | 'hover' | 'pinned'>('closed')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const focusOnOpen = useRef(false)

  const clearTimer = () => window.clearTimeout(timer.current)
  useEffect(() => clearTimer, [])

  const closePopover = useCallback((returnFocus: boolean) => {
    clearTimer()
    setPopover('closed')
    if (returnFocus) buttonRef.current?.focus()
  }, [])

  // ── Hover (mouse only: a finger also fires pointerenter, but taps open the sheet) ──
  const scheduleOpen = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !canHover) return
    clearTimer()
    if (popover === 'closed') timer.current = window.setTimeout(() => setPopover('hover'), OPEN_DELAY)
  }
  const scheduleClose = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    clearTimer()
    if (popover !== 'pinned') timer.current = window.setTimeout(() => setPopover('closed'), CLOSE_DELAY)
  }

  const handleClick = (e: React.MouseEvent) => {
    clearTimer()
    if (!canHover) {
      setSheetOpen(true)
      return
    }
    // e.detail is 0 when the "click" came from the keyboard (Enter/Space).
    focusOnOpen.current = e.detail === 0
    setPopover((p) => (p === 'pinned' ? 'closed' : 'pinned'))
  }

  // ── Where the popover goes: under the button, right-aligned, kept on screen ──
  const place = useCallback(() => {
    const b = buttonRef.current?.getBoundingClientRect()
    if (!b) return
    const height = popoverRef.current?.offsetHeight ?? 200
    const left = Math.min(Math.max(8, b.right - POPOVER_WIDTH), window.innerWidth - POPOVER_WIDTH - 8)
    const below = b.bottom + 6
    // Not enough room below? Open upwards instead.
    const top = below + height > window.innerHeight - 8 && b.top - 6 - height > 8 ? b.top - 6 - height : below
    setPos({ top, left })
  }, [])

  useLayoutEffect(() => {
    if (popover === 'closed') {
      setPos(null)
      return
    }
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [popover, place, checkedIds])

  // Move focus into the popover when it was opened with the keyboard.
  useEffect(() => {
    if (popover !== 'pinned' || !pos || !focusOnOpen.current) return
    focusOnOpen.current = false
    const boxes = popoverRef.current?.querySelectorAll<HTMLElement>('[role=checkbox]')
    const next = [...(boxes ?? [])].find((b) => b.getAttribute('aria-checked') === 'false') ?? boxes?.[0]
    next?.focus()
  }, [popover, pos])

  // Escape and clicks outside close it.
  useEffect(() => {
    if (popover === 'closed') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopover(true)
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!popoverRef.current?.contains(t) && !buttonRef.current?.contains(t)) closePopover(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [popover, closePopover])

  // The popover sits at the end of the page (a portal), so Tab would jump far
  // away. Instead, tabbing past either end closes it and returns to the button.
  const handlePopoverKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Tab') return
    const items = [...(popoverRef.current?.querySelectorAll<HTMLElement>('button, a[href]') ?? [])]
    const atEnd = e.shiftKey ? document.activeElement === items[0] : document.activeElement === items[items.length - 1]
    if (atEnd) {
      e.preventDefault()
      closePopover(true)
    }
  }

  // ── Bottom sheet ──
  useEffect(() => {
    const sheet = sheetRef.current
    if (!sheet) return
    if (sheetOpen && !sheet.open) sheet.showModal()
    if (!sheetOpen && sheet.open) sheet.close()
  }, [sheetOpen])
  useEffect(() => {
    if (canHover) setSheetOpen(false)
    else setPopover('closed')
  }, [canHover])

  const check = (stepId: string, checked: boolean) => {
    if (popover === 'hover') setPopover('pinned') // ticking something means you're using it: keep it open
    onCheck(stepId, checked)
  }

  const label = `Steps for ${daily.title}: ${done} of ${total} done`
  const list = <StepsList daily={daily} checkedIds={checkedIds} dailyDone={dailyDone} onCheck={check} />

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={popover !== 'closed' || sheetOpen}
        onPointerEnter={scheduleOpen}
        onPointerLeave={scheduleClose}
        onClick={handleClick}
        className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2 text-xs tabular-nums transition duration-150 active:scale-95 motion-reduce:transition-none ${
          popover === 'pinned' || sheetOpen
            ? 'border-accent bg-accent-soft text-fg'
            : done === total
              ? 'border-accent/50 text-accent'
              : 'border-line text-muted hover:border-accent/50 hover:text-fg'
        }`}
      >
        <ListChecks size={14} aria-hidden />
        <span>
          {done}/{total}
          <span className="hidden sm:inline"> steps</span>
        </span>
      </button>

      {popover !== 'closed' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`Steps for ${daily.title}`}
            onPointerEnter={(e) => e.pointerType === 'mouse' && clearTimer()}
            onPointerLeave={scheduleClose}
            onPointerDown={() => setPopover('pinned')}
            onKeyDown={handlePopoverKeyDown}
            style={{ top: pos?.top ?? -9999, left: pos?.left ?? 0, width: POPOVER_WIDTH }}
            className="popover-in fixed z-40 rounded-xl border border-line bg-bg p-2 text-fg shadow-xl"
          >
            <p className="mb-1 truncate px-1 text-sm font-medium">{daily.title}</p>
            {list}
          </div>,
          document.body,
        )}

      {!canHover && (
        <dialog
          ref={sheetRef}
          aria-label={`Steps for ${daily.title}`}
          onClose={() => setSheetOpen(false)}
          onClick={(e) => e.target === sheetRef.current && setSheetOpen(false)} // tap on the dimmed area
          className="sheet-in mx-0 mt-auto mb-0 max-h-[80dvh] w-full max-w-none rounded-t-2xl border border-b-0 border-line bg-bg p-0 text-fg shadow-xl backdrop:bg-black/40"
        >
          <div className="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div aria-hidden className="mx-auto mb-2 h-1 w-10 rounded-full bg-line" />
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="truncate text-base font-semibold">{daily.title}</h2>
              <IconButton label="Close steps" onClick={() => setSheetOpen(false)}>
                <X size={18} />
              </IconButton>
            </div>
            {sheetOpen && list}
          </div>
        </dialog>
      )}
    </>
  )
}
