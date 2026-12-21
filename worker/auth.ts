/**
 * Username + password sign-in. Anyone can create an account on the sign-in screen (`register`); the owner can reset a
 * password or remove an account with `npm run user`.
 *
 * A successful sign-in sets an HttpOnly session cookie holding a random token; the database keeps only its SHA-256.
 * Failed sign-ins are counted per username from one address, and (with a higher limit) per username from anywhere. Too
 * many in a short window lock sign-in for a while, so a stranger's few wrong guesses don't lock out the account's owner.
 */
import { DUMMY_HASH, hashPassword, MIN_PASSWORD_LENGTH, USERNAME_PATTERN, verifyPassword } from './password'

const SESSION_COOKIE = 'kal_session'
const SESSION_DAYS = 180
const DAY_MS = 24 * 60 * 60 * 1000
/** Wrong passwords for one username from one address. */
export const MAX_FAILURES = 10
/** Wrong passwords for one username from all addresses together. */
export const MAX_USERNAME_FAILURES = 50
export const FAILURE_WINDOW_MS = 15 * 60 * 1000
/** Accounts one address may create per window. */
const MAX_IP_SIGNUPS = 5

/** The caller's address as Cloudflare reports it; null off Cloudflare (local dev, tests). */
const clientIp = (req: Request) => req.headers.get('CF-Connecting-IP')

/** How many marks `key` has in the window. The marks live in `login_failures`, under a key that is no valid username. */
async function marks(db: D1Database, key: string, now: number) {
  const r = await db
    .prepare('SELECT count(*) AS n FROM login_failures WHERE username = ?1 AND at > ?2')
    .bind(key, now - FAILURE_WINDOW_MS)
    .first<{ n: number }>()
  return r?.n ?? 0
}

export const hex = (b: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))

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
    .prepare(
      'SELECT s.username FROM sessions s JOIN users u ON u.username = s.username WHERE s.token_hash = ?1 AND s.expires_at > ?2',
    )
    .bind(await sha256(token), now)
    .first<{ username: string }>()
  return row?.username ?? null
}

type LoginResult = { ok: true; username: string; setCookie: string } | { ok: false; reason: 'invalid' | 'locked' }

export async function login(
  req: Request,
  db: D1Database,
  usernameInput: string,
  password: string,
  now = Date.now(),
): Promise<LoginResult> {
  const username = usernameInput.trim().toLowerCase()
  // No account can have such a name; not counting it keeps it from posing as another key (`signup:…`).
  if (username.includes(':')) return { ok: false, reason: 'invalid' }
  const ip = clientIp(req)
  // What a wrong password counts against, and how many are allowed.
  const counted: [key: string, max: number][] = ip
    ? [
        [`login:${ip}:${username}`, MAX_FAILURES],
        [username, MAX_USERNAME_FAILURES],
      ]
    : [[username, MAX_FAILURES]]
  for (const [key, max] of counted) if ((await marks(db, key, now)) >= max) return { ok: false, reason: 'locked' }

  const user = await db
    .prepare('SELECT password_hash FROM users WHERE username = ?1')
    .bind(username)
    .first<{ password_hash: string }>()
  const valid = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH)
  if (!user || !valid) {
    await db.batch([
      ...counted.map(([key]) => db.prepare('INSERT INTO login_failures (username, at) VALUES (?1, ?2)').bind(key, now)),
      db.prepare('DELETE FROM login_failures WHERE at <= ?1').bind(now - FAILURE_WINDOW_MS),
    ])
    return { ok: false, reason: 'invalid' }
  }

  return { ok: true, username, setCookie: await startSession(req, db, username, now) }
}

/** Creates a session for `username`; returns the Set-Cookie header that carries it. */
async function startSession(req: Request, db: D1Database, username: string, now: number): Promise<string> {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  const ip = clientIp(req)
  await db.batch([
    db
      .prepare('INSERT INTO sessions (token_hash, username, expires_at) VALUES (?1, ?2, ?3)')
      .bind(await sha256(token), username, now + SESSION_DAYS * DAY_MS),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?1').bind(now),
    db
      .prepare('DELETE FROM login_failures WHERE username IN (?1, ?2)')
      .bind(username, ip ? `login:${ip}:${username}` : username),
  ])
  return sessionCookie(req, token, SESSION_DAYS * 24 * 60 * 60)
}

export type RegisterResult =
  | { ok: true; username: string; setCookie: string }
  | { ok: false; reason: 'badUsername' | 'badPassword' | 'taken' | 'locked' }

/** Creates an account and signs it in. An existing username is refused, never overwritten. */
export async function register(
  req: Request,
  db: D1Database,
  usernameInput: string,
  password: string,
  now = Date.now(),
): Promise<RegisterResult> {
  const username = usernameInput.trim().toLowerCase()
  if (!USERNAME_PATTERN.test(username)) return { ok: false, reason: 'badUsername' }
  if (password.length < MIN_PASSWORD_LENGTH) return { ok: false, reason: 'badPassword' }
  const ip = clientIp(req)
  if (ip && (await marks(db, `signup:${ip}`, now)) >= MAX_IP_SIGNUPS) return { ok: false, reason: 'locked' }
  const r = await db
    .prepare(
      'INSERT INTO users (username, password_hash, created_at) VALUES (?1, ?2, ?3) ON CONFLICT (username) DO NOTHING',
    )
    .bind(username, await hashPassword(password), now)
    .run()
  if (!r.meta.changes) return { ok: false, reason: 'taken' }
  if (ip) await db.prepare('INSERT INTO login_failures (username, at) VALUES (?1, ?2)').bind(`signup:${ip}`, now).run()
  return { ok: true, username, setCookie: await startSession(req, db, username, now) }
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
