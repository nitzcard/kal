import { create } from 'zustand'

export interface ToastAction {
  label: string
  run: () => void
}

/** A new object per call, so showing the same text twice still restarts the timer. */
export interface ToastMessage {
  text: string
  action?: ToastAction
}

export const useToastStore = create<{ current: ToastMessage | null }>()(() => ({ current: null }))

/** Show a short, non-blocking message, optionally with one action (e.g. Undo). Callable from anywhere. */
export function toast(text: string, action?: ToastAction) {
  useToastStore.setState({ current: { text, action } })
}

export const dismissToast = () => useToastStore.setState({ current: null })
