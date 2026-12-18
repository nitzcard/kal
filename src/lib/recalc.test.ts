import { describe, expect, it } from 'vite-plus/test'
import type { FoodEntry } from '../types'
import { recalcLines, recalcPatches, recalcText } from './recalc'

const entry = (id: string, name: string, amount: string | undefined, createdAt: number): FoodEntry => ({
  id,
  date: '2026-12-18',
  meal: 'breakfast',
  name,
  amount,
  kcal: 100,
  protein: 5,
  carbs: 10,
  fat: 3,
  source: 'manual',
  createdAt,
})

describe('recalc', () => {
  const eggs = [entry('a', 'Egg', '1 large', 1), entry('b', 'Toast', undefined, 2), entry('c', 'Egg', '1 large', 3)]

  it('asks about each food and portion once, in diary order', () => {
    const lines = recalcLines(eggs.toReversed())
    expect(lines.map((l) => l.text)).toEqual(['Egg — 1 large', 'Toast'])
    expect(lines[0]?.entries.map((e) => e.id)).toEqual(['a', 'c'])
  })

  it('gives every copy the new values, keeping name and amount', () => {
    const lines = recalcLines(eggs)
    const est = (kcal: number) => ({ name: 'x', amount: 'y', kcal, protein: 6, carbs: 1, fat: 5, fiber: 0 })
    const patches = recalcPatches(lines, [est(72), est(80)])
    expect(patches.map((p) => [p.entry.id, p.macros.kcal])).toEqual([
      ['a', 72],
      ['c', 72],
      ['b', 80],
    ])
    expect(patches[0]?.macros).not.toHaveProperty('name')
  })

  it('writes the foods as text with their values', () => {
    const text = recalcText('Check these:', [{ title: 'Breakfast', entries: eggs }])
    expect(text).toBe(
      [
        'Check these:',
        '',
        'Breakfast',
        '- Egg — 1 large ×2 [100 kcal, protein 5 g, carbs 10 g, fat 3 g, fiber 0 g]',
        '- Toast [100 kcal, protein 5 g, carbs 10 g, fat 3 g, fiber 0 g]',
      ].join('\n'),
    )
  })
})
