import { Switch } from '../components/Switch'
import { useSettings } from '../lib/settings'
import { playChime } from '../lib/sound'
import { useReducedMotion } from '../lib/useReducedMotion'
import type { MotivationSettings as Motivation } from '../types'

const SWITCHES: { key: keyof Motivation; label: string; hint: string }[] = [
  { key: 'rewards', label: 'Reward shop', hint: 'Spend points on rewards you set yourself' },
  { key: 'levels', label: 'Levels', hint: 'Level up as your lifetime points grow' },
  { key: 'bonuses', label: 'Bonus points', hint: 'About 1 in 8 ticks gives a surprise bonus' },
  { key: 'streakFreeze', label: 'Streak freeze', hint: 'One missed day a week won’t break your streak' },
  { key: 'morningRecap', label: 'Morning recap', hint: 'Yesterday’s summary when you first open the page' },
  { key: 'flyingPoints', label: 'Flying points', hint: 'Points fly into your score when you tick' },
  { key: 'vibration', label: 'Vibration', hint: 'A short buzz on ticks (Android phones)' },
  { key: 'sound', label: 'Sound', hint: 'A soft chime on ticks' },
]

/** Settings → Motivation: a switch for every part of the reward loop. */
export function MotivationSettings() {
  const { settings, updateSettings } = useSettings()
  const reducedMotion = useReducedMotion()
  const m = settings.motivation

  const set = (key: keyof Motivation, on: boolean) => {
    updateSettings({ motivation: { ...m, [key]: on } })
    if (key === 'sound' && on) playChime('normal') // a sample, so you know what it sounds like
  }

  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Motivation</legend>
      {reducedMotion && <p className="mb-2 text-xs text-muted">Your device asks for reduced motion, so nothing flies or bursts.</p>}
      <div className="space-y-2.5">
        {SWITCHES.map((s) => (
          <Switch key={s.key} label={s.label} hint={s.hint} checked={m[s.key]} onChange={(on) => set(s.key, on)} />
        ))}
      </div>
    </fieldset>
  )
}
