import { useEffect } from 'react'
import { useToastStore } from '../lib/toast'

const DURATION = 3500

/** Mount once near the root. Announced politely to screen readers. */
export function Toaster() {
  const current = useToastStore((s) => s.current)
  useEffect(() => {
    if (!current) return
    const timer = window.setTimeout(() => useToastStore.setState({ current: null }), DURATION)
    return () => window.clearTimeout(timer)
  }, [current])
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {current && <div className="toast">{current.text}</div>}
    </div>
  )
}
