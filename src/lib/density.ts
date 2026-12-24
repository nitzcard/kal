/**
 * How dense a food is, so it reads the same at any portion: calories per gram of the food (shown "1g:2.7cal", needs the
 * food's weight) and grams of protein per 100 kcal (shown "💪9.5g/100cal", needs no weight). 10 g of protein per 100 kcal
 * (1 g in every 10 kcal) is the owner's mark of a good protein food. Owner's choice, 2026-12-24, after ×N ratios per
 * calorie and per 100 g both read as hard to understand.
 */
import type { Macros } from '../types'

/** g protein per 100 kcal from here up is a good protein food. */
export const GOOD_PROTEIN_PER_100KCAL = 10

/** Below this the food is too light for a per-calorie figure to mean anything (black coffee, spices, water). */
const MIN_KCAL = 5

/** kcal per g of the food, one decimal; null without its weight. */
export function kcalPerGram(m: Pick<Macros, 'kcal'>, grams: number | undefined) {
  return grams && grams > 0 ? Math.round((m.kcal / grams) * 10) / 10 : null
}

/** g protein per 100 kcal, one decimal; null for almost no calories, or protein that rounds to 0 (oil, sugar). */
export function proteinPer100Kcal(m: Pick<Macros, 'kcal' | 'protein'>) {
  if (!(m.kcal >= MIN_KCAL)) return null
  return Math.round((m.protein / m.kcal) * 1000) / 10 || null
}
