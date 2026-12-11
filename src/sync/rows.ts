// ─────────────────────────────────────────────────────────────────────────────
// Translates between the app's local data and database rows. Pure functions:
// nothing here touches the network or localStorage.
//
// Locally, data is saved in big pieces ("all dailies", "the whole history"). In
// the cloud every item is its own row, so two devices changing DIFFERENT items
// never overwrite each other. A row's key is "table/id":
//
//   dailies/<id>                      one daily
//   completions/<date>|<kind>|<id>    one thing done on one day
//   settings/target                   one group of settings
// ─────────────────────────────────────────────────────────────────────────────

import type { Daily, DailyChecks, DateKey, DayItem, DayRecord, Progress, Settings } from '../types'

export const TABLES = [
  'dailies',
  'completions',
  'step_checks',
  'day_records',
  'day_notes',
  'todos',
  'goals',
  'ideas',
  'affirmations',
  'weekly_goals',
  'rewards',
  'redemptions',
  'settings',
  'photos',
] as const
export type Table = (typeof TABLES)[number]

/** "table/id" → the row's data. */
export type RowMap = Map<string, unknown>

/** The local data that syncs, by its name in storage.ts. (Photos sync too, see photos.ts.) */
export const SYNC_KEYS = [
  'settings',
  'dailies',
  'dailyChecks',
  'weeklyGoals',
  'affirmations',
  'goals',
  'todos',
  'ideas',
  'history',
  'historyStart',
  'rewards',
  'redemptions',
  'progress',
  'dayNotes',
] as const
export type SyncKey = (typeof SYNC_KEYS)[number]

/** What the translations need to know besides the data itself. */
export interface RowContext {
  today: DateKey
  targetFor: (date: DateKey) => number
}

interface Translation {
  toRows: (value: never) => RowMap
  /** `current` is the local value before the change, for anything that isn't in the rows. */
  fromRows: (rows: RowMap, current: never, ctx: RowContext) => unknown
}

export function splitKey(key: string): [table: Table, id: string] {
  const i = key.indexOf('/')
  return [key.slice(0, i) as Table, key.slice(i + 1)]
}

const byText = (a: string | undefined, b: string | undefined) => (a ?? '').localeCompare(b ?? '')
const idOf = (x: { id: string }) => x.id
const oldestFirst = (a: { id: string; createdAt: string }, b: { id: string; createdAt: string }) => byText(a.createdAt, b.createdAt) || byText(a.id, b.id)

/** A list of items, one row each, kept in a fixed order so every device shows the same one. */
function list<T>(table: Table, id: (x: T) => string, compare: (a: T, b: T) => number): Translation {
  return {
    toRows: (value: T[]) => new Map(value.map((x): [string, unknown] => [`${table}/${id(x)}`, x])),
    fromRows: (rows) => ([...rows.values()] as T[]).sort(compare),
  }
}

/**
 * Settings sync in groups, so changing your name on one device and your target
 * on another keeps both. `theme` and `background` are left out on purpose: they
 * belong to the device.
 */
const SETTINGS_GROUPS: Record<string, (keyof Settings)[]> = {
  name: ['name'],
  goals: ['hideCompletedGoals'],
  target: ['dailyTarget', 'targetMode', 'targetPercent'],
  tiers: ['tiers'],
  motivation: ['motivation'],
  doubleExposure: ['doubleExposure'],
}

/** A lone value in the settings table, e.g. { value: "2026-11-19" }. */
const single = (value: unknown) => ({ value })
const valueOf = (row: unknown) => (row as { value?: unknown } | undefined)?.value

const TRANSLATIONS: Record<SyncKey, Translation> = {
  todos: list('todos', idOf, oldestFirst),
  goals: list('goals', idOf, oldestFirst),
  ideas: list('ideas', idOf, oldestFirst),
  affirmations: list('affirmations', idOf, oldestFirst),
  rewards: list('rewards', idOf, oldestFirst),
  redemptions: list<{ id: string; at: string }>('redemptions', idOf, (a, b) => byText(b.at, a.at)),
  weeklyGoals: list<{ weekStart: string }>('weekly_goals', (g) => g.weekStart, (a, b) => byText(b.weekStart, a.weekStart)),

  dailies: {
    toRows: (value: Daily[]) => {
      const rows: RowMap = new Map(value.map((d): [string, unknown] => [`dailies/${d.id}`, d]))
      // Your drag-and-drop order is a row of its own.
      if (value.length > 0) rows.set('settings/dailyOrder', single(value.map(idOf)))
      return rows
    },
    fromRows: (rows) => {
      const order = (valueOf(rows.get('settings/dailyOrder')) as string[] | undefined) ?? []
      const place = (d: Daily) => (order.includes(d.id) ? order.indexOf(d.id) : order.length) // new ones go last
      return [...rows]
        .filter(([key]) => key.startsWith('dailies/'))
        .map(([, d]) => d as Daily)
        .sort((a, b) => place(a) - place(b))
    },
  },

  settings: {
    toRows: (value: Partial<Settings>) => {
      const rows: RowMap = new Map()
      for (const [group, keys] of Object.entries(SETTINGS_GROUPS)) {
        if (keys.every((k) => value[k] !== undefined)) rows.set(`settings/${group}`, Object.fromEntries(keys.map((k) => [k, value[k]])))
      }
      return rows
    },
    fromRows: (rows, current: Partial<Settings>) => Object.assign({}, current, ...rows.values()),
  },

  historyStart: {
    toRows: (value: DateKey | null) => new Map(value ? [['settings/historyStart', single(value)]] : []),
    fromRows: (rows, current: DateKey | null) => valueOf(rows.get('settings/historyStart')) ?? current,
  },

  progress: {
    toRows: (value: Partial<Progress>) => {
      const rows: RowMap = new Map()
      if (value.goalRewardId) rows.set('settings/goalRewardId', single(value.goalRewardId))
      if (value.levelCelebrated) rows.set('settings/levelCelebrated', single(value.levelCelebrated))
      return rows
    },
    fromRows: (rows, current: Partial<Progress>) => ({
      goalRewardId: valueOf(rows.get('settings/goalRewardId')),
      levelCelebrated: valueOf(rows.get('settings/levelCelebrated')) ?? current.levelCelebrated ?? 1,
    }),
  },

  dayNotes: {
    toRows: (value: Record<DateKey, unknown>) => new Map(Object.entries(value).map(([date, note]): [string, unknown] => [`day_notes/${date}`, note])),
    fromRows: (rows) => Object.fromEntries([...rows].map(([key, note]) => [splitKey(key)[1], note])),
  },

  // A day's record is split up: its target is one row, and each thing done that
  // day is another. The score is added up again from whatever rows there are.
  history: {
    toRows: (value: Record<DateKey, DayRecord>) => {
      const rows: RowMap = new Map()
      for (const r of Object.values(value)) {
        rows.set(`day_records/${r.date}`, { target: r.target, reachedAt: r.reachedAt })
        for (const item of r.items) rows.set(`completions/${r.date}|${item.kind}|${item.id}`, item)
      }
      return rows
    },
    fromRows: (rows, current: Record<DateKey, DayRecord>, ctx) => {
      const days: Record<DateKey, { target?: number; reachedAt?: string; items: DayItem[] }> = {}
      const day = (date: DateKey) => (days[date] ??= { items: [] })
      for (const [key, data] of rows) {
        const [table, id] = splitKey(key)
        if (table === 'day_records') Object.assign(day(id), data)
        else day(id.split('|')[0]).items.push(data as DayItem)
      }
      const out: Record<DateKey, DayRecord> = {}
      for (const [date, d] of Object.entries(days)) {
        if (d.items.length === 0 && !d.reachedAt) continue
        const target = d.target ?? current[date]?.target ?? ctx.targetFor(date)
        const score = d.items.reduce((sum, i) => sum + i.points + (i.bonus ?? 0), 0)
        out[date] = {
          date,
          items: d.items.sort((a, b) => byText(a.at, b.at)),
          score,
          target,
          reached: score >= target && score > 0,
          ...(d.reachedAt ? { reachedAt: d.reachedAt } : {}),
        }
      }
      return out
    },
  },

  // Only the ticked STEPS are rows. Which dailies are done comes from the completions (see applyRows).
  dailyChecks: {
    toRows: (value: DailyChecks) => {
      const rows: RowMap = new Map()
      for (const [daily, steps] of Object.entries(value.steps ?? {})) {
        for (const step of steps) rows.set(`step_checks/${value.date}|${daily}|${step}`, {})
      }
      return rows
    },
    fromRows: (rows, current: DailyChecks, ctx) => {
      const steps: Record<string, string[]> = {}
      for (const key of rows.keys()) {
        const [date, daily, step] = splitKey(key)[1].split('|')
        if (date === ctx.today) (steps[daily] ??= []).push(step)
      }
      return { date: ctx.today, doneIds: current.date === ctx.today ? current.doneIds : [], steps } satisfies DailyChecks
    },
  },
}

const EMPTY: Record<SyncKey, unknown> = {
  settings: {},
  dailies: [],
  dailyChecks: { date: '', doneIds: [] },
  weeklyGoals: [],
  affirmations: [],
  goals: [],
  todos: [],
  ideas: [],
  history: {},
  historyStart: null,
  rewards: [],
  redemptions: [],
  progress: {},
  dayNotes: {},
}
export const emptyValue = (key: SyncKey): unknown => structuredClone(EMPTY[key])

export function toRows(key: SyncKey, value: unknown): RowMap {
  return TRANSLATIONS[key].toRows((value ?? EMPTY[key]) as never)
}

/** Which local data a row belongs to (null = a photo, or something this version doesn't know). */
function ownerOf(key: string): SyncKey | null {
  const [table, id] = splitKey(key)
  switch (table) {
    case 'weekly_goals':
      return 'weeklyGoals'
    case 'day_notes':
      return 'dayNotes'
    case 'completions':
    case 'day_records':
      return 'history'
    case 'step_checks':
      return 'dailyChecks'
    case 'settings':
      if (id === 'dailyOrder') return 'dailies'
      if (id === 'historyStart') return 'historyStart'
      if (id === 'goalRewardId' || id === 'levelCelebrated') return 'progress'
      return id in SETTINGS_GROUPS ? 'settings' : null
    case 'photos':
      return null
    default:
      return table // the rest have the same name in both places
  }
}

/** JSON with sorted keys: Postgres keeps an object's keys in its own order, which isn't a real difference. */
export function stable(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  )
}

/** The rows that differ between two versions of local data: added, changed or removed. */
export function changedRows(key: SyncKey, before: unknown, after: unknown): string[] {
  // Yesterday's ticked steps making way for today's isn't a deletion.
  if (key === 'dailyChecks' && (before as DailyChecks | null)?.date !== (after as DailyChecks).date) before = null
  const a = toRows(key, before)
  const b = toRows(key, after)
  const changed = [...b.keys()].filter((k) => !a.has(k) || stable(a.get(k)) !== stable(b.get(k)))
  const removed = [...a.keys()].filter((k) => !b.has(k))
  return [...changed, ...removed]
}

export interface IncomingRow {
  key: string
  data: unknown
  deleted: boolean
}

/** The new local data after rows arrive from the cloud. Only what really changed is returned. */
export function applyRows(incoming: IncomingRow[], readLocal: (key: SyncKey) => unknown, ctx: RowContext): Map<SyncKey, unknown> {
  const groups = new Map<SyncKey, IncomingRow[]>()
  for (const row of incoming) {
    const owner = ownerOf(row.key)
    if (!owner) continue
    const group = groups.get(owner)
    if (group) group.push(row)
    else groups.set(owner, [row])
  }

  const changed = new Map<SyncKey, unknown>()
  for (const [key, rows] of groups) {
    const current = readLocal(key) ?? emptyValue(key)
    const map = toRows(key, current)
    let different = false
    for (const row of rows) {
      if (row.deleted ? map.has(row.key) : !map.has(row.key) || stable(map.get(row.key)) !== stable(row.data)) different = true
      if (row.deleted) map.delete(row.key)
      else map.set(row.key, row.data)
    }
    if (different) changed.set(key, TRANSLATIONS[key].fromRows(map, current as never, ctx))
  }

  // Today's ticked dailies are the ones with a completion today.
  if (changed.has('history')) {
    const record = (changed.get('history') as Record<DateKey, DayRecord>)[ctx.today]
    const doneIds = (record?.items ?? []).filter((i) => i.kind === 'daily').map(idOf)
    const checks = (changed.get('dailyChecks') ?? readLocal('dailyChecks') ?? emptyValue('dailyChecks')) as DailyChecks
    changed.set('dailyChecks', { date: ctx.today, doneIds, steps: checks.date === ctx.today ? (checks.steps ?? {}) : {} } satisfies DailyChecks)
  }
  return changed
}
