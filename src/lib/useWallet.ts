import { useEffect, useState } from 'react'
import { onDataChange, rewards, type Wallet } from '../storage'
import type { Progress, Redemption, Reward } from '../types'

export interface WalletState {
  wallet: Wallet
  rewards: Reward[]
  redemptions: Redemption[]
  progress: Progress
}

/**
 * Points balance, rewards and progress, kept up to date: anything that earns
 * or spends points (ticking, completing a task, buying) reloads it.
 * null until the first load.
 */
export function useWallet(): WalletState | null {
  const [state, setState] = useState<WalletState | null>(null)
  useEffect(() => {
    const load = async () =>
      setState({
        wallet: await rewards.wallet(),
        rewards: await rewards.list(),
        redemptions: await rewards.redemptions(),
        progress: await rewards.getProgress(),
      })
    void load()
    return onDataChange((key) => (key === 'history' || key === 'rewards' || key === 'redemptions' || key === 'progress') && void load())
  }, [])
  return state
}

/**
 * The reward to show as "N pts to …": the one you're saving for, or else the
 * cheapest one you can't afford yet. `toGo` is 0 when it's affordable now.
 */
export function nextReward(state: WalletState): { reward: Reward; toGo: number } | null {
  const { balance } = state.wallet
  const goal = state.rewards.find((r) => r.id === state.progress.goalRewardId)
  const reward = goal ?? [...state.rewards].sort((a, b) => a.price - b.price).find((r) => r.price > balance)
  return reward ? { reward, toGo: Math.max(0, reward.price - balance) } : null
}
