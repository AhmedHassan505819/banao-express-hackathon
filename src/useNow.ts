import { useEffect, useState } from 'react'

/** Current time, refreshed every `ms` while `enabled` (for countdowns and unlocks). */
export function useNow(ms = 1000, enabled = true) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!enabled) return
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms, enabled])
  return now
}
