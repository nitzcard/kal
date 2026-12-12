import { describe, expect, it } from 'vite-plus/test'
import { meetsProteinMin, proteinMinPerKg, proteinPerKg } from './protein'
import { computeTargets } from './tdee'
import type { Profile } from '../types'

describe('protein per kg', () => {
  it('uses the profile minimum, else 1.6', () => {
    expect(proteinMinPerKg(null)).toBe(1.6)
    expect(proteinMinPerKg({})).toBe(1.6)
    expect(proteinMinPerKg({ proteinPerKg: 2 })).toBe(2)
  })

  it('divides grams by body weight to one decimal, null without a weight', () => {
    expect(proteinPerKg(136, 80)).toBe(1.7)
    expect(proteinPerKg(100, undefined)).toBeNull()
    expect(proteinPerKg(100, 0)).toBeNull()
  })

  it('meets the minimum at the shown decimal', () => {
    expect(meetsProteinMin(1.6, 1.6)).toBe(true)
    expect(meetsProteinMin(1.5, 1.6)).toBe(false)
    expect(meetsProteinMin(null, 1.6)).toBe(false)
  })

  it('feeds the protein target and the weight it uses', () => {
    const profile: Profile = {
      sex: 'male',
      birthYear: 1990,
      heightCm: 180,
      activity: 'moderate',
      goal: 'maintain',
      rate: 0,
    }
    const t = computeTargets(profile, [], [{ date: '2026-12-01', kg: 80 }], '2026-12-01')
    expect(t.weightKg).toBe(80)
    expect(t.proteinPerKg).toBe(1.6)
    expect(t.protein).toBe(128)
    const none = computeTargets(null, [], [], '2026-12-01')
    expect(none.weightKg).toBeUndefined()
  })
})
