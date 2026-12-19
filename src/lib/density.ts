/**
 * How dense a food is, per gram of the food itself, so it reads the same at any portion: calories per gram (shown
 * "1g:2.7cal") and protein per gram (shown "💪×0.26": a quarter of its weight is protein). Both need the food's weight;
 * without it there is nothing to show. Owner's choice, 2026-12-19 (an earlier per-calorie ratio read wrong to them).
 */
import type { Macros } from '../types'

export function foodDensity(m: Pick<Macros, 'kcal' | 'protein'>, grams: number | undefined) {
  if (!grams || !(grams > 0)) return null
  return {
    /** kcal per g, one decimal. */
    kcal: Math.round((m.kcal / grams) * 10) / 10,
    /** g protein per g of food, two decimals; null when it rounds to 0 (oil, sugar), so no chip. */
    protein: Math.round((m.protein / grams) * 100) / 100 || null,
  }
}
