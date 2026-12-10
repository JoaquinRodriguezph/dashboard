// All the shapes of data the app stores. storage.ts reads and writes these.

/** A calendar date in local time, formatted "YYYY-MM-DD" (e.g. "2026-11-01"). */
export type DateKey = string

export type ThemePreference = 'system' | 'light' | 'dark'

export interface Settings {
  name: string
  theme: ThemePreference
  hideCompletedGoals: boolean
  /** Points needed for a "good day" (used when targetMode is "fixed"). */
  dailyTarget: number
  /**
   * "fixed": the target is dailyTarget every day.
   * "percent": the target is targetPercent % of the points of the dailies
   * scheduled that day, so days with fewer dailies (weekends) stay fair.
   */
  targetMode: 'fixed' | 'percent'
  targetPercent: number
  /** Where the difficulty tiers start (by points). */
  tiers: TierThresholds
  /** The reward loop: each part can be switched off in Settings → Motivation. */
  motivation: MotivationSettings
  doubleExposure: DoubleExposureSettings
  background: BackgroundSettings
}

/** Easy = below mediumFrom, Medium = mediumFrom up to hardFrom − 1, Hard = hardFrom and up. */
export interface TierThresholds {
  mediumFrom: number
  hardFrom: number
}

export interface MotivationSettings {
  /** The reward shop and the "pts to …" line. */
  rewards: boolean
  /** Levels from lifetime points, with a level-up celebration. */
  levels: boolean
  /** About 1 in 8 ticks gives bonus points. */
  bonuses: boolean
  /** One missed day per week doesn't break the streak. */
  streakFreeze: boolean
  /** Yesterday's summary on the first open of the day. */
  morningRecap: boolean
  /** "+15" flying from the checkbox into the score. */
  flyingPoints: boolean
  /** A short buzz on ticks (Android phones). */
  vibration: boolean
  /** A soft chime on ticks. Off by default. */
  sound: boolean
}

/** Something to spend points on, e.g. "Milk tea" for 300 pts. */
export interface Reward {
  id: string
  title: string
  price: number
  createdAt: string
}

/** One purchase from the reward shop, as it was then (a snapshot, like DayItem). */
export interface Redemption {
  id: string
  rewardId: string
  title: string
  price: number
  at: string
}

/** Small bits of progress state that belong with the data (and the backup). */
export interface Progress {
  /** The reward you're saving for (shown on the Dailies card). */
  goalRewardId?: string
  /** The highest level already celebrated, so each level-up celebrates once. */
  levelCelebrated: number
}

/** Sections that can be collapsed into a one-line header. */
export type CollapsibleSection = 'todo' | 'ideas' | 'goals' | 'rewards'

/**
 * Display preferences for THIS device only (like the theme). Not part of
 * backups: your phone and laptop can each have their own layout.
 */
export interface DevicePrefs {
  /** true = collapsed. */
  collapsed: Record<CollapsibleSection, boolean>
  /** Daily categories that are collapsed, by category id (missing = open). */
  collapsedCategories?: Record<string, boolean>
  todoView: 'list' | 'calendar' | 'completed'
  /** The day the morning recap was last shown on this device. */
  recapShownOn?: DateKey
}

/** Animations on the full-page photo background. All are skipped with "reduce motion". */
export interface BackgroundSettings {
  /** Very slow pan and zoom (~50 s cycle). */
  panZoom: boolean
  /** Faint flickering film grain on top. */
  grain: boolean
  /** A soft white glow drifting across. */
  glow: boolean
  /** Real-time WebGL blend of the photos (lazy-loaded). */
  live: boolean
}

/** A one-off task. `dueDate` is the day it should be finished by (local date). */
export interface Todo {
  id: string
  text: string
  dueDate?: DateKey
  completed: boolean
  createdAt: string
  completedAt?: string
  /** The local date it was completed on (set whenever `completed` is true). */
  completedOn?: DateKey
  /** What completing it is worth (whole number, 0–999). */
  points: number
}

/**
 * Settings for the film double-exposure banner. Every slider is 0–1 except
 * `exposure`, which is a light multiplier (see lib/exposure/render.ts).
 */
export interface DoubleExposureSettings {
  enabled: boolean
  /** Same photos + same settings + same seed = the same image. Re-roll picks a new seed. */
  seed: number
  exposure: number
  grain: number
  lightLeak: number
  vignette: number
  misalignment: number
  frameOverlap: number
  color: ExposureColor
}

/** natural = your photos' true colours; warm = orange-tinted film look; bw = black & white. */
export type ExposureColor = 'natural' | 'warm' | 'bw'

/** An uploaded photo, already downscaled. Stored in IndexedDB (not localStorage). */
export interface Photo {
  id: string
  blob: Blob // JPEG
  width: number
  height: number
  createdAt: string
}

/** The last generated double exposure, cached so startup doesn't regenerate it. */
export interface ExposureResult {
  /** Fingerprint of everything that went into it (photo ids + settings + seed). */
  recipeKey: string
  blob: Blob // JPEG
  createdAt: string
}

/** A task that repeats every day. List order = display order. */
export interface Daily {
  id: string
  title: string
  url?: string
  /** What ticking it off is worth (whole number, 0–999). */
  points: number
  /**
   * Days of the week it's done on (0 = Sunday … 6 = Saturday).
   * Missing = every day (all dailies from before schedules existed).
   */
  scheduleDays?: number[]
  /** Concrete steps that say exactly what to do (missing = none). */
  steps?: DailyStep[]
  /** Category id, e.g. "hygiene" (see lib/categories.ts). Missing = sorted into the difficulty tiers. */
  category?: string
}

/** One step of a daily, e.g. "Search 'AI engineer' on LinkedIn Jobs" with a link. */
export interface DailyStep {
  id: string
  text: string
  url?: string
}

/** One thing completed on a day, as it was AT THAT MOMENT (a snapshot). */
export interface DayItem {
  kind: 'daily' | 'todo'
  /** The daily's or task's id, so unticking can find it again. */
  id: string
  name: string
  points: number
  /** Extra points from a lucky "Bonus!" tick (counted in the score). */
  bonus?: number
  /** When it was completed (ISO timestamp). */
  at: string
}

/**
 * Everything about one day's score. Only today's record ever changes; once the
 * date is in the past, the record is final. Names, points and the target are
 * copied in, so editing or deleting items (or the target) later never changes it.
 */
export interface DayRecord {
  date: DateKey
  items: DayItem[]
  /** Sum of the items' points. */
  score: number
  /** The daily target that applied on this day. */
  target: number
  reached: boolean
  /** The first moment the target was reached that day: the celebration plays only once. */
  reachedAt?: string
}

/**
 * What you say about a day: a title and/or "this was a vacation". Kept apart
 * from DayRecord because future days have no record, and past ones are final.
 */
export interface DayNote {
  title?: string
  /** A rest / vacation day: skipped by streaks, never "missed". */
  vacation?: boolean
}

/**
 * Which dailies are checked, and on which day. If `date` isn't today, every
 * task counts as unchecked: that's how the midnight reset works.
 */
export interface DailyChecks {
  date: DateKey
  doneIds: string[]
  /** Checked steps per daily ({ dailyId: [stepId, …] }), for the same date: they reset with the dailies. */
  steps?: Record<string, string[]>
}

/**
 * One day in a history range: a saved record, or a "missed" day with no
 * activity (score 0). Missed days aren't stored; they're filled in when read.
 */
export type HistoryDay = DayRecord & DayNote & { missed: boolean }

/** One week's major goal. `weekStart` is the Sunday that week begins on. */
export interface WeeklyGoal {
  weekStart: DateKey
  text: string
  completed: boolean
  completedAt?: string // ISO timestamp
}

export interface Affirmation {
  id: string
  text: string
  createdAt: string
}

export type GoalList = 'short' | 'life'

export interface Goal {
  id: string
  text: string
  list: GoalList
  completed: boolean
  createdAt: string
  completedAt?: string
}

/** Everything, bundled together. Used for export/import backups. */
export interface AllData {
  settings: Settings
  dailies: Daily[]
  dailyChecks: DailyChecks
  weeklyGoals: WeeklyGoal[]
  affirmations: Affirmation[]
  goals: Goal[]
  todos: Todo[]
  ideas: Idea[]
  /** Every saved day, keyed by date. */
  history: Record<DateKey, DayRecord>
  /** The first day history was kept. */
  historyStart: DateKey | null
  rewards: Reward[]
  redemptions: Redemption[]
  progress: Progress
  /** Day titles and vacation days, keyed by date. */
  dayNotes: Record<DateKey, DayNote>
}

/** Something I could do. Can be sent to the To-Do list, after which it's marked as added. */
export interface Idea {
  id: string
  text: string
  createdAt: string
  /** Set when the idea was turned into a To-Do task. */
  todoId?: string
  addedToTodoAt?: string
}

/**
 * What an import provides. Lists that were added in later versions are optional:
 * an older backup doesn't have them, and importing it keeps the current ones.
 */
type AddedLater = 'todos' | 'ideas' | 'history' | 'historyStart' | 'rewards' | 'redemptions' | 'progress' | 'dayNotes'
export type ImportData = Omit<AllData, AddedLater> & Partial<Pick<AllData, AddedLater>>
