import { describe, expect, it } from 'vite-plus/test'
import type { FoodEntry, Meal } from '../types'
import { usualFoods } from './usual'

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

describe('usualFoods', () => {
  it('ranks this meal first, then how often, and leads with saved foods not logged yet', () => {
    const entries = [entry('Rice', 'lunch', 1), entry('Egg', 'breakfast', 2), entry('Egg', 'breakfast', 3)]
    const saved = [{ id: 's', name: 'Granola', kcal: 180, protein: 4, carbs: 26, fat: 7, createdAt: 1 }]
    expect(usualFoods(entries, saved, 'lunch').map((f) => f.name)).toEqual(['Granola', 'Rice', 'Egg'])
    expect(usualFoods(entries, [], 'dinner').map((f) => f.name)).toEqual(['Egg', 'Rice'])
  })
})
