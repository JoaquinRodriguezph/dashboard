// ─────────────────────────────────────────────────────────────────────────────
// storage.ts — the ONLY file that knows where data lives.
//
// Every function is async (returns a Promise) even though localStorage is
// synchronous, so the UI never depends on how or where data is saved.
//
// Functions that change a list return the updated list, so the UI can do:
//   setDailies(await deleteDaily(id))
//
// Where things live today:
//   localStorage → all text data (settings, dailies, goals, ...), keys "dash.v1.*"
//   IndexedDB    → photos and the cached double-exposure image (binary, too big
//                  for localStorage), via the helpers in lib/idb.ts
//   Supabase     → a copy in the cloud, if you're signed in (src/sync/). The app
//                  always reads and writes locally; sync happens in the background.
// ─────────────────────────────────────────────────────────────────────────────

import { createSync } from './sync/engine'
import { queueChanges, queueRows } from './sync/outbox'
import { addDays, fromDateKey, toDateKey } from './lib/dates'
import { idbDelete, idbGet, idbGetAll, idbPut, idbReplaceAll } from './lib/idb'
import { bonusFor } from './lib/bonus'
import { levelInfo } from './lib/levels'
import { suggestTarget } from './lib/score'
import { targetFor } from './lib/schedule'
import { DEFAULT_TIERS } from './lib/tiers'
import { guessCompletedOn } from './lib/todos'
import type {
  BackgroundSettings,
  AllData,
  Affirmation,
  Daily,
  DailyChecks,
  DateKey,
  DayItem,
  DayNote,
  DayRecord,
  DevicePrefs,
  DoubleExposureSettings,
  ExposureResult,
  Goal,
  GoalList,
  HistoryDay,
  Idea,
  ImportData,
  MotivationSettings,
  Photo,
  Progress,
  Redemption,
  Reward,
  Settings,
  Todo,
  WeeklyGoal,
} from './types'

const PREFIX = 'dash.v1.'

const KEYS = {
  settings: 'settings',
  dailies: 'dailies',
  dailyChecks: 'dailyChecks',
  weeklyGoals: 'weeklyGoals',
  affirmations: 'affirmations',
  goals: 'goals',
  todos: 'todos',
  ideas: 'ideas',
  history: 'history',
  historyStart: 'historyStart',
  rewards: 'rewards',
  redemptions: 'redemptions',
  progress: 'progress',
  dayNotes: 'dayNotes',
} as const

/** What a new daily or task is worth unless you choose otherwise. */
export const DEFAULT_POINTS = 10

/** Read a JSON value, falling back if it's missing or corrupted. */
function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

/** True while saving something that came FROM the cloud, so it isn't queued to be sent back. */
let savingFromCloud = false

/** Saves a value. Every change to the data goes through here, so this is also where sync hears about it. */
function write(key: DataKey, value: unknown): void {
  const before = savingFromCloud ? null : read(key, null)
  localStorage.setItem(PREFIX + key, JSON.stringify(value))
  if (!savingFromCloud) queueChanges(key, before, value)
  notify(key)
}

// ── Change notifications ─────────────────────────────────────────────────────
// Lets one part of the UI react when another part changes data (e.g. the
// header's Sunday reminder disappears once the weekly goal card saves a goal).

export type DataKey = (typeof KEYS)[keyof typeof KEYS] | 'photos'
type Listener = (key: DataKey) => void
const listeners = new Set<Listener>()

/** Calls `listener` whenever data is written. Returns a function that unsubscribes. */
export function onDataChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(key: DataKey): void {
  listeners.forEach((listener) => listener(key))
}

// Changes made somewhere ELSE: synced from another device, or saved in another tab.
type RemoteListener = (keys: Set<DataKey>) => void
const remoteListeners = new Set<RemoteListener>()

/** Calls `listener` when data changed elsewhere. Returns a function that unsubscribes. */
export function onRemoteChange(listener: RemoteListener): () => void {
  remoteListeners.add(listener)
  return () => remoteListeners.delete(listener)
}

function notifyRemote(keys: DataKey[]): void {
  keys.forEach(notify)
  remoteListeners.forEach((listener) => listener(new Set(keys)))
}

// The browser fires "storage" only in the OTHER tabs when one tab saves.
window.addEventListener('storage', (e) => {
  if (e.key?.startsWith(PREFIX)) notifyRemote([e.key.slice(PREFIX.length) as DataKey])
})

function newId(): string {
  // randomUUID only exists on https/localhost; fall back for plain-http LAN testing.
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2)
}

const nowIso = () => new Date().toISOString()

// ── Migrations ───────────────────────────────────────────────────────────────
// When the shape of saved data changes, add a numbered step here that upgrades
// old data. initStorage() runs any steps the browser hasn't run yet, in order,
// once at startup (App waits for it before showing any section).

const SCHEMA_KEY = 'dash.schemaVersion'
const CURRENT_SCHEMA = 10

const MIGRATIONS: Record<number, () => void> = {
  // v1 → v2: settings gained `doubleExposure`. Fill in its defaults.
  2: () => {
    const stored = read<Partial<Settings> | null>(KEYS.settings, null)
    if (stored) write(KEYS.settings, mergeSettings(stored))
  },
  // v2 → v3: new To-Do list (starts empty) and a hideCompletedTodos setting.
  // Goals are untouched.
  3: () => {
    const stored = read<Partial<Settings> | null>(KEYS.settings, null)
    if (stored) write(KEYS.settings, mergeSettings(stored))
  },
  // v3 → v4: double exposure gained a colour mode (default: natural).
  // The cached image regenerates by itself (ALGORITHM_VERSION changed).
  4: () => {
    const stored = read<Partial<Settings> | null>(KEYS.settings, null)
    if (stored) write(KEYS.settings, mergeSettings(stored))
  },
  // v4 → v5: the photo became the page background, with animation settings.
  5: () => {
    const stored = read<Partial<Settings> | null>(KEYS.settings, null)
    if (stored) write(KEYS.settings, mergeSettings(stored))
  },
  // v5 → v6: points and history.
  //  - every existing daily and task is worth 10 points
  //  - the daily target starts at the suggested value for your dailies
  //  - anything already ticked or completed today goes into today's record,
  //    so nothing done on the day of the update is lost
  6: () => {
    const dailies = read<Partial<Daily>[]>(KEYS.dailies, []).map((d) => ({ ...d, points: d.points ?? DEFAULT_POINTS }) as Daily)
    const todos = read<Partial<Todo>[]>(KEYS.todos, []).map((t) => ({ ...t, points: t.points ?? DEFAULT_POINTS }) as Todo)
    write(KEYS.dailies, dailies)
    write(KEYS.todos, todos)
    const stored = read<Partial<Settings>>(KEYS.settings, {})
    write(KEYS.settings, mergeSettings({ ...stored, dailyTarget: stored.dailyTarget ?? suggestTarget(dailies) }))

    const today = toDateKey(new Date())
    const checks = read<DailyChecks | null>(KEYS.dailyChecks, null)
    const doneToday: DayItem[] = [
      ...(checks?.date === today ? dailies.filter((d) => checks.doneIds.includes(d.id)) : []).map((d) => dailyItem(d)),
      ...todos.filter((t) => t.completed && t.completedAt && toDateKey(new Date(t.completedAt)) === today).map((t) => todoItem(t, t.completedAt)),
    ]
    if (doneToday.length > 0) updateDay(today, (r) => ({ ...r, items: doneToday }))
  },
  // v6 → v7: difficulty tiers (Easy / Medium / Hard thresholds in settings).
  7: () => {
    const stored = read<Partial<Settings> | null>(KEYS.settings, null)
    if (stored) write(KEYS.settings, mergeSettings(stored))
  },
  // v7 → v8: weekday schedules (a daily without one = every day, so dailies
  // need no change) and the target mode. Your target stays fixed, as before.
  8: () => {
    const stored = read<Partial<Settings> | null>(KEYS.settings, null)
    if (stored) write(KEYS.settings, mergeSettings(stored))
  },
  // v8 → v9: the reward loop. Motivation settings get their defaults, and the
  // level you've already reached counts as celebrated (no surprise level-up
  // party for points earned before levels existed).
  9: () => {
    const stored = read<Partial<Settings> | null>(KEYS.settings, null)
    if (stored) write(KEYS.settings, mergeSettings(stored))
    const lifetime = Object.values(readHistory()).reduce((sum, r) => sum + r.score, 0)
    write(KEYS.progress, { levelCelebrated: levelInfo(lifetime).level } satisfies Progress)
  },
  // v9 → v10: completed tasks moved to the Completed view, grouped by a local
  // date. Use the day whose score the task is in; if it's in none (from before
  // history existed), work it out from when it was completed.
  10: () => {
    const dayOf = new Map<string, DateKey>()
    for (const record of Object.values(readHistory())) for (const i of record.items) if (i.kind === 'todo') dayOf.set(i.id, record.date)
    const todos = read<Todo[]>(KEYS.todos, [])
    if (todos.length === 0) return
    write(KEYS.todos, todos.map((t) => (t.completed ? { ...t, completedOn: dayOf.get(t.id) ?? guessCompletedOn(t) } : t)))
  },
}

function storedSchemaVersion(): number {
  const raw = localStorage.getItem(SCHEMA_KEY)
  if (raw !== null) return Number(raw)
  // No version saved: either a brand-new install, or data from before
  // versioning existed (= version 1).
  const hasOldData = Object.values(KEYS).some((k) => localStorage.getItem(PREFIX + k) !== null)
  return hasOldData ? 1 : CURRENT_SCHEMA
}

let ready: Promise<void> | null = null

/** Upgrades old saved data if needed. Safe to call many times; runs once. */
export function initStorage(): Promise<void> {
  ready ??= (async () => {
    for (let v = storedSchemaVersion() + 1; v <= CURRENT_SCHEMA; v++) {
      MIGRATIONS[v]?.()
      localStorage.setItem(SCHEMA_KEY, String(v))
    }
    localStorage.setItem(SCHEMA_KEY, String(CURRENT_SCHEMA))
    // History starts the first day this version runs (on a brand-new install too,
    // where no migration ran). Days before it never count as "missed".
    if (read<DateKey | null>(KEYS.historyStart, null) === null) write(KEYS.historyStart, toDateKey(new Date()))
  })()
  return ready
}

// ── Settings ─────────────────────────────────────────────────────────────────

export const DEFAULT_DOUBLE_EXPOSURE: DoubleExposureSettings = {
  enabled: true,
  seed: 1,
  exposure: 1.4,
  grain: 0.35,
  lightLeak: 0.25,
  vignette: 0.5,
  misalignment: 0.3,
  frameOverlap: 0.25,
  color: 'natural',
}

export const DEFAULT_BACKGROUND: BackgroundSettings = {
  panZoom: true,
  grain: true,
  glow: false,
  live: false,
}

/** Everything on, except the sound (a page making noise uninvited is rude). */
export const DEFAULT_MOTIVATION: MotivationSettings = {
  rewards: true,
  levels: true,
  bonuses: true,
  streakFreeze: true,
  morningRecap: true,
  flyingPoints: true,
  vibration: true,
  sound: false,
}

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  theme: 'system',
  hideCompletedGoals: false,
  dailyTarget: 50,
  targetMode: 'fixed',
  targetPercent: 70,
  tiers: DEFAULT_TIERS,
  motivation: DEFAULT_MOTIVATION,
  doubleExposure: DEFAULT_DOUBLE_EXPOSURE,
  background: DEFAULT_BACKGROUND,
}

/** Fills in any missing fields with defaults, including nested ones. */
function mergeSettings(stored: Partial<Settings>): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    doubleExposure: { ...DEFAULT_DOUBLE_EXPOSURE, ...stored.doubleExposure },
    background: { ...DEFAULT_BACKGROUND, ...stored.background },
    tiers: { ...DEFAULT_TIERS, ...stored.tiers },
    motivation: { ...DEFAULT_MOTIVATION, ...stored.motivation },
  }
}

export async function getSettings(): Promise<Settings> {
  return mergeSettings(read<Partial<Settings>>(KEYS.settings, {}))
}

export async function saveSettings(settings: Settings): Promise<void> {
  const before = mergeSettings(read<Partial<Settings>>(KEYS.settings, {}))
  const targetChanged =
    before.dailyTarget !== settings.dailyTarget || before.targetMode !== settings.targetMode || before.targetPercent !== settings.targetPercent
  write(KEYS.settings, settings)
  if (targetChanged) refreshToday()
  // A plain local copy of the theme, read by the tiny script in index.html
  // before React loads (to avoid a white flash). Keep this even with Supabase.
  try {
    localStorage.setItem('dash.themeCache', settings.theme)
  } catch {
    /* storage full or blocked; not critical */
  }
}

// ── Score history ────────────────────────────────────────────────────────────
// One DayRecord per day with activity, stored as { "2026-11-19": record, … }.
// The record IS the day's score: ticking a daily or completing a task adds a
// snapshot item to TODAY's record, unticking removes it. Past days aren't
// written, so there's nothing to "close" at midnight, and it works the same
// whether the app stayed open or was closed. The one exception: restoring a task
// you completed on an earlier day takes its points off that day.

function readHistory(): Record<DateKey, DayRecord> {
  return read<Record<DateKey, DayRecord>>(KEYS.history, {})
}

/** The target for a date from the current settings and dailies (see lib/schedule.ts). */
function currentTargetFor(date: DateKey): number {
  const settings = mergeSettings(read<Partial<Settings>>(KEYS.settings, {}))
  const dailies = read<Daily[]>(KEYS.dailies, []).map((d) => ({ ...d, points: d.points ?? DEFAULT_POINTS }))
  return targetFor(settings, dailies, date)
}

/**
 * Today's record is still "live": when the target settings or the dailies change
 * (percent mode depends on today's scheduled points), it's saved again with
 * today's target. Past days are never touched.
 */
function refreshToday(): void {
  const today = toDateKey(new Date())
  if (readHistory()[today]) updateDay(today, (r) => r)
}

/** A snapshot of a daily as it is right now. */
function dailyItem(d: Daily): DayItem {
  return { kind: 'daily', id: d.id, name: d.title, points: d.points, at: nowIso() }
}

/** A snapshot of a task as it is right now. */
function todoItem(t: Todo, at = nowIso()): DayItem {
  return { kind: 'todo', id: t.id, name: t.text, points: t.points, at }
}

/**
 * Changes one day's record, then recalculates its score and whether the target
 * is reached. Today uses the current target; a past day keeps its own.
 * `reachedAt` is set the first time the target is hit and never cleared, so the
 * celebration plays once per day even if you untick and tick again.
 */
function updateDay(date: DateKey, change: (record: DayRecord) => DayRecord): void {
  const all = readHistory()
  const past = date < toDateKey(new Date())
  if (past && !all[date]) return
  const target = past ? all[date].target : currentTargetFor(date)
  const before = all[date] ?? { date, items: [], score: 0, target, reached: false }
  const changed = change({ ...before, target })
  const score = changed.items.reduce((sum, item) => sum + item.points + (item.bonus ?? 0), 0)
  const reached = score >= target && score > 0
  const next: DayRecord = { ...changed, score, reached, reachedAt: changed.reachedAt ?? (reached ? nowIso() : undefined) }

  // Everything unticked again and the target never reached: no activity → no record.
  if (next.items.length === 0 && !next.reachedAt) delete all[date]
  else all[date] = next
  write(KEYS.history, all)
}

/** Adds a completed item to a day, with its bonus if it's a lucky one (see lib/bonus.ts). */
function addItem(date: DateKey, item: DayItem): void {
  const settings = mergeSettings(read<Partial<Settings>>(KEYS.settings, {}))
  const bonus = settings.motivation.bonuses ? bonusFor(item.kind, item.id, date, item.points) : 0
  const withBonus: DayItem = bonus > 0 ? { ...item, bonus } : item
  updateDay(date, (r) => ({ ...r, items: [...r.items.filter((i) => !(i.kind === item.kind && i.id === item.id)), withBonus] }))
}

const removeItem = (date: DateKey, kind: DayItem['kind'], id: string) =>
  updateDay(date, (r) => ({ ...r, items: r.items.filter((i) => !(i.kind === kind && i.id === id)) }))

/**
 * Reading the score history. (Writing happens only through ticking dailies and
 * completing tasks, above, so nothing else can change a day.)
 */
export const history = {
  /** One day's record, or null if nothing was completed that day. */
  async getDay(date: DateKey): Promise<DayRecord | null> {
    return readHistory()[date] ?? null
  },

  /**
   * One entry per day from `from` to `to` (inclusive, "YYYY-MM-DD"), limited to
   * days from the history start up to today. Days without a record come back as
   * missed: score 0, with the target the current settings give that weekday
   * (nothing was saved for them, and a missed day isn't reached whatever the target).
   */
  async getRange(from: DateKey, to: DateKey): Promise<HistoryDay[]> {
    const all = readHistory()
    const notes = read<Record<DateKey, DayNote>>(KEYS.dayNotes, {})
    const start = await history.getStart()
    const today = toDateKey(new Date())
    const first = from > start ? from : start
    const last = to < today ? to : today
    if (first > last) return []

    const days: HistoryDay[] = []
    for (let d = fromDateKey(first); toDateKey(d) <= last; d = addDays(d, 1)) {
      const key = toDateKey(d)
      const record = all[key]
      days.push(
        record
          ? { ...record, ...notes[key], missed: false }
          : { date: key, items: [], score: 0, target: currentTargetFor(key), reached: false, ...notes[key], missed: true },
      )
    }
    return days
  },

  /** The first day history was kept. Days before it don't count as missed. */
  async getStart(): Promise<DateKey> {
    return read<DateKey | null>(KEYS.historyStart, null) ?? toDateKey(new Date())
  },
}

// ── Day titles and vacation days ─────────────────────────────────────────────
// Stored as { "2026-12-20": { title: "Baguio trip", vacation: true }, … }, for
// any day: past, today or future. Streaks are calculated from the history each
// time, so marking a past day as vacation changes them straight away.

function writeNotes(change: (notes: Record<DateKey, DayNote>) => void): void {
  const notes = read<Record<DateKey, DayNote>>(KEYS.dayNotes, {})
  change(notes)
  write(KEYS.dayNotes, notes)
}

/** Every date from `from` to `to`, inclusive. */
function datesBetween(from: DateKey, to: DateKey): DateKey[] {
  const dates: DateKey[] = []
  for (let d = fromDateKey(from); toDateKey(d) <= to; d = addDays(d, 1)) dates.push(toDateKey(d))
  return dates
}

export const dayNotes = {
  async all(): Promise<Record<DateKey, DayNote>> {
    return read<Record<DateKey, DayNote>>(KEYS.dayNotes, {})
  },
  /** Replaces a day's note. No title and no vacation = no note at all. */
  async set(date: DateKey, { title, vacation }: DayNote): Promise<void> {
    const note: DayNote = { ...(title?.trim() ? { title: title.trim() } : {}), ...(vacation ? { vacation: true } : {}) }
    writeNotes((notes) => {
      if (note.title || note.vacation) notes[date] = note
      else delete notes[date]
    })
  },
  /** Marks a range of days as vacation. A title, if given, replaces the days' own titles. */
  async addVacation(from: DateKey, to: DateKey, title: string): Promise<void> {
    writeNotes((notes) => {
      for (const date of datesBetween(from, to)) notes[date] = { ...notes[date], ...(title.trim() ? { title: title.trim() } : {}), vacation: true }
    })
  },
  /** Removes the notes of a range of days. */
  async removeRange(from: DateKey, to: DateKey): Promise<void> {
    writeNotes((notes) => {
      for (const date of datesBetween(from, to)) delete notes[date]
    })
  },
}

// ── Device preferences ───────────────────────────────────────────────────────
// Per-device display choices (which sections are collapsed, To-Do list or
// calendar). Stored under their own key, outside "dash.v1.*", and NOT part of
// exportAll()/importAll(): a backup moved to another device doesn't change
// how that device's page looks. Even with Supabase, this would stay local.

const DEVICE_KEY = 'dash.device'

export const DEFAULT_DEVICE_PREFS: DevicePrefs = {
  collapsed: { todo: true, ideas: true, goals: true, rewards: false },
  todoView: 'list',
}

export async function getDevicePrefs(): Promise<DevicePrefs> {
  try {
    const stored = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? '{}') as Partial<DevicePrefs>
    return {
      ...DEFAULT_DEVICE_PREFS,
      ...stored,
      collapsed: { ...DEFAULT_DEVICE_PREFS.collapsed, ...stored.collapsed },
    }
  } catch {
    return DEFAULT_DEVICE_PREFS
  }
}

export async function saveDevicePrefs(prefs: DevicePrefs): Promise<void> {
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(prefs))
  } catch {
    /* storage full or blocked: the layout just won't be remembered */
  }
}

// ── Dailies ──────────────────────────────────────────────────────────────────

export async function getDailies(): Promise<Daily[]> {
  return read<Daily[]>(KEYS.dailies, []).map((d) => ({ ...d, points: d.points ?? DEFAULT_POINTS }))
}

export async function addDaily(input: Omit<Daily, 'id'>): Promise<Daily[]> {
  const list = [...(await getDailies()), { ...input, id: newId() }]
  write(KEYS.dailies, list)
  refreshToday() // a percentage target depends on today's dailies
  return list
}

export async function updateDaily(id: string, patch: Partial<Omit<Daily, 'id'>>): Promise<Daily[]> {
  const list = (await getDailies()).map((d) => (d.id === id ? { ...d, ...patch } : d))
  write(KEYS.dailies, list)
  refreshToday()
  return list
}

export async function deleteDaily(id: string): Promise<Daily[]> {
  const list = (await getDailies()).filter((d) => d.id !== id)
  write(KEYS.dailies, list)
  refreshToday()
  return list
}

/** Move a daily one place up (-1) or down (+1). */
export async function moveDaily(id: string, direction: -1 | 1): Promise<Daily[]> {
  const list = await getDailies()
  const from = list.findIndex((d) => d.id === id)
  const to = from + direction
  if (from < 0 || to < 0 || to >= list.length) return list
  ;[list[from], list[to]] = [list[to], list[from]]
  write(KEYS.dailies, list)
  return list
}

/** Saves a new order, e.g. after drag-and-drop. `ids` lists every daily in its new position. */
export async function setDailyOrder(ids: string[]): Promise<Daily[]> {
  const byId = new Map((await getDailies()).map((d) => [d.id, d]))
  const list = ids.map((id) => byId.get(id)).filter((d): d is Daily => !!d)
  // Safety net: keep any daily the caller didn't mention, at the end.
  for (const d of byId.values()) if (!ids.includes(d.id)) list.push(d)
  write(KEYS.dailies, list)
  return list
}

/** Today's checks (daily ids + checked steps). A record from a previous day counts as empty: the midnight reset. */
function readChecks(today: DateKey): Required<DailyChecks> {
  const checks = read<DailyChecks | null>(KEYS.dailyChecks, null)
  return checks?.date === today
    ? { date: today, doneIds: checks.doneIds, steps: checks.steps ?? {} }
    : { date: today, doneIds: [], steps: {} }
}

/** IDs of dailies checked *today*. Checks from a previous day are ignored. */
export async function getDailyChecks(today: DateKey): Promise<string[]> {
  return readChecks(today).doneIds
}

export async function setDailyChecked(today: DateKey, id: string, checked: boolean): Promise<string[]> {
  const current = readChecks(today)
  const doneIds = checked ? [...new Set([...current.doneIds, id])] : current.doneIds.filter((x) => x !== id)
  write(KEYS.dailyChecks, { ...current, doneIds } satisfies DailyChecks) // keeps the step checks
  // Score: ticking adds the daily (as it is now) to today's record, unticking removes it.
  const daily = (await getDailies()).find((d) => d.id === id)
  if (checked && daily) addItem(today, dailyItem(daily))
  if (!checked) removeItem(today, 'daily', id)
  return doneIds
}

/** Checked step ids per daily, for today ({ dailyId: [stepId, …] }). */
export async function getStepChecks(today: DateKey): Promise<Record<string, string[]>> {
  return readChecks(today).steps
}

/**
 * Tick or untick one step. When that makes every step of the daily checked,
 * the daily itself is ticked too (with its points). Unticking a step never
 * unticks the daily: you did it, so it stays done.
 * Returns the new step checks, the done dailies, and whether it auto-ticked.
 */
export async function setStepChecked(
  today: DateKey,
  dailyId: string,
  stepId: string,
  checked: boolean,
): Promise<{ steps: Record<string, string[]>; doneIds: string[]; autoTicked: boolean }> {
  const current = readChecks(today)
  const mine = current.steps[dailyId] ?? []
  const nextMine = checked ? [...new Set([...mine, stepId])] : mine.filter((x) => x !== stepId)
  const steps = { ...current.steps, [dailyId]: nextMine }
  write(KEYS.dailyChecks, { ...current, steps } satisfies DailyChecks)

  const daily = (await getDailies()).find((d) => d.id === dailyId)
  const allDone = !!daily?.steps?.length && daily.steps.every((s) => nextMine.includes(s.id))
  if (checked && allDone && !current.doneIds.includes(dailyId)) {
    return { steps, doneIds: await setDailyChecked(today, dailyId, true), autoTicked: true }
  }
  return { steps, doneIds: current.doneIds, autoTicked: false }
}

// ── Weekly goals ─────────────────────────────────────────────────────────────

/** All weekly goals, newest week first. */
export async function getWeeklyGoals(): Promise<WeeklyGoal[]> {
  return read<WeeklyGoal[]>(KEYS.weeklyGoals, []).sort((a, b) => b.weekStart.localeCompare(a.weekStart))
}

/** Create or rename the goal for a given week. */
export async function setWeeklyGoalText(weekStart: DateKey, text: string): Promise<WeeklyGoal[]> {
  const list = await getWeeklyGoals()
  const existing = list.find((g) => g.weekStart === weekStart)
  const next = existing
    ? list.map((g) => (g.weekStart === weekStart ? { ...g, text } : g))
    : [{ weekStart, text, completed: false }, ...list]
  write(KEYS.weeklyGoals, next)
  return getWeeklyGoals()
}

export async function setWeeklyGoalCompleted(weekStart: DateKey, completed: boolean): Promise<WeeklyGoal[]> {
  const list = (await getWeeklyGoals()).map((g) =>
    g.weekStart === weekStart ? { ...g, completed, completedAt: completed ? nowIso() : undefined } : g,
  )
  write(KEYS.weeklyGoals, list)
  return list
}

export async function deleteWeeklyGoal(weekStart: DateKey): Promise<WeeklyGoal[]> {
  const list = (await getWeeklyGoals()).filter((g) => g.weekStart !== weekStart)
  write(KEYS.weeklyGoals, list)
  return list
}

// ── Affirmations ─────────────────────────────────────────────────────────────

export async function getAffirmations(): Promise<Affirmation[]> {
  return read<Affirmation[]>(KEYS.affirmations, [])
}

export async function addAffirmation(text: string): Promise<Affirmation[]> {
  const list = [...(await getAffirmations()), { id: newId(), text, createdAt: nowIso() }]
  write(KEYS.affirmations, list)
  return list
}

export async function updateAffirmation(id: string, text: string): Promise<Affirmation[]> {
  const list = (await getAffirmations()).map((a) => (a.id === id ? { ...a, text } : a))
  write(KEYS.affirmations, list)
  return list
}

export async function deleteAffirmation(id: string): Promise<Affirmation[]> {
  const list = (await getAffirmations()).filter((a) => a.id !== id)
  write(KEYS.affirmations, list)
  return list
}

// ── Goals (short-term and life) ──────────────────────────────────────────────

export async function getGoals(): Promise<Goal[]> {
  return read<Goal[]>(KEYS.goals, [])
}

export async function addGoal(list: GoalList, text: string): Promise<Goal[]> {
  const goals = [...(await getGoals()), { id: newId(), text, list, completed: false, createdAt: nowIso() }]
  write(KEYS.goals, goals)
  return goals
}

export async function updateGoalText(id: string, text: string): Promise<Goal[]> {
  const goals = (await getGoals()).map((g) => (g.id === id ? { ...g, text } : g))
  write(KEYS.goals, goals)
  return goals
}

export async function setGoalCompleted(id: string, completed: boolean): Promise<Goal[]> {
  const goals = (await getGoals()).map((g) =>
    g.id === id ? { ...g, completed, completedAt: completed ? nowIso() : undefined } : g,
  )
  write(KEYS.goals, goals)
  return goals
}

export async function deleteGoal(id: string): Promise<Goal[]> {
  const goals = (await getGoals()).filter((g) => g.id !== id)
  write(KEYS.goals, goals)
  return goals
}

/** Permanently deletes the completed goals in one list ("short" or "life"). */
export async function clearCompletedGoals(list: GoalList): Promise<Goal[]> {
  const goals = (await getGoals()).filter((g) => !(g.list === list && g.completed))
  write(KEYS.goals, goals)
  return goals
}

// ── Ideas ────────────────────────────────────────────────────────────────────

export async function getIdeas(): Promise<Idea[]> {
  return read<Idea[]>(KEYS.ideas, [])
}

export async function addIdea(text: string): Promise<Idea[]> {
  const ideas = [...(await getIdeas()), { id: newId(), text, createdAt: nowIso() }]
  write(KEYS.ideas, ideas)
  return ideas
}

export async function updateIdeaText(id: string, text: string): Promise<Idea[]> {
  const ideas = (await getIdeas()).map((i) => (i.id === id ? { ...i, text } : i))
  write(KEYS.ideas, ideas)
  return ideas
}

export async function deleteIdea(id: string): Promise<Idea[]> {
  const ideas = (await getIdeas()).filter((i) => i.id !== id)
  write(KEYS.ideas, ideas)
  return ideas
}

/**
 * Turns an idea into a To-Do task. The idea stays, marked "added to To-Do".
 * (The To-Do card hears about the new task through onDataChange('todos').)
 */
export async function ideaToTodo(ideaId: string, dueDate?: DateKey): Promise<Idea[]> {
  const idea = (await getIdeas()).find((i) => i.id === ideaId)
  if (!idea) return getIdeas()
  const todos = await addTodo({ text: idea.text, dueDate })
  const todoId = todos[todos.length - 1].id
  const ideas = (await getIdeas()).map((i) => (i.id === ideaId ? { ...i, todoId, addedToTodoAt: nowIso() } : i))
  write(KEYS.ideas, ideas)
  return ideas
}

// ── To-Do ────────────────────────────────────────────────────────────────────

export async function getTodos(): Promise<Todo[]> {
  return read<Todo[]>(KEYS.todos, []).map((t) => ({ ...t, points: t.points ?? DEFAULT_POINTS }))
}

export async function addTodo(input: { text: string; dueDate?: DateKey; points?: number }): Promise<Todo[]> {
  const todos = [...(await getTodos()), { ...input, points: input.points ?? DEFAULT_POINTS, id: newId(), completed: false, createdAt: nowIso() }]
  write(KEYS.todos, todos)
  return todos
}

export async function updateTodo(id: string, patch: { text?: string; dueDate?: DateKey; points?: number }): Promise<Todo[]> {
  // Passing `dueDate: undefined` in the patch removes the date.
  const todos = (await getTodos()).map((t) => (t.id === id ? { ...t, ...patch } : t))
  write(KEYS.todos, todos)
  return todos
}

/** Completes a task: it moves to the Completed view, and its points go to today (whatever its due date). */
export async function completeTodo(id: string): Promise<Todo[]> {
  const before = (await getTodos()).find((t) => t.id === id)
  if (!before || before.completed) return getTodos()
  const today = toDateKey(new Date())
  const todos = (await getTodos()).map((t) => (t.id === id ? { ...t, completed: true, completedAt: nowIso(), completedOn: today } : t))
  write(KEYS.todos, todos)
  addItem(today, todoItem(before))
  return todos
}

/** Makes a completed task active again, and takes its points off the day it was completed. */
export async function restoreTodo(id: string): Promise<Todo[]> {
  const before = (await getTodos()).find((t) => t.id === id)
  if (!before?.completed) return getTodos()
  const todos = (await getTodos()).map((t) => (t.id === id ? { ...t, completed: false, completedAt: undefined, completedOn: undefined } : t))
  write(KEYS.todos, todos)
  if (before.completedOn) removeItem(before.completedOn, 'todo', id)
  return todos
}

/**
 * What restoring a task would do to an EARLIER day's score, if it would drop
 * that day below its target (which can break a streak). null = nothing to warn about.
 */
export async function restoreWarning(id: string): Promise<{ date: DateKey; before: number; after: number; target: number } | null> {
  const todo = (await getTodos()).find((t) => t.id === id)
  const date = todo?.completedOn
  if (!date || date === toDateKey(new Date())) return null
  const record = readHistory()[date]
  const item = record?.items.find((i) => i.kind === 'todo' && i.id === id)
  if (!record?.reached || !item) return null
  const after = record.score - item.points - (item.bonus ?? 0)
  return after < record.target ? { date, before: record.score, after, target: record.target } : null
}

/** Deletes a task for good. Points it earned stay: the day's record is a snapshot. */
export async function deleteTodo(id: string): Promise<Todo[]> {
  const todos = (await getTodos()).filter((t) => t.id !== id)
  write(KEYS.todos, todos)
  return todos
}

// ── Photos (IndexedDB) ───────────────────────────────────────────────────────
// Callers only ever see Photo objects with a Blob. (See sync/photos.ts for the cloud copy.)

/** All photos, oldest first. */
export async function getPhotos(): Promise<Photo[]> {
  const photos = await idbGetAll<Photo>('photos')
  return photos.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/** Saves an (already downscaled) photo. */
export async function addPhoto(input: { blob: Blob; width: number; height: number }): Promise<Photo[]> {
  const photo: Photo = { ...input, id: newId(), createdAt: nowIso() }
  await idbPut('photos', photo)
  queueRows([`photos/${photo.id}`])
  notify('photos')
  return getPhotos()
}

export async function deletePhoto(id: string): Promise<Photo[]> {
  await idbDelete('photos', id)
  queueRows([`photos/${id}`])
  notify('photos')
  return getPhotos()
}

// The cache store holds a single record with this id: the latest generated image.
const RESULT_ID = 'exposure-result'

export async function getExposureResult(): Promise<ExposureResult | null> {
  const record = await idbGet<ExposureResult & { id: string }>('cache', RESULT_ID)
  return record ?? null
}

export async function saveExposureResult(recipeKey: string, blob: Blob): Promise<void> {
  await idbPut('cache', { id: RESULT_ID, recipeKey, blob, createdAt: nowIso() })
}

// ── Rewards (the points shop) ────────────────────────────────────────────────
// Points work like money: everything ever earned (the score history) minus
// everything spent. The balance is never stored, only calculated, so it can't
// get out of step. Spending only adds a redemption: scores, history and
// statistics never change.

export interface Wallet {
  /** Every point ever earned (bonuses included). Levels use this. */
  lifetime: number
  spent: number
  /** lifetime − spent. Can be negative (e.g. after unticking something you'd already spent). */
  balance: number
}

export const rewards = {
  async list(): Promise<Reward[]> {
    return read<Reward[]>(KEYS.rewards, [])
  },
  async add(input: { title: string; price: number }): Promise<Reward[]> {
    const list = [...(await rewards.list()), { ...input, id: newId(), createdAt: nowIso() }]
    write(KEYS.rewards, list)
    return list
  },
  async update(id: string, patch: { title?: string; price?: number }): Promise<Reward[]> {
    const list = (await rewards.list()).map((r) => (r.id === id ? { ...r, ...patch } : r))
    write(KEYS.rewards, list)
    return list
  },
  /** Deleting a reward keeps its past redemptions (they're snapshots). */
  async remove(id: string): Promise<Reward[]> {
    const list = (await rewards.list()).filter((r) => r.id !== id)
    write(KEYS.rewards, list)
    const progress = await rewards.getProgress()
    if (progress.goalRewardId === id) write(KEYS.progress, { ...progress, goalRewardId: undefined })
    return list
  },

  /** Newest first. */
  async redemptions(): Promise<Redemption[]> {
    return read<Redemption[]>(KEYS.redemptions, [])
  },

  async wallet(): Promise<Wallet> {
    const lifetime = Object.values(readHistory()).reduce((sum, r) => sum + r.score, 0)
    const spent = (await rewards.redemptions()).reduce((sum, r) => sum + r.price, 0)
    return { lifetime, spent, balance: lifetime - spent }
  },

  /** Buys a reward. Refused (returns null) if the balance is too low. */
  async buy(id: string): Promise<Redemption | null> {
    const reward = (await rewards.list()).find((r) => r.id === id)
    const { balance } = await rewards.wallet()
    if (!reward || balance < reward.price) return null
    const redemption: Redemption = { id: newId(), rewardId: reward.id, title: reward.title, price: reward.price, at: nowIso() }
    write(KEYS.redemptions, [redemption, ...(await rewards.redemptions())])
    return redemption
  },

  async getProgress(): Promise<Progress> {
    return { levelCelebrated: 1, ...read<Partial<Progress>>(KEYS.progress, {}) }
  },
  async saveProgress(patch: Partial<Progress>): Promise<Progress> {
    const next = { ...(await rewards.getProgress()), ...patch }
    write(KEYS.progress, next)
    return next
  },
}

// ── Backup ───────────────────────────────────────────────────────────────────

export async function exportAll(): Promise<AllData> {
  return {
    settings: await getSettings(),
    dailies: await getDailies(),
    dailyChecks: read<DailyChecks>(KEYS.dailyChecks, { date: '', doneIds: [] }),
    weeklyGoals: await getWeeklyGoals(),
    affirmations: await getAffirmations(),
    goals: await getGoals(),
    todos: await getTodos(),
    ideas: await getIdeas(),
    history: readHistory(),
    historyStart: read<DateKey | null>(KEYS.historyStart, null),
    rewards: await rewards.list(),
    redemptions: await rewards.redemptions(),
    progress: await rewards.getProgress(),
    dayNotes: await dayNotes.all(),
  }
}

/**
 * Replace ALL data. Only call this with data that has already been validated.
 * `photos`: pass an array to replace all photos, or undefined to keep the current ones
 * (older backups and backups exported without photos).
 */
export async function importAll(data: ImportData, photos?: Photo[]): Promise<void> {
  // Photos first: it's the step most likely to fail (disk space). If it throws,
  // nothing else has been touched yet.
  if (photos) {
    const old = await getPhotos()
    await idbReplaceAll('photos', photos)
    queueRows([...new Set([...old, ...photos].map((p) => `photos/${p.id}`))])
    notify('photos')
  }
  await saveSettings(data.settings)
  write(KEYS.dailies, data.dailies)
  write(KEYS.dailyChecks, data.dailyChecks)
  write(KEYS.weeklyGoals, data.weeklyGoals)
  write(KEYS.affirmations, data.affirmations)
  write(KEYS.goals, data.goals)
  // Lists added in later versions: missing from older backups → keep what's here.
  if (data.todos) write(KEYS.todos, data.todos)
  if (data.ideas) write(KEYS.ideas, data.ideas)
  // Last, so the imported days win over anything saveSettings() just touched.
  if (data.history) write(KEYS.history, data.history)
  if (data.historyStart) write(KEYS.historyStart, data.historyStart)
  if (data.rewards) write(KEYS.rewards, data.rewards)
  if (data.redemptions) write(KEYS.redemptions, data.redemptions)
  if (data.progress) write(KEYS.progress, data.progress)
  if (data.dayNotes) write(KEYS.dayNotes, data.dayNotes)
}

/** A backup made just before this device first synced, kept in the browser as an extra safety net. */
const SAFETY_ID = 'backup-before-sync'
export const safetyCopy = {
  async save(blob: Blob): Promise<void> {
    await idbPut('cache', { id: SAFETY_ID, blob, createdAt: nowIso() })
  },
  async get(): Promise<{ blob: Blob; createdAt: string } | null> {
    return (await idbGet<{ blob: Blob; createdAt: string }>('cache', SAFETY_ID)) ?? null
  },
}

// ── Sync ─────────────────────────────────────────────────────────────────────
// The engine is in src/sync/. It gets at the data only through the functions below.

export type { CloudSummary, SyncStatus } from './sync/engine'

export const sync = createSync({
  read: (key) => read<unknown>(key, null),

  writeFromCloud(values) {
    savingFromCloud = true
    try {
      // Save everything first and tell the page afterwards, so it never sees half of an update.
      for (const [key, value] of values) if (value !== null) localStorage.setItem(PREFIX + key, JSON.stringify(value))
      if (values.has('dailies') || values.has('settings')) refreshToday()
    } finally {
      savingFromCloud = false
    }
    notifyRemote([...values.keys()])
  },

  context: () => ({ today: toDateKey(new Date()), targetFor: currentTargetFor }),

  photos: {
    all: getPhotos,
    put: (photo) => idbPut('photos', photo),
    remove: (id) => idbDelete('photos', id),
    replaceAll: (photos) => idbReplaceAll('photos', photos),
    changed: () => notifyRemote(['photos']),
  },
})
