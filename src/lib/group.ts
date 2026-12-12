import type { FoodEntry, Macros } from '../types'
import { sumMacros } from './macros'

/** The same food logged more than once in one meal: shown as one line, "Egg ×2". */
export interface SameFood {
  /** The newest copy: the one a tap opens, and the one − or × takes back. */
  entry: FoodEntry
  count: number
  /** The copies' macros added up. */
  total: Required<Macros>
}

const sameKey = (e: FoodEntry) =>
  [e.meal, e.name, e.amount ?? '', e.kcal, e.protein, e.carbs, e.fat, e.fiber ?? 0].join('\u0000')

/** Groups copies of the same food (same meal, name, amount and values), in the order each first appears. */
export function groupSame(entries: readonly FoodEntry[]): SameFood[] {
  const groups = new Map<string, FoodEntry[]>()
  for (const e of entries) {
    const k = sameKey(e)
    groups.set(k, [...(groups.get(k) ?? []), e])
  }
  return [...groups.values()].map((list) => ({
    entry: list.reduce((a, b) => (b.createdAt >= a.createdAt ? b : a)),
    count: list.length,
    total: sumMacros(list),
  }))
}
