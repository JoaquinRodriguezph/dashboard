import { toDateKey } from './dates'
import { history } from '../storage'
import type { DayItem } from '../types'

// Instant feedback when something is ticked. Sections don't draw the effects
// themselves: they call tickFeedback(), and <FeedbackLayer> (mounted once in
// App) shows the flying points, bonus, buzz and sound, following the
// Motivation settings and "reduce motion".

export interface TickEvent {
  points: number
  bonus: number
  /** Hard dailies get a bigger celebration. */
  hard: boolean
  /** Where the points fly from (the checkbox), in viewport pixels. */
  from: DOMRect | null
}

type Listener = (e: TickEvent) => void
const listeners = new Set<Listener>()

export function onTick(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Call right after ticking a daily or completing a task. Looks up what it
 * earned in today's record (including any bonus, which storage decided).
 */
export async function tickFeedback(kind: DayItem['kind'], id: string, origin: Element | null, hard = false): Promise<void> {
  const record = await history.getDay(toDateKey(new Date()))
  const item = record?.items.find((i) => i.kind === kind && i.id === id)
  if (!item) return
  const event: TickEvent = { points: item.points, bonus: item.bonus ?? 0, hard, from: origin?.getBoundingClientRect() ?? null }
  listeners.forEach((l) => l(event))
}
