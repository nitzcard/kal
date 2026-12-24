import { describe, expect, it } from 'vite-plus/test'
import { kcalPerGram, proteinPer100Kcal } from './density'

describe('food density', () => {
  it('gives calories per gram of the food, only with its weight', () => {
    expect(kcalPerGram({ kcal: 472.5 }, 175)).toBe(2.7)
    expect(kcalPerGram({ kcal: 100 }, undefined)).toBeNull()
    expect(kcalPerGram({ kcal: 100 }, 0)).toBeNull()
  })

  it('gives protein per 100 kcal, the same at any portion', () => {
    // Schnitzel: 25.7 g protein in 270 kcal.
    expect(proteinPer100Kcal({ kcal: 270, protein: 25.7 })).toBe(9.5)
    expect(proteinPer100Kcal({ kcal: 165, protein: 31 })).toBe(proteinPer100Kcal({ kcal: 330, protein: 62 }))
  })

  it('leaves out no protein and almost no calories', () => {
    expect(proteinPer100Kcal({ kcal: 884, protein: 0 })).toBeNull()
    expect(proteinPer100Kcal({ kcal: 2, protein: 0.3 })).toBeNull()
  })
})
