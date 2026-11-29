import { useState } from 'react'
import { useSettings } from '../lib/settings'
import { tierRange, validTiers } from '../lib/tiers'
import type { TierThresholds } from '../types'

/**
 * Where Medium and Hard start. Points = difficulty, so these decide which tier
 * each daily is shown in. Only valid combinations are saved.
 */
export function TierSettings() {
  const { settings, updateSettings } = useSettings()
  // What's in the boxes (may be half-typed); saved only when the pair makes sense.
  const [draft, setDraft] = useState({ mediumFrom: String(settings.tiers.mediumFrom), hardFrom: String(settings.tiers.hardFrom) })
  const parsed: TierThresholds = { mediumFrom: Number(draft.mediumFrom), hardFrom: Number(draft.hardFrom) }
  const valid = validTiers(parsed)

  const change = (key: keyof TierThresholds, value: string) => {
    const next = { ...draft, [key]: value }
    setDraft(next)
    const t = { mediumFrom: Number(next.mediumFrom), hardFrom: Number(next.hardFrom) }
    if (validTiers(t)) updateSettings({ tiers: t })
  }

  const box = (key: keyof TierThresholds, label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={2}
        max={999}
        value={draft[key]}
        onChange={(e) => change(key, e.target.value)}
        aria-invalid={!valid}
        className="w-20 rounded-lg border border-line bg-surface px-2 py-1.5 text-base tabular-nums outline-none focus:border-accent aria-invalid:border-danger sm:text-sm"
      />
      <span className="text-muted">pts</span>
    </label>
  )

  const shown = valid ? parsed : settings.tiers
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Difficulty tiers</legend>
      <p className="mb-2 text-sm text-muted">A daily's points decide its tier. Hard ones are listed first.</p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {box('mediumFrom', 'Medium from')}
        {box('hardFrom', 'Hard from')}
      </div>
      <p className={`mt-1.5 text-xs ${valid ? 'text-muted' : 'text-danger'}`}>
        {valid
          ? `Easy ${tierRange('easy', shown)} · Medium ${tierRange('medium', shown)} · Hard ${tierRange('hard', shown)}`
          : 'Hard must start above Medium (Medium from at least 2, Hard up to 999).'}
      </p>
    </fieldset>
  )
}
