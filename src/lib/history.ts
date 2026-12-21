import type { FoodEntry, Meal } from '../types'
import { NUMBER, toNumber } from './number'

export type HistoryFood = FoodEntry & { count: number }

/** Hidden rows: history key → when it was hidden. A row comes back once the food is logged again after that. */
export type HiddenHistory = Record<string, number>

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/["'׳״]/g, '')
    .trim()

/** Whether every word of the search appears in the name; an empty search matches everything. */
export function matchesFood(name: string, q: string) {
  const hay = norm(name)
  return norm(q)
    .split(/\s+/)
    .every((w) => hay.includes(w))
}

export const historyKey = (e: Pick<FoodEntry, 'name'>) => e.name.trim().toLowerCase()

/**
 * What was logged before, one row per food name (its newest entry, so the last portion), ranked by times eaten in this meal,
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

const GRAMS = new RegExp(String.raw`(${NUMBER}) ?(?:grams?|g|ג['׳’]|גרם)(?![\p{L}])`, 'gu')

/** The weight in an amount ("250 g", "1 tub (250 g)", "30 גרם, כרוטב"), if it has one: the last number followed by a gram unit. */
export function gramsIn(amount?: string) {
  const found = [...(amount ?? '').matchAll(GRAMS)].at(-1)?.[1]
  return toNumber(found ?? '') || undefined
}
