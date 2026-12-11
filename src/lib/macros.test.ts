import { describe, expect, it } from 'vite-plus/test'
import { round1, scaleMacros, sumMacros } from './macros'

describe('macros', () => {
  it('rounds to one decimal', () => {
    expect(round1(2.349)).toBe(2.3)
    expect(round1(2.35)).toBe(2.4)
  })
  it('scales every value and counts missing fiber as 0', () => {
    expect(scaleMacros({ kcal: 100, protein: 10, carbs: 20, fat: 5 }, 1.5)).toEqual({
      kcal: 150,
      protein: 15,
      carbs: 30,
      fat: 7.5,
      fiber: 0,
    })
  })
  it('sums a list, an empty one to zeros', () => {
    expect(sumMacros([])).toEqual({ kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 })
    expect(
      sumMacros([
        { kcal: 100, protein: 1, carbs: 2, fat: 3, fiber: 4 },
        { kcal: 50, protein: 1, carbs: 1, fat: 1 },
      ]),
    ).toEqual({ kcal: 150, protein: 2, carbs: 3, fat: 4, fiber: 4 })
  })
})
