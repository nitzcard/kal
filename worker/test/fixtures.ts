import type { FoodEntry, Profile } from '../../src/types'

export const entry = (id: string, over: Partial<FoodEntry> = {}): FoodEntry => ({
  id,
  date: '2026-12-01',
  meal: 'lunch',
  name: 'Rice',
  source: 'manual',
  createdAt: 1,
  kcal: 200,
  protein: 4,
  carbs: 44,
  fat: 1,
  ...over,
})
export const profile: Profile = {
  sex: 'female',
  birthYear: 1990,
  heightCm: 165,
  activity: 'light',
  goal: 'lose',
  rate: 0.5,
}
