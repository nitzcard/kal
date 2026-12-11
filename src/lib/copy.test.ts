import { describe, expect, it } from 'vite-plus/test'
import type { FoodEntry } from '../types'
import { copyEntries } from './copy'

const entry = (id: string, createdAt: number, meal: FoodEntry['meal'] = 'breakfast'): FoodEntry => ({
  id,
  date: '2026-06-01',
  meal,
  name: id,
  amount: '100 g',
  kcal: 100,
  protein: 10,
  carbs: 5,
  fat: 2,
  fiber: 1,
  source: 'db',
  createdAt,
})

describe('copyEntries', () => {
  it('copies to another day with new ids, keeping macros, meals and order', () => {
    const out = copyEntries([entry('b', 20, 'lunch'), entry('a', 10)], '2026-06-05', undefined, 1000)
    expect(out.map((e) => [e.name, e.meal, e.date, e.createdAt])).toEqual([
      ['a', 'breakfast', '2026-06-05', 1000],
      ['b', 'lunch', '2026-06-05', 1001],
    ])
    expect(out.every((e) => e.id !== 'a' && e.id !== 'b')).toBe(true)
    expect(new Set(out.map((e) => e.id)).size).toBe(2)
    expect(out[0]).toMatchObject({ kcal: 100, protein: 10, carbs: 5, fat: 2, fiber: 1, amount: '100 g', source: 'db' })
  })

  it('moves every copy into the meal asked for', () => {
    const out = copyEntries([entry('a', 1), entry('b', 2, 'snack')], '2026-06-05', 'dinner')
    expect(out.map((e) => e.meal)).toEqual(['dinner', 'dinner'])
  })

  it('leaves the originals untouched', () => {
    const src = [entry('a', 1)]
    copyEntries(src, '2026-06-05', 'dinner')
    expect(src[0]).toMatchObject({ id: 'a', date: '2026-06-01', meal: 'breakfast' })
  })
})
