import { useSyncExternalStore } from 'react'
import { sync, type SyncStatus } from '../storage'

/** The sync status, kept up to date. */
export const useSync = (): SyncStatus => useSyncExternalStore(sync.subscribe, sync.getStatus)

/** "Synced · 9:41 AM", "Offline · 3 changes waiting"… */
export function syncLabel(s: SyncStatus): string {
  const waiting = s.pending > 0 ? ` · ${s.pending} change${s.pending === 1 ? '' : 's'} waiting` : ''
  switch (s.state) {
    case 'synced':
      if (s.pending > 0) return 'Saving soon…'
      return s.lastSyncedAt ? `Synced · ${new Date(s.lastSyncedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Synced'
    case 'syncing':
      return 'Syncing…'
    case 'offline':
      return `Offline${waiting}`
    case 'error':
      return `Sync problem${waiting}`
    case 'choose':
      return 'Finish setting up sync'
    case 'signed-out':
      return `Signed out${waiting}`
    case 'off':
      return ''
  }
}
