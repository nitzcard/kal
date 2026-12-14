import {
  Text,
  UNSTABLE_Toast as AriaToast,
  UNSTABLE_ToastContent as ToastContent,
  UNSTABLE_ToastRegion as ToastRegion,
} from 'react-aria-components'
import { toastQueue } from '../lib/toast'
import { Button } from './Button'
import { Icon } from './ui'

/** Mount once near the root. React Aria announces each toast, makes the region reachable with F6 and pauses timers. */
export function Toaster() {
  return (
    <ToastRegion queue={toastQueue} className="toast-region">
      {({ toast }) => (
        <AriaToast toast={toast} className="toast">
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
      )}
    </ToastRegion>
  )
}
