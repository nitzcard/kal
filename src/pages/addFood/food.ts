import { createContext } from 'react'
import { MAX_PACKAGE_G } from '../../lib/guards'
import { gramsIn } from '../../lib/history'
import { scaleMacros } from '../../lib/macros'
import type { PageFood } from '../../lib/pageFood'
import type { TzPortion } from '../../lib/tzameret'
import type { FoodEntry, FoodSource, Macros } from '../../types'

/** A food offered in search, its values per 100 g. */
export interface Per100 extends Macros {
  key: string
  name: string
  brand?: string
  barcode?: string
  serving: number
  source: FoodSource
  /** Named portions (1 egg, 1 tbsp…) offered beside grams; the first is chosen to start with. */
  portions?: TzPortion[]
  /** Tzameret food code: its portions are fetched when the food is picked. */
  tzCode?: string
}

/** A food ready to be logged. */
export type NewFood = Macros & { name: string; amount?: string; source: FoodSource }

/** A portion of known weight as a search row per 100 g, starting on that weight. */
export function byWeight(key: string, name: string, m: Macros, grams: number, source: FoodSource): Per100 {
  return { key, name, ...scaleMacros(m, 100 / grams), serving: grams, source }
}

/** Removes the latest copy of a food added to the open meal while the sheet is open. */
export const AddedContext = createContext<(name: string) => void>(() => {})

/** The page's food as a search result, per 100 g; a serving of known weight is scaled to it. */
export function pageRow(page: PageFood, url: string): Per100 | null {
  const v = page.nutrition
  if (!v) return null
  const per = v.basis === 'serving' && v.grams ? 100 / v.grams : 1
  return {
    key: `link-${url}`,
    name: page.name || new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname,
    ...scaleMacros(v, per),
    serving: v.grams ?? 100,
    source: 'manual',
  }
}

/** The portion to start on: the one weighing what was eaten last time, else a package that is eaten whole, else the first. */
export function startPortion(portions: TzPortion[], last?: number) {
  if (last)
    return portions.find((p) => p.grams === last) ?? portions.find((p) => last % p.grams === 0 && p.grams > 2) ?? null
  // The regular package: the middle one of those eaten whole, not the smallest or the biggest.
  const packs = portions.filter((p) => p.pack && p.grams <= MAX_PACKAGE_G).toSorted((a, b) => a.grams - b.grams)
  return packs[Math.floor((packs.length - 1) / 2)] ?? portions[0] ?? null
}

/** The grams in the newest entry of this name; amounts read like "250 g" or "1 tub (250 g)". */
export function lastGrams(entries: FoodEntry[], name: string) {
  const newest = entries.filter((e) => e.name === name).toSorted((a, b) => b.createdAt - a.createdAt)[0]
  return gramsIn(newest?.amount)
}

/** How a portion reads: "2 pita (120 g)" when the grams are a whole number of the named portion, else "120 g". */
export function portionAmount(grams: number, portion: TzPortion | null, n: (v: number) => string, g: string) {
  const count = portion ? Math.round((grams / portion.grams) * 100) / 100 : 0
  return portion && count >= 1 && Number.isInteger(count)
    ? `${n(count)} ${portion.label} (${n(grams)} ${g})`
    : `${n(grams)} ${g}`
}

/** One tap on a search result logs it at once: the weight eaten last time, else its usual portion, else its serving. */
export function quickPortion(
  food: Per100,
  entries: FoodEntry[],
  n: (v: number) => string,
  g: string,
  portions = food.portions ?? [],
): NewFood {
  const last = lastGrams(entries, food.name)
  const portion = startPortion(portions, last)
  const grams = last ?? portion?.grams ?? food.serving
  return {
    ...scaleMacros(food, grams / 100),
    name: food.name,
    amount: portionAmount(grams, portion, n, g),
    source: food.source,
  }
}
