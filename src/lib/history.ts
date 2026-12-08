import type { FoodEntry, Meal } from '../types'

export type HistoryFood = FoodEntry & { count: number }

/** Hidden rows: history key → when it was hidden. A row comes back once the food is logged again after that. */
export type HiddenHistory = Record<string, number>

export const historyKey = (e: Pick<FoodEntry, 'name' | 'amount' | 'kcal'>) =>
  `${e.name.toLowerCase()}|${e.amount ?? ''}|${e.kcal}`

/**
 * What was logged before, one row per name and portion (the newest such entry), ranked by times eaten in this meal,
 * times eaten at all, and how recently.
 */
export function foodHistory(entries: FoodEntry[], meal: Meal, hidden: HiddenHistory = {}): HistoryFood[] {
  const seen = new Map<string, HistoryFood & { here: number }>()
  for (const e of entries.toSorted((a, b) => b.createdAt - a.createdAt)) {
    const key = historyKey(e)
    const x = seen.get(key) ?? { ...e, count: 0, here: 0 }
    x.count++
    if (e.meal === meal) x.here++
    seen.set(key, x)
  }
  // The sort is stable, so ties stay newest first.
  return [...seen.entries()]
    .filter(([key, x]) => x.createdAt > (hidden[key] ?? 0))
    .map(([, x]) => x)
    .toSorted((a, b) => b.here - a.here || b.count - a.count)
}
