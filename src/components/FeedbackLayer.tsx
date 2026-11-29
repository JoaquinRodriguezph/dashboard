import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { animated, to, useSpring } from '@react-spring/web'
import { Sparkles, Trophy } from 'lucide-react'
import { onTick, type TickEvent } from '../lib/feedback'
import { levelInfo } from '../lib/levels'
import { useSettings } from '../lib/settings'
import { buzz, playChime } from '../lib/sound'
import { useReducedMotion } from '../lib/useReducedMotion'
import { onDataChange, rewards } from '../storage'
import { Celebration } from './Celebration'

interface Flyer extends TickEvent {
  key: number
}

/**
 * Everything that happens the instant you tick something, drawn on top of the page:
 *  - "+15" flies from the checkbox into the score ring, which gives a little pulse
 *  - a lucky tick shows "Bonus! +8" (and says it to screen readers)
 *  - Hard dailies get a bigger burst; phones buzz; an optional soft chime
 *  - reaching a new level shows a "Level 5" celebration, once per level
 * Mounted once in App. Each part follows its switch in Settings → Motivation,
 * and with "reduce motion" nothing moves (the bonus and level-up still show, still).
 */
export function FeedbackLayer() {
  const { settings } = useSettings()
  const m = settings.motivation
  const reducedMotion = useReducedMotion()
  const [flyers, setFlyers] = useState<Flyer[]>([])
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null)
  const [levelUp, setLevelUp] = useState<{ level: number; toNext: number } | null>(null)
  const nextKey = useRef(0)

  // Settings change rarely, but the listener must always see the latest ones.
  const latest = useRef({ m, reducedMotion })
  latest.current = { m, reducedMotion }

  useEffect(
    () =>
      onTick((e) => {
        const { m, reducedMotion } = latest.current
        const big = e.hard || e.bonus > 0
        if (m.vibration) buzz(big ? [18, 40, 28] : 14)
        if (m.sound) playChime(big ? 'big' : 'normal')
        if (m.flyingPoints && !reducedMotion) setFlyers((f) => [...f, { ...e, key: nextKey.current++ }])
        if (e.bonus > 0) setToast({ key: nextKey.current++, text: `Bonus! +${e.bonus} pts` })
      }),
    [],
  )

  // Level-ups: whenever the history changes, compare the level with the highest
  // one already celebrated (saved, so a reload or the other device never repeats it).
  useEffect(() => {
    const check = async () => {
      const { lifetime } = await rewards.wallet()
      const info = levelInfo(lifetime)
      const progress = await rewards.getProgress()
      if (info.level <= progress.levelCelebrated) return
      await rewards.saveProgress({ levelCelebrated: info.level })
      if (!latest.current.m.levels) return // switched off: remember it, but no party
      setLevelUp({ level: info.level, toNext: info.toNext })
      if (latest.current.m.sound) playChime('level')
      if (latest.current.m.vibration) buzz([30, 60, 30, 60, 60])
    }
    void check()
    return onDataChange((key) => key === 'history' && void check())
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 2200)
    return () => window.clearTimeout(t)
  }, [toast])
  useEffect(() => {
    if (!levelUp) return
    const t = window.setTimeout(() => setLevelUp(null), 4500)
    return () => window.clearTimeout(t)
  }, [levelUp])

  return createPortal(
    <>
      {flyers.map((f) => (
        <FlyingPoints key={f.key} flyer={f} onDone={() => setFlyers((all) => all.filter((x) => x.key !== f.key))} />
      ))}

      {/* Screen readers hear the bonus and level-ups too. */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
        {toast && (
          <div
            key={toast.key}
            className="toast-in flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-sm font-semibold text-amber-950 shadow-lg"
          >
            <Sparkles size={16} aria-hidden /> {toast.text}
          </div>
        )}
      </div>

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-6 z-50 flex justify-center px-4">
        {levelUp && (
          <button
            type="button"
            onClick={() => setLevelUp(null)}
            className="toast-in pointer-events-auto flex items-center gap-3 rounded-2xl border border-accent/50 bg-bg px-5 py-3 text-left text-fg shadow-xl"
          >
            <span className="relative inline-flex size-10 items-center justify-center rounded-full bg-accent text-accent-fg">
              <Trophy size={20} aria-hidden />
              <Celebration trigger={levelUp.level} />
            </span>
            <span>
              <span className="block text-lg font-semibold">Level {levelUp.level}!</span>
              <span className="block text-xs text-muted">Next level in {levelUp.toNext} pts · tap to close</span>
            </span>
          </button>
        )}
      </div>
    </>,
    document.body,
  )
}

/** One "+15" travelling from the checkbox to the score ring. */
function FlyingPoints({ flyer, onDone }: { flyer: Flyer; onDone: () => void }) {
  const [start] = useState(() => {
    const from = flyer.from ?? new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 0, 0)
    const target = document.querySelector('[data-points-target]')
    const to = target?.getBoundingClientRect()
    const fromX = from.left + from.width / 2
    const fromY = from.top + from.height / 2
    // No ring on screen (e.g. it's scrolled away): just float up and fade.
    const onScreen = to && to.bottom > 0 && to.top < window.innerHeight
    return { fromX, fromY, toX: onScreen ? to.left + to.width / 2 : fromX, toY: onScreen ? to.top + to.height / 2 : fromY - 70, target: onScreen ? target : null }
  })
  const total = flyer.points + flyer.bonus

  const style = useSpring({
    from: { x: start.fromX, y: start.fromY, opacity: 1, scale: flyer.hard ? 1.35 : 1 },
    to: async (next) => {
      await next({ y: start.fromY - 26, scale: flyer.hard ? 1.5 : 1.15, config: { tension: 400, friction: 22 } }) // pop up
      await next({ x: start.toX, y: start.toY, scale: 0.6, opacity: 0.3, config: { tension: 170, friction: 24 } }) // fly in
    },
    onRest: () => {
      // The ring "catches" the points with a little pulse (Web Animations API).
      start.target?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'ease-out' })
      onDone()
    },
  })

  return (
    <>
      {flyer.hard && flyer.from && (
        <span aria-hidden className="pointer-events-none fixed z-50" style={{ left: start.fromX - 20, top: start.fromY - 20, width: 40, height: 40 }}>
          <Celebration trigger={1} />
        </span>
      )}
      <animated.span
        aria-hidden
        style={{
          left: 0,
          top: 0,
          opacity: style.opacity,
          transform: to([style.x, style.y, style.scale], (x, y, s) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`),
        }}
        className={`pointer-events-none fixed z-50 rounded-full px-2 py-0.5 text-sm font-bold tabular-nums shadow-md ${
          flyer.bonus > 0 ? 'bg-amber-400 text-amber-950' : 'bg-accent text-accent-fg'
        }`}
      >
        +{total}
      </animated.span>
    </>
  )
}
