import { describe, expect, it } from 'vite-plus/test'
import { foodDensity } from './density'

describe('food density per gram', () => {
  it('gives calories per gram, and protein in 100 g against 10 g', () => {
    // Schnitzel, 175 g: 270 kcal and 25.7 g protein per 100 g.
    expect(foodDensity({ kcal: 472.5, protein: 45 }, 175)).toEqual({ kcal: 2.7, protein: 2.6 })
  })

  it('does not depend on the portion', () => {
    expect(foodDensity({ kcal: 165, protein: 31 }, 100)).toEqual(foodDensity({ kcal: 330, protein: 62 }, 200))
  })

  it('needs the weight, and shows protein only above ×1', () => {
    expect(foodDensity({ kcal: 100, protein: 10 }, 100)?.protein).toBeNull()
    expect(foodDensity({ kcal: 100, protein: 11 }, 100)?.protein).toBe(1.1)
    expect(foodDensity({ kcal: 100, protein: 5 }, undefined)).toBeNull()
    expect(foodDensity({ kcal: 100, protein: 5 }, 0)).toBeNull()
    expect(foodDensity({ kcal: 884, protein: 0 }, 100)).toEqual({ kcal: 8.8, protein: null })
  })
})
