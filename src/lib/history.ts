import type { FoodEntry, Meal } from '../types'

export type HistoryFood = FoodEntry & { count: number }

/**
 * What was logged before, one row per name and portion (the newest such entry), ranked by times eaten in this meal,
 * times eaten at all, and how recently.
 */
export function foodHistory(entries: FoodEntry[], meal: Meal): HistoryFood[] {
  const seen = new Map<string, HistoryFood & { here: number }>()
  for (const e of entries.toSorted((a, b) => b.createdAt - a.createdAt)) {
    const key = `${e.name.toLowerCase()}|${e.amount ?? ''}|${e.kcal}`
    const x = seen.get(key) ?? { ...e, count: 0, here: 0 }
    x.count++
    if (e.meal === meal) x.here++
    seen.set(key, x)
  }
  // The sort is stable, so ties stay newest first.
  return [...seen.values()].toSorted((a, b) => b.here - a.here || b.count - a.count)
}
