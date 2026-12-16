import { UNSTABLE_ToastQueue as ToastQueue } from 'react-aria-components'

interface ToastAction {
  label: string
  run: () => void
}

export interface ToastMessage {
  text: string
  actions: ToastAction[]
}

const DURATION = 5000
/** Toasts with actions (Undo) stay longer so there's time to reach the button. */
const ACTION_DURATION = 10_000

export const toastQueue = new ToastQueue<ToastMessage>({ maxVisibleToasts: 1 })

/**
 * Show a short, non-blocking message, optionally with actions (e.g. Undo, View). Callable from anywhere. A new message
 * replaces the one on show. The timer pauses while the toast is hovered or focused.
 */
export function toast(text: string, ...actions: ToastAction[]) {
  toastQueue.clear()
  toastQueue.add({ text, actions }, { timeout: actions.length ? ACTION_DURATION : DURATION })
}
