import { useEffect, useRef } from 'react'
import { onRemoteChange, type DataKey } from '../storage'

/**
 * Calls `reload` when data changed somewhere else: synced from another device,
 * or saved in another tab. (A section's own changes don't trigger it.)
 */
export function useRemoteReload(keys: DataKey[], reload: () => void): void {
  const latest = useRef({ keys, reload })
  latest.current = { keys, reload }
  useEffect(
    () =>
      onRemoteChange((changed) => {
        if (latest.current.keys.some((k) => changed.has(k))) latest.current.reload()
      }),
    [],
  )
}
