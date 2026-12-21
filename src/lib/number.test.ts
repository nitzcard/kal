import { describe, expect, it } from 'vite-plus/test'
import { firstNumber, toNumber } from './number'

describe('numbers as people write them', () => {
  it.each([
    ['12.5', 12.5],
    ['12,5 g', 12.5],
    ['0,125', 0.125],
    ['1,200 kcal', 1200],
    ['1,234,567.5', 1234567.5],
    ['1,2345', 1.2345],
    ['~120', 120],
    ['12-15', 12],
    ['-5', -5],
    ['-1,200', -1200],
    ['.5', 0.5],
    ['B12', 12],
    [7, 7],
  ])('reads %s', (text, value) => {
    expect(firstNumber(text)).toBe(value)
  })

  it('has no number for text without one', () => {
    expect(firstNumber('none')).toBeNaN()
    expect(firstNumber(null)).toBeNaN()
    expect(toNumber('')).toBeNaN()
  })
})
