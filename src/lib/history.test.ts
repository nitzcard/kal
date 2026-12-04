import { describe, expect, it } from 'vite-plus/test'
import type { FoodEntry, Meal } from '../types'
import { foodHistory } from './history'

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

describe('foodHistory', () => {
  it('ranks this meal first, then how often', () => {
    const entries = [entry('Rice', 'lunch', 1), entry('Egg', 'breakfast', 2), entry('Egg', 'breakfast', 3)]
    expect(foodHistory(entries, 'lunch').map((f) => f.name)).toEqual(['Rice', 'Egg'])
    expect(foodHistory(entries, 'dinner').map((f) => f.name)).toEqual(['Egg', 'Rice'])
    expect(foodHistory(entries, 'dinner')[0]).toMatchObject({ id: '3', count: 2 })
  })
})
