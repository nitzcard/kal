import { useEffect, useState } from 'react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const isInstallPrompt = (e: Event): e is InstallPromptEvent => 'prompt' in e && 'userChoice' in e

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    if (!isInstallPrompt(e)) return
    deferred = e
    listeners.forEach((l) => l())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach((l) => l())
  })
}

/** True when the app already runs as an installed app (home-screen icon). */
export function isInstalled(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone)
}

/**
 * Install state for a button: `installed` hides it, `canPrompt` means the browser offers a native prompt (Chrome,
 * Edge, Samsung Internet). Elsewhere (iOS Safari) `install()` returns 'manual' and the caller shows instructions.
 */
export function useInstall() {
  const [, tick] = useState(0)
  useEffect(() => {
    const l = () => tick((n) => n + 1)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])

  async function install(): Promise<'accepted' | 'dismissed' | 'manual'> {
    if (!deferred) return 'manual'
    const ev = deferred
    deferred = null
    await ev.prompt()
    const { outcome } = await ev.userChoice
    listeners.forEach((l) => l())
    return outcome
  }

  return { installed: isInstalled(), canPrompt: deferred !== null, install }
}

/** iOS Safari never fires `beforeinstallprompt`; installing there is Share → Add to Home Screen. */
export function isIos(): boolean {
  return typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)
}
