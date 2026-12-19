import { useLayoutEffect, useRef } from 'react'
import {
  Text,
  UNSTABLE_Toast as AriaToast,
  UNSTABLE_ToastContent as ToastContent,
  UNSTABLE_ToastRegion as ToastRegion,
} from 'react-aria-components'
import type { QueuedToast } from 'react-aria-components'
import { toastQueue, type ToastMessage } from '../lib/toast'
import { Button } from './Button'
import { Icon } from './ui'

/** Mount once near the root. React Aria announces each toast, makes the region reachable with F6 and pauses timers. */
export function Toaster() {
  return (
    <ToastRegion queue={toastQueue} className="toast-region">
      {({ toast }) => <ToastItem toast={toast} />}
    </ToastRegion>
  )
}

/**
 * Keeps `--toast-h` on <html> at the toast's height while it shows, so the round + button over the nav lifts above it
 * (src/index.css), as a phone app's buttons make room for a snackbar.
 */
function ToastItem({ toast }: { toast: QueuedToast<ToastMessage> }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = document.documentElement
    const set = () => root.style.setProperty('--toast-h', `${ref.current?.offsetHeight ?? 0}px`)
    set()
    const observer = new ResizeObserver(set)
    if (ref.current) observer.observe(ref.current)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--toast-h')
    }
  }, [])
  return (
    <AriaToast ref={ref} toast={toast} className="toast">
      <ToastContent>
        <Text slot="title">{toast.content.text}</Text>
      </ToastContent>
      <div className="toast-actions">
        {toast.content.actions.map((action) => (
          <Button
            key={action.label}
            className="toast-action"
            onPress={() => {
              action.run()
              toastQueue.close(toast.key)
            }}
          >
            {action.label}
          </Button>
        ))}
        <Button slot="close" className="icon-btn small">
          <Icon name="close" size={16} />
        </Button>
      </div>
    </AriaToast>
  )
}
