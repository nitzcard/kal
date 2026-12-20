import { describe, expect, it } from 'vite-plus/test'
import type { FoodEntry } from '../types'
import { dayReport, findFoods, rangeReport } from './insights'

const e = (id: string, over: Partial<FoodEntry>): FoodEntry => ({
  id,
  date: '2026-12-01',
  meal: 'lunch',
  name: 'Rice',
  source: 'manual',
  createdAt: Number(id.slice(1)),
  kcal: 200,
  protein: 4,
  carbs: 44,
  fat: 1,
  ...over,
})

const diary = {
  profile: null,
  weights: [
    { date: '2026-11-20', kg: 72 },
    { date: '2026-12-01', kg: 71 },
  ],
  entries: [
    e('e1', { date: '2026-11-28', kcal: 1800, name: 'Pasta', meal: 'dinner' }),
    e('e2', { date: '2026-12-01', name: 'Eggs', meal: 'breakfast', kcal: 150, protein: 12, fiber: 0 }),
    e('e3', { date: '2026-12-01', name: 'Hummus', kcal: 300, fiber: 6 }),
  ],
}

describe('dayReport', () => {
  it('lists the day by meal with totals and the week before', () => {
    const r = dayReport(diary, '2026-12-01')
    expect(r.totals).toEqual({
      kcal: 450,
      protein: 16,
      carbs: 88,
      fat: 2,
      fiber: 6,
      proteinGPerKg: 0.2,
      proteinMinMet: false,
    })
    expect(r.targets).toMatchObject({ proteinMinGPerKg: 1.6 })
    expect(r.targets.weightKg).toBeGreaterThan(71)
    expect(r.meals.breakfast).toEqual([{ id: 'e2', name: 'Eggs', kcal: 150, protein: 12, carbs: 44, fat: 1, fiber: 0 }])
    expect(r.meals.lunch?.map((f) => f.name)).toEqual(['Hummus'])
    expect(r.previous7Days).toMatchObject({ loggedDays: 1, dailyAverage: { kcal: 1800 } })
    expect(r.targets.tdee).toBeGreaterThan(0)
    expect(r.targets).not.toHaveProperty('kcal')
  })
})

describe('rangeReport', () => {
  it('summarises logged days, top foods and weight', () => {
    const r = rangeReport(diary, '2026-11-25', '2026-12-01')
    expect(r).toMatchObject({ daysInRange: 7, loggedDays: 2, dailyAverage: { kcal: 1125 } })
    expect(r.topFoodsByCalories[0]).toMatchObject({ name: 'Pasta', times: 1 })
    expect('days' in r && r.days).toHaveLength(2)
    expect(r.weight).toMatchObject({ weighIns: 1 })
    expect(r.dailyAverage).toMatchObject({ proteinGPerKg: expect.any(Number), proteinMinMet: false })
  })

  it('leaves protein per kg empty without a weigh-in', () => {
    const r = dayReport({ ...diary, weights: [] }, '2026-12-01')
    expect(r.totals).toMatchObject({ proteinGPerKg: null, proteinMinMet: null })
    expect(r.targets.weightKg).toBeNull()
  })

  it('switches to weekly rows for long ranges', () => {
    const entries = Array.from({ length: 200 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
      return e(`e${i}`, { date: d })
    })
    const r = rangeReport({ ...diary, entries }, '2026-01-01', '2026-07-19')
    expect('days' in r).toBe(false)
    expect('weeks' in r && r.weeks.length).toBe(29)
    expect('weeks' in r && r.weeks[0]).toMatchObject({ weekFrom: '2026-01-01', loggedDays: 7, kcal: 200 })
  })
})

describe('findFoods', () => {
  it('finds by part of the name, newest first', () => {
    expect(findFoods(diary, 'HUM')).toEqual([expect.objectContaining({ date: '2026-12-01', name: 'Hummus' })])
    expect(findFoods(diary, ' ')).toEqual([])
  })
})
