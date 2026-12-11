import type { FoodEntry, Meal } from '../types'
import { uid } from './uid'

/**
 * Copies of `entries` for another day (and, when `meal` is given, another meal): new ids, in the same order, stamped
 * after `now` so they land below what that day already has.
 */
export function copyEntries(entries: readonly FoodEntry[], date: string, meal?: Meal, now = Date.now()): FoodEntry[] {
  return entries
    .toSorted((a, b) => a.createdAt - b.createdAt)
    .map((e, i) => ({ ...e, id: uid(), date, meal: meal ?? e.meal, createdAt: now + i }))
}
