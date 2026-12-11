// ─────────────────────────────────────────────────────────────────────────────
// What this device remembers about syncing, in localStorage:
//
//   dash.sync.link     the account this device syncs with, and how far it has
//                      read each table ("cursors")
//   dash.sync.outbox   changes not sent yet: { "todos/<id>": when it changed }
//
// The outbox holds only WHICH rows changed and WHEN. What to send is read from
// the local data when sending; if the item is gone, that means "deleted".
// ─────────────────────────────────────────────────────────────────────────────

import { changedRows, SYNC_KEYS, type SyncKey, type Table } from './rows'

const LINK_KEY = 'dash.sync.link'
const OUTBOX_KEY = 'dash.sync.outbox'

export interface Link {
  userId: string
  cursors: Partial<Record<Table, string>>
}
export type Outbox = Record<string, string>

function load<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

export const getLink = () => load<Link>(LINK_KEY)
export const saveLink = (link: Link) => localStorage.setItem(LINK_KEY, JSON.stringify(link))
export const getOutbox = () => load<Outbox>(OUTBOX_KEY) ?? {}
export const saveOutbox = (outbox: Outbox) => localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox))

let onQueued: () => void = () => {}
/** The engine registers here, to send changes soon after they happen. */
export function whenQueued(callback: () => void): void {
  onQueued = callback
}

/** Puts rows in the outbox. Does nothing on a device that doesn't sync. */
export function queueRows(keys: string[]): void {
  if (keys.length === 0 || !getLink()) return
  const outbox = getOutbox()
  const now = new Date().toISOString()
  for (const key of keys) outbox[key] = now
  saveOutbox(outbox)
  onQueued()
}

/** Called by storage.ts on every save: works out which rows changed, and queues them. */
export function queueChanges(key: string, before: unknown, after: unknown): void {
  if (!(SYNC_KEYS as readonly string[]).includes(key) || !getLink()) return
  queueRows(changedRows(key as SyncKey, before, after))
}
