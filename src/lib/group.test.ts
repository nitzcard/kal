import { describe, expect, it } from 'vite-plus/test'
import type { FoodEntry } from '../types'
import { groupSame } from './group'

const base = { date: '2026-12-12', meal: 'lunch', source: 'db', protein: 6, carbs: 1, fat: 5, fiber: 0 } as const
const egg = (id: string, createdAt: number, over: Partial<FoodEntry> = {}): FoodEntry => ({
  ...base,
  id,
  name: 'Egg',
  amount: '1 egg',
  kcal: 79,
  createdAt,
  ...over,
})

describe('groupSame', () => {
  it('folds copies of the same food into one, newest copy first, values added up', () => {
    const [g, ...rest] = groupSame([egg('a', 1), egg('b', 3), egg('c', 2)])
    expect(rest).toEqual([])
    expect(g).toMatchObject({ count: 3, entry: { id: 'b' }, total: { kcal: 237, protein: 18 } })
  })

  it('keeps a different amount, value or meal apart, in first-seen order', () => {
    const groups = groupSame([
      egg('a', 1),
      egg('b', 2, { amount: '2 eggs' }),
      egg('c', 3, { meal: 'dinner' }),
      egg('d', 4),
    ])
    expect(groups.map((g) => [g.entry.id, g.count])).toEqual([
      ['d', 2],
      ['b', 1],
      ['c', 1],
    ])
  })

  it('folds the same weight however the portion was written', () => {
    const pepper = { name: 'פלפל אדום, טרי', kcal: 13 }
    const groups = groupSame([
      egg('a', 1, { ...pepper, amount: "1 יחידה קטנה (43 ג')" }),
      egg('b', 2, { ...pepper, amount: '43 ג׳' }),
      egg('c', 3, { ...pepper, amount: '50 ג׳' }),
    ])
    expect(groups.map((g) => [g.entry.id, g.count])).toEqual([
      ['b', 2],
      ['c', 1],
    ])
  })
})
