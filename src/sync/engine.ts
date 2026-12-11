// ─────────────────────────────────────────────────────────────────────────────
// The sync engine. Used only by storage.ts, which hands it a LocalData object,
// so this file never reads or writes the dashboard's data directly.
//
// One sync =  push: send everything in the outbox
//             pull: fetch rows saved since last time, and put them in local data
//
// The newest change wins, checked in two places: the database ignores a push
// older than what it has (supabase/schema.sql), and a pulled row is ignored
// here if the outbox holds a newer change to it.
// ─────────────────────────────────────────────────────────────────────────────

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Photo } from '../types'
import { getClient, isConfigured } from './client'
import { getLink, getOutbox, saveLink, saveOutbox, whenQueued, type Outbox } from './outbox'
import { downloadPhoto, removePhotoFile, uploadPhoto, type PhotoInfo } from './photos'
import { applyRows, emptyValue, splitKey, SYNC_KEYS, TABLES, toRows, type IncomingRow, type RowContext, type RowMap, type SyncKey, type Table } from './rows'

export interface LocalData {
  read: (key: SyncKey) => unknown
  /** Saves data that came from the cloud: shown on screen, but not queued to be sent back. */
  writeFromCloud: (values: Map<SyncKey, unknown>) => void
  context: () => RowContext
  photos: {
    all: () => Promise<Photo[]>
    put: (photo: Photo) => Promise<void>
    remove: (id: string) => Promise<void>
    replaceAll: (photos: Photo[]) => Promise<void>
    /** Tells the page that the photos changed. */
    changed: () => void
  }
}

export type SyncState =
  | 'off' //        built without Supabase settings
  | 'signed-out' // works on this device only
  | 'choose' //     signed in here for the first time: upload or replace?
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'

export interface SyncStatus {
  state: SyncState
  /** This device syncs (or did, before signing out). */
  linked: boolean
  email?: string
  lastSyncedAt?: number
  /** Changes waiting to be sent. */
  pending: number
  error?: string
}

/** What's in the cloud, for the "upload or replace" question. */
export interface CloudSummary {
  empty: boolean
  dailies: number
  todos: number
  days: number
  photos: number
}

interface CloudRow {
  id: string
  data: unknown
  updated_at: string
  deleted: boolean
  synced_at: string
}

const SEND_DELAY_MS = 2000
const POLL_MS = 60_000
const PAGE = 1000
const BATCH = 200

export function createSync(local: LocalData) {
  // ── Status, for the UI ─────────────────────────────────────────────────────

  const countPending = () => Object.keys(getOutbox()).length
  let status: SyncStatus = { state: !isConfigured ? 'off' : getLink() ? 'syncing' : 'signed-out', linked: !!getLink(), pending: countPending() }
  const listeners = new Set<() => void>()

  function setStatus(patch: Partial<SyncStatus>): void {
    status = { ...status, ...patch, linked: !!getLink(), pending: countPending() }
    listeners.forEach((l) => l())
  }

  /** Being offline is normal. Anything else is a real problem, worth showing. */
  function showProblem(e: unknown): void {
    if (isNetworkProblem(e)) setStatus({ state: 'offline', error: undefined })
    else setStatus({ state: 'error', error: messageOf(e) })
  }

  async function currentUser(client: SupabaseClient) {
    const { data, error } = await client.auth.getSession()
    if (error) throw error
    return data.session?.user ?? null
  }

  // ── Reading the database ───────────────────────────────────────────────────

  /** With `since`: every row saved after it, deleted ones included. Without: everything that exists now. */
  async function fetchRows(client: SupabaseClient, table: Table, since?: string): Promise<CloudRow[]> {
    const rows: CloudRow[] = []
    for (;;) {
      let query = client.from(table).select('id,data,updated_at,deleted,synced_at')
      // Look back 10 seconds further than the last row seen, in case two saves
      // crossed each other. Seeing the same row twice is harmless.
      if (since) query = query.gt('synced_at', new Date(Date.parse(since) - 10_000).toISOString())
      else query = query.eq('deleted', false)
      const { data, error } = await query
        .order('synced_at')
        .order('id')
        .range(rows.length, rows.length + PAGE - 1)
      if (error) throw error
      rows.push(...(data as CloudRow[]))
      if (data.length < PAGE) return rows
    }
  }

  // ── Push ───────────────────────────────────────────────────────────────────

  /** Everything on this device as rows (except photos). */
  function localRows(): RowMap {
    const all: RowMap = new Map()
    for (const key of SYNC_KEYS) for (const [k, v] of toRows(key, local.read(key))) all.set(k, v)
    return all
  }

  async function push(client: SupabaseClient, userId: string): Promise<void> {
    const sending = getOutbox()
    const keys = Object.keys(sending)
    if (keys.length === 0) return
    const rows = localRows()

    // Photo files go first: the file must be there before its row tells others about it.
    const photoIds = keys.filter((k) => k.startsWith('photos/')).map((k) => splitKey(k)[1])
    const removed: string[] = []
    if (photoIds.length > 0) {
      const photos = new Map((await local.photos.all()).map((p) => [p.id, p]))
      for (const id of photoIds) {
        const photo = photos.get(id)
        if (photo) rows.set(`photos/${id}`, await uploadPhoto(client, userId, photo))
        else removed.push(id)
      }
    }

    for (const table of TABLES) {
      const mine = keys.filter((k) => splitKey(k)[0] === table)
      for (let i = 0; i < mine.length; i += BATCH) {
        const batch = mine.slice(i, i + BATCH)
        const { error } = await client.from(table).upsert(
          batch.map((key) => ({
            user_id: userId,
            id: splitKey(key)[1],
            data: rows.get(key) ?? null,
            deleted: !rows.has(key),
            updated_at: sending[key],
          })),
          { onConflict: 'user_id,id' },
        )
        if (error) throw error
        // Sent. Anything changed again in the meantime has a new time, so it stays in the outbox.
        const outbox = getOutbox()
        for (const key of batch) if (outbox[key] === sending[key]) delete outbox[key]
        saveOutbox(outbox)
      }
    }
    for (const id of removed) await removePhotoFile(client, userId, id)
  }

  // ── Pull ───────────────────────────────────────────────────────────────────

  /** Leaves out rows this device has a newer, unsent change for. */
  function withoutOlder(table: Table, rows: CloudRow[]): IncomingRow[] {
    const outbox: Outbox = getOutbox()
    let voided = false
    const keep = rows.filter((r) => {
      const key = `${table}/${r.id}`
      if (!outbox[key]) return true
      if (Date.parse(outbox[key]) > Date.parse(r.updated_at)) return false
      delete outbox[key] // the cloud's is newer, so our change doesn't count any more
      voided = true
      return true
    })
    if (voided) saveOutbox(outbox)
    return keep.map((r) => ({ key: `${table}/${r.id}`, data: r.data, deleted: r.deleted }))
  }

  function saveCursor(table: Table, rows: CloudRow[]): void {
    const link = getLink()
    if (link && rows.length > 0) saveLink({ ...link, cursors: { ...link.cursors, [table]: rows[rows.length - 1].synced_at } })
  }

  async function pull(client: SupabaseClient, userId: string): Promise<void> {
    const cursors = getLink()?.cursors ?? {}
    const fetched = await Promise.all(
      TABLES.map(async (table) => ({ table, rows: await fetchRows(client, table, cursors[table] ?? '1970-01-02T00:00:00Z') })),
    )

    const data = fetched.filter((f) => f.table !== 'photos')
    const values = applyRows(
      data.flatMap((f) => withoutOlder(f.table, f.rows)),
      local.read,
      local.context(),
    )
    if (values.size > 0) local.writeFromCloud(values)
    for (const f of data) saveCursor(f.table, f.rows)

    // Photos last. If a download fails their cursor isn't saved, so it's tried again next time.
    const photoRows = fetched.find((f) => f.table === 'photos')!.rows
    if (photoRows.length === 0) return
    const have = new Set((await local.photos.all()).map((p) => p.id))
    let changed = false
    for (const row of withoutOlder('photos', photoRows)) {
      const id = splitKey(row.key)[1]
      if (row.deleted !== have.has(id)) continue // already as it should be
      if (row.deleted) await local.photos.remove(id)
      else await local.photos.put(await downloadPhoto(client, userId, row.data as PhotoInfo))
      changed = true
    }
    saveCursor('photos', photoRows)
    if (changed) local.photos.changed()
  }

  // ── Running a sync ─────────────────────────────────────────────────────────

  let running = false
  let again = false
  let timer: number | undefined
  let started = false

  async function syncNow({ quiet = false } = {}): Promise<void> {
    const link = getLink()
    if (!isConfigured || !link || status.state === 'choose') return
    if (running) {
      again = true
      return
    }
    running = true
    try {
      if (!navigator.onLine) {
        setStatus({ state: 'offline' })
        return
      }
      // The check every minute doesn't flash "Syncing…" unless there's something to send.
      if (!quiet || status.state !== 'synced' || countPending() > 0) setStatus({ state: 'syncing', error: undefined })
      const client = await getClient()
      const user = await currentUser(client)
      if (!user) {
        setStatus({ state: 'signed-out', email: undefined })
        return
      }
      if (user.id !== link.userId) {
        setStatus({ state: 'choose', email: user.email })
        return
      }
      // One tab at a time, in case the dashboard is open twice.
      await navigator.locks.request('dash-sync', async () => {
        await push(client, user.id)
        await pull(client, user.id)
      })
      setStatus({ state: 'synced', email: user.email, lastSyncedAt: Date.now(), error: undefined })
    } catch (e) {
      showProblem(e)
    } finally {
      running = false
      if (again) {
        again = false
        void syncNow({ quiet: true })
      }
    }
  }

  /** A change was made: send it once you've stopped changing things for 2 seconds. */
  function syncSoon(): void {
    setStatus({})
    window.clearTimeout(timer)
    timer = window.setTimeout(() => void syncNow(), SEND_DELAY_MS)
  }

  /** Called once, when the app has opened. */
  function start(): void {
    if (!isConfigured || started) return
    started = true
    whenQueued(syncSoon)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void syncNow({ quiet: true })
      else if (countPending() > 0) void syncNow() // leaving: send what's waiting
    })
    window.addEventListener('online', () => void syncNow())
    window.addEventListener('offline', () => {
      if (status.state === 'syncing' || status.state === 'synced') setStatus({ state: 'offline' })
    })
    window.setInterval(() => {
      if (document.visibilityState === 'visible') void syncNow({ quiet: true })
    }, POLL_MS)

    if (getLink()) void syncNow()
    else if (hasSavedSession()) void resumeChoice()
  }

  /** Signed in, but closed the app before choosing upload or replace: ask again. */
  async function resumeChoice(): Promise<void> {
    try {
      const user = await currentUser(await getClient())
      if (user) setStatus({ state: 'choose', email: user.email })
    } catch {
      /* offline: asked next time */
    }
  }

  // ── Signing in and out ─────────────────────────────────────────────────────

  /** Returns what went wrong, or null when it worked. */
  async function signIn(email: string, password: string): Promise<string | null> {
    try {
      const client = await getClient()
      const { data, error } = await client.auth.signInWithPassword({ email, password })
      if (error) throw error
      if (getLink()?.userId === data.user.id) {
        // Signed in here before: just carry on.
        setStatus({ state: 'syncing', email: data.user.email })
        void syncNow()
      } else setStatus({ state: 'choose', email: data.user.email })
      return null
    } catch (e) {
      if (/invalid login/i.test(messageOf(e))) return 'Wrong email or password.'
      return isNetworkProblem(e) ? 'Can’t reach the server. Check your connection.' : messageOf(e)
    }
  }

  /** Data stays on this device. Later changes are kept in the outbox, for when you sign in again. */
  async function signOut(): Promise<void> {
    try {
      await (await getClient()).auth.signOut({ scope: 'local' })
    } catch {
      /* offline: you're signed out on this device anyway */
    }
    setStatus({ state: 'signed-out', email: undefined, error: undefined })
  }

  // ── First time on this device: upload or replace ───────────────────────────

  async function signedIn(): Promise<{ client: SupabaseClient; userId: string }> {
    const client = await getClient()
    const user = await currentUser(client)
    if (!user) throw new Error('You’re signed out. Sign in again.')
    return { client, userId: user.id }
  }

  const fetchEverything = (client: SupabaseClient) =>
    Promise.all(TABLES.map(async (table) => ({ table, rows: await fetchRows(client, table) })))

  async function cloudSummary(): Promise<CloudSummary> {
    const { client } = await signedIn()
    const all = await fetchEverything(client)
    const count = (table: Table) => all.find((f) => f.table === table)!.rows.length
    return {
      empty: all.every((f) => f.rows.length === 0),
      dailies: count('dailies'),
      todos: count('todos'),
      days: count('day_records'),
      photos: count('photos'),
    }
  }

  /** Makes the cloud the same as this device. */
  async function uploadAll(): Promise<void> {
    const { client, userId } = await signedIn()
    const cloud = await fetchEverything(client)
    const now = new Date().toISOString()
    const outbox: Outbox = {}
    // Everything on this device counts as "changed now"…
    for (const key of localRows().keys()) outbox[key] = now
    for (const photo of await local.photos.all()) outbox[`photos/${photo.id}`] = now
    // …and so does anything that's only in the cloud, which will be sent as "deleted".
    for (const { table, rows } of cloud) for (const row of rows) outbox[`${table}/${row.id}`] = now
    saveOutbox(outbox)
    // From here on this device syncs. If the connection drops, the outbox finishes the job later.
    saveLink({ userId, cursors: {} })
    setStatus({ state: 'syncing' })
    await syncNow()
  }

  /** Makes this device the same as the cloud. Everything is downloaded before anything is changed. */
  async function replaceAll(): Promise<void> {
    const { client, userId } = await signedIn()
    const cloud = await fetchEverything(client)
    if (cloud.every((f) => f.rows.length === 0)) throw new Error('The cloud is empty. Upload from your other device first.')
    const photos: Photo[] = []
    for (const row of cloud.find((f) => f.table === 'photos')!.rows) photos.push(await downloadPhoto(client, userId, row.data as PhotoInfo))

    // Start from nothing, except this device's own settings (like the theme).
    const base = (key: SyncKey) => (key === 'settings' || key === 'historyStart' ? local.read(key) : emptyValue(key))
    const incoming = cloud.flatMap((f) => f.rows.map((r): IncomingRow => ({ key: `${f.table}/${r.id}`, data: r.data, deleted: false })))
    const applied = applyRows(incoming, base, local.context())
    const values = new Map(SYNC_KEYS.map((key): [SyncKey, unknown] => [key, applied.has(key) ? applied.get(key) : base(key)]))

    await local.photos.replaceAll(photos) // first, because it's the step most likely to fail (disk space)
    local.writeFromCloud(values)
    saveOutbox({})
    const cursors: Partial<Record<Table, string>> = {}
    for (const { table, rows } of cloud) if (rows.length > 0) cursors[table] = rows[rows.length - 1].synced_at
    saveLink({ userId, cursors })
    setStatus({ state: 'synced', lastSyncedAt: Date.now() })
  }

  return {
    getStatus: () => status,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    start,
    syncNow: () => syncNow(),
    signIn,
    signOut,
    cloudSummary,
    uploadAll,
    replaceAll,
  }
}

/** Supabase keeps its session in localStorage as "sb-<project>-auth-token". */
function hasSavedSession(): boolean {
  return Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
}

function messageOf(e: unknown): string {
  const message = (e as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : 'Something went wrong.'
}

const isNetworkProblem = (e: unknown) => !navigator.onLine || /fetch|network|load failed|timed? ?out/i.test(messageOf(e))
