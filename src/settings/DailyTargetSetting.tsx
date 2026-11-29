import { useEffect, useState } from 'react'
import { buttonClass } from '../components/buttonStyles'
import { toDateKey } from '../lib/dates'
import { scheduledPoints, targetFor } from '../lib/schedule'
import { averageDayPoints, parsePoints, suggestTarget } from '../lib/score'
import { useSettings } from '../lib/settings'
import { getDailies } from '../storage'
import type { Daily, Settings } from '../types'

const MODES: { id: Settings['targetMode']; label: string }[] = [
  { id: 'fixed', label: 'Fixed points' },
  { id: 'percent', label: "% of today's dailies" },
]

/**
 * "Daily target": the score that makes a good day.
 *  - Fixed points: the same number every day, with a suggestion (80% of an
 *    average day's dailies, see lib/score.ts).
 *  - Percentage: that % of the points of the dailies scheduled that day, so
 *    days with fewer dailies (e.g. weekends) are just as reachable.
 * Changing it updates today's score ring; past days keep the target they had.
 */
export function DailyTargetSetting() {
  const { settings, updateSettings } = useSettings()
  const [dailies, setDailies] = useState<Daily[]>([])
  // The boxes hold what you type (even half-typed); only valid numbers are saved.
  const [pointsText, setPointsText] = useState(String(settings.dailyTarget))
  const [percentText, setPercentText] = useState(String(settings.targetPercent))

  useEffect(() => {
    getDailies().then(setDailies)
  }, [])

  const today = toDateKey(new Date())
  const suggested = suggestTarget(dailies)
  const pointsInvalid = parsePoints(pointsText) === null || Number(pointsText) === 0
  const percentInvalid = parsePoints(percentText) === null || Number(percentText) < 1 || Number(percentText) > 100

  const changePoints = (value: string) => {
    setPointsText(value)
    const n = parsePoints(value)
    if (n !== null && n > 0) updateSettings({ dailyTarget: n })
  }
  const changePercent = (value: string) => {
    setPercentText(value)
    const n = parsePoints(value)
    if (n !== null && n >= 1 && n <= 100) updateSettings({ targetPercent: n })
  }

  const inputClass =
    'w-24 rounded-lg border border-line bg-surface px-3 py-2 text-base text-fg tabular-nums outline-none focus:border-accent aria-invalid:border-danger sm:text-sm'

  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Daily target</legend>
      <p className="mb-2 text-sm text-muted">Reach it in a day and it counts as a good day.</p>

      <div className="mb-3 flex rounded-xl bg-surface p-1">
        {MODES.map((m) => (
          <label
            key={m.id}
            className={`flex-1 cursor-pointer rounded-lg px-2 py-1.5 text-center text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent ${
              settings.targetMode === m.id ? 'bg-accent text-accent-fg' : 'text-muted hover:text-fg'
            }`}
          >
            <input
              type="radio"
              name="target-mode"
              checked={settings.targetMode === m.id}
              onChange={() => updateSettings({ targetMode: m.id })}
              className="sr-only"
            />
            {m.label}
          </label>
        ))}
      </div>

      {settings.targetMode === 'fixed' ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-muted">
              <input
                id="daily-target"
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                value={pointsText}
                onChange={(e) => changePoints(e.target.value)}
                aria-label="Daily target points"
                aria-invalid={pointsInvalid}
                aria-describedby="daily-target-hint"
                className={inputClass}
              />
              pts
            </label>
            {dailies.length > 0 && suggested !== settings.dailyTarget && (
              <button type="button" onClick={() => changePoints(String(suggested))} className={buttonClass('outline')}>
                Use {suggested}
              </button>
            )}
          </div>
          <p id="daily-target-hint" className={`mt-1.5 text-xs ${pointsInvalid ? 'text-danger' : 'text-muted'}`}>
            {pointsInvalid
              ? 'Enter a whole number from 1 to 999.'
              : dailies.length > 0
                ? `Suggested: ${suggested} pts (80% of an average day's ${averageDayPoints(dailies)} pts of dailies).`
                : 'Add some dailies to get a suggestion.'}
          </p>
        </>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              id="daily-target-percent"
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              value={percentText}
              onChange={(e) => changePercent(e.target.value)}
              aria-label="Daily target percentage"
              aria-invalid={percentInvalid}
              aria-describedby="daily-target-percent-hint"
              className={inputClass}
            />
            % of the day's scheduled dailies
          </label>
          <p id="daily-target-percent-hint" className={`mt-1.5 text-xs ${percentInvalid ? 'text-danger' : 'text-muted'}`}>
            {percentInvalid
              ? 'Enter a whole number from 1 to 100.'
              : `Today: ${settings.targetPercent}% of ${scheduledPoints(dailies, today)} pts = ${targetFor(settings, dailies, today)} pts.`}
          </p>
        </>
      )}
    </fieldset>
  )
}
