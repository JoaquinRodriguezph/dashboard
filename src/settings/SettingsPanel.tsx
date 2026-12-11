import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Download, Upload, X } from 'lucide-react'
import { IconButton } from '../components/IconButton'
import { buildBackup, parseBackupFile, saveBackupFile } from '../lib/backup'
import { useSettings } from '../lib/settings'
import { useSync } from '../lib/useSync'
import { importAll } from '../storage'
import { DailyTargetSetting } from './DailyTargetSetting'
import { MotivationSettings } from './MotivationSettings'
import { SyncSettings } from './SyncSettings'
import { TierSettings } from './TierSettings'
import { DoubleExposureSettings } from './DoubleExposureSettings'
import type { ThemePreference } from '../types'
import { buttonClass } from '../components/buttonStyles'

interface SettingsPanelProps {
  open: boolean
  onClose: () => void
}

const THEMES: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]

/**
 * Uses the browser's built-in <dialog> element: it traps focus, closes on
 * Escape, and dims the page behind it without any extra code.
 */
export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const { settings, updateSettings } = useSettings()
  const { linked } = useSync()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null)
  const [includePhotos, setIncludePhotos] = useState(true)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
    if (open) setMessage(null)
  }, [open])

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so choosing the same file again still triggers onChange
    if (!file) return

    setMessage({ tone: 'ok', text: 'Checking backup…' })
    const result = await parseBackupFile(file)
    if (!result.ok) {
      setMessage({ tone: 'error', text: `Nothing was changed. ${result.error}` })
      return
    }
    setMessage(null)

    const { data, photos, exportedAt } = result.backup
    const when = exportedAt ? new Date(exportedAt).toLocaleString() : 'an unknown date'
    const summary =
      `${data.dailies.length} dailies, ${data.goals.length} goals, ` +
      `${data.affirmations.length} affirmations, ${data.weeklyGoals.length} weekly goals` +
      (data.todos ? `, ${data.todos.length} to-dos` : '') +
      (data.ideas ? `, ${data.ideas.length} ideas` : '') +
      (data.history ? `, ${Object.keys(data.history).length} days of score history (REPLACES your current history)` : '') +
      (data.rewards ? `, ${data.rewards.length} rewards and ${data.redemptions?.length ?? 0} purchases` : '') +
      (data.dayNotes ? `, ${Object.keys(data.dayNotes).length} day titles/vacation days` : '')
    // Things an older backup doesn't contain are kept as they are now.
    const kept = [!data.todos && 'to-dos', !data.ideas && 'ideas', !data.history && 'score history', !data.rewards && 'rewards', !data.dayNotes && 'day titles and vacations', !photos && 'photos'].filter(
      (x): x is string => !!x,
    )
    const photoNote = photos ? `${photos.length} photo${photos.length === 1 ? '' : 's'} (these REPLACE your current photos)\n` : ''
    const keptList = kept.length > 1 ? `${kept.slice(0, -1).join(', ')} and ${kept[kept.length - 1]}` : kept[0]
    const keptNote = kept.length ? `Not in this backup, so your current ${keptList} are kept.\n` : ''
    const confirmed = window.confirm(
      `Replace ALL current data with this backup from ${when}?\n\n${summary}\n${photoNote}${keptNote}${linked ? 'Sync is on, so your other devices will change too.\n' : ''}\nTip: export your current data first if you might want it back.`,
    )
    if (!confirmed) return

    try {
      await importAll(data, photos)
    } catch {
      setMessage({ tone: 'error', text: 'Import failed (the browser may be out of storage space). Nothing was changed.' })
      return
    }
    window.location.reload() // simplest way to make every section reload its data
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && onClose()} // click on the backdrop
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-2xl border border-line bg-bg p-0 text-fg shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm"
    >
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Settings</h2>
          <IconButton label="Close settings" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </div>

        <div className="space-y-6">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Your name</span>
            <input
              type="text"
              value={settings.name}
              onChange={(e) => updateSettings({ name: e.target.value })}
              placeholder="Used in the greeting"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none placeholder:text-muted focus:border-accent sm:text-sm"
            />
          </label>

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Theme</legend>
            <div className="flex rounded-xl bg-surface p-1">
              {THEMES.map((t) => (
                <label
                  key={t.id}
                  className={`flex-1 cursor-pointer rounded-lg px-3 py-1.5 text-center text-sm has-focus-visible:outline-2 has-focus-visible:outline-accent ${
                    settings.theme === t.id ? 'bg-accent text-accent-fg' : 'text-muted hover:text-fg'
                  }`}
                >
                  <input
                    type="radio"
                    name="theme"
                    value={t.id}
                    checked={settings.theme === t.id}
                    onChange={() => updateSettings({ theme: t.id })}
                    className="sr-only"
                  />
                  {t.label}
                </label>
              ))}
            </div>
          </fieldset>

          <SyncSettings panelOpen={open} />

          <DailyTargetSetting />

          <TierSettings />

          <MotivationSettings />

          <DoubleExposureSettings />

          <div>
            <h3 className="mb-1.5 text-sm font-medium">Backup</h3>
            <p className="mb-2 text-sm text-muted">
              {linked
                ? 'Your data is saved on this device and synced. An exported backup now and then is still a good idea.'
                : 'Your data is saved in this browser only. Export a backup now and then, or to move to another device.'}
            </p>
            <label className="mb-2 flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={includePhotos}
                onChange={(e) => setIncludePhotos(e.target.checked)}
                className="size-4 accent-(--accent)"
              />
              Include photos <span className="text-muted">(makes the file larger)</span>
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => saveBackupFile(await buildBackup({ includePhotos }))}
                className={buttonClass('outline', 'md')}
              >
                <Download size={16} /> Export data
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={buttonClass('outline', 'md')}
              >
                <Upload size={16} /> Import data
              </button>
              <input ref={fileRef} type="file" accept="application/json,.json" onChange={handleImport} className="hidden" />
            </div>
            {message && (
              <p role="alert" className={`mt-2 text-sm ${message.tone === 'error' ? 'text-danger' : 'text-accent'}`}>
                {message.text}
              </p>
            )}
          </div>
        </div>
      </div>
    </dialog>
  )
}
