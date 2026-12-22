// @vitest-environment node
import { describe, expect, it, vi } from 'vite-plus/test'
import { FAILURE_WINDOW_MS, login, MAX_FAILURES, MAX_USERNAME_FAILURES } from './auth'
import { handleApi, type Env } from './index'
import { publicUrl } from './page'
import { hashPassword, verifyPassword } from './password'
import { entry, profile } from './test/fixtures'
import { memoryD1 } from './test/memoryD1'

const BASE = 'https://kal.test'

/** A fresh database with one account. */
async function server() {
  const { d1, sqlite } = memoryD1()
  sqlite
    .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, 0)')
    .run('me', await hashPassword('correct horse'))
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

async function signIn(env: Env, username = 'me', password = 'correct horse') {
  const res = await call(env, 'POST', '/api/login', { username, password })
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

describe('register', () => {
  const register = (env: Env, username: string, password: string) =>
    call(env, 'POST', '/api/register', { username, password })

  it('creates an account and signs it in', async () => {
    const { env } = await server()
    const res = await register(env, ' Dana ', 'passwords')
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ user: 'dana' })
    const diary = await call(env, 'GET', '/api/diary', undefined, { Cookie: cookieFrom(res) })
    expect(diary.status).toBe(200)
    expect((await signIn(env, 'dana', 'passwords')).res.status).toBe(200)
  })

  it('refuses a taken username without changing its password', async () => {
    const { env } = await server()
    expect((await register(env, 'dana', 'firstpass')).status).toBe(201)
    const res = await register(env, 'Dana', 'secondpass')
    expect(res.status).toBe(409)
    expect(res.headers.get('Set-Cookie')).toBeNull()
    expect((await signIn(env, 'dana', 'firstpass')).res.status).toBe(200)
  })

  it('takes an email as the username, in any case', async () => {
    const { env } = await server()
    const res = await register(env, 'Dana.Levi+kal@Mail.example.co.il', 'passwords')
    expect(await res.json()).toEqual({ user: 'dana.levi+kal@mail.example.co.il' })
    expect((await signIn(env, 'dana.levi+kal@mail.example.co.il', 'passwords')).res.status).toBe(200)
    for (const bad of ['dana@', '@mail.com', 'dana@mail', "o'x@mail.com", 'a@b@mail.com', 'dana levi@mail.com']) {
      const refused = await register(env, bad, 'passwords')
      expect([bad, refused.status, await refused.json()]).toEqual([bad, 400, { error: 'badUsername' }])
    }
  })

  it('refuses a bad username or a short password', async () => {
    const { env } = await server()
    expect((await register(env, 'ab', 'passwords')).status).toBe(400)
    expect((await register(env, "x'; drop", 'passwords')).status).toBe(400)
    expect((await register(env, 'dana', 'abc')).status).toBe(400)
  })
})

describe('sign-up limit', () => {
  const from = (ip: string) => ({ 'CF-Connecting-IP': ip })

  it('stops one address making many accounts, but not another address', async () => {
    const { env } = await server()
    const make = (name: string, ip: string) =>
      call(env, 'POST', '/api/register', { username: name, password: 'passwords' }, from(ip))
    for (let i = 0; i < 5; i++) expect((await make(`user${i}x`, '1.1.1.1')).status).toBe(201)
    expect((await make('another', '1.1.1.1')).status).toBe(429)
    expect((await make('another', '2.2.2.2')).status).toBe(201)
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
    const { res, cookie } = await signIn(env, '  Me ')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ user: 'me' })
    expect(res.headers.get('Set-Cookie')).toMatch(
      /^kal_session=[0-9a-f]{64}; Path=\/api; HttpOnly; SameSite=Lax;.*Secure$/,
    )
    const diary = await call(env, 'GET', '/api/diary', undefined, { Cookie: `other=1; ${cookie}` })
    expect(await diary.json()).toMatchObject({ user: 'me' })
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
    ['a wrong password', 'me', 'wrong'],
    ['an unknown username', 'nobody', 'correct horse'],
  ])('rejects %s the same way', async (_, username, password) => {
    const { env } = await server()
    const { res } = await signIn(env, username, password)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'invalid' })
    expect(res.headers.get('Set-Cookie')).toBeNull()
  })

  it('locks a username after too many failures, then lets it try again later', async () => {
    const { env } = await server()
    const req = new Request(`${BASE}/api/login`)
    for (let i = 0; i < MAX_FAILURES; i++) await login(req, env.DB, 'me', 'wrong', 1_000)
    expect(await login(req, env.DB, 'me', 'correct horse', 1_000)).toEqual({ ok: false, reason: 'locked' })
    expect(await login(req, env.DB, 'me', 'correct horse', 1_000 + FAILURE_WINDOW_MS)).toMatchObject({ ok: true })
    // Over HTTP a lockout is a 429; other usernames aren't affected.
    for (let i = 0; i < MAX_FAILURES; i++) await signIn(env, 'me', 'wrong')
    expect((await signIn(env)).res.status).toBe(429)
  })

  it("a stranger's wrong guesses lock their address, not the owner's", async () => {
    const { env } = await server()
    const from = (ip: string, password: string) =>
      call(env, 'POST', '/api/login', { username: 'me', password }, { 'CF-Connecting-IP': ip })
    for (let i = 0; i < MAX_FAILURES; i++) await from('9.9.9.9', 'wrong')
    expect((await from('9.9.9.9', 'correct horse')).status).toBe(429)
    expect((await from('1.1.1.1', 'correct horse')).status).toBe(200)
    // Guesses spread over many addresses still lock the username.
    for (let i = 0; i < MAX_USERNAME_FAILURES; i++) await from(`2.2.2.${i}`, 'wrong')
    expect((await from('1.1.1.1', 'correct horse')).status).toBe(429)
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
      .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, 0)')
      .run('you', await hashPassword('another pass'))
    const me = await signIn(env)
    const you = await signIn(env, 'you', 'another pass')
    await call(env, 'POST', '/api/entries', { entries: [entry('e1')] }, { Cookie: me.cookie })
    const theirs = await call(env, 'GET', '/api/diary', undefined, { Cookie: you.cookie })
    expect(await theirs.json()).toEqual({ user: 'you', entries: [], weights: [], profile: null })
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
      user: 'me',
      entries: [entry('e1')],
      weights: [{ date: '2026-12-01', kg: 70 }],
      profile,
    })
    expect((await api('DELETE', '/api/weights/2026-12-01')).status).toBe(204)
    expect(await (await api('GET', '/api/diary')).json()).toMatchObject({ weights: [] })
  })

  it('stores the thoughts for a day, and empty text removes them', async () => {
    const api = await signedIn()
    expect((await api('PUT', '/api/notes/2026-12-01', { text: 'Less hungry today' })).status).toBe(204)
    expect(await (await api('GET', '/api/diary')).json()).toMatchObject({
      notes: [{ date: '2026-12-01', text: 'Less hungry today' }],
    })
    expect((await api('PUT', '/api/notes/2026-12-01', { text: '' })).status).toBe(204)
    expect(await (await api('GET', '/api/diary')).json()).not.toHaveProperty('notes')
    expect((await api('PUT', '/api/notes/2026-13-01', { text: 'x' })).status).toBe(400)
    expect((await api('PUT', '/api/notes/2026-12-01', { text: 'x'.repeat(10_001) })).status).toBe(400)
  })

  it('imports and replaces notes with a backup, and keeps them when the backup has none', async () => {
    const api = await signedIn()
    const diary = async () => (await api('GET', '/api/diary')).json()
    await api('PUT', '/api/notes/2026-12-01', { text: 'old' })
    const base = { entries: [], weights: [], profile: null, mode: 'replace' }
    await api('POST', '/api/import', base)
    expect(await diary()).toMatchObject({ notes: [{ date: '2026-12-01', text: 'old' }] })
    await api('POST', '/api/import', { ...base, notes: [{ date: '2026-12-02', text: 'new' }] })
    expect(await diary()).toMatchObject({ notes: [{ date: '2026-12-02', text: 'new' }] })
  })

  it('keeps preferences, but never API keys', async () => {
    const api = await signedIn()
    const settings = { lang: 'he', theme: 'dark', provider: 'openai', models: { openai: 'm' } }
    expect((await api('PUT', '/api/settings', { settings: { ...settings, keys: { openai: 'sk-x' } } })).status).toBe(
      204,
    )
    const body = await (await api('GET', '/api/diary')).json()
    expect(body).toMatchObject({ settings })
    expect(JSON.stringify(body)).not.toContain('sk-x')
    expect((await api('PUT', '/api/settings', { settings: { lang: 'fr' } })).status).toBe(400)
  })

  it('opens a GitHub issue for feedback, with the screenshot served from its own link', async () => {
    const { env, sqlite } = await server()
    const { cookie } = await signIn(env)
    const send = (e: Env, body: object) => call(e, 'POST', '/api/feedback', body, { Cookie: cookie })
    expect((await send(env, { message: 'hi' })).status).toBe(501)

    const issues: { url: string; body: { title: string; body: string; labels: string[] } }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      issues.push({ url, body: JSON.parse(typeof init.body === 'string' ? init.body : '') })
      return Response.json({ number: 9 }, { status: 201 })
    })
    const on: Env = { ...env, GITHUB_TOKEN: 't', GITHUB_REPO: 'me/kal' }
    expect((await send(on, { message: '   ' })).status).toBe(400)
    expect((await send(on, { message: 'x', screenshot: 'data:text/html;base64,AAAA' })).status).toBe(400)
    const png = 'iVBORw0KGgo='
    const res = await send(on, {
      message: ' add a barcode scanner\nplease ',
      screenshot: `data:image/png;base64,${png}`,
    })
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ issue: 9 })
    expect(issues[0]!.url).toBe('https://api.github.com/repos/me/kal/issues')
    expect(issues[0]!.body.title).toBe('add a barcode scanner')
    expect(issues[0]!.body.labels).toEqual(['feedback'])
    const link = /\((https?:\/\/[^)]+\/api\/feedback-image\/[0-9a-f]{32})\)/.exec(issues[0]!.body.body)![1]!
    expect(issues[0]!.body.body).toContain('**me**')

    // Anyone with the link sees the picture; a made-up key finds nothing.
    const image = await call(env, 'GET', new URL(link).pathname)
    expect(image.headers.get('Content-Type')).toBe('image/png')
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(Uint8Array.from(atob(png), (c) => c.charCodeAt(0)))
    expect((await call(env, 'GET', `/api/feedback-image/${'0'.repeat(32)}`)).status).toBe(404)

    // GitHub refusing: an error for the form that says why, and no picture left behind.
    vi.stubGlobal('fetch', async () => new Response('no', { status: 403 }))
    expect((await send(on, { message: 'x', screenshot: `data:image/png;base64,${png}` })).status).toBe(503)
    vi.stubGlobal('fetch', async () => new Response('no', { status: 422 }))
    expect((await send(on, { message: 'x' })).status).toBe(502)
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('offline')))
    expect((await send(on, { message: 'x' })).status).toBe(504)
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM feedback_shots').get()).toEqual({ n: 1 })
    vi.unstubAllGlobals()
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
    ['a sign-in without a password', 'POST', '/api/login', { username: 'me' }],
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

describe('research', () => {
  const paper = (pmid: string, added: string, over: Record<string, unknown> = {}) => ({
    pmid,
    added,
    date: '2026-11-30',
    title: `Study ${pmid}`,
    journal: 'J',
    design: 'rct',
    topics: ['training'],
    n: 120,
    conclusion: 'Lifting helped.',
    ...over,
  })

  it('lists the newest studies and skips broken rows, with or without a session', async () => {
    const { env, sqlite } = await server()
    const add = sqlite.prepare('INSERT INTO research (pmid, added, data) VALUES (?, ?, ?)')
    add.run('1', '2026-12-01', JSON.stringify(paper('1', '2026-12-01')))
    add.run('2', '2026-12-03', JSON.stringify(paper('2', '2026-12-03', { summary: { en: 'Helped.', he: 'עזר.' } })))
    add.run('3', '2026-12-04', JSON.stringify({ pmid: '3' }))
    expect((await call(env, 'GET', '/api/research')).status).toBe(200)
    expect((await call(env, 'POST', '/api/research/refresh')).status).toBe(401)
    const { cookie } = await signIn(env)
    const res = await call(env, 'GET', '/api/research', undefined, { Cookie: cookie })
    expect(await res.json()).toMatchObject({
      fetchedAt: null,
      papers: [paper('2', '2026-12-03', { summary: { en: 'Helped.', he: 'עזר.' } }), paper('1', '2026-12-01')],
    })
  })

  it('reports when the job last ran', async () => {
    const { env, sqlite } = await server()
    sqlite.prepare("INSERT INTO research_run (id, fetched_at) VALUES (1, '2026-12-05T03:20:00.000Z')").run()
    const { cookie } = await signIn(env)
    const body = await (await call(env, 'GET', '/api/research', undefined, { Cookie: cookie })).json()
    expect(body).toMatchObject({ fetchedAt: '2026-12-05T03:20:00.000Z', canRefresh: false })
  })

  it('reports a running job, but not a finished or a stopped one', async () => {
    const { env, sqlite } = await server()
    const { cookie } = await signIn(env)
    const run = async (): Promise<{ running: unknown }> =>
      (await call(env, 'GET', '/api/research', undefined, { Cookie: cookie })).json()
    const set = (stage: string, at: string) =>
      sqlite
        .prepare(
          'INSERT INTO research_run (id, stage, percent, progress_at) VALUES (1, ?, 40, ?) ON CONFLICT (id) DO UPDATE SET stage = excluded.stage, percent = 40, progress_at = excluded.progress_at',
        )
        .run(stage, at)
    set('write', new Date().toISOString())
    expect((await run()).running).toEqual({ stage: 'write', percent: 40 })
    set('done', new Date().toISOString())
    expect((await run()).running).toBeNull()
    set('write', new Date(Date.now() - 30 * 60_000).toISOString())
    expect((await run()).running).toBeNull()
  })

  it('starts the workflow on request, but not twice in a row, and not without a token', async () => {
    const { env } = await server()
    const { cookie } = await signIn(env)
    const refresh = () => call(env, 'POST', '/api/research/refresh', undefined, { Cookie: cookie })
    expect((await refresh()).status).toBe(501)

    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url)
      return new Response(null, { status: 204 })
    })
    const on: Env = { ...env, GITHUB_TOKEN: 't', GITHUB_REPO: 'me/kal' }
    const go = () => call(on, 'POST', '/api/research/refresh', undefined, { Cookie: cookie })
    expect((await go()).status).toBe(202)
    expect((await go()).status).toBe(429)
    expect(calls).toEqual(['https://api.github.com/repos/me/kal/actions/workflows/research.yml/dispatches'])
    vi.unstubAllGlobals()
  })
})

describe('food page by link', () => {
  it('accepts public addresses only', () => {
    expect(publicUrl('https://www.shufersal.co.il/online/he/p/P_1')?.hostname).toBe('www.shufersal.co.il')
    expect(publicUrl('www.example.com/x')?.protocol).toBe('https:')
    for (const bad of [
      'ftp://x.com',
      'http://localhost/',
      'http://a.localhost./',
      'http://127.0.0.1/',
      'http://[::1]/',
      'https://x.com:8080/',
      'http://intranet/',
      'http://a.local/',
    ])
      expect(publicUrl(bad)).toBeNull()
  })

  it('names a product in Hebrew through the free AI, signed in only', async () => {
    const { env } = await server()
    const ask = (cookie?: string) =>
      call(
        env,
        'POST',
        '/api/hebrew-name',
        { name: 'Chocolate With Nuts', brand: 'elite' },
        cookie ? { Cookie: cookie } : {},
      )
    expect((await ask()).status).toBe(401)
    const { cookie } = await signIn(env)
    expect((await ask(cookie)).status).toBe(501)
    env.AI = { run: async () => ({ response: '{"name": "שוקולד עם אגוזים", "brand": "עלית"}' }) }
    const res = await ask(cookie)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ name: 'שוקולד עם אגוזים', brand: 'עלית' })
    env.AI = { run: async () => ({ response: 'sorry' }) }
    expect((await ask(cookie)).status).toBe(502)
  })

  it('fetches the page and returns its values, signed in only', async () => {
    const { env } = await server()
    const page = (cookie?: string, url = 'https://shop.example/p/1') =>
      call(env, 'POST', '/api/page', { url }, cookie ? { Cookie: cookie } : {})
    expect((await page()).status).toBe(401)
    const { cookie } = await signIn(env)
    expect((await page(cookie, 'http://localhost/')).status).toBe(400)

    vi.stubGlobal(
      'fetch',
      async () =>
        new Response('<title>Hummus</title><p>Energy 280 kcal</p><p>Protein 8 g</p>', {
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    )
    const res = await page(cookie)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ name: 'Hummus', nutrition: { kcal: 280, protein: 8, basis: 'g100' } })

    vi.stubGlobal('fetch', async () => new Response('nope', { status: 403 }))
    expect((await page(cookie)).status).toBe(502)

    // Redirects are followed one hop at a time, and each target must be public too.
    const hops: string[] = []
    const redirectTo = (to: string) =>
      vi.stubGlobal('fetch', async (u: URL | string) => {
        hops.push(String(u))
        return String(u).endsWith('/p/1')
          ? new Response(null, { status: 302, headers: { Location: to } })
          : new Response('<title>Tahini</title><p>Energy 600 kcal</p>', { headers: { 'Content-Type': 'text/html' } })
      })
    redirectTo('/p/2')
    expect(await (await page(cookie)).json()).toMatchObject({ name: 'Tahini' })
    expect(hops).toEqual(['https://shop.example/p/1', 'https://shop.example/p/2'])
    for (const inside of ['http://127.0.0.1/admin', 'http://localhost/', 'http://metadata.internal/']) {
      hops.length = 0
      redirectTo(inside)
      expect((await page(cookie)).status).toBe(502)
      expect(hops).toEqual(['https://shop.example/p/1'])
    }
    vi.stubGlobal('fetch', async () => new Response(null, { status: 301, headers: { Location: '/p/1' } }))
    expect((await page(cookie)).status).toBe(502)
    vi.unstubAllGlobals()
  })
})
