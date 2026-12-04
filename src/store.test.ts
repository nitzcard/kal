import { beforeEach, describe, expect, it } from 'vite-plus/test'
import { sanitizePersisted, STORAGE_KEY, uid, useStore } from './store'

beforeEach(() => {
  localStorage.clear()
  useStore.setState({ entries: [], weights: [], profile: null })
})

describe('sanitizePersisted', () => {
  it('returns defaults for garbage', () => {
    for (const junk of [null, undefined, 'x', 42, { entries: 'x', settings: { lang: 'fr' } }]) {
      const s = sanitizePersisted(junk)
      expect(s.entries).toEqual([])
      expect(s.profile).toBeNull()
      expect(['en', 'he']).toContain(s.settings.lang)
      expect(s.settings.keys).toEqual({ anthropic: '', openai: '', gemini: '' })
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

  it('persists to localStorage', () => {
    useStore.getState().setWeight('2026-06-01', 70)
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    expect(raw.state.weights).toEqual([{ date: '2026-06-01', kg: 70 }])
    expect(raw.state).not.toHaveProperty('setWeight')
  })

  it('generates unique ids', () => {
    expect(new Set(Array.from({ length: 100 }, uid)).size).toBe(100)
  })
})
