import { DEFAULT_BACKGROUND, DEFAULT_DOUBLE_EXPOSURE, DEFAULT_MOTIVATION, DEFAULT_POINTS, DEFAULT_SETTINGS, exportAll, getPhotos } from '../storage'
import { toDateKey } from './dates'
import { normalizeSchedule } from './schedule'
import { DEFAULT_TIERS, validTiers } from './tiers'
import { guessCompletedOn } from './todos'
import type { DailyStep, MotivationSettings, Progress, Redemption, Reward, TierThresholds, BackgroundSettings, DateKey, DayItem, DayNote, DayRecord, DoubleExposureSettings, ImportData, Photo, Settings, Todo } from '../types'

// A backup file looks like:
//   { "app": "personal-dashboard", "version": 2, "exportedAt": "...",
//     "data": { ...AllData }, "photos": [ ...optional ] }
// The "app" and "version" fields let us recognise our own files and reject anything else.
//
// Version history:
//   1: original format (no photos, no doubleExposure settings)
//   2: adds settings.doubleExposure and an optional "photos" list
//   3: adds "todos" and "ideas" (optional on import: a file without them keeps your current ones)
//   4: adds points on dailies/tasks, settings.dailyTarget, "history" and "historyStart"
//      (missing points → 10; a file without history keeps your current history)
//   5: adds settings.tiers, weekday schedules on dailies, settings.targetMode/targetPercent
//      (all optional: missing = defaults, i.e. every day and a fixed target)
//   6: adds "steps" on dailies and dailyChecks.steps (today's checked steps); both optional
//   7: adds "rewards", "redemptions", "progress", settings.motivation and bonus points on
//      history items (all optional: a file without them keeps your current rewards)
//   8: adds "category" on dailies (optional: missing = sorted by difficulty)
//   9: adds "completedOn" on tasks (missing = worked out from completedAt);
//      settings.hideCompletedTodos is gone (ignored)
//  10: adds "dayNotes": day titles and vacation days (optional)
// Older versions are still accepted; missing fields get their defaults.

const APP_ID = 'personal-dashboard'
const VERSION = 10
const MAX_FILE_BYTES = 100 * 1024 * 1024 // photos make backups big

/** How a photo is written in the JSON file: the JPEG as a base64 "data URL". */
interface SerializedPhoto {
  id: string
  dataUrl: string
  width: number
  height: number
  createdAt: string
}

export interface BackupFile {
  app: typeof APP_ID
  version: number
  exportedAt: string
  data: ImportData
  /** Present only if the backup was exported with photos. */
  photos?: Photo[]
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** All data as a .json file. */
export async function buildBackup({ includePhotos }: { includePhotos: boolean }): Promise<Blob> {
  const stored = includePhotos ? await getPhotos() : []
  // No photos → leave the field out entirely, so importing this file keeps
  // whatever photos the other device has instead of wiping them.
  const photos: SerializedPhoto[] | undefined = stored.length
    ? await Promise.all(stored.map(async ({ blob, ...rest }) => ({ ...rest, dataUrl: await blobToDataUrl(blob) })))
    : undefined

  const file = { app: APP_ID, version: VERSION, exportedAt: new Date().toISOString(), data: await exportAll(), photos }
  return new Blob([JSON.stringify(file)], { type: 'application/json' })
}

/** Makes the browser download a backup. */
export function saveBackupFile(blob: Blob, name = 'dashboard-backup'): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}-${toDateKey(new Date())}.json`
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000) // give the download time to start
}

// ── Validation ───────────────────────────────────────────────────────────────
// Each check throws a readable error. Nothing is saved unless every check passes.

type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

function fail(msg: string): never {
  throw new Error(msg)
}

function str(o: Obj, key: string, where: string): string {
  return typeof o[key] === 'string' ? (o[key] as string) : fail(`${where}: "${key}" should be text`)
}

function optStr(o: Obj, key: string, where: string): string | undefined {
  return o[key] === undefined ? undefined : str(o, key, where)
}

function bool(o: Obj, key: string, where: string): boolean {
  return typeof o[key] === 'boolean' ? (o[key] as boolean) : fail(`${where}: "${key}" should be true/false`)
}

function num(o: Obj, key: string, where: string): number {
  return typeof o[key] === 'number' && Number.isFinite(o[key]) ? (o[key] as number) : fail(`${where}: "${key}" should be a number`)
}

/** Points: a whole number 0–999. Missing (older backups) → the default; anything else is an error. */
function points(o: Obj, key: string, where: string, fallback = DEFAULT_POINTS): number {
  const v = o[key]
  if (v === undefined) return fallback
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 999) fail(`${where}: "${key}" should be a whole number from 0 to 999`)
  return v
}

function list<T>(o: Obj, key: string, item: (v: Obj, where: string) => T): T[] {
  const arr = o[key]
  if (!Array.isArray(arr)) fail(`"${key}" should be a list`)
  return arr.map((v, i) => {
    const where = `${key} #${i + 1}`
    return isObj(v) ? item(v, where) : fail(`${where} is not an object`)
  })
}

/** Uses each saved value if it's a sensible number, otherwise the default. Clamps to the slider ranges. */
function validateDoubleExposure(raw: unknown): DoubleExposureSettings {
  const d = isObj(raw) ? raw : {}
  const pick = (key: keyof DoubleExposureSettings, min: number, max: number) => {
    const v = d[key]
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : (DEFAULT_DOUBLE_EXPOSURE[key] as number)
  }
  return {
    enabled: typeof d.enabled === 'boolean' ? d.enabled : DEFAULT_DOUBLE_EXPOSURE.enabled,
    seed: Math.round(pick('seed', 0, 2 ** 31)),
    exposure: pick('exposure', 0.3, 3),
    grain: pick('grain', 0, 1),
    lightLeak: pick('lightLeak', 0, 1),
    vignette: pick('vignette', 0, 1),
    misalignment: pick('misalignment', 0, 1),
    frameOverlap: pick('frameOverlap', 0, 1),
    color: d.color === 'warm' || d.color === 'bw' || d.color === 'natural' ? d.color : DEFAULT_DOUBLE_EXPOSURE.color,
  }
}

function validateBackground(raw: unknown): BackgroundSettings {
  const b = isObj(raw) ? raw : {}
  const flag = (key: keyof BackgroundSettings) => (typeof b[key] === 'boolean' ? (b[key] as boolean) : DEFAULT_BACKGROUND[key])
  return { panZoom: flag('panZoom'), grain: flag('grain'), glow: flag('glow'), live: flag('live') }
}

/** A daily's weekdays: missing = every day; otherwise a non-empty list of 0–6. */
function scheduleDays(o: Obj, where: string): number[] | undefined {
  const v = o.scheduleDays
  if (v === undefined) return undefined
  if (!Array.isArray(v) || v.length === 0 || !v.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) {
    fail(`${where}: "scheduleDays" should be a list of weekdays 0–6`)
  }
  return normalizeSchedule(v as number[])
}

/** A daily's steps: missing = none; otherwise a list of { id, text, url? }. */
function steps(o: Obj, where: string): DailyStep[] | undefined {
  const v = o.steps
  if (v === undefined) return undefined
  if (!Array.isArray(v)) fail(`${where}: "steps" should be a list`)
  return v.map((s, i) => {
    const w = `${where}, step ${i + 1}`
    return isObj(s) ? { id: str(s, 'id', w), text: str(s, 'text', w), url: optStr(s, 'url', w) } : fail(`${w} is not an object`)
  })
}

/** Today's checked steps ({ dailyId: [stepId, …] }). Anything malformed is dropped: it's only today's ticks. */
function stepChecks(raw: unknown): Record<string, string[]> {
  if (!isObj(raw)) return {}
  const out: Record<string, string[]> = {}
  for (const [id, ids] of Object.entries(raw)) {
    if (Array.isArray(ids) && ids.every((x) => typeof x === 'string')) out[id] = ids as string[]
  }
  return out
}

/** Tier thresholds: used if they make sense (see validTiers), otherwise the defaults. */
function validateTiers(raw: unknown): TierThresholds {
  const t = isObj(raw) ? { mediumFrom: raw.mediumFrom, hardFrom: raw.hardFrom } : {}
  return validTiers(t as TierThresholds) ? (t as TierThresholds) : DEFAULT_TIERS
}

function validateData(d: Obj): ImportData {
  const s = isObj(d.settings) ? d.settings : fail('"settings" is missing')
  const theme = s.theme ?? DEFAULT_SETTINGS.theme
  if (theme !== 'system' && theme !== 'light' && theme !== 'dark') fail('settings: unknown theme')
  const settings: Settings = {
    name: typeof s.name === 'string' ? s.name : DEFAULT_SETTINGS.name,
    theme,
    hideCompletedGoals: typeof s.hideCompletedGoals === 'boolean' ? s.hideCompletedGoals : DEFAULT_SETTINGS.hideCompletedGoals,
    dailyTarget: points(s, 'dailyTarget', 'settings', DEFAULT_SETTINGS.dailyTarget), // absent before v4 → default
    tiers: validateTiers(s.tiers), // absent before v5 → default
    motivation: validateMotivation(s.motivation), // absent before v7 → defaults
    targetMode: s.targetMode === 'percent' ? 'percent' : 'fixed', // absent before v5 → fixed (as it always was)
    targetPercent: points(s, 'targetPercent', 'settings', DEFAULT_SETTINGS.targetPercent),
    doubleExposure: validateDoubleExposure(s.doubleExposure), // absent in v1 backups → defaults
    background: validateBackground(s.background), // absent before v3 → defaults
  }

  const c = isObj(d.dailyChecks) ? d.dailyChecks : { date: '', doneIds: [] }
  const doneIds = Array.isArray(c.doneIds) && c.doneIds.every((x) => typeof x === 'string') ? (c.doneIds as string[]) : []

  return {
    settings,
    dailies: list(d, 'dailies', (v, w) => ({
      id: str(v, 'id', w),
      title: str(v, 'title', w),
      url: optStr(v, 'url', w),
      points: points(v, 'points', w),
      scheduleDays: scheduleDays(v, w),
      steps: steps(v, w),
      category: optStr(v, 'category', w),
    })),
    dailyChecks: { date: typeof c.date === 'string' ? c.date : '', doneIds, steps: stepChecks(c.steps) },
    weeklyGoals: list(d, 'weeklyGoals', (v, w) => {
      const weekStart = str(v, 'weekStart', w)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) fail(`${w}: "weekStart" should look like 2026-11-01`)
      return { weekStart, text: str(v, 'text', w), completed: bool(v, 'completed', w), completedAt: optStr(v, 'completedAt', w) }
    }),
    affirmations: list(d, 'affirmations', (v, w) => ({ id: str(v, 'id', w), text: str(v, 'text', w), createdAt: str(v, 'createdAt', w) })),
    goals: list(d, 'goals', (v, w) => {
      const kind = v.list
      if (kind !== 'short' && kind !== 'life') fail(`${w}: "list" should be "short" or "life"`)
      return {
        id: str(v, 'id', w),
        text: str(v, 'text', w),
        list: kind,
        completed: bool(v, 'completed', w),
        createdAt: str(v, 'createdAt', w),
        completedAt: optStr(v, 'completedAt', w),
      }
    }),
    todos: d.todos === undefined ? undefined : list(d, 'todos', validateTodo),
    ideas:
      d.ideas === undefined
        ? undefined
        : list(d, 'ideas', (v, w) => ({
            id: str(v, 'id', w),
            text: str(v, 'text', w),
            createdAt: str(v, 'createdAt', w),
            todoId: optStr(v, 'todoId', w),
            addedToTodoAt: optStr(v, 'addedToTodoAt', w),
          })),
    history: d.history === undefined ? undefined : validateHistory(d.history),
    historyStart: d.historyStart === undefined || d.historyStart === null ? undefined : dateKey(d.historyStart, 'historyStart'),
    rewards: d.rewards === undefined ? undefined : list(d, 'rewards', (v, w): Reward => ({
      id: str(v, 'id', w),
      title: str(v, 'title', w),
      price: price(v, w),
      createdAt: str(v, 'createdAt', w),
    })),
    redemptions: d.redemptions === undefined ? undefined : list(d, 'redemptions', (v, w): Redemption => ({
      id: str(v, 'id', w),
      rewardId: str(v, 'rewardId', w),
      title: str(v, 'title', w),
      price: price(v, w),
      at: str(v, 'at', w),
    })),
    progress: d.progress === undefined ? undefined : validateProgress(d.progress),
    dayNotes: d.dayNotes === undefined ? undefined : validateDayNotes(d.dayNotes),
  }
}

function validateDayNotes(raw: unknown): Record<DateKey, DayNote> {
  if (!isObj(raw)) fail('"dayNotes" should be an object of days')
  const out: Record<DateKey, DayNote> = {}
  for (const [key, v] of Object.entries(raw)) {
    const where = `dayNotes ${key}`
    dateKey(key, where)
    if (!isObj(v)) fail(`${where} is not an object`)
    const title = optStr(v, 'title', where)
    const vacation = v.vacation === undefined ? false : bool(v, 'vacation', where)
    if (title || vacation) out[key] = { ...(title ? { title } : {}), ...(vacation ? { vacation } : {}) }
  }
  return out
}

/** A reward's price: a whole number from 1 to 100,000. */
function price(o: Obj, where: string): number {
  const v = o.price
  return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100_000 ? (v as number) : fail(`${where}: "price" should be a whole number from 1 to 100000`)
}

function validateProgress(raw: unknown): Progress {
  if (!isObj(raw)) fail('"progress" should be an object')
  const level = raw.levelCelebrated
  return {
    goalRewardId: optStr(raw, 'goalRewardId', 'progress'),
    levelCelebrated: Number.isInteger(level) && (level as number) >= 1 ? (level as number) : 1,
  }
}

/** Each motivation switch: true/false if present, otherwise its default. */
function validateMotivation(raw: unknown): MotivationSettings {
  const m = isObj(raw) ? raw : {}
  const out = { ...DEFAULT_MOTIVATION }
  for (const key of Object.keys(out) as (keyof MotivationSettings)[]) if (typeof m[key] === 'boolean') out[key] = m[key] as boolean
  return out
}

function dateKey(v: unknown, where: string): DateKey {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : fail(`${where} should be a date like 2026-11-19`)
}

/**
 * The score history: { "2026-11-19": DayRecord, … }. Every record is checked,
 * and its score and "reached" are recalculated from its items, so a hand-edited
 * file can't contain a total that doesn't add up.
 */
function validateHistory(raw: unknown): Record<DateKey, DayRecord> {
  if (!isObj(raw)) fail('"history" should be an object of days')
  const out: Record<DateKey, DayRecord> = {}
  for (const [key, value] of Object.entries(raw)) {
    const where = `history ${key}`
    dateKey(key, where)
    if (!isObj(value)) fail(`${where} is not an object`)
    if (value.date !== key) fail(`${where}: "date" doesn't match`)
    const items = list(value, 'items', (v, item): DayItem => {
      const w = `${where} ${item}` // e.g. "history 2026-11-17 items #1", so the message says which day
      if (v.kind !== 'daily' && v.kind !== 'todo') fail(`${w}: "kind" should be "daily" or "todo"`)
      // NaN as the fallback = "points are required here" (checked just below).
      const bonus = v.bonus === undefined ? undefined : points(v, 'bonus', w)
      return { kind: v.kind, id: str(v, 'id', w), name: str(v, 'name', w), points: points(v, 'points', w, NaN), bonus, at: str(v, 'at', w) }
    })
    if (items.some((i) => Number.isNaN(i.points))) fail(`${where}: every item needs points`)
    const target = points(value, 'target', where, NaN)
    if (Number.isNaN(target)) fail(`${where}: "target" is missing`)
    const score = items.reduce((sum, i) => sum + i.points + (i.bonus ?? 0), 0)
    out[key] = { date: key, items, score, target, reached: score >= target && score > 0, reachedAt: optStr(value, 'reachedAt', where) }
  }
  return out
}

function validateTodo(v: Obj, w: string): Todo {
  const dueDate = optStr(v, 'dueDate', w)
  if (dueDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) fail(`${w}: "dueDate" should look like 2026-11-07`)
  const todo: Todo = {
    id: str(v, 'id', w),
    text: str(v, 'text', w),
    dueDate,
    completed: bool(v, 'completed', w),
    createdAt: str(v, 'createdAt', w),
    completedAt: optStr(v, 'completedAt', w),
    points: points(v, 'points', w),
  }
  if (todo.completed) todo.completedOn = v.completedOn === undefined ? guessCompletedOn(todo) : dateKey(v.completedOn, `${w}: "completedOn"`)
  return todo
}

/** Turns each saved photo back into a Blob and checks the browser can actually decode it. */
async function validatePhotos(file: Obj): Promise<Photo[]> {
  const raw = list(file, 'photos', (v, w) => {
    const dataUrl = str(v, 'dataUrl', w)
    if (!dataUrl.startsWith('data:image/')) fail(`${w}: not an image`)
    return { id: str(v, 'id', w), dataUrl, width: num(v, 'width', w), height: num(v, 'height', w), createdAt: str(v, 'createdAt', w) }
  })
  return Promise.all(
    raw.map(async ({ dataUrl, ...rest }, i) => {
      const blob = await (await fetch(dataUrl)).blob()
      try {
        ;(await createImageBitmap(blob)).close()
      } catch {
        fail(`photos #${i + 1} can't be opened as an image`)
      }
      return { ...rest, blob }
    }),
  )
}

export type ParseResult = { ok: true; backup: BackupFile } | { ok: false; error: string }

/** Reads an uploaded file and checks it's a valid backup. Never writes anything. */
export async function parseBackupFile(file: File): Promise<ParseResult> {
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: 'That file is too large to be a dashboard backup.' }
  let json: unknown
  try {
    json = JSON.parse(await file.text())
  } catch {
    return { ok: false, error: "That file isn't valid JSON." }
  }
  try {
    if (!isObj(json) || json.app !== APP_ID) fail("This isn't a dashboard backup file.")
    if (typeof json.version !== 'number' || json.version > VERSION) {
      fail('This backup was made by a newer version of the dashboard.')
    }
    const data = isObj(json.data) ? validateData(json.data) : fail('The backup has no data.')
    const photos = json.photos === undefined ? undefined : await validatePhotos(json)
    const exportedAt = typeof json.exportedAt === 'string' ? json.exportedAt : ''
    return { ok: true, backup: { app: APP_ID, version: json.version, exportedAt, data, photos } }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invalid backup file.' }
  }
}
