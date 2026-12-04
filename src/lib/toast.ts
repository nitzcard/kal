import { UNSTABLE_ToastQueue as ToastQueue } from 'react-aria-components'

export interface ToastAction {
  label: string
  run: () => void
}

export interface ToastMessage {
  text: string
  action?: ToastAction
}

const DURATION = 5000
/** Toasts with an action (Undo) stay longer so there's time to reach the button. */
const ACTION_DURATION = 10_000

export const toastQueue = new ToastQueue<ToastMessage>({ maxVisibleToasts: 1 })

/**
 * Show a short, non-blocking message, optionally with one action (e.g. Undo). Callable from anywhere. A new message
 * replaces the one on show. The timer pauses while the toast is hovered or focused.
 */
export function toast(text: string, action?: ToastAction) {
  toastQueue.clear()
  toastQueue.add({ text, action }, { timeout: action ? ACTION_DURATION : DURATION })
}
