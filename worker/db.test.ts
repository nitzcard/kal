// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test'
import * as db from './db'
import { entry, profile } from './test/fixtures'
import { memoryD1 } from './test/memoryD1'

describe('diary storage', () => {
  it('starts empty', async () => {
    const { d1 } = memoryD1()
    expect(await db.loadDiary(d1, 'a@x')).toEqual({ entries: [], weights: [], profile: null })
  })

  it('stores, updates and deletes entries, ordered by date then creation', async () => {
    const { d1 } = memoryD1()
    await db.putEntries(d1, 'a@x', [
      entry('late', { createdAt: 5 }),
      entry('early', { createdAt: 2 }),
      entry('prev', { date: '2026-11-30', createdAt: 9 }),
    ])
    await db.putEntries(d1, 'a@x', [entry('early', { createdAt: 2, name: 'Bread', fiber: 3 })])
    await db.deleteEntry(d1, 'a@x', 'late')
    expect((await db.loadDiary(d1, 'a@x')).entries).toEqual([
      entry('prev', { date: '2026-11-30', createdAt: 9 }),
      entry('early', { createdAt: 2, name: 'Bread', fiber: 3 }),
    ])
  })

  it('keeps one weigh-in per day, sorted', async () => {
    const { d1 } = memoryD1()
    await db.putWeight(d1, 'a@x', '2026-12-02', 70)
    await db.putWeight(d1, 'a@x', '2026-12-01', 71)
    await db.putWeight(d1, 'a@x', '2026-12-02', 69.5)
    await db.putWeight(d1, 'a@x', '2026-12-03', 69)
    await db.deleteWeight(d1, 'a@x', '2026-12-03')
    expect((await db.loadDiary(d1, 'a@x')).weights).toEqual([
      { date: '2026-12-01', kg: 71 },
      { date: '2026-12-02', kg: 69.5 },
    ])
  })

  it('keeps one note per day, sorted and trimmed; empty text deletes it', async () => {
    const { d1 } = memoryD1()
    await db.putNote(d1, 'a@x', '2026-12-02', 'Hungry all evening')
    await db.putNote(d1, 'a@x', '2026-12-01', '  רעב פחות היום \n')
    await db.putNote(d1, 'a@x', '2026-12-02', 'Hungry all evening, coped')
    await db.putNote(d1, 'a@x', '2026-12-03', 'gone soon')
    await db.putNote(d1, 'a@x', '2026-12-03', '  ')
    await db.putNote(d1, 'b@x', '2026-12-01', 'someone else')
    expect((await db.loadDiary(d1, 'a@x')).notes).toEqual([
      { date: '2026-12-01', text: 'רעב פחות היום' },
      { date: '2026-12-02', text: 'Hungry all evening, coped' },
    ])
  })

  it('stores the profile', async () => {
    const { d1 } = memoryD1()
    await db.putProfile(d1, 'a@x', profile)
    await db.putProfile(d1, 'a@x', { ...profile, goal: 'gain' })
    expect((await db.loadDiary(d1, 'a@x')).profile).toEqual({ ...profile, goal: 'gain' })
  })

  it('keeps users apart', async () => {
    const { d1 } = memoryD1()
    await db.putEntries(d1, 'a@x', [entry('e1')])
    await db.putEntries(d1, 'b@x', [entry('e1', { name: 'Bread' })])
    await db.putWeight(d1, 'a@x', '2026-12-01', 70)
    await db.putProfile(d1, 'a@x', profile)
    await db.deleteEntry(d1, 'b@x', 'e1')
    expect(await db.loadDiary(d1, 'a@x')).toEqual({
      entries: [entry('e1')],
      weights: [{ date: '2026-12-01', kg: 70 }],
      profile,
    })
    expect(await db.loadDiary(d1, 'b@x')).toEqual({ entries: [], weights: [], profile: null })
  })

  it('import replace: the stored diary becomes exactly the import', async () => {
    const { d1 } = memoryD1()
    await db.putEntries(d1, 'a@x', [entry('old')])
    await db.putWeight(d1, 'a@x', '2026-11-01', 80)
    await db.putProfile(d1, 'a@x', profile)
    await db.importDiary(
      d1,
      'a@x',
      { entries: [entry('new')], weights: [{ date: '2026-12-01', kg: 70 }], profile: null },
      'replace',
    )
    expect(await db.loadDiary(d1, 'a@x')).toEqual({
      entries: [entry('new')],
      weights: [{ date: '2026-12-01', kg: 70 }],
      profile: null,
    })
  })

  it('import merge: adds rows and keeps a stored profile', async () => {
    const { d1 } = memoryD1()
    await db.putEntries(d1, 'a@x', [entry('kept')])
    await db.putProfile(d1, 'a@x', profile)
    await db.importDiary(
      d1,
      'a@x',
      { entries: [entry('added', { createdAt: 2 })], weights: [], profile: { ...profile, goal: 'gain' } },
      'merge',
    )
    expect(await db.loadDiary(d1, 'a@x')).toEqual({
      entries: [entry('kept'), entry('added', { createdAt: 2 })],
      weights: [],
      profile,
    })
    await db.importDiary(d1, 'b@x', { entries: [], weights: [], profile }, 'merge')
    expect((await db.loadDiary(d1, 'b@x')).profile).toEqual(profile)
  })

  it('imports a large diary across several statements', async () => {
    const { d1 } = memoryD1()
    const entries = Array.from({ length: 2500 }, (_, i) => entry(`e${i}`, { createdAt: i }))
    await db.importDiary(d1, 'a@x', { entries, weights: [], profile: null }, 'replace')
    expect((await db.loadDiary(d1, 'a@x')).entries).toHaveLength(2500)
  })

  it('skips a corrupt stored row instead of failing to load', async () => {
    const { d1, sqlite } = memoryD1()
    await db.putEntries(d1, 'a@x', [entry('e1'), entry('e2')])
    sqlite.exec(`UPDATE entries SET data = '{"id":"e1"}' WHERE id = 'e1'`)
    expect((await db.loadDiary(d1, 'a@x')).entries).toEqual([entry('e2')])
  })
})

describe('saved foods', () => {
  const food = { id: 'f1', name: 'Granola', grams: 40, createdAt: 1, kcal: 180, protein: 4, carbs: 26, fat: 7 }

  it('saves, updates, removes, and keeps them through an import that has none', async () => {
    const { d1 } = memoryD1()
    await db.putFood(d1, 'a@x', food)
    await db.putFood(d1, 'a@x', { ...food, kcal: 190 })
    await db.importDiary(d1, 'a@x', { entries: [], weights: [], profile: null }, 'replace')
    expect((await db.loadDiary(d1, 'a@x')).foods).toEqual([{ ...food, kcal: 190 }])
    expect((await db.loadDiary(d1, 'b@x')).foods).toBeUndefined()
    await db.deleteFood(d1, 'a@x', 'f1')
    expect((await db.loadDiary(d1, 'a@x')).foods).toBeUndefined()
  })
})
