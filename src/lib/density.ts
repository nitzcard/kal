/**
 * How dense a food is, per gram of the food itself, so it reads the same at any portion: calories per gram (shown
 * "1g:2.7cal") and protein in 100 g of it against a baseline of 10 g (shown "💪×2.6": 26 g in 100 g). Both need the food's
 * weight; without it there is nothing to show. Owner's choice, 2026-12-19 (per-calorie and per-gram ratios read wrong).
 */
import type { Macros } from '../types'

export function foodDensity(m: Pick<Macros, 'kcal' | 'protein'>, grams: number | undefined) {
  if (!grams || !(grams > 0)) return null
  const protein = Math.round((m.protein / grams) * 100) / 10
  return {
    /** kcal per g, one decimal. */
    kcal: Math.round((m.kcal / grams) * 10) / 10,
    /** g protein in 100 g of food ÷ 10 (×1 = 10 g in 100 g), one decimal; only above ×1 (owner: mark protein-rich foods). */
    protein: protein > 1 ? protein : null,
  }
}
