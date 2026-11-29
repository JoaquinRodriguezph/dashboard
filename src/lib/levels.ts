// Levels from lifetime points (everything ever earned; spending in the reward
// shop never lowers it). Each level costs 50 more than the one before:
//   Level 1 → 2: 100 pts, 2 → 3: 150, 3 → 4: 200, …
// so early levels come quickly and later ones stay meaningful.

const FIRST_STEP = 100
const GROWTH = 50

/** Points needed to go from `level` to `level + 1`. */
export const levelCost = (level: number) => FIRST_STEP + GROWTH * (level - 1)

export interface LevelInfo {
  level: number
  /** Points earned since reaching this level. */
  into: number
  /** Points this level takes in total (into + toNext). */
  cost: number
  /** Points still needed for the next level. */
  toNext: number
}

export function levelInfo(lifetime: number): LevelInfo {
  let level = 1
  let left = Math.max(0, lifetime)
  while (left >= levelCost(level)) {
    left -= levelCost(level)
    level++
  }
  const cost = levelCost(level)
  return { level, into: left, cost, toNext: cost - left }
}
