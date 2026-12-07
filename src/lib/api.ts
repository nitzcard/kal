/** The diary API (worker/index.ts). The diary lives only on the server; this is the one way the app reaches it. */
import { isRecord } from './guards'
import type { PageFood } from './pageFood'

export type ApiFailure =
  /** No valid session: never signed in, signed out, or the session expired. */
  | 'signedOut'
  /** No answer: offline, timed out, or no API at this address. */
  | 'unreachable'
  /** The server answered with an error. */
  | 'server'

export class ApiError extends Error {
  readonly failure: ApiFailure
  constructor(failure: ApiFailure, message: string) {
    super(message)
    this.name = 'ApiError'
    this.failure = failure
  }
}

const TIMEOUT_MS = 20_000

export async function api(method: string, path: string, body?: unknown): Promise<Response> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (e) {
    throw new ApiError('unreachable', e instanceof Error ? e.message : String(e))
  }
  if (res.status === 401) throw new ApiError('signedOut', `${method} ${path}: 401`)
  // A host without the API answers with the app's index.html (SPA fallback) or a 404.
  if (res.status === 404 || (res.ok && res.status !== 204 && !res.headers.get('Content-Type')?.includes('json'))) {
    throw new ApiError('unreachable', `${method} ${path}: no API here`)
  }
  if (!res.ok) throw new ApiError('server', `${method} ${path}: ${res.status}`)
  return res
}

export type SignInResult = 'ok' | 'invalid' | 'locked' | 'unreachable' | 'error'

/** Sign in; on success the server sets the session cookie. */
export async function signIn(username: string, password: string): Promise<SignInResult> {
  try {
    await api('POST', '/api/login', { username, password })
    return 'ok'
  } catch (e) {
    if (!(e instanceof ApiError)) return 'error'
    if (e.failure === 'signedOut') return 'invalid'
    if (e.failure === 'unreachable') return 'unreachable'
    return e.message.endsWith(': 429') ? 'locked' : 'error'
  }
}

export type RegisterResult = 'ok' | 'taken' | 'invalid' | 'unreachable' | 'error'

/** Create an account; on success the server signs it in (sets the session cookie). */
export async function register(username: string, password: string): Promise<RegisterResult> {
  try {
    await api('POST', '/api/register', { username, password })
    return 'ok'
  } catch (e) {
    if (!(e instanceof ApiError)) return 'error'
    if (e.failure === 'unreachable') return 'unreachable'
    if (e.message.endsWith(': 409')) return 'taken'
    return e.message.endsWith(': 400') ? 'invalid' : 'error'
  }
}

/** End this device's session. */
export async function signOut(): Promise<void> {
  await api('POST', '/api/logout')
}

/** A food page's name and nutrition values, read by the server (other sites don't let the browser fetch them). */
export async function fetchPageFood(url: string): Promise<PageFood> {
  const res = await api('POST', '/api/page', { url })
  const data: unknown = await res.json()
  if (!isRecord(data) || typeof data.name !== 'string' || typeof data.text !== 'string')
    throw new ApiError('server', 'bad page')
  const n = data.nutrition
  const nums = ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const
  const nutrition =
    isRecord(n) && nums.every((k) => typeof n[k] === 'number' && Number.isFinite(n[k]) && n[k] >= 0)
      ? {
          kcal: Number(n.kcal),
          protein: Number(n.protein),
          carbs: Number(n.carbs),
          fat: Number(n.fat),
          fiber: Number(n.fiber),
          basis: n.basis === 'serving' ? ('serving' as const) : ('g100' as const),
          grams: typeof n.grams === 'number' && n.grams > 0 ? n.grams : undefined,
        }
      : null
  return { name: data.name, text: data.text, nutrition }
}
