import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Undo2 } from 'lucide-react'
import { onUndoOffer, type UndoOffer } from '../lib/undo'

const SHOW_MS = 6000

/** The "Done: … [Undo]" message at the bottom of the screen. Mounted once in App. */
export function UndoToast() {
  const [offer, setOffer] = useState<(UndoOffer & { key: number }) | null>(null)
  const [held, setHeld] = useState(false) // mouse or keyboard focus on it: don't disappear mid-reach
  const nextKey = useRef(0)

  useEffect(
    () =>
      onUndoOffer((o) => {
        setHeld(false)
        setOffer({ ...o, key: nextKey.current++ })
      }),
    [],
  )

  useEffect(() => {
    if (!offer || held) return
    const t = window.setTimeout(() => setOffer(null), SHOW_MS)
    return () => window.clearTimeout(t)
  }, [offer, held])

  return createPortal(
    // A little above the bonus toast's spot, so both can show at once.
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4">
      {offer && (
        <div
          key={offer.key}
          onMouseEnter={() => setHeld(true)}
          onMouseLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className="toast-in pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-line bg-bg py-1 pr-1 pl-4 text-sm text-fg shadow-xl"
        >
          <span className="min-w-0 truncate">{offer.text}</span>
          <button
            type="button"
            onClick={() => {
              offer.onUndo()
              setOffer(null)
            }}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 font-semibold text-accent transition-colors hover:bg-accent-soft motion-reduce:transition-none"
          >
            <Undo2 size={16} aria-hidden /> Undo
          </button>
        </div>
      )}
    </div>,
    document.body,
  )
}
