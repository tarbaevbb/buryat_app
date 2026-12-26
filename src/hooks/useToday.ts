import { useEffect, useState } from 'react'
import { dayKey } from '../lib/dates'

export function useToday() {
  const [today, setToday] = useState(() => dayKey())
  useEffect(() => {
    const update = () => setToday(dayKey())
    const timer = window.setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return today
}
