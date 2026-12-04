import { describe, expect, it } from 'vite-plus/test'
import { parseBackup, profileSchema } from './schema'

const entry = {
  id: 'a',
  date: '2026-06-01',
  meal: 'lunch',
  name: 'Egg',
  source: 'manual',
  createdAt: 1,
  kcal: 70,
  protein: 6,
  carbs: 0,
  fat: 5,
}
const profile = {
  sex: 'female',
  birthYear: 1990,
  heightCm: 165,
  activity: 'light',
  goal: 'lose',
  rate: 0.5,
}

describe('parseBackup', () => {
  it('accepts a valid backup and strips unknown keys', () => {
    const b = parseBackup({
      app: 'calorie-diary',
      entries: [entry],
      weights: [{ date: '2026-06-01', kg: 70 }],
      profile: { ...profile, fatPct: 30 },
    })
    expect(b.entries).toHaveLength(1)
    expect(b.profile).not.toHaveProperty('fatPct')
    expect(b.dropped).toBe(0)
  })

  it('drops invalid rows, dedupes, and counts what was skipped', () => {
    const b = parseBackup({
      entries: [
        entry,
        { ...entry },
        { ...entry, id: 'b', kcal: -1 },
        { ...entry, id: 'c', date: '2026-13-01' },
        'junk',
      ],
      weights: [
        { date: '2026-06-01', kg: 70 },
        { date: '2026-06-01', kg: 71 },
        { date: '2026-06-02', kg: 5 },
      ],
    })
    expect(b.entries.map((e) => e.id)).toEqual(['a'])
    expect(b.weights).toEqual([{ date: '2026-06-01', kg: 71 }])
    expect(b.dropped).toBe(4)
    expect(b.profile).toBeNull()
  })

  it('rejects files that are not a backup', () => {
    expect(() => parseBackup(null)).toThrow()
    expect(() => parseBackup({ entries: 'x', weights: [] })).toThrow()
    expect(() => parseBackup({ entries: ['junk'], weights: [] })).toThrow()
  })

  it('keeps old entries without fiber and unknown sources', () => {
    const b = parseBackup({ entries: [{ ...entry, source: 'legacy' }], weights: [] })
    expect(b.entries[0]).toMatchObject({ source: 'manual' })
    expect(b.entries[0]?.fiber).toBeUndefined()
  })
})

describe('profileSchema', () => {
  it('drops a bad optional field instead of the whole profile', () => {
    const r = profileSchema.parse({ ...profile, customCalories: 50, proteinPerKg: 'x' })
    expect(r.customCalories).toBeUndefined()
    expect(r.proteinPerKg).toBeUndefined()
    expect(r.sex).toBe('female')
  })

  it('rejects impossible required fields', () => {
    expect(profileSchema.safeParse({ ...profile, rate: -1 }).success).toBe(false)
    expect(profileSchema.safeParse({ ...profile, heightCm: 20 }).success).toBe(false)
  })
})
