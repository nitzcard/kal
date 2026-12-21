import { describe, expect, it } from 'vite-plus/test'
import type { FoodEntry, Meal } from '../types'
import { foodHistory, gramsIn, historyKey } from './history'

const entry = (name: string, meal: Meal, createdAt: number): FoodEntry => ({
  id: `${createdAt}`,
  date: '2026-12-04',
  meal,
  name,
  amount: '100 g',
  kcal: 100,
  protein: 1,
  carbs: 1,
  fat: 1,
  source: 'db',
  createdAt,
})

describe('gramsIn', () => {
  it.each([
    ['250 g', 250],
    ['1,5 g', 1.5],
    ['1,250 גרם', 1250],
    ['1 tub (250 g)', 250],
    ['2 eggs', undefined],
  ])('%s', (amount, grams) => {
    expect(gramsIn(amount)).toBe(grams)
  })
})

describe('foodHistory', () => {
  it('ranks this meal first, then how often', () => {
    const entries = [entry('Rice', 'lunch', 1), entry('Egg', 'breakfast', 2), entry('Egg', 'breakfast', 3)]
    expect(foodHistory(entries, 'lunch').map((f) => f.name)).toEqual(['Rice', 'Egg'])
    expect(foodHistory(entries, 'dinner').map((f) => f.name)).toEqual(['Egg', 'Rice'])
    expect(foodHistory(entries, 'dinner')[0]).toMatchObject({ id: '3', count: 2 })
  })

  it('hides a row until the food is logged again', () => {
    const entries = [entry('Rice', 'lunch', 1), entry('Egg', 'lunch', 2)]
    const hidden = { [historyKey(entries[0]!)]: 5 }
    expect(foodHistory(entries, 'lunch', hidden).map((f) => f.name)).toEqual(['Egg'])
    expect(foodHistory([...entries, entry('Rice', 'lunch', 9)], 'lunch', hidden).map((f) => f.name)).toContain('Rice')
  })

  it('shows one row per food, however it was logged', () => {
    const a = { ...entry('Peanut butter', 'lunch', 1), amount: '30 g, spread', kcal: 176 }
    const b = { ...entry('peanut butter', 'lunch', 2), amount: '16 g', kcal: 94 }
    const rows = foodHistory([a, b], 'lunch')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: '2', amount: '16 g', count: 2 })
  })
})
