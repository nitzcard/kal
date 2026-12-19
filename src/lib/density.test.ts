import { describe, expect, it } from 'vite-plus/test'
import { densityRatio } from './density'

describe('protein and fiber density', () => {
  it('is ×1 at 10 g protein or 1.4 g fiber per 100 kcal', () => {
    expect(densityRatio({ kcal: 100, protein: 10, fiber: 1.4 }, 'protein')).toBe(1)
    expect(densityRatio({ kcal: 100, protein: 10, fiber: 1.4 }, 'fiber')).toBe(1)
  })

  it('does not depend on the portion', () => {
    const chicken = { kcal: 165, protein: 31, fiber: 0 }
    const twice = { kcal: 330, protein: 62, fiber: 0 }
    expect(densityRatio(chicken, 'protein')).toBe(1.9)
    expect(densityRatio(twice, 'protein')).toBe(1.9)
  })

  it('rounds to whole numbers from 10 up', () => {
    expect(densityRatio({ kcal: 20, protein: 0, fiber: 7 }, 'fiber')).toBe(25)
  })

  it('is null for unknown fiber, zero, or almost no calories', () => {
    expect(densityRatio({ kcal: 100, protein: 3 }, 'fiber')).toBeNull()
    expect(densityRatio({ kcal: 884, protein: 0, fiber: 0 }, 'protein')).toBeNull()
    expect(densityRatio({ kcal: 2, protein: 0.3, fiber: 0 }, 'protein')).toBeNull()
  })
})
