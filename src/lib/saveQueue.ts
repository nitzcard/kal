/**
 * The queue of diary saves (src/store.ts). Requests run one at a time, in order, so an add is saved before its edit.
 *
 * Offline: a request that gets no answer at all (no connection, timeout) stays first in line and is tried again when
 * the browser is back online, or after a growing pause, so later requests wait behind it and keep their order. The
 * line is also kept in localStorage, tagged with the account that made each edit, so edits made offline survive
 * closing the app and are sent on the next start once that account is signed in again.
 *
 * Any other failure (the server refused or failed, the session ended) drops that request and reports it.
 */
import { api, ApiError } from './api'

export interface SaveRequest {
  method: 'POST' | 'PUT' | 'DELETE'
  path: string
  body?: unknown
}

interface Pending extends SaveRequest {
  /** The account that made the edit; null if made before the account was known. */
  user: string | null
}

export const PENDING_SAVES_KEY = 'kal-pending-saves'
const RETRY_MS = [2_000, 5_000, 15_000, 30_000, 60_000]

/** No answer at all, so worth sending again later (a 404 or the app's own page means there is no API here). */
const isOffline = (e: unknown) => e instanceof ApiError && e.failure === 'unreachable' && e.status === undefined

interface Hooks {
  /** The signed-in account, or null while it isn't known (not loaded yet, signed out). */
  currentUser: () => string | null
  /** A request failed for good. */
  onFailed: (e: unknown) => void
  /** The line has emptied (every request saved or failed). */
  onIdle: () => void
}

function readPending(): Pending[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PENDING_SAVES_KEY) ?? '[]')
    return Array.isArray(raw)
      ? raw.filter(
          (p): p is Pending =>
            typeof p === 'object' &&
            p !== null &&
            ['POST', 'PUT', 'DELETE'].includes(p.method) &&
            typeof p.path === 'string' &&
            p.path.startsWith('/api/') &&
            (typeof p.user === 'string' || p.user === null),
        )
      : []
  } catch {
    return []
  }
}

export function createSaveQueue(hooks: Hooks) {
  let pending = typeof localStorage === 'undefined' ? [] : readPending()
  let running = false
  let idle: Promise<void> = Promise.resolve()
  let markIdle = () => {}
  /** Ends the current pause early (back online, an account signed in). */
  let wake = () => {}

  const persist = () => {
    try {
      if (pending.length > 0) localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify(pending))
      else localStorage.removeItem(PENDING_SAVES_KEY)
    } catch {
      // No room (a huge import): the line still runs from memory, it just won't survive closing the app.
    }
  }

  const pause = (ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        window.removeEventListener('online', done)
        wake = () => {}
        resolve()
      }
      const timer = setTimeout(done, ms)
      window.addEventListener('online', done)
      wake = done
    })

  async function run() {
    let tries = 0
    while (pending.length > 0) {
      const next = pending[0]!
      const user = hooks.currentUser()
      if (next.user !== null && next.user !== user) {
        // Another account is signed in: this edit isn't theirs to receive. Signed out or not loaded yet: wait.
        if (user !== null) {
          pending.shift()
          persist()
        } else break
        continue
      }
      try {
        await api(next.method, next.path, next.body)
        tries = 0
      } catch (e) {
        if (isOffline(e)) {
          await pause(RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]!)
          continue
        }
        console.warn('Save failed', e)
        hooks.onFailed(e)
      }
      pending.shift()
      persist()
    }
  }

  /** Start working through the line, unless it already is. */
  function start() {
    if (running) {
      wake()
      return
    }
    if (pending.length === 0) return
    running = true
    idle = new Promise((resolve) => (markIdle = resolve))
    void run().finally(() => {
      running = false
      markIdle()
      if (pending.length === 0) hooks.onIdle()
    })
  }

  return {
    /** Queue a save made by `user` and start sending. */
    add(request: SaveRequest, user: string | null) {
      pending.push({ ...request, user })
      persist()
      start()
    },
    /** Try the waiting saves now: call when an account has signed in, or once a load learns who is signed in. */
    resume: start,
    /** Whether saves are being sent now (waiting ones, held for an account that isn't signed in, don't count). */
    busy: () => running,
    /** Whether any save is waiting for `user` (or for no account in particular). */
    hasPendingFor: (user: string) => pending.some((p) => p.user === null || p.user === user),
    /** Resolves once the line stops: emptied, or held for an account that isn't signed in. */
    settled: () => idle,
  }
}
