/** The diary API (worker/index.ts). The diary lives only on the server; this is the one way the app reaches it. */
import { parseRows, researchPaperSchema } from '../schema'
import { isRecord } from './guards'
import { hebrewNameSchema, pageResponseSchema, researchResponseSchema, type ResearchResponse } from './apiContract'
import type { PageFood } from './pageFood'

type ApiFailure =
  /** No valid session: never signed in, signed out, or the session expired. */
  | 'signedOut'
  /** No answer: offline, timed out, or no API at this address. */
  | 'unreachable'
  /** The server answered with an error. */
  | 'server'

export class ApiError extends Error {
  readonly failure: ApiFailure
  /** The HTTP status the server answered with, when it answered. */
  readonly status: number | undefined
  /** Why the server refused, when it said (the answer's `error`). */
  readonly reason: string | undefined
  constructor(failure: ApiFailure, message: string, status?: number, reason?: string) {
    super(message)
    this.name = 'ApiError'
    this.failure = failure
    this.status = status
    this.reason = reason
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
  if (res.status === 401) throw new ApiError('signedOut', `${method} ${path}: 401`, 401)
  // A host without the API answers with the app's index.html (SPA fallback) or a 404.
  if (res.status === 404 || (res.ok && res.status !== 204 && !res.headers.get('Content-Type')?.includes('json'))) {
    throw new ApiError('unreachable', `${method} ${path}: no API here`, res.status)
  }
  if (!res.ok) {
    const answer: unknown = await res.json().catch(() => null)
    const reason = isRecord(answer) && typeof answer.error === 'string' ? answer.error : undefined
    throw new ApiError('server', `${method} ${path}: ${res.status}`, res.status, reason)
  }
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
    return e.status === 429 ? 'locked' : 'error'
  }
}

export type RegisterResult = 'ok' | 'taken' | 'badUsername' | 'badPassword' | 'tooMany' | 'unreachable' | 'error'

/** Create an account; on success the server signs it in (sets the session cookie). */
export async function register(username: string, password: string): Promise<RegisterResult> {
  try {
    await api('POST', '/api/register', { username, password })
    return 'ok'
  } catch (e) {
    if (!(e instanceof ApiError)) return 'error'
    if (e.failure === 'unreachable') return 'unreachable'
    if (e.status === 409) return 'taken'
    if (e.status === 429) return 'tooMany'
    if (e.status !== 400) return 'error'
    // Any other 400 is a username too long to be read.
    return e.reason === 'badPassword' ? 'badPassword' : 'badUsername'
  }
}

/** End this device's session. */
export async function signOut(): Promise<void> {
  await api('POST', '/api/logout')
}

/** A food page's name and nutrition values, read by the server (other sites don't let the browser fetch them). */
export async function fetchPageFood(url: string): Promise<PageFood> {
  const page = pageResponseSchema.safeParse(await (await api('POST', '/api/page', { url })).json())
  if (!page.success) throw new ApiError('server', 'bad page')
  return page.data
}

/**
 * A product's Hebrew name and brand, from the server's AI, for an Open Food Facts product listed only in English.
 * Null when there is none (no answer, or the server is unreachable): the English name stays.
 */
export async function fetchHebrewName(name: string, brand?: string): Promise<{ name: string; brand?: string } | null> {
  try {
    const res = await api('POST', '/api/hebrew-name', brand ? { name, brand } : { name })
    const body = hebrewNameSchema.safeParse(await res.json())
    return body.success ? body.data : null
  } catch {
    return null
  }
}

/** The shared studies from the daily research job (no sign-in needed). */
export async function fetchResearch(): Promise<ResearchResponse> {
  const body = researchResponseSchema.safeParse(await (await api('GET', '/api/research')).json())
  if (!body.success) return { papers: [], fetchedAt: null, running: null, runsUrl: null }
  return {
    papers: parseRows(researchPaperSchema, body.data.papers).rows,
    fetchedAt: body.data.fetchedAt ?? null,
    running: body.data.running ?? null,
    runsUrl: body.data.runsUrl ?? null,
  }
}
