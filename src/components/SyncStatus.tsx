import { Cloud, CloudAlert, CloudOff, RefreshCw } from 'lucide-react'
import { syncLabel, useSync } from '../lib/useSync'

/**
 * The small cloud next to the date: synced, syncing, offline or a problem.
 * Hidden on a device that doesn't sync. Tapping it opens Settings.
 */
export function SyncStatus({ onClick }: { onClick: () => void }) {
  const status = useSync()
  if (!status.linked && status.state !== 'choose') return null

  const Icon = status.state === 'syncing' ? RefreshCw : status.state === 'synced' ? Cloud : status.state === 'offline' ? CloudOff : CloudAlert
  const problem = status.state === 'error' || status.state === 'choose' || status.state === 'signed-out'
  const label = syncLabel(status)

  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={`Sync: ${label}. Open settings.`}
      className={`-my-2 inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-xs transition-colors hover:bg-surface-hover motion-reduce:transition-none ${
        problem ? 'font-medium text-danger' : 'text-muted'
      }`}
    >
      <Icon size={14} aria-hidden className={status.state === 'syncing' ? 'animate-spin motion-reduce:animate-none' : ''} />
      {/* On a phone the icon is enough, unless something needs you. */}
      <span className={problem ? '' : 'hidden sm:inline'}>{label}</span>
    </button>
  )
}
