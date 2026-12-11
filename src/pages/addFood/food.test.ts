import { describe, expect, it } from 'vite-plus/test'
import { byWeight, lastGrams, pageRow, scaleMacros, startPortion } from './food'
import type { FoodEntry } from '../../types'

describe('scaleMacros', () => {
  it('scales every value and counts missing fiber as 0', () => {
    expect(scaleMacros({ kcal: 100, protein: 10, carbs: 20, fat: 5 }, 1.5)).toEqual({
      kcal: 150,
      protein: 15,
      carbs: 30,
      fat: 7.5,
      fiber: 0,
    })
  })
})

describe('byWeight', () => {
  it('turns a 40 g portion into values per 100 g that start on 40 g', () => {
    const row = byWeight('k', 'Granola', { kcal: 180, protein: 4, carbs: 26, fat: 7, fiber: 2 }, 40, 'ai')
    expect(row).toEqual({
      key: 'k',
      name: 'Granola',
      kcal: 450,
      protein: 10,
      carbs: 65,
      fat: 17.5,
      fiber: 5,
      serving: 40,
      source: 'ai',
    })
  })
})

describe('pageRow', () => {
  const v = { kcal: 200, protein: 10, carbs: 20, fat: 8, fiber: 4 }
  it('scales a serving of known weight to 100 g and starts on that serving', () => {
    const row = pageRow({ name: 'Bar', text: '', nutrition: { ...v, basis: 'serving', grams: 50 } }, 'shop.example/bar')
    expect(row).toMatchObject({ key: 'link-shop.example/bar', name: 'Bar', kcal: 400, fiber: 8, serving: 50 })
  })
  it('names a nameless page after its host, and has no row without values', () => {
    expect(pageRow({ name: '', text: '', nutrition: { ...v, basis: 'g100' } }, 'shop.example/x')).toMatchObject({
      name: 'shop.example',
      kcal: 200,
      serving: 100,
    })
    expect(pageRow({ name: 'X', text: '', nutrition: null }, 'shop.example')).toBeNull()
  })
})

describe('startPortion', () => {
  const egg = { label: 'egg', grams: 50 }
  const small = { label: 'small tub', grams: 100, pack: true as const }
  const mid = { label: 'tub', grams: 200, pack: true as const }
  const big = { label: 'big tub', grams: 400, pack: true as const }
  it('starts on what was eaten last time, or a portion it is a whole number of', () => {
    expect(startPortion([egg, mid], 200)).toBe(mid)
    expect(startPortion([egg, mid], 150)).toBe(egg)
    expect(startPortion([egg], 33)).toBeNull()
  })
  it('otherwise starts on the middle package, else the first portion', () => {
    expect(startPortion([egg, big, small, mid])).toBe(mid)
    expect(startPortion([egg])).toBe(egg)
    expect(startPortion([])).toBeNull()
  })
})

describe('lastGrams', () => {
  it('reads the grams of the newest entry of that name', () => {
    const e = (amount: string, createdAt: number): FoodEntry => ({
      id: `${createdAt}`,
      date: '2026-12-04',
      meal: 'lunch',
      name: 'Yogurt',
      amount,
      kcal: 100,
      protein: 1,
      carbs: 1,
      fat: 1,
      source: 'db',
      createdAt,
    })
    expect(lastGrams([e('150 g', 1), e('1 tub (250 g)', 2)], 'Yogurt')).toBe(250)
    expect(lastGrams([], 'Yogurt')).toBeUndefined()
  })
})
