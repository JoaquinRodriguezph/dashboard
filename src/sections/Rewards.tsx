import { useState } from 'react'
import { animated, useSpring } from '@react-spring/web'
import { Gift, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { buttonClass } from '../components/buttonStyles'
import { Celebration } from '../components/Celebration'
import { CollapsibleCard } from '../components/CollapsibleCard'
import { IconButton } from '../components/IconButton'
import { TextForm, type TextField } from '../components/TextForm'
import { levelInfo } from '../lib/levels'
import { useCollapsible, useSettings } from '../lib/settings'
import { buzz, playChime } from '../lib/sound'
import { useWallet } from '../lib/useWallet'
import { rewards } from '../storage'
import type { Reward } from '../types'

const fmt = (n: number) => n.toLocaleString()

function parsePrice(v: string): number | null {
  const n = Number(v)
  return Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : null
}

function rewardFields(r?: Reward): TextField[] {
  return [
    { name: 'title', placeholder: 'Reward, e.g. Milk tea', initial: r?.title, required: true },
    {
      name: 'price',
      placeholder: 'Price',
      type: 'number',
      suffix: 'pts',
      max: 100_000,
      initial: r ? String(r.price) : '300',
      validate: (v) => (parsePrice(v) === null ? 'Enter a whole number from 1 to 100,000.' : null),
    },
  ]
}

/**
 * Counts up or down to a new value instead of jumping (e.g. after a purchase).
 * It starts at the value it first gets, so loading the page doesn't count up from 0.
 */
function CountingNumber({ value }: { value: number }) {
  const { shown } = useSpring({ shown: value, config: { tension: 120, friction: 26 } })
  return <animated.span>{shown.to((v) => fmt(Math.round(v)))}</animated.span>
}

/**
 * The reward shop. Points you earn are also money: buy the rewards you set
 * yourself. Buying never changes scores, history or statistics; it only adds
 * to the "Spent" log, and the balance is earned − spent (see storage.ts).
 */
export function Rewards() {
  const { settings } = useSettings()
  const m = settings.motivation
  const [open, toggle] = useCollapsible('rewards')
  const state = useWallet()
  const [managing, setManaging] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [bought, setBought] = useState<{ title: string; n: number } | null>(null)

  const balance = state?.wallet.balance ?? 0

  if (!m.rewards || !state) return null
  const goalId = state.progress.goalRewardId
  const level = levelInfo(state.wallet.lifetime)
  const list = [...state.rewards].sort((a, b) => a.price - b.price)

  const buy = async (r: Reward) => {
    const done = await rewards.buy(r.id)
    setConfirmingId(null)
    if (!done) return
    setBought((b) => ({ title: r.title, n: (b?.n ?? 0) + 1 }))
    if (m.sound) playChime('big')
    if (m.vibration) buzz([20, 40, 20])
    // Bought the reward you were saving for: clear the goal so the next one takes over.
    if (goalId === r.id) await rewards.saveProgress({ goalRewardId: undefined })
  }

  return (
    <CollapsibleCard
      title="Rewards"
      open={open}
      onToggle={toggle}
      summary={<span className={balance < 0 ? 'font-medium text-danger' : ''}>{fmt(balance)} pts</span>}
      actions={
        state.rewards.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setManaging((x) => !x)
              setEditingId(null)
              setConfirmingId(null)
            }}
            className={buttonClass('ghost')}
          >
            {managing ? 'Done' : 'Edit'}
          </button>
        )
      }
    >
      {/* Balance */}
      <div className="relative mb-3 flex items-end justify-between gap-3 rounded-xl bg-accent-soft px-3 py-2.5">
        <div>
          <p className="text-xs text-muted">Balance</p>
          <p className={`text-2xl font-semibold tabular-nums ${balance < 0 ? 'text-danger' : ''}`}>
            <CountingNumber value={balance} /> <span className="text-sm font-normal text-muted">pts</span>
          </p>
          {balance < 0 && <p className="text-xs text-danger">Below zero: earn a little more before buying.</p>}
        </div>
        {m.levels && (
          <div className="text-right text-xs text-muted">
            <p className="font-semibold text-accent">Level {level.level}</p>
            <p>{fmt(level.toNext)} pts to level {level.level + 1}</p>
          </div>
        )}
        <Celebration trigger={bought?.n ?? 0} />
      </div>

      <div aria-live="polite">
        {bought && (
          <p className="toast-in mb-2 rounded-lg bg-amber-400/20 px-3 py-1.5 text-sm" key={bought.n}>
            Enjoy your <strong>{bought.title}</strong>! 🎉
          </p>
        )}
      </div>

      {list.length === 0 && !adding && (
        <p className="py-1 text-sm text-muted">Add something to look forward to, like a milk tea or an evening off, with a price in points.</p>
      )}

      <ul className="space-y-1">
        {list.map((r) => {
          if (editingId === r.id) {
            return (
              <li key={r.id} className="py-1">
                <TextForm
                  fields={rewardFields(r)}
                  submitLabel="Save"
                  onSubmit={async (v) => {
                    await rewards.update(r.id, { title: v.title, price: parsePrice(v.price) ?? r.price })
                    setEditingId(null)
                  }}
                  onCancel={() => setEditingId(null)}
                />
              </li>
            )
          }
          const affordable = balance >= r.price
          const isGoal = goalId === r.id
          if (confirmingId === r.id) {
            return (
              <li key={r.id} className="toast-in flex flex-wrap items-center gap-2 rounded-xl border border-accent/50 bg-accent-soft px-3 py-2">
                <span className="min-w-0 flex-1 text-sm">
                  Spend <strong>{fmt(r.price)} pts</strong> on {r.title}?
                  <span className="block text-xs text-muted">Leaves {fmt(balance - r.price)} pts. Your scores and stats don't change.</span>
                </span>
                <button type="button" onClick={() => setConfirmingId(null)} className={buttonClass('ghost')}>
                  Cancel
                </button>
                <button type="button" autoFocus onClick={() => buy(r)} className={buttonClass('primary')}>
                  Buy it
                </button>
              </li>
            )
          }
          return (
            <li key={r.id} className={`flex items-center gap-1 rounded-xl px-1 ${isGoal ? 'bg-accent-soft/60' : ''}`}>
              <IconButton
                label={isGoal ? `Stop saving for ${r.title}` : `Save for ${r.title}`}
                aria-pressed={isGoal}
                onClick={() => rewards.saveProgress({ goalRewardId: isGoal ? undefined : r.id })}
                className={isGoal ? 'text-amber-500' : ''}
              >
                <Star size={16} fill={isGoal ? 'currentColor' : 'none'} />
              </IconButton>
              <span className="min-w-0 flex-1 py-2">
                <span className="block truncate text-sm">{r.title}</span>
                {!affordable && !managing && (
                  <span className="block h-1 w-full max-w-32 overflow-hidden rounded-full bg-line" aria-hidden>
                    <span className="block h-full bg-accent" style={{ width: `${Math.max(0, Math.min(100, (balance / r.price) * 100))}%` }} />
                  </span>
                )}
              </span>
              <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium tabular-nums">{fmt(r.price)} pts</span>
              {managing ? (
                <>
                  <IconButton label={`Edit ${r.title}`} onClick={() => setEditingId(r.id)}>
                    <Pencil size={16} />
                  </IconButton>
                  <IconButton
                    label={`Delete ${r.title}`}
                    tone="danger"
                    onClick={() => window.confirm(`Delete "${r.title}"? (Past purchases stay in the log.)`) && void rewards.remove(r.id)}
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!affordable}
                  onClick={() => setConfirmingId(r.id)}
                  aria-label={affordable ? `Buy ${r.title}` : `Buy ${r.title} (${fmt(r.price - balance)} more points needed)`}
                  className={`${buttonClass(affordable ? 'primary' : 'outline')} ml-1 min-w-16`}
                >
                  {affordable ? 'Buy' : `${fmt(r.price - balance)} more`}
                </button>
              )}
            </li>
          )
        })}
      </ul>

      <div className="mt-2">
        {adding ? (
          <TextForm
            fields={rewardFields()}
            submitLabel="Add"
            onSubmit={(v) => void rewards.add({ title: v.title, price: parsePrice(v.price) ?? 300 })}
            onCancel={() => setAdding(false)}
            clearOnSubmit
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={buttonClass('ghost', 'md')}>
            <Plus size={16} /> Add reward
          </button>
        )}
      </div>

      {state.redemptions.length > 0 && (
        <details className="group mt-3 border-t border-line pt-2">
          <summary className="cursor-pointer rounded px-1 text-sm text-muted select-none hover:text-fg">
            Spent · {state.redemptions.length} reward{state.redemptions.length === 1 ? '' : 's'}, {fmt(state.wallet.spent)} pts
          </summary>
          <ul className="mt-1 max-h-56 space-y-0.5 overflow-y-auto">
            {state.redemptions.map((x) => (
              <li key={x.id} className="flex items-center gap-2 px-1 py-1 text-sm">
                <Gift size={14} className="shrink-0 text-accent" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{x.title}</span>
                <span className="shrink-0 text-xs text-muted">
                  {new Date(x.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>
                <span className="w-16 shrink-0 text-right text-muted tabular-nums">−{fmt(x.price)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </CollapsibleCard>
  )
}
