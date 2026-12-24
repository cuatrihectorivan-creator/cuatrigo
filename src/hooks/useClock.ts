import { useEffect, useState } from 'react'

export function useClock(enabled: boolean): number {
  const [tickMs, setTickMs] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) {
      return
    }

    const interval = window.setInterval(() => setTickMs(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [enabled])

  return tickMs
}
