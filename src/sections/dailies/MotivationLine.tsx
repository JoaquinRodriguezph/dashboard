import { levelInfo } from '../../lib/levels'
import { useSettings } from '../../lib/settings'
import { nextReward, useWallet } from '../../lib/useWallet'

const fmt = (n: number) => n.toLocaleString()

/**
 * Under the Dailies title: "Lv 4 · 1,240 pts · 120 pts to Milk tea".
 * Each part shows only if its switch (Settings → Motivation) is on.
 */
export function MotivationLine() {
  const { settings } = useSettings()
  const m = settings.motivation
  const state = useWallet()
  if (!state || (!m.levels && !m.rewards)) return null

  const level = levelInfo(state.wallet.lifetime)
  const next = m.rewards ? nextReward(state) : null
  const balance = state.wallet.balance

  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs">
      {m.levels && (
        <span
          className="inline-flex items-center gap-1.5"
          title={`Level ${level.level}: ${level.into} of ${level.cost} pts to level ${level.level + 1}`}
        >
          <span className="font-semibold text-accent">Lv {level.level}</span>
          {/* A tiny bar: how far into this level. */}
          <span
            role="progressbar"
            aria-label={`Level ${level.level}, ${level.toNext} points to level ${level.level + 1}`}
            aria-valuemin={0}
            aria-valuemax={level.cost}
            aria-valuenow={level.into}
            className="h-1.5 w-12 overflow-hidden rounded-full bg-line"
          >
            <span className="block h-full rounded-full bg-accent" style={{ width: `${(level.into / level.cost) * 100}%` }} />
          </span>
        </span>
      )}
      {m.rewards && (
        <>
          {m.levels && <span aria-hidden>·</span>}
          <span className={balance < 0 ? 'font-medium text-danger' : ''}>{fmt(balance)} pts</span>
          {next && (
            <>
              <span aria-hidden>·</span>
              <span className="min-w-0 truncate">
                {next.toGo > 0 ? (
                  <>
                    {fmt(next.toGo)} pts to <span className="text-fg">{next.reward.title}</span>
                  </>
                ) : (
                  <>
                    <span className="text-fg">{next.reward.title}</span> is ready 🎁
                  </>
                )}
              </span>
            </>
          )}
        </>
      )}
    </span>
  )
}
