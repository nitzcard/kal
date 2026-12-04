import type { FoodEntry, FoodSource, Macros, Meal, SavedFood } from '../types'

export interface UsualFood extends Macros {
  key: string
  name: string
  amount?: string
  source: FoodSource
}

const MAX_TAGS = 12
const MAX_UNLOGGED = 4

const pick = ({ name, amount, kcal, protein, carbs, fat, fiber }: FoodEntry | SavedFood) => ({
  name,
  amount,
  kcal,
  protein,
  carbs,
  fat,
  fiber,
})

/**
 * The foods to offer as one-tap tags: saved foods not logged yet, then the history by name and portion, ranked by
 * times eaten in this meal, times eaten at all, and how recently.
 */
export function usualFoods(entries: FoodEntry[], saved: SavedFood[], meal: Meal): UsualFood[] {
  const seen = new Map<string, { entry: FoodEntry; here: number; count: number }>()
  for (const e of entries.toSorted((a, b) => b.createdAt - a.createdAt)) {
    const key = `${e.name.toLowerCase()}|${e.amount ?? ''}`
    const x = seen.get(key) ?? { entry: e, here: 0, count: 0 }
    x.count++
    if (e.meal === meal) x.here++
    seen.set(key, x)
  }
  const logged = new Set(entries.map((e) => e.name.toLowerCase()))
  const unlogged = saved
    .filter((f) => !logged.has(f.name.toLowerCase()))
    .slice(0, MAX_UNLOGGED)
    .map((f): UsualFood => ({ ...pick(f), key: `saved-${f.id}`, source: 'ai' }))
  // The sort is stable, so ties stay newest first.
  const history = [...seen]
    .toSorted(([, a], [, b]) => b.here - a.here || b.count - a.count)
    .map(([key, { entry }]): UsualFood => ({ ...pick(entry), key, source: entry.source }))
  return [...unlogged, ...history].slice(0, MAX_TAGS)
}
