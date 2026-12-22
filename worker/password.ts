/**
 * Password hashing with PBKDF2-SHA256 from Web Crypto, so the Worker and `scripts/user.ts` (Node) share one
 * implementation. 100,000 iterations is the most the Workers runtime allows; each password gets its own random salt.
 */

const ITERATIONS = 100_000
const PREFIX = 'pbkdf2-sha256'

const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `${PREFIX}$${ITERATIONS}$${toB64(salt)}$${toB64(await derive(password, salt, ITERATIONS))}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [prefix, iter, salt, hash] = stored.split('$')
  const iterations = Number(iter)
  if (prefix !== PREFIX || !salt || !hash || !Number.isInteger(iterations) || iterations < 1) return false
  const expected = fromB64(hash)
  const actual = await derive(password, fromB64(salt), iterations)
  // Compare every byte, so the time taken doesn't reveal how much matched.
  let diff = expected.length ^ actual.length
  for (let i = 0; i < expected.length; i++) diff |= (expected[i] ?? 0) ^ (actual[i] ?? 0)
  return diff === 0
}

/** Checked against for unknown usernames, so a sign-in takes as long whether or not the username has an account. */
export const DUMMY_HASH = `${PREFIX}$${ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=`

export const MIN_PASSWORD_LENGTH = 4

/** Longest username (an email can be long). */
export const MAX_USERNAME_LENGTH = 100

/**
 * 4-32 characters: lowercase letters, digits, '.', '_' and '-'; or an email address, which may also have '+'. No quotes
 * or spaces, which also keeps usernames safe in `scripts/user.ts` SQL.
 */
const USERNAME_PATTERN = /^(?:[a-z0-9._-]{4,32}|[a-z0-9._+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+)$/

export const isValidUsername = (u: string) => u.length <= MAX_USERNAME_LENGTH && USERNAME_PATTERN.test(u)
