import { describe, expect, it } from 'vite-plus/test'
import { amountStep, byWeight, lastGrams, pageRow, startPortion } from './food'
import type { FoodEntry } from '../../types'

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

describe('amountStep', () => {
  const challah = { name: 'חלה פשוטה', kcal: 240, protein: 6, carbs: 45, fat: 3.6, fiber: 2.4, source: 'ai' as const }
  it('counts a food logged in slices in slices: one slice is one, and it starts on the slices eaten', () => {
    const step = amountStep({ ...challah, amount: '3 פרוסות' })
    expect(step).toMatchObject({
      counted: { values: { kcal: 80, protein: 2 }, unit: { one: 'פרוסה', many: 'פרוסות' }, start: 3 },
    })
  })
  it('starts on the count typed in search', () => {
    const want = { count: 2, unit: 'slice' as const }
    expect(amountStep({ ...challah, amount: '3 פרוסות' }, want)).toMatchObject({ counted: { start: 2 } })
  })
  it('counts a spoon typed in search in the spoons the food was logged in', () => {
    const step = amountStep({ ...challah, amount: '4 כפות גדושות' }, { count: 2, unit: 'tbsp' })
    expect(step).toMatchObject({ counted: { start: 2, unit: { one: 'כף גדושה' } } })
    expect(amountStep({ ...challah, amount: '3 פרוסות' }, { count: 2, unit: 'tbsp' })).toMatchObject({
      counted: { start: 3 },
    })
  })
  it('offers a weighed unit as a portion of the food per 100 g', () => {
    const step = amountStep({ ...challah, amount: '3 פרוסות (90 g)' })
    expect(step).toMatchObject({ food: { serving: 90, portions: [{ label: 'פרוסה', grams: 30 }] } })
  })
  it('counts an amount with no unit in servings of it', () => {
    expect(amountStep({ ...challah, amount: 'גמבה בינונית אחת' })).toMatchObject({
      counted: { values: { kcal: 240 }, unit: 'גמבה בינונית אחת', start: 1 },
    })
  })
})
