import { useEffect } from 'react'
import { dismissToast, useToastStore } from '../lib/toast'

const DURATION = 3500
/** Toasts with an action (Undo) stay longer so there's time to reach the button. */
const ACTION_DURATION = 6000

/** Mount once near the root. Announced politely to screen readers. */
export function Toaster() {
  const current = useToastStore((s) => s.current)
  useEffect(() => {
    if (!current) return undefined
    const timer = window.setTimeout(dismissToast, current.action ? ACTION_DURATION : DURATION)
    return () => window.clearTimeout(timer)
  }, [current])
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {current && (
        <div className="toast">
          <span>{current.text}</span>
          {current.action && (
            <button
              className="toast-action"
              onClick={() => {
                current.action?.run()
                dismissToast()
              }}
            >
              {current.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
