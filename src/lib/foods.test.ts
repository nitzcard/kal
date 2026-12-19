import { describe, expect, it } from 'vite-plus/test'
import { FOODS } from './foods'

describe('built-in foods', () => {
  it("has calories that agree with each food's macros (4/4/9 kcal per g, fiber counted or not)", () => {
    const off = FOODS.filter((f) => !/beer|wine/i.test(f.en)).filter((f) => {
      const high = 4 * f.protein + 4 * f.carbs + 9 * f.fat
      const low = high - 4 * f.fiber
      return f.kcal < low * 0.9 || f.kcal > high * 1.1
    })
    expect(off.map((f) => f.en)).toEqual([])
  })

  it('has fried chicken schnitzel as the Ministry of Health lists it (Tzameret 818)', () => {
    expect(FOODS.find((f) => f.he === 'שניצל מטוגן')).toMatchObject({ kcal: 270, protein: 25.7, carbs: 18.3, fat: 9.3 })
  })
})
