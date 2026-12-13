/**
 * Keeps an open app current. A deploy replaces the hashed files, so an open page would keep running the old code. The
 * app looks at the site's entry file now and then (when it comes back to the screen, comes back online, and every few
 * minutes); when the name differs from the one running it reloads itself, once the person isn't typing, and after the
 * reload shows an "updated" toast (the flag in sessionStorage). The service worker already serves pages network-first,
 * so the reload gets the new code at once.
 */
const FLAG = 'kal-updated'
const ENTRY = /\/assets\/index-[\w-]+\.js/
const EVERY_MS = 10 * 60_000
const RETRY_MS = 3000

/** The entry script's path in an index.html, which changes with every build that changes the code. */
export function entryOf(html: string): string | null {
  return ENTRY.exec(html)?.[0] ?? null
}

/** Whether the person is busy typing or in a sheet, where a reload would lose what they are doing. */
function busy() {
  const el = document.activeElement
  const typing =
    el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
  return typing || document.querySelector('[role="dialog"]') !== null
}

/** Reloads for a new version as soon as it is quiet, and leaves the flag for the toast after it. */
export function reloadForUpdate() {
  sessionStorage.setItem(FLAG, '1')
  const go = () => (busy() ? setTimeout(go, RETRY_MS) : location.reload())
  go()
}

/** True once after an update reload: the app shows its "updated" toast. */
export function justUpdated(): boolean {
  const was = sessionStorage.getItem(FLAG) === '1'
  sessionStorage.removeItem(FLAG)
  return was
}

/** Starts watching for a newer deploy (production only). Returns the stop function. */
export function watchForUpdates(): () => void {
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src
  const current = running ? entryOf(running) : null
  if (!current) return () => {}
  let found = false
  const check = async () => {
    if (found || document.visibilityState !== 'visible') return
    try {
      // A made-up query keeps the service worker's cache from answering with the page it already has.
      const res = await fetch(`/?u=${Date.now()}`, { cache: 'no-store' })
      const latest = res.ok ? entryOf(await res.text()) : null
      if (latest && latest !== current) {
        found = true
        reloadForUpdate()
      }
    } catch {
      // offline: try again later
    }
  }
  const id = setInterval(() => void check(), EVERY_MS)
  document.addEventListener('visibilitychange', check)
  window.addEventListener('online', check)
  return () => {
    clearInterval(id)
    document.removeEventListener('visibilitychange', check)
    window.removeEventListener('online', check)
  }
}
