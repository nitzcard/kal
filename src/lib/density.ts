/**
 * Protein and fiber density of a food against a fixed reference, per calorie, so it reads the same for 100 g in search
 * and for any portion in a meal: ×1 = 10 g protein per 100 kcal (40% of calories from protein), or 1.4 g fiber per
 * 100 kcal (the 14 g per 1,000 kcal guideline Kal's default fiber minimum also uses). Owner's choice, 2026-12-19.
 */
import type { Macros } from '../types'

/** Grams per kcal that make ×1. */
export const DENSITY_REF = { protein: 10 / 100, fiber: 14 / 1000 } as const

/** Below this the food is too light for a ratio to mean anything (black coffee, spices, water). */
const MIN_KCAL = 5

/** One decimal under 10 (×1.6), whole above (×24); null when it can't be told or rounds to 0. */
export function densityRatio(m: Pick<Macros, 'kcal' | 'protein' | 'fiber'>, key: 'protein' | 'fiber') {
  const grams = m[key]
  if (grams === undefined || !(m.kcal >= MIN_KCAL)) return null
  const r = grams / m.kcal / DENSITY_REF[key]
  const shown = r < 9.95 ? Math.round(r * 10) / 10 : Math.round(r)
  return shown > 0 ? shown : null
}
