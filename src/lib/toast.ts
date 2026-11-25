import { create } from 'zustand'

/** A new object per call, so showing the same text twice still restarts the timer. */
export interface ToastMessage {
  text: string
}

export const useToastStore = create<{ current: ToastMessage | null }>()(() => ({ current: null }))

/** Show a short, non-blocking message. Callable from anywhere, including async handlers. */
export function toast(text: string) {
  useToastStore.setState({ current: { text } })
}
