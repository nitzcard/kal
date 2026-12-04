// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test'
import { FAILURE_WINDOW_MS, login, MAX_FAILURES } from './auth'
import { handleApi, type Env } from './index'
import { hashPassword, verifyPassword } from './password'
import { entry, profile } from './test/fixtures'
import { memoryD1 } from './test/memoryD1'

const BASE = 'https://kal.test'

/** A fresh database with one account. */
async function server() {
  const { d1, sqlite } = memoryD1()
  sqlite
    .prepare('INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, 0)')
    .run('me@x.com', await hashPassword('correct horse'))
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ASSETS is never called by handleApi
  const env: Env = { DB: d1, ASSETS: {} as Fetcher }
  return { env, sqlite }
}

function call(env: Env, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return handleApi(
    new Request(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    }),
    env,
  )
}

/** The cookie a browser would send back after this response. */
function cookieFrom(res: Response): string {
  const set = res.headers.get('Set-Cookie') ?? ''
  return set.split(';')[0] ?? ''
}

async function signIn(env: Env, email = 'me@x.com', password = 'correct horse') {
  const res = await call(env, 'POST', '/api/login', { email, password })
  return { res, cookie: cookieFrom(res) }
}

describe('passwords', () => {
  it('verifies the right password only', async () => {
    const h = await hashPassword('secret pass')
    expect(h).toMatch(/^pbkdf2-sha256\$100000\$/)
    expect(await verifyPassword('secret pass', h)).toBe(true)
    expect(await verifyPassword('secret pasS', h)).toBe(false)
    expect(await verifyPassword('secret pass', 'garbage')).toBe(false)
  })

  it('salts every hash', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'))
  })
})

describe('sign-in', () => {
  it('refuses the API without a session', async () => {
    const { env } = await server()
    expect((await call(env, 'GET', '/api/diary')).status).toBe(401)
    expect((await call(env, 'GET', '/api/diary', undefined, { Cookie: 'kal_session=forged' })).status).toBe(401)
  })

  it('signs in with the right password and sets a secure session cookie', async () => {
    const { env } = await server()
    const { res, cookie } = await signIn(env, '  Me@X.com ')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ user: 'me@x.com' })
    expect(res.headers.get('Set-Cookie')).toMatch(
      /^kal_session=[0-9a-f]{64}; Path=\/api; HttpOnly; SameSite=Lax;.*Secure$/,
    )
    const diary = await call(env, 'GET', '/api/diary', undefined, { Cookie: `other=1; ${cookie}` })
    expect(await diary.json()).toMatchObject({ user: 'me@x.com' })
  })

  it('stores only a hash of the session token', async () => {
    const { env, sqlite } = await server()
    const { cookie } = await signIn(env)
    const token = cookie.split('=')[1]
    const rows = sqlite.prepare('SELECT token_hash FROM sessions').all()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.token_hash).not.toBe(token)
  })

  it.each([
    ['a wrong password', 'me@x.com', 'wrong'],
    ['an unknown email', 'nobody@x.com', 'correct horse'],
  ])('rejects %s the same way', async (_, email, password) => {
    const { env } = await server()
    const { res } = await signIn(env, email, password)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'invalid' })
    expect(res.headers.get('Set-Cookie')).toBeNull()
  })

  it('locks an email after too many failures, then lets it try again later', async () => {
    const { env } = await server()
    const req = new Request(`${BASE}/api/login`)
    for (let i = 0; i < MAX_FAILURES; i++) await login(req, env.DB, 'me@x.com', 'wrong', 1_000)
    expect(await login(req, env.DB, 'me@x.com', 'correct horse', 1_000)).toEqual({ ok: false, reason: 'locked' })
    expect(await login(req, env.DB, 'me@x.com', 'correct horse', 1_000 + FAILURE_WINDOW_MS)).toMatchObject({ ok: true })
    // Over HTTP a lockout is a 429; other emails aren't affected.
    for (let i = 0; i < MAX_FAILURES; i++) await signIn(env, 'me@x.com', 'wrong')
    expect((await signIn(env)).res.status).toBe(429)
  })

  it('signs out this device only', async () => {
    const { env } = await server()
    const a = await signIn(env)
    const b = await signIn(env)
    const out = await call(env, 'POST', '/api/logout', undefined, { Cookie: a.cookie })
    expect(out.status).toBe(204)
    expect(out.headers.get('Set-Cookie')).toMatch(/^kal_session=; .*Max-Age=0/)
    expect((await call(env, 'GET', '/api/diary', undefined, { Cookie: a.cookie })).status).toBe(401)
    expect((await call(env, 'GET', '/api/diary', undefined, { Cookie: b.cookie })).status).toBe(200)
  })

  it('expires sessions', async () => {
    const { env, sqlite } = await server()
    const { cookie } = await signIn(env)
    sqlite.exec('UPDATE sessions SET expires_at = 1')
    expect((await call(env, 'GET', '/api/diary', undefined, { Cookie: cookie })).status).toBe(401)
  })

  it('refuses writes from another site', async () => {
    const { env } = await server()
    const { cookie } = await signIn(env)
    const res = await call(
      env,
      'PUT',
      '/api/weights/2026-12-01',
      { kg: 70 },
      { Cookie: cookie, Origin: 'https://evil.example' },
    )
    expect(res.status).toBe(403)
    const same = await call(env, 'PUT', '/api/weights/2026-12-01', { kg: 70 }, { Cookie: cookie, Origin: BASE })
    expect(same.status).toBe(204)
  })

  it('keeps each account to its own diary', async () => {
    const { env, sqlite } = await server()
    sqlite
      .prepare('INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, 0)')
      .run('you@x.com', await hashPassword('another pass'))
    const me = await signIn(env)
    const you = await signIn(env, 'you@x.com', 'another pass')
    await call(env, 'POST', '/api/entries', { entries: [entry('e1')] }, { Cookie: me.cookie })
    const theirs = await call(env, 'GET', '/api/diary', undefined, { Cookie: you.cookie })
    expect(await theirs.json()).toEqual({ user: 'you@x.com', entries: [], weights: [], profile: null })
  })
})

describe('diary routes', () => {
  async function signedIn() {
    const { env } = await server()
    const { cookie } = await signIn(env)
    return (method: string, path: string, body?: unknown) => call(env, method, path, body, { Cookie: cookie })
  }

  it('stores and returns the diary', async () => {
    const api = await signedIn()
    expect((await api('POST', '/api/entries', { entries: [entry('e1'), entry('e 2', { createdAt: 2 })] })).status).toBe(
      204,
    )
    expect((await api('PUT', '/api/weights/2026-12-01', { kg: 70 })).status).toBe(204)
    expect((await api('PUT', '/api/profile', { profile })).status).toBe(204)
    expect((await api('DELETE', `/api/entries/${encodeURIComponent('e 2')}`)).status).toBe(204)
    expect(await (await api('GET', '/api/diary')).json()).toEqual({
      user: 'me@x.com',
      entries: [entry('e1')],
      weights: [{ date: '2026-12-01', kg: 70 }],
      profile,
    })
    expect((await api('DELETE', '/api/weights/2026-12-01')).status).toBe(204)
    expect(await (await api('GET', '/api/diary')).json()).toMatchObject({ weights: [] })
  })

  it('imports a backup, replacing or merging', async () => {
    const api = await signedIn()
    const diary = async () => (await api('GET', '/api/diary')).json()
    await api('POST', '/api/entries', { entries: [entry('old')] })
    const backup = { entries: [entry('new')], weights: [{ date: '2026-12-01', kg: 70 }], profile: null }
    expect((await api('POST', '/api/import', { ...backup, mode: 'merge' })).status).toBe(204)
    expect(await diary()).toMatchObject({ entries: [entry('old'), entry('new')] })
    expect((await api('POST', '/api/import', { ...backup, mode: 'replace' })).status).toBe(204)
    expect(await diary()).toMatchObject({ entries: [entry('new')] })
    expect(
      (await api('POST', '/api/import', { entries: [], weights: [], profile: null, mode: 'replace' })).status,
    ).toBe(204)
    expect(await diary()).toMatchObject({ entries: [], weights: [] })
  })

  it.each([
    ['an invalid entry', 'POST', '/api/entries', { entries: [{ id: 'x' }] }],
    ['no entries', 'POST', '/api/entries', { entries: [] }],
    ['a bad date', 'PUT', '/api/weights/2026-13-01', { kg: 70 }],
    ['an impossible weight', 'PUT', '/api/weights/2026-12-01', { kg: 2 }],
    ['an invalid profile', 'PUT', '/api/profile', { profile: { sex: 'x' } }],
    ['an import without mode', 'POST', '/api/import', { entries: [], weights: [] }],
    ['a broken import', 'POST', '/api/import', { mode: 'replace' }],
    ['a non-JSON body', 'POST', '/api/entries', 'nope'],
    ['malformed percent-encoding', 'DELETE', '/api/entries/%E0%A4', undefined],
    ['a sign-in without a password', 'POST', '/api/login', { email: 'me@x.com' }],
  ])('rejects %s', async (_, method, path, body) => {
    const api = await signedIn()
    expect((await api(method, path, body)).status).toBe(400)
  })

  it('caps how many entries one request adds', async () => {
    const api = await signedIn()
    const entries = Array.from({ length: 201 }, (_, i) => entry(`e${i}`))
    expect((await api('POST', '/api/entries', { entries })).status).toBe(400)
  })

  it('404s unknown routes', async () => {
    const api = await signedIn()
    expect((await api('GET', '/api/nope')).status).toBe(404)
    expect((await api('GET', '/api/entries/e1')).status).toBe(404)
  })
})
