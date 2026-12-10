import { useEffect, useState } from 'react'
import { Flame, Snowflake, Sun, X } from 'lucide-react'
import { IconButton } from '../components/IconButton'
import { addDays, fromDateKey, toDateKey } from '../lib/dates'
import { useSettings } from '../lib/settings'
import { streaks } from '../lib/stats'
import { useToday } from '../lib/useToday'
import { nextReward, useWallet } from '../lib/useWallet'
import { history } from '../storage'
import type { HistoryDay } from '../types'

/**
 * The first time you open the dashboard each day: how yesterday went, your
 * streak, and how close the next reward is. Shown once per day on each device
 * (remembered in the device prefs), and stays until you close it.
 */
export function MorningRecap() {
  const today = useToday()
  const { settings, devicePrefs, updateDevicePrefs } = useSettings()
  const m = settings.motivation
  const wallet = useWallet()
  const [recap, setRecap] = useState<{ yesterday: HistoryDay; streak: number; frozeYesterday: boolean } | null>(null)

  useEffect(() => {
    if (!m.morningRecap || devicePrefs.recapShownOn === today) return
    let cancelled = false
    void (async () => {
      const start = await history.getStart()
      const yesterday = toDateKey(addDays(fromDateKey(today), -1))
      if (yesterday < start) return // brand new: nothing to recap yet
      const days = await history.getRange(start, today)
      const s = streaks(days, today, { freeze: m.streakFreeze })
      const y = days.find((d) => d.date === yesterday)
      if (cancelled || !y) return
      setRecap({ yesterday: y, streak: s.current, frozeYesterday: s.frozen.includes(yesterday) })
      // Seen today: it won't come back on reload, but stays on screen until closed.
      updateDevicePrefs((p) => ({ ...p, recapShownOn: today }))
    })()
    return () => {
      cancelled = true
    }
    // Runs once per day (and when the switch is turned on).
  }, [today, m.morningRecap])

  if (!recap || !m.morningRecap) return null
  const { yesterday: y, streak, frozeYesterday } = recap
  const next = wallet && m.rewards ? nextReward(wallet) : null

  return (
    <section
      aria-label="Morning recap"
      className="toast-in mb-4 flex items-start gap-3 rounded-2xl border border-accent/40 bg-surface p-4 shadow-sm backdrop-blur-xl lg:mb-6"
    >
      <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-400/25 text-amber-600 dark:text-amber-300">
        <Sun size={18} aria-hidden />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">
          {y.reached
            ? 'Yesterday you hit your target 🎉'
            : y.vacation
              ? `Yesterday was a vacation day${y.title ? `: ${y.title}` : ''} 🌴`
              : y.score > 0
                ? 'Yesterday you made progress'
                : 'Nothing logged yesterday. Fresh start today!'}
        </p>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted">
          <li>
            <span className="font-medium text-fg tabular-nums">{y.score}</span> / {y.target} pts
          </li>
          <li className="inline-flex items-center gap-1">
            <Flame size={14} className="text-accent" aria-hidden />
            <span>
              <span className="font-medium text-fg tabular-nums">{streak}</span>-day streak
            </span>
          </li>
          {frozeYesterday && (
            <li className="inline-flex items-center gap-1">
              <Snowflake size={14} className="text-sky-500" aria-hidden /> a streak freeze saved it
            </li>
          )}
          {next && (
            <li>
              {next.toGo > 0 ? (
                <>
                  <span className="font-medium text-fg tabular-nums">{next.toGo.toLocaleString()}</span> pts to {next.reward.title}
                </>
              ) : (
                <>{next.reward.title} is ready to buy 🎁</>
              )}
            </li>
          )}
        </ul>
      </div>
      <IconButton label="Dismiss recap" onClick={() => setRecap(null)}>
        <X size={16} />
      </IconButton>
    </section>
  )
}
