/**
 * Username + password sign-in. Accounts are created by the owner (`npm run user`); there is no sign-up.
 *
 * A successful sign-in sets an HttpOnly session cookie holding a random token; the database keeps only its SHA-256.
 * Failed sign-ins are counted per username, and after too many in a short window that username is locked for a while.
 */
import { DUMMY_HASH, verifyPassword } from './password'

export const SESSION_COOKIE = 'kal_session'
const SESSION_DAYS = 180
const DAY_MS = 24 * 60 * 60 * 1000
export const MAX_FAILURES = 10
export const FAILURE_WINDOW_MS = 15 * 60 * 1000

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('Cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return v.join('=')
  }
  return null
}

function sessionCookie(req: Request, value: string, maxAgeSeconds: number): string {
  // Secure everywhere except plain-http localhost during development.
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : ''
  return `${SESSION_COOKIE}=${value}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`
}

/** The signed-in user's username, or null. */
export async function authenticate(req: Request, db: D1Database, now = Date.now()): Promise<string | null> {
  const token = readCookie(req, SESSION_COOKIE)
  if (!token) return null
  const row = await db
    .prepare('SELECT username FROM sessions WHERE token_hash = ?1 AND expires_at > ?2')
    .bind(await sha256(token), now)
    .first<{ username: string }>()
  return row?.username ?? null
}

export type LoginResult =
  | { ok: true; username: string; setCookie: string }
  | { ok: false; reason: 'invalid' | 'locked' }

export async function login(
  req: Request,
  db: D1Database,
  usernameInput: string,
  password: string,
  now = Date.now(),
): Promise<LoginResult> {
  const username = usernameInput.trim().toLowerCase()
  const failures = await db
    .prepare('SELECT count(*) AS n FROM login_failures WHERE username = ?1 AND at > ?2')
    .bind(username, now - FAILURE_WINDOW_MS)
    .first<{ n: number }>()
  if ((failures?.n ?? 0) >= MAX_FAILURES) return { ok: false, reason: 'locked' }

  const user = await db
    .prepare('SELECT password_hash FROM users WHERE username = ?1')
    .bind(username)
    .first<{ password_hash: string }>()
  const valid = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH)
  if (!user || !valid) {
    await db.batch([
      db.prepare('INSERT INTO login_failures (username, at) VALUES (?1, ?2)').bind(username, now),
      db.prepare('DELETE FROM login_failures WHERE at <= ?1').bind(now - FAILURE_WINDOW_MS),
    ])
    return { ok: false, reason: 'invalid' }
  }

  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  await db.batch([
    db
      .prepare('INSERT INTO sessions (token_hash, username, expires_at) VALUES (?1, ?2, ?3)')
      .bind(await sha256(token), username, now + SESSION_DAYS * DAY_MS),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?1').bind(now),
    db.prepare('DELETE FROM login_failures WHERE username = ?1').bind(username),
  ])
  return { ok: true, username, setCookie: sessionCookie(req, token, SESSION_DAYS * 24 * 60 * 60) }
}

/** Ends this device's session; returns the Set-Cookie header that clears the cookie. */
export async function logout(req: Request, db: D1Database): Promise<string> {
  const token = readCookie(req, SESSION_COOKIE)
  if (token)
    await db
      .prepare('DELETE FROM sessions WHERE token_hash = ?1')
      .bind(await sha256(token))
      .run()
  return sessionCookie(req, '', 0)
}
