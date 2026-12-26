// @vitest-environment node
import { describe, expect, it, vi } from 'vite-plus/test'
import worker, { handleApi, type Env } from './index'
import { hashPassword } from './password'
import { entry, profile } from './test/fixtures'
import { memoryD1 } from './test/memoryD1'

const BASE = 'https://kal.test'

async function setup() {
  const { d1, sqlite } = memoryD1()
  sqlite
    .prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, 0)')
    .run('me', await hashPassword('correct horse'))
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- ASSETS is never called for these paths
  const env: Env = { DB: d1, ASSETS: {} as Fetcher }
  const login = await handleApi(
    new Request(`${BASE}/api/login`, {
      method: 'POST',
      body: JSON.stringify({ username: 'me', password: 'correct horse' }),
    }),
    env,
  )
  const cookie = (login.headers.get('Set-Cookie') ?? '').split(';')[0] ?? ''
  const api = (method: string, path: string, body?: unknown) =>
    handleApi(
      new Request(`${BASE}${path}`, {
        method,
        headers: { Cookie: cookie },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    )
  return { env, api, sqlite }
}

const study = {
  pmid: '42',
  added: '2026-12-01',
  date: '2026-11-20',
  title: 'Creatine and strength: a meta-analysis',
  journal: 'J Test',
  design: 'meta',
  topics: ['training'],
  conclusion: 'Creatine helped strength.',
}

const fetchWorker = (env: Env, path: string, body: unknown, headers: Record<string, string> = {}) =>
  worker.fetch(
    new Request(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
      body: JSON.stringify(body),
    }),
    env,
  )

const rpc = (method: string, params?: unknown, id = 1) => ({ jsonrpc: '2.0', id, method, params })

async function newToken(api: Awaited<ReturnType<typeof setup>>['api']) {
  const res = await api('POST', '/api/mcp-token')
  expect(res.status).toBe(200)
  const { token } = await res.json<{ token: string }>()
  return token
}

describe('MCP write tools', () => {
  const call = (env: Env, token: string, name: string, args: unknown) =>
    fetchWorker(env, `/mcp/${token}`, rpc('tools/call', { name, arguments: args }))

  it('are hidden and refused on a read-only connection', async () => {
    const { env, api } = await setup()
    const token = await newToken(api)
    const list = await (
      await fetchWorker(env, `/mcp/${token}`, rpc('tools/list'))
    ).json<{
      result: { tools: { name: string }[] }
    }>()
    expect(list.result.tools.map((x) => x.name)).not.toContain('add_food')
    const res = await (await call(env, token, 'log_weight', { date: '2026-12-01', kg: 80 })).json<{ error?: unknown }>()
    expect(res.error).toBeDefined()
    const diary = await (await api('GET', '/api/diary')).json<{ weights: unknown[] }>()
    expect(diary.weights).toHaveLength(0)
  })

  it('log food and weight when the person allowed it', async () => {
    const { env, api } = await setup()
    const made = await (await api('POST', '/api/mcp-token', { write: true })).json<{ token: string }>()
    expect(await (await api('GET', '/api/mcp-token')).json()).toMatchObject({ write: true })
    const list = await (
      await fetchWorker(env, `/mcp/${made.token}`, rpc('tools/list'))
    ).json<{
      result: { tools: { name: string }[] }
    }>()
    expect(list.result.tools.map((x) => x.name)).toEqual(expect.arrayContaining(['add_food', 'log_weight']))

    const food = { date: '2026-12-01', meal: 'lunch', name: 'Hummus', kcal: 300, protein: 10, carbs: 20, fat: 18 }
    await call(env, made.token, 'add_food', food)
    await call(env, made.token, 'log_weight', { date: '2026-12-01', kg: 80.5 })
    const diary = await (
      await api('GET', '/api/diary')
    ).json<{
      entries: { name: string; kcal: number }[]
      weights: { kg: number }[]
    }>()
    expect(diary.entries).toMatchObject([{ name: 'Hummus', kcal: 300 }])
    expect(diary.weights).toMatchObject([{ kg: 80.5 }])

    await call(env, made.token, 'set_day_thoughts', { date: '2026-12-01', text: 'Less hungry, coped fine' })
    expect(await (await api('GET', '/api/diary')).json()).toMatchObject({
      notes: [{ date: '2026-12-01', text: 'Less hungry, coped fine' }],
    })
    const period = await (
      await call(env, made.token, 'get_period', { from: '2026-11-01', to: '2026-12-31' })
    ).json<{ result: { content: { text: string }[] } }>()
    expect(JSON.parse(period.result.content[0]!.text)).toMatchObject({
      thoughtsForTheDay: [{ date: '2026-12-01', text: 'Less hungry, coped fine' }],
    })
  })

  it('edit and delete what is already in the diary', async () => {
    const { env, api } = await setup()
    await api('POST', '/api/entries', { entries: [entry('e1', { date: '2026-12-01', name: 'Hummus', kcal: 300 })] })
    await api('PUT', '/api/weights/2026-12-01', { kg: 80 })
    const made = await (await api('POST', '/api/mcp-token', { write: true })).json<{ token: string }>()
    await call(env, made.token, 'update_food', { id: 'e1', kcal: 250, meal: 'dinner' })
    const bad = await (
      await call(env, made.token, 'delete_food', { id: 'nope' })
    ).json<{
      result: { isError?: boolean }
    }>()
    expect(bad.result.isError).toBe(true)
    let diary = await (await api('GET', '/api/diary')).json<{ entries: { kcal: number; meal: string }[] }>()
    expect(diary.entries).toMatchObject([{ kcal: 250, meal: 'dinner' }])
    await call(env, made.token, 'delete_food', { id: 'e1' })
    await call(env, made.token, 'delete_weight', { date: '2026-12-01' })
    diary = await (await api('GET', '/api/diary')).json<{ entries: { kcal: number; meal: string }[] }>()
    expect(diary.entries).toHaveLength(0)
    expect((await (await api('GET', '/api/diary')).json<{ weights: unknown[] }>()).weights).toHaveLength(0)
  })

  it('reject bad arguments without saving', async () => {
    const { env, api } = await setup()
    const made = await (await api('POST', '/api/mcp-token', { write: true })).json<{ token: string }>()
    const res = await (
      await call(env, made.token, 'log_weight', { date: 'nope', kg: 5 })
    ).json<{
      result: { isError?: boolean }
    }>()
    expect(res.result.isError).toBe(true)
    expect((await (await api('GET', '/api/diary')).json<{ weights: unknown[] }>()).weights).toHaveLength(0)
  })
})

describe('MCP', () => {
  it('needs a valid token', async () => {
    const { env } = await setup()
    expect((await fetchWorker(env, '/mcp', rpc('ping'))).status).toBe(401)
    expect((await fetchWorker(env, `/mcp/${'a'.repeat(64)}`, rpc('ping'))).status).toBe(401)
  })

  it('answers initialize, lists read-only tools, and reads the diary', async () => {
    const { env, api, sqlite } = await setup()
    sqlite
      .prepare('INSERT INTO research (pmid, added, data) VALUES (?, ?, ?)')
      .run('42', '2026-12-01', JSON.stringify(study))
    await api('POST', '/api/entries', {
      entries: [
        entry('e1', { date: '2026-12-01', name: 'Hummus', kcal: 300 }),
        entry('e2', { date: '2026-12-02', name: 'Rice' }),
      ],
    })
    await api('PUT', '/api/weights/2026-12-01', { kg: 70 })
    await api('PUT', '/api/profile', { profile })
    const token = await newToken(api)
    const path = `/mcp/${token}`

    const init = await (
      await fetchWorker(env, path, rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {} }))
    ).json<{
      id: number
      result: { protocolVersion: string; capabilities: { tools: unknown }; instructions: string }
    }>()
    expect(init).toMatchObject({ id: 1, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } })
    // A food's values come from Israeli data, not from USDA figures the model knows.
    expect(init.result.instructions).toContain('Tzameret')
    expect(init.result.instructions).toContain('not from USDA')
    expect((await fetchWorker(env, path, { jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202)

    const list = await (
      await fetchWorker(env, path, rpc('tools/list'))
    ).json<{
      result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] }
    }>()
    expect(list.result.tools.map((x) => x.name)).toEqual([
      'get_day',
      'get_period',
      'find_foods',
      'get_weights',
      'get_profile',
      'find_studies',
      'get_study',
    ])
    expect(list.result.tools.every((x) => x.annotations.readOnlyHint)).toBe(true)

    const call = async (name: string, args: unknown, headers?: Record<string, string>, at = path) => {
      const res = await (
        await fetchWorker(env, at, rpc('tools/call', { name, arguments: args }), headers)
      ).json<{
        result: { content: { text: string }[]; isError?: boolean }
      }>()
      return res.result
    }
    // No date: today in Israel. At 00:30 there it is still the 1st in UTC.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T22:30:00Z'))
    const day = JSON.parse((await call('get_day', {})).content[0]!.text)
    expect(day).toMatchObject({ date: '2026-12-02', meals: { lunch: [{ name: 'Rice', kcal: 200 }] } })
    const first = JSON.parse((await call('get_day', { date: '2026-12-01' })).content[0]!.text)
    expect(first.totals.kcal).toBe(300)

    const found = JSON.parse((await call('find_foods', { query: 'humm' })).content[0]!.text)
    expect(found).toEqual([expect.objectContaining({ date: '2026-12-01', name: 'Hummus' })])

    const period = JSON.parse((await call('get_period', { days: 7 })).content[0]!.text)
    expect(period).toMatchObject({ from: '2026-11-26', to: '2026-12-02', loggedDays: 2 })

    // The Bearer header works as well as the address.
    const weights = JSON.parse(
      (await call('get_weights', {}, { Authorization: `Bearer ${token}` }, '/mcp')).content[0]!.text,
    )
    expect(weights).toEqual([{ date: '2026-12-01', kg: 70, trendKg: 70 }])

    // The Research page's studies, the same for every account.
    const studies = JSON.parse((await call('find_studies', { query: 'creatine', topic: 'training' })).content[0]!.text)
    expect(studies).toMatchObject({ total: 1, studies: [{ pmid: '42', url: 'https://pubmed.ncbi.nlm.nih.gov/42/' }] })
    expect(JSON.parse((await call('get_study', { pmid: '42' })).content[0]!.text)).toMatchObject(study)
    expect((await call('get_study', { pmid: '7' })).isError).toBe(true)

    expect((await call('get_day', { date: 'yesterday' })).isError).toBe(true)
    vi.useRealTimers()
  })

  it('stops working once turned off or replaced', async () => {
    const { env, api } = await setup()
    const first = await newToken(api)
    expect(await (await api('GET', '/api/mcp-token')).json()).toMatchObject({ createdAt: expect.any(Number) })
    const second = await newToken(api)
    expect((await fetchWorker(env, `/mcp/${first}`, rpc('ping'))).status).toBe(401)
    expect((await fetchWorker(env, `/mcp/${second}`, rpc('ping'))).status).toBe(200)
    expect((await api('DELETE', '/api/mcp-token')).status).toBe(204)
    expect((await fetchWorker(env, `/mcp/${second}`, rpc('ping'))).status).toBe(401)
    expect(await (await api('GET', '/api/mcp-token')).json()).toEqual({ createdAt: null, write: false })
  })

  it('stores only a hash of the token', async () => {
    const { api, sqlite } = await setup()
    const token = await newToken(api)
    const rows = sqlite.prepare('SELECT token_hash FROM mcp_tokens').all()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.token_hash).not.toBe(token)
  })
})
