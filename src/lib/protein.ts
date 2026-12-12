/**
 * Protein per kg of body weight: the one place that knows the minimum (the profile's, else 1.6 g/kg) and how the
 * day's grams turn into g/kg. The diary, Stats, the AI chat tools and the MCP tools all read it from here.
 */
import { DEFAULT_PROTEIN_PER_KG, type Profile } from '../types'
import { round1 } from './macros'

/** The person's minimum daily protein in g per kg: their own, or the default 1.6. */
export const proteinMinPerKg = (profile: Pick<Profile, 'proteinPerKg'> | null | undefined) =>
  profile?.proteinPerKg || DEFAULT_PROTEIN_PER_KG

/** Grams of protein per kg of body weight, to one decimal; null without a weight. */
export function proteinPerKg(grams: number, weightKg: number | null | undefined) {
  return weightKg && weightKg > 0 ? round1(grams / weightKg) : null
}

/** Whether that g/kg meets the minimum. Compared at one decimal, as shown, so "×1.6" never reads as below 1.6. */
export const meetsProteinMin = (perKg: number | null, min: number) => perKg !== null && perKg >= round1(min)
