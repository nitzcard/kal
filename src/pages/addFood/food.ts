import { MAX_PACKAGE_G } from '../../lib/guards'
import { gramsIn } from '../../lib/history'
import { countedIn, countedText, unitForms } from '../../lib/countedAmount'
import { isUnitLabel, type WantedAmount } from '../../lib/amountQuery'
import { scalePortion } from '../../lib/macros'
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
  /** The serving is only a stand-in (Tzameret's 100 g), not a portion people eat: a count isn't made of it. */
  servingUnknown?: true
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
  return { key, name, ...scalePortion(m, 100 / grams), serving: grams, source }
}

/** The page's food as a search result, per 100 g; a serving of known weight is scaled to it. */
export function pageRow(page: PageFood, url: string): Per100 | null {
  const v = page.nutrition
  if (!v) return null
  const per = v.basis === 'serving' && v.grams ? 100 / v.grams : 1
  return {
    key: `link-${url}`,
    name: page.name || new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname,
    ...scalePortion(v, per),
    serving: v.grams ?? 100,
    source: 'manual',
  }
}

/** The portion to start on: the one weighing what was eaten last time, else a package that is eaten whole, else the first. */
export function startPortion(portions: TzPortion[], last?: number) {
  if (last)
    return portions.find((p) => p.grams === last) ?? portions.find((p) => p.grams > 2 && wholeOf(last, p.grams)) ?? null
  // The regular package: the middle one of those eaten whole, not the smallest or the biggest.
  const packs = portions.filter((p) => p.pack && p.grams <= MAX_PACKAGE_G).toSorted((a, b) => a.grams - b.grams)
  return packs[Math.floor((packs.length - 1) / 2)] ?? portions[0] ?? null
}

/** Whether the grams are a whole number of the portion, to two decimals (23 g is 3 × 7.67 g). */
const wholeOf = (grams: number, portion: number) => Number.isInteger(Math.round((grams / portion) * 100) / 100)

/** The grams in the newest entry of this name; amounts read like "250 g" or "1 tub (250 g)". */
export function lastGrams(entries: FoodEntry[], name: string) {
  const newest = entries.filter((e) => e.name === name).toSorted((a, b) => b.createdAt - a.createdAt)[0]
  return gramsIn(newest?.amount)
}

/** How a portion reads: "2 pitas (120 g)" when the grams are a whole number of the named portion, else "120 g". */
/** Grams as written: to a tenth under 10 g (1.5 g of cashew), whole above. */
export const gramsText = (grams: number, n: (v: number, digits?: number, minDigits?: number) => string) =>
  n(grams, grams < 10 ? 1 : 0, 0)

export function portionAmount(
  grams: number,
  portion: TzPortion | null,
  n: (v: number, digits?: number, minDigits?: number) => string,
  g: string,
) {
  const count = portion ? Math.round((grams / portion.grams) * 100) / 100 : 0
  return portion && count >= 1 && Number.isInteger(count)
    ? `${countedText(count, unitForms(portion.label, 1), n)} (${gramsText(grams, n)} ${g})`
    : `${gramsText(grams, n)} ${g}`
}

/** What the amount page opens on: a food per 100 g (grams and portions), or one counted in its unit or servings. */
export type AmountStep =
  | { food: Per100; want?: WantedAmount }
  | {
      counted: {
        name: string
        /** The values of one. */
        values: Macros
        unit?: string | { one: string; many: string }
        start: number
        source: FoodSource
      }
    }

/**
 * A logged or saved food as the amount page opens it. With a weight ("3 פרוסות (90 g)") it is per 100 g, starting on
 * that weight, its unit (a 30 g slice) offered as a portion. With none it is counted: in its unit when the amount names
 * one ("3 פרוסות": the values of one slice, starting on 3), else in servings of the whole amount.
 */
export function amountStep(food: NewFood & { id?: string }, want?: WantedAmount): AmountStep {
  const grams = gramsIn(food.amount)
  const unit = countedIn(food.amount)
  if (grams) {
    const row = byWeight(`h-${food.id ?? food.name}`, food.name, food, grams, food.source)
    const portion =
      unit && unit.count > 0 ? { label: unit.one, grams: Math.round((grams / unit.count) * 10) / 10 } : null
    return {
      food: { ...row, ...(portion ? { portions: [portion] } : {}) },
      ...(want ? { want } : {}),
    }
  }
  // A bare number, a slice or a piece typed in search is a count of the unit, and so is a spoon, cup or handful the food
  // was logged in ("2 כפות" on "4 כפות גדושות"); grams can't be counted in it.
  const counts =
    want &&
    (want.unit === null ||
      want.unit === 'slice' ||
      want.unit === 'piece' ||
      (want.unit !== 'g' && !!unit && isUnitLabel(want.unit, unit.one)))
  const typed = counts ? want.count : undefined
  const values = unit ? scalePortion(food, 1 / unit.count) : food
  return {
    counted: {
      name: food.name,
      values,
      unit: unit ? { one: unit.one, many: unit.many } : food.amount,
      start: typed ?? unit?.count ?? 1,
      source: food.source,
    },
  }
}
