/**
 * An amount typed before the food in search: "2 כפות טחינה", "כפית סוכר", "חצי כוס אורז", "150 גרם עוף", "2 eggs".
 * The search looks for the food alone; the amount page then starts on that amount, turned into grams.
 */

export type AmountUnit = 'g' | 'tbsp' | 'tsp' | 'cup' | 'handful' | 'slice' | 'piece'

export interface WantedAmount {
  count: number
  /** No unit: a count of the food's own portion (2 eggs), or grams when the number is large (200 rice). */
  unit: AmountUnit | null
}

/** The unit words, Hebrew and English, singular and plural. */
const UNITS: [AmountUnit, RegExp][] = [
  ['tsp', /^(?:כפית|כפיות|tsp|teaspoons?)$/iu],
  ['tbsp', /^(?:כף|כפות|tbsp|tbs|tablespoons?)$/iu],
  ['cup', /^(?:כוס|כוסות|cups?)$/iu],
  ['handful', /^(?:חופן|חופנים|חופני|handfuls?)$/iu],
  ['slice', /^(?:פרוסה|פרוסות|פרוסת|slices?)$/iu],
  ['piece', /^(?:יחידה|יחידות|חתיכה|חתיכות|חתיכת|pieces?|units?)$/iu],
  ['g', /^(?:גרם|ג['׳’]?|גר['׳’]?|g|gr|grams?)$/iu],
]

const WORD_COUNTS: Record<string, number> = {
  חצי: 0.5,
  רבע: 0.25,
  אחד: 1,
  אחת: 1,
  שני: 2,
  שתי: 2,
  שניים: 2,
  שתיים: 2,
  שלוש: 3,
  שלושה: 3,
  ארבע: 4,
  ארבעה: 4,
  חמש: 5,
  חמישה: 5,
  a: 1,
  an: 1,
  one: 1,
  half: 0.5,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
}

const FRACTIONS: Partial<Record<string, number>> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 }

/** A number token: 2, 1.5, 1,5, 1/2, ½, 1½, or a counting word. */
function countOf(token: string) {
  const word = WORD_COUNTS[token.toLowerCase()]
  if (word) return word
  const mixed = /^(\d*)([½¼¾⅓⅔])$/u.exec(token)
  if (mixed) return Number(mixed[1] || 0) + (FRACTIONS[mixed[2] ?? ''] ?? 0)
  const frac = /^(\d+)\/(\d+)$/.exec(token)
  if (frac) return Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) : null
  const num = /^\d+(?:[.,]\d+)?$/.test(token) ? Number(token.replace(',', '.')) : NaN
  return num > 0 ? num : null
}

const unitOf = (token: string) => UNITS.find(([, re]) => re.test(token))?.[0] ?? null

/** Splits a leading amount off the search text; null when the text starts with no amount, or is the amount alone. */
export function parseAmountQuery(q: string): { term: string; want: WantedAmount } | null {
  // "2כפות" and "150g" are read as "2 כפות" and "150 g".
  const words = q
    .trim()
    .replace(/^(\d+(?:[.,]\d+)?)(?=\p{L})/u, '$1 ')
    .split(/\s+/)
  let i = 0
  let count = countOf(words[0] ?? '')
  if (count !== null) i++
  // "1 ½": a whole number and a fraction.
  if (count !== null && /^[½¼¾⅓⅔]$/u.test(words[i] ?? '')) count += FRACTIONS[words[i++] ?? ''] ?? 0
  const unit = unitOf(words[i] ?? '')
  if (unit) i++
  if (count === null && !unit) return null
  // "a" with no unit is more likely the start of a food's name.
  if (!unit && /^an?$/i.test(words[0] ?? '')) return null
  if (words[i] === 'של' || words[i]?.toLowerCase() === 'of') i++
  const term = words.slice(i).join(' ')
  if (!term) return null
  return { term, want: { count: count ?? 1, unit } }
}

type Measure = Exclude<AmountUnit, 'g' | 'slice' | 'piece'>
type Portioned = Exclude<AmountUnit, 'g'>

/** Typical weights when the food lists no such portion of its own; a slice or piece is the food's own serving. */
export const UNIT_GRAMS: Record<Measure, number> = { tbsp: 15, tsp: 5, cup: 240, handful: 30 }

/** What a typical portion is called, as Tzameret names it. */
const UNIT_LABEL: Record<Portioned, [en: string, he: string]> = {
  slice: ['slice', 'פרוסה'],
  piece: ['unit', 'יחידה'],
  tbsp: ['tbsp', 'כף'],
  tsp: ['tsp', 'כפית'],
  cup: ['cup', 'כוס'],
  handful: ['handful', 'חופן'],
}

/** The portion label words that mean each unit, to find the food's own weight for it. */
const PORTION_WORD: Record<Portioned, RegExp> = {
  slice: /^(?:פרוסה|slice)(?:$|\s)/iu,
  piece: /^(?:יחידה|unit|piece)(?:$|\s)/iu,
  tbsp: /^(?:כף|tbsp)(?:$|\s)/iu,
  tsp: /^(?:כפית|tsp)(?:$|\s)/iu,
  cup: /^(?:כוס|cup)(?:$|\s|,)/iu,
  handful: /^(?:חופן|handful)$/iu,
}

/** Large bare numbers are grams ("200 אורז"), small ones a count of the food's portion ("2 ביצים"). */
const BARE_GRAMS_FROM = 10

/**
 * The grams the wanted amount comes to for this food, and the portion it is counted in: the food's own when it lists
 * one (Tzameret's tbsp of tahini, its slice of bread), else a typical one, which the caller adds to the food's list. A
 * slice or piece the food doesn't list is its first portion, else its usual serving.
 */
export function wantedGrams(
  want: WantedAmount,
  portions: readonly { label: string; grams: number; pack?: true }[],
  serving: number,
  lang: string,
): { grams: number; portion: { label: string; grams: number } | null } {
  const round = (g: number) => Math.round(g * 10) / 10
  if (want.unit === 'g') return { grams: round(want.count), portion: null }
  if (want.unit === null) {
    if (want.count >= BARE_GRAMS_FROM) return { grams: round(want.count), portion: null }
    const own = portions.find((p) => !p.pack) ?? portions[0]
    return { grams: round(want.count * (own?.grams ?? serving)), portion: own ?? null }
  }
  const unit = want.unit
  const label = UNIT_LABEL[unit][lang === 'he' ? 1 : 0]
  const typical =
    unit === 'slice' || unit === 'piece'
      ? (portions.find((p) => !p.pack) ?? { label, grams: serving })
      : { label, grams: UNIT_GRAMS[unit] }
  const own =
    portions.find((p) => p.label === label) ?? portions.find((p) => PORTION_WORD[unit].test(p.label)) ?? typical
  return { grams: round(want.count * own.grams), portion: own }
}
