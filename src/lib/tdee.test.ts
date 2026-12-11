import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import type { Profile, WeightEntry } from '../types'
import { goalWeight, type FoodEntry } from '../types'
import { addDays } from './date'
import { adaptiveTdee, bmr, computeTargets, KCAL_PER_KG, latestWeight, median, totalsByDay, weightTrend } from './tdee'

const TODAY = '2026-06-30'

const profile: Profile = {
  sex: 'male',
  birthYear: 1990,
  heightCm: 180,
  activity: 'sedentary',
  goal: 'maintain',
  rate: 0.5,
}

let seq = 0
const entry = (date: string, kcal: number, extra: Partial<FoodEntry> = {}): FoodEntry => ({
  id: String(seq++),
  date,
  meal: 'lunch',
  name: 'food',
  source: 'manual',
  createdAt: seq,
  kcal,
  protein: 0,
  carbs: 0,
  fat: 0,
  ...extra,
})

/** `days` consecutive days ending at TODAY, eating `kcal` daily and changing `kgPerDay`. */
function history(days: number, kcal: number, startKg: number, kgPerDay: number) {
  const entries: FoodEntry[] = []
  const weights: WeightEntry[] = []
  for (let i = 0; i < days; i++) {
    const d = addDays(TODAY, -(days - 1 - i))
    entries.push(entry(d, kcal))
    weights.push({ date: d, kg: startKg + kgPerDay * i })
  }
  return { entries, weights }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 5, 30, 12))
})
afterEach(() => vi.useRealTimers())

describe('median', () => {
  it('handles odd, even and empty lists without mutating input', () => {
    const xs = [3, 1, 2]
    expect(median(xs)).toBe(2)
    expect(xs).toEqual([3, 1, 2])
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBe(0)
  })
})

describe('bmr', () => {
  it('matches Mifflin–St Jeor', () => {
    // 10*80 + 6.25*180 - 5*36 + 5
    expect(bmr(profile, 80)).toBeCloseTo(1750)
    expect(bmr({ ...profile, sex: 'female' }, 80)).toBeCloseTo(1584)
  })

  it('uses the age on the given date, not today', () => {
    // born 1990: 26 in 2016, so 50 kcal more than at 36
    expect(bmr(profile, 80, '2016-03-01')).toBeCloseTo(1800)
    expect(computeTargets(profile, [], [{ date: '2016-03-01', kg: 80 }], '2016-03-01').bmr).toBeCloseTo(1800)
  })
})

describe('weightTrend', () => {
  it('starts at the first weigh-in and smooths toward later ones', () => {
    const t = weightTrend([
      { date: '2026-06-02', kg: 81 },
      { date: '2026-06-01', kg: 80 },
    ])
    expect(t.map((x) => x.date)).toEqual(['2026-06-01', '2026-06-02'])
    expect(t[0]!.trend).toBe(80)
    expect(t[1]!.trend).toBeCloseTo(80.1)
  })

  it('moves further after a longer gap', () => {
    const oneDay = weightTrend([
      { date: '2026-06-01', kg: 80 },
      { date: '2026-06-02', kg: 82 },
    ]).at(-1)!.trend
    const week = weightTrend([
      { date: '2026-06-01', kg: 80 },
      { date: '2026-06-08', kg: 82 },
    ]).at(-1)!.trend
    expect(week).toBeGreaterThan(oneDay)
  })

  it('is empty / undefined without data', () => {
    expect(weightTrend([])).toEqual([])
    expect(latestWeight([])).toBeUndefined()
  })
})

describe('totalsByDay', () => {
  it('sums macros per day and treats missing fiber as 0', () => {
    const m = totalsByDay([
      entry('2026-06-01', 100, { protein: 10, fiber: 2 }),
      entry('2026-06-01', 50, { protein: 5 }),
    ])
    expect(m.get('2026-06-01')).toMatchObject({ kcal: 150, protein: 15, fiber: 2 })
  })
})

describe('adaptiveTdee', () => {
  it('needs enough logged days and weigh-ins', () => {
    const { entries, weights } = history(5, 2500, 80, 0)
    expect(adaptiveTdee(entries, weights, TODAY)).toBeNull()
  })

  it('recovers TDEE from intake and weight slope', () => {
    // Losing 0.5 kg/week while eating 2500 → TDEE = 2500 + 0.5/7 * 7700 = 3050
    const { entries, weights } = history(40, 2500, 85, -0.5 / 7)
    const a = adaptiveTdee(entries, weights, TODAY)
    expect(a).not.toBeNull()
    expect(a!.tdee).toBeCloseTo(2500 + (0.5 / 7) * KCAL_PER_KG, 0)
    expect(a!.kgPerWeek).toBeCloseTo(-0.5, 5)
    expect(a!.confidence).toBeGreaterThan(0.9)
  })

  it('skips days logged at under half the usual intake', () => {
    const { entries, weights } = history(40, 2500, 80, 0)
    const partial = entries.map((e, i) => (i % 10 === 0 ? { ...e, kcal: 400 } : e))
    const a = adaptiveTdee(partial, weights, TODAY)!
    expect(a.skippedDays).toBeGreaterThan(0)
    expect(a.avgIntake).toBeCloseTo(2500)
  })
})

describe('computeTargets', () => {
  const weights = [{ date: TODAY, kg: 80 }]

  it('falls back to 2000 kcal without a profile', () => {
    const t = computeTargets(null, [], [], TODAY)
    expect(t).toMatchObject({ kcal: 2000, tdeeSource: 'default', protein: 0 })
  })

  it('uses the formula by default and protein g/kg', () => {
    const t = computeTargets(profile, [], weights, TODAY)
    expect(t.tdeeSource).toBe('formula')
    expect(t.kcal).toBe(Math.round(1750 * 1.2))
    expect(t.protein).toBeCloseTo(1.6 * 80)
  })

  it('applies the goal rate and the safety floor', () => {
    const lose = computeTargets({ ...profile, goal: 'lose', rate: 0.5 }, [], weights, TODAY)
    expect(lose.kcal).toBe(Math.round(1750 * 1.2 - (0.5 * KCAL_PER_KG) / 7))
    const aggressive = computeTargets({ ...profile, goal: 'lose', rate: 1.5 }, [], weights, TODAY)
    expect(aggressive).toMatchObject({ kcal: 1500, floored: true })
  })

  it('lets a custom target override everything', () => {
    const t = computeTargets({ ...profile, goal: 'lose', rate: 1.5, customCalories: 1400 }, [], weights, TODAY)
    expect(t).toMatchObject({ kcal: 1400, floored: false })
  })

  it('uses measured TDEE only when opted in and available', () => {
    const h = history(40, 2500, 85, -0.5 / 7)
    expect(computeTargets(profile, h.entries, h.weights, TODAY).tdeeSource).toBe('formula')
    const m = computeTargets({ ...profile, tdeeMode: 'measured' }, h.entries, h.weights, TODAY)
    expect(m.tdeeSource).toBe('adaptive')
    expect(m.tdee).toBeCloseTo(3050, 0)
    // Opted in but not enough data → formula
    expect(computeTargets({ ...profile, tdeeMode: 'measured' }, [], weights, TODAY).tdeeSource).toBe('formula')
  })
})

describe('default fiber target', () => {
  const small = {
    sex: 'male' as const,
    birthYear: 1996,
    heightCm: 164,
    activity: 'light' as const,
    goal: 'maintain' as const,
    rate: 0.5,
  }
  const weights = [{ date: '2026-06-01', kg: 60 }]

  it('is 14 g per 1,000 kcal of the calorie target', () => {
    const r = computeTargets(small, [], weights, '2026-06-01')
    expect(r.fiber).toBe(Math.round((14 * r.kcal) / 1000))
  })

  it('drops with a calorie deficit', () => {
    const keep = computeTargets(small, [], weights, '2026-06-01')
    const lose = computeTargets({ ...small, goal: 'lose' }, [], weights, '2026-06-01')
    expect(lose.fiber).toBeLessThan(keep.fiber)
  })

  it('yields to a manual minimum', () => {
    expect(computeTargets({ ...small, fiberMin: 33 }, [], weights, '2026-06-01').fiber).toBe(33)
  })
})

describe('goal weight', () => {
  it('is shown only when losing or gaining', () => {
    const p: Profile = { ...profile, targetWeightKg: 70 }
    expect(goalWeight({ ...p, goal: 'lose' })).toBe(70)
    expect(goalWeight({ ...p, goal: 'gain' })).toBe(70)
    expect(goalWeight({ ...p, goal: 'maintain' })).toBeUndefined()
  })
})
