import type { Macros } from '../types'

/** Rounds to one decimal, as grams of a macro are shown and stored. */
export const round1 = (v: number) => Math.round(v * 10) / 10

/** Every value times `f`; a missing fiber counts as 0. */
export function scaleMacros(m: Macros, f: number): Required<Macros> {
  return { kcal: m.kcal * f, protein: m.protein * f, carbs: m.carbs * f, fat: m.fat * f, fiber: (m.fiber ?? 0) * f }
}

/** The totals of a list of foods; a missing fiber counts as 0. */
export function sumMacros(list: readonly Macros[]): Required<Macros> {
  return list.reduce<Required<Macros>>(
    (s, e) => ({
      kcal: s.kcal + e.kcal,
      protein: s.protein + e.protein,
      carbs: s.carbs + e.carbs,
      fat: s.fat + e.fat,
      fiber: s.fiber + (e.fiber ?? 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
  )
}
