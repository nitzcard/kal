import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { LEGACY_DIARY_KEY, sanitizePersisted, savesSettled, STORAGE_KEY, useStore } from './store'
import { uid } from './lib/uid'
import { fakeServer } from './test/fakeServer'
import type { FoodEntry, Profile } from './types'

const egg = (id = 'a', over: Partial<FoodEntry> = {}): FoodEntry => ({
  id,
  date: '2026-06-01',
  meal: 'lunch',
  name: 'Egg',
  source: 'manual',
  createdAt: 1,
  kcal: 70,
  protein: 6,
  carbs: 0,
  fat: 5,
  ...over,
})
const profile: Profile = { sex: 'male', birthYear: 1990, heightCm: 180, activity: 'light', goal: 'maintain', rate: 0 }

beforeEach(async () => {
  await savesSettled()
  localStorage.clear()
  useStore.setState({
    entries: [],
    weights: [],
    notes: [],
    profile: null,
    status: 'loading',
    user: null,
    saveErrors: 0,
  })
})

describe('sanitizePersisted', () => {
  it('returns defaults for garbage', () => {
    for (const junk of [null, undefined, 'x', 42, { entries: 'x', settings: { lang: 'fr' } }]) {
      const s = sanitizePersisted(junk)
      expect(s.entries).toEqual([])
      expect(s.profile).toBeNull()
      expect(['en', 'he']).toContain(s.settings.lang)
      expect(s.settings.keys).toEqual({ anthropic: '', openai: '', gemini: '', vercel: '' })
    }
  })

  it('keeps valid rows and settings, drops broken ones', () => {
    const s = sanitizePersisted({
      entries: [
        {
          id: 'a',
          date: '2026-06-01',
          meal: 'lunch',
          name: 'Egg',
          source: 'ai',
          createdAt: 1,
          kcal: 70,
          protein: 6,
          carbs: 0,
          fat: 5,
        },
        { id: 'b' },
      ],
      weights: [
        { date: '2026-06-02', kg: 70 },
        { date: '2026-06-01', kg: 71 },
      ],
      settings: { lang: 'he', provider: 'anthropic', keys: { anthropic: 'sk-ant' } },
    })
    expect(s.entries).toHaveLength(1)
    expect(s.weights.map((w) => w.date)).toEqual(['2026-06-01', '2026-06-02'])
    expect(s.settings).toMatchObject({
      lang: 'he',
      provider: 'anthropic',
      keys: { anthropic: 'sk-ant', openai: '' },
    })
    expect(s.settings.models.anthropic).toBe('claude-opus-5-5')
  })
})

describe('store actions', () => {
  it('keeps one weigh-in per day, sorted', () => {
    const { setWeight } = useStore.getState()
    setWeight('2026-06-02', 70)
    setWeight('2026-06-01', 71)
    setWeight('2026-06-02', 69.5)
    expect(useStore.getState().weights).toEqual([
      { date: '2026-06-01', kg: 71 },
      { date: '2026-06-02', kg: 69.5 },
    ])
  })

  it('never lets an update change an entry id', () => {
    const e = {
      id: 'a',
      date: '2026-06-01',
      meal: 'lunch' as const,
      name: 'Egg',
      source: 'manual' as const,
      createdAt: 1,
      kcal: 70,
      protein: 6,
      carbs: 0,
      fat: 5,
    }
    useStore.getState().addEntries([e])
    // A patch carrying an id (e.g. spread from another entry) must not re-key the entry.
    const patch = { id: 'z', kcal: 80 }
    useStore.getState().updateEntry('a', patch)
    expect(useStore.getState().entries[0]).toMatchObject({ id: 'a', kcal: 80 })
  })

  it('generates unique ids', () => {
    expect(new Set(Array.from({ length: 100 }, uid)).size).toBe(100)
  })
})

describe('loading from the server', () => {
  it('loads the diary and who is signed in', async () => {
    fakeServer({ entries: [egg()], weights: [{ date: '2026-06-01', kg: 70 }], profile })
    await useStore.getState().load()
    expect(useStore.getState()).toMatchObject({
      status: 'ready',
      user: 'me',
      entries: [egg()],
      weights: [{ date: '2026-06-01', kg: 70 }],
      profile,
    })
  })

  it.each([
    ['signedOut', () => new Response(null, { status: 401 })],
    ['unreachable', () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })],
    ['unreachable', () => new Response(null, { status: 404 })],
    ['error', () => new Response(null, { status: 500 })],
  ] as const)('reports %s', async (status, res) => {
    fakeServer().intercept(() => res())
    await useStore.getState().load()
    expect(useStore.getState().status).toBe(status)
  })

  it('reports unreachable when the request fails', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await useStore.getState().load()
    expect(useStore.getState().status).toBe('unreachable')
  })

  it('keeps the diary on screen when a refresh fails, unless signed out', async () => {
    const server = fakeServer({ entries: [egg()] })
    await useStore.getState().load()
    let res = new Response(null, { status: 500 })
    server.intercept(() => res)
    await useStore.getState().load()
    expect(useStore.getState()).toMatchObject({ status: 'ready', entries: [egg()] })
    res = new Response(null, { status: 401 })
    await useStore.getState().load()
    expect(useStore.getState().status).toBe('signedOut')
  })
})

describe('saving to the server', () => {
  it('saves each edit, in order', async () => {
    const server = fakeServer()
    const s = useStore.getState()
    s.addEntries([egg('a'), egg('b')])
    s.updateEntry('a', { kcal: 80 })
    s.deleteEntry('b')
    s.setWeight('2026-06-01', 70)
    s.deleteWeight('2026-06-01')
    s.setWeight('2026-06-02', 71)
    s.setProfile(profile)
    await savesSettled()
    expect(server.calls).toEqual([
      'POST /api/entries',
      'POST /api/entries',
      'DELETE /api/entries/b',
      'PUT /api/weights/2026-06-01',
      'DELETE /api/weights/2026-06-01',
      'PUT /api/weights/2026-06-02',
      'PUT /api/profile',
    ])
    expect(server).toMatchObject({
      entries: [egg('a', { kcal: 80 })],
      weights: [{ date: '2026-06-02', kg: 71 }],
      profile,
    })
  })

  it('saves the thoughts for a day, skips unchanged text and removes empty text', async () => {
    const server = fakeServer({ notes: [{ date: '2026-06-01', text: 'Hungry' }] })
    await useStore.getState().load()
    expect(useStore.getState().notes).toEqual([{ date: '2026-06-01', text: 'Hungry' }])
    const s = useStore.getState()
    s.setNote('2026-06-02', '  Less hungry, coped  ')
    s.setNote('2026-06-02', 'Less hungry, coped')
    s.setNote('2026-06-01', '')
    await savesSettled()
    expect(server.calls.filter((c) => c.includes('/api/notes/'))).toEqual([
      'PUT /api/notes/2026-06-02',
      'PUT /api/notes/2026-06-01',
    ])
    expect(server.notes).toEqual([{ date: '2026-06-02', text: 'Less hungry, coped' }])
    expect(useStore.getState().notes).toEqual([{ date: '2026-06-02', text: 'Less hungry, coped' }])
  })

  it('sends a large add in chunks the server accepts', async () => {
    const server = fakeServer()
    useStore.getState().addEntries(Array.from({ length: 450 }, (_, i) => egg(`e${i}`)))
    await savesSettled()
    expect(server.calls).toEqual(['POST /api/entries', 'POST /api/entries', 'POST /api/entries'])
    expect(server.entries).toHaveLength(450)
  })

  it('import and reset replace the stored diary', async () => {
    const server = fakeServer({ entries: [egg('old')], profile })
    useStore.getState().importData({ entries: [egg('new')], weights: [{ date: '2026-06-01', kg: 70 }], profile: null })
    await savesSettled()
    expect(server).toMatchObject({ entries: [egg('new')], weights: [{ date: '2026-06-01', kg: 70 }], profile: null })
    useStore.getState().resetData()
    await savesSettled()
    expect(server).toMatchObject({ entries: [], weights: [], profile: null })
  })

  it('reloads from the server and counts the error when a save fails', async () => {
    const server = fakeServer({ entries: [egg('kept')] })
    await useStore.getState().load()
    server.intercept((method) => (method === 'POST' ? new Response(null, { status: 500 }) : undefined))
    useStore.getState().addEntries([egg('lost')])
    expect(useStore.getState().entries.map((e) => e.id)).toEqual(['kept', 'lost'])
    await savesSettled()
    await vi.waitFor(() => expect(useStore.getState().entries.map((e) => e.id)).toEqual(['kept']))
    expect(useStore.getState().saveErrors).toBe(1)
  })

  it('keeps edits made offline and saves them once back online', async () => {
    const server = fakeServer({ entries: [egg('kept')] })
    await useStore.getState().load()
    let online = false
    server.intercept((method) => {
      if (!online && method !== 'GET') throw new TypeError('Failed to fetch')
      return undefined
    })
    useStore.getState().addEntries([egg('offline')])
    useStore.getState().updateEntry('offline', { kcal: 90 })
    await vi.waitFor(() => expect(server.calls).toContain('POST /api/entries'))
    expect(useStore.getState().entries.map((e) => e.id)).toEqual(['kept', 'offline'])
    online = true
    await new Promise((resolve) => setTimeout(resolve, 20)) // let the failed try settle into its pause
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(server.entries.find((e) => e.id === 'offline')?.kcal).toBe(90))
    await savesSettled()
    expect(useStore.getState().entries.map((e) => e.id)).toEqual(['kept', 'offline'])
    expect(useStore.getState().saveErrors).toBe(0)
  })

  it('sends edits kept from before the app was closed, then shows the diary', async () => {
    const server = fakeServer()
    localStorage.setItem(
      'kal-pending-saves',
      JSON.stringify([{ method: 'POST', path: '/api/entries', body: { entries: [egg('saved later')] }, user: 'me' }]),
    )
    // The line is read when the store starts, so start a fresh one.
    vi.resetModules()
    const fresh = await import('./store')
    await fresh.useStore.getState().load()
    await vi.waitFor(() => expect(fresh.useStore.getState().status).toBe('ready'))
    expect(server.calls).toEqual(['GET /api/diary', 'POST /api/entries', 'GET /api/diary'])
    expect(fresh.useStore.getState().entries.map((e) => e.id)).toEqual(['saved later'])
  })

  it('a failed save after the session expired asks to sign in', async () => {
    fakeServer().intercept((method) => (method === 'PUT' ? new Response(null, { status: 401 }) : undefined))
    useStore.setState({ status: 'ready' })
    useStore.getState().setWeight('2026-06-01', 70)
    await savesSettled()
    expect(useStore.getState().status).toBe('signedOut')
  })

  it('a reload asked for during saves waits for them', async () => {
    const server = fakeServer({ entries: [egg('a')] })
    await useStore.getState().load()
    useStore.getState().deleteEntry('a')
    const reload = useStore.getState().load()
    await reload
    // The stale diary (still holding "a") must not have been loaded over the pending delete.
    expect(useStore.getState().entries).toEqual([])
    await savesSettled()
    // …and runs once they're done.
    await vi.waitFor(() => expect(server.calls).toEqual(['GET /api/diary', 'DELETE /api/entries/a', 'GET /api/diary']))
    expect(useStore.getState().entries).toEqual([])
  })
})

describe('loads racing saves', () => {
  /** Hold GET /api/diary until released, answering with the server's diary as it was when the GET arrived. */
  function slowDiary(server: ReturnType<typeof fakeServer>) {
    const release: (() => void)[] = []
    server.intercept((method, path) => {
      if (method !== 'GET' || path !== '/api/diary') return undefined
      const snapshot = Response.json({ user: server.user, entries: server.entries, weights: [], profile: null })
      // A Response can't be delayed from here, so hand back one whose body waits for release().
      return new Response(
        new ReadableStream({
          async start(c) {
            await new Promise<void>((r) => release.push(r))
            c.enqueue(new Uint8Array(await snapshot.arrayBuffer()))
            c.close()
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      )
    })
    return () => release.splice(0).forEach((r) => r())
  }

  it('an edit saved while a refresh was in flight is not undone by it', async () => {
    const server = fakeServer({ entries: [egg('a')] })
    await useStore.getState().load()
    const release = slowDiary(server)
    const refresh = useStore.getState().load()
    useStore.getState().addEntries([egg('b', { createdAt: 2 })])
    await savesSettled()
    release()
    await vi.waitFor(() => expect(server.calls.filter((c) => c === 'GET /api/diary')).toHaveLength(3))
    release()
    await refresh
    await vi.waitFor(() => expect(useStore.getState().entries.map((e) => e.id)).toEqual(['a', 'b']))
  })

  it('only the latest of two overlapping loads applies', async () => {
    const server = fakeServer({ entries: [egg('a')] })
    const release = slowDiary(server)
    const first = useStore.getState().load()
    server.entries = []
    const second = useStore.getState().load()
    await vi.waitFor(() => expect(server.calls).toEqual(['GET /api/diary', 'GET /api/diary']))
    release()
    await Promise.all([first, second])
    expect(useStore.getState().entries).toEqual([])
  })
})

describe('browser storage', () => {
  it('keeps only settings, never the diary', async () => {
    useStore.getState().setWeight('2026-06-01', 70)
    useStore.getState().addEntries([egg()])
    useStore.getState().setSettings({ theme: 'dark' })
    await savesSettled()
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(Object.keys(raw.state)).toEqual(['settings'])
    expect(raw.state.settings.theme).toBe('dark')
  })

  it('uploads a diary saved by the old local-only version once, then forgets it', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: {
          entries: [egg('local')],
          weights: [{ date: '2026-06-01', kg: 70 }],
          profile,
          settings: { lang: 'en' },
        },
        version: 1,
      }),
    )
    await useStore.persist.rehydrate()
    expect(useStore.getState().settings.lang).toBe('en')
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}').state).not.toHaveProperty('entries')
    expect(localStorage.getItem(LEGACY_DIARY_KEY)).not.toBeNull()

    const server = fakeServer({ entries: [egg('remote', { createdAt: 2 })] })
    await useStore.getState().load()
    expect(server.calls).toEqual(['POST /api/import', 'GET /api/diary', 'PUT /api/settings'])
    expect(useStore.getState().entries.map((e) => e.id)).toEqual(['remote', 'local'])
    expect(useStore.getState().weights).toEqual([{ date: '2026-06-01', kg: 70 }])
    expect(localStorage.getItem(LEGACY_DIARY_KEY)).toBeNull()

    await useStore.getState().load()
    expect(server.calls).toEqual(['POST /api/import', 'GET /api/diary', 'PUT /api/settings', 'GET /api/diary'])
  })

  it('keeps the old local diary for later when its upload fails', async () => {
    localStorage.setItem(LEGACY_DIARY_KEY, JSON.stringify({ entries: [egg()], weights: [], profile: null }))
    fakeServer().intercept(() => new Response(null, { status: 401 }))
    await useStore.getState().load()
    expect(useStore.getState().status).toBe('signedOut')
    expect(localStorage.getItem(LEGACY_DIARY_KEY)).not.toBeNull()
  })
})
