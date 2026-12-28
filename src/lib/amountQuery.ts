/**
 * An amount typed in search, before or after the food: "2 כפות טחינה", "טחינה 2 כפות", "כפית סוכר", "חצי כוס אורז", "150 גרם עוף", "2 eggs".
 * The search looks for the food alone; the amount page then starts on that amount, turned into grams.
 */

import { NUMBER, toNumber } from './number'

export type AmountUnit = 'g' | 'tbsp' | 'tsp' | 'cup' | 'handful' | 'slice' | 'piece'

export interface WantedAmount {
  count: number
  /** No unit: a count of the food's own portion (2 eggs), or grams when the number is large (200 rice). */
  unit: AmountUnit | null
}

/** The unit words, Hebrew and English, singular and plural. */
const UNITS: [AmountUnit, RegExp][] = [
  ['tsp', /^(?:כפית|כפיות|tsps?|teaspoons?)$/iu],
  ['tbsp', /^(?:כף|כפות|tbsps?|tbs|tablespoons?|spoonfuls?|spoons?)$/iu],
  ['cup', /^(?:כוס|כוסות|cups?)$/iu],
  ['handful', /^(?:חופן|חופנים|חופני|handfuls?)$/iu],
  ['slice', /^(?:פרוסה|פרוסות|פרוסת|slices?)$/iu],
  ['piece', /^(?:יחידה|יחידות|חתיכה|חתיכות|חתיכת|pieces?|units?)$/iu],
  ['g', /^(?:גרם|גרמים|ג['׳’]?|גר['׳’]?|g|gr|grams?)$/iu],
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

const ONLY_NUMBER = new RegExp(`^${NUMBER}$`)

/** A number token: 2, 1.5, 1,5, 1,000, 1/2, ½, 1½, or a counting word. */
function countOf(token: string) {
  const word = WORD_COUNTS[token.toLowerCase()]
  if (word) return word
  const mixed = /^(\d*)([½¼¾⅓⅔])$/u.exec(token)
  if (mixed) return Number(mixed[1] || 0) + (FRACTIONS[mixed[2] ?? ''] ?? 0)
  const frac = /^(\d+)\/(\d+)$/.exec(token)
  if (frac) return Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) : null
  const num = ONLY_NUMBER.test(token) ? toNumber(token) : NaN
  return num > 0 ? num : null
}

const unitOf = (token: string) => UNITS.find(([, re]) => re.test(token))?.[0] ?? null

/** Words that describe the unit ("כפות גדושות") and joiners ("כוס של חלב"): part of the amount, not of the food. */
const MODIFIER = /^(?:גדושה|גדושות|שטוחה|שטוחות|גדוש|שטוח|heaping|heaped|level|rounded)$/iu
const JOINER = /^(?:של|of)$/iu

interface Word {
  text: string
  count: number | null
  unit: AmountUnit | null
}

/**
 * Finds the amount in the search text, wherever it stands, and splits it off the food: "2 כפות טחינה", "טחינה 2 כפות",
 * "כפות 2 טחינה", "טחינה כפית", "cups of rice 2". A count and a unit side by side (either way round, a "גדושות" after
 * them), else a unit alone (1 of it), else a number or counting word at either end ("2 ביצים",
 * "ביצים שתיים"). Null when there is no amount, or nothing but the amount.
 */
export function parseAmountQuery(q: string): { term: string; want: WantedAmount } | null {
  // Treat spaced English unit names as a single token before looking for the number.
  // "2כפות" and "150g" are read as "2 כפות" and "150 g"; "×2" as 2.
  const raw = q
    .trim()
    .replace(/(\d+(?:[.,]\d+)?)(?=\p{L})/gu, '$1 ')
    .replace(/(^|\s)[×x](\d+(?:[.,]\d+)?)(?=\s|$)/giu, '$1$2')
    .replace(/\b(table|tea)[ -]+(spoons?)\b/giu, '$1$2')
    .split(/\s+/)
    .filter(Boolean)
  // "1 ½": a whole number and a fraction are one count.
  const words: Word[] = []
  for (const text of raw) {
    const prev = words.at(-1)
    if (prev?.count != null && /^[½¼¾⅓⅔]$/u.test(text)) {
      prev.count += FRACTIONS[text] ?? 0
      prev.text += ` ${text}`
      continue
    }
    const bare = text.replace(/^[,.;:]+|[,.;:]+$/gu, '')
    words.push({ text, count: countOf(bare), unit: unitOf(bare) })
  }
  const isMod = (w?: Word) => !!w && MODIFIER.test(w.text)
  const isJoin = (w?: Word) => !!w && JOINER.test(w.text)

  /** The words [from, to) of the amount, with what it comes to. */
  let found: { from: number; to: number; want: WantedAmount } | null = null
  for (let i = 0; i < words.length && !found; i++) {
    const w = words[i]!
    // "2 heaping tbsp": a modifier between the count and the unit belongs to the amount.
    let j = i + 1
    while (isMod(words[j])) j++
    const next = words[j]
    if (w.count !== null && next?.unit) found = { from: i, to: j + 1, want: { count: w.count, unit: next.unit } }
    else if (w.unit && next?.count != null) found = { from: i, to: j + 1, want: { count: next.count, unit: w.unit } }
  }
  // A unit alone is one of it ("כפית סוכר", "סוכר כפית"), at either end only: "cup" mid-name is more likely the food's.
  if (!found) {
    const first = words[0]
    let end = words.length - 1
    while (end > 0 && isMod(words[end])) end--
    if (first?.unit && words.length > 1) found = { from: 0, to: 1, want: { count: 1, unit: first.unit } }
    else if (end > 0 && words[end]?.unit)
      found = { from: end, to: words.length, want: { count: 1, unit: words[end]!.unit } }
  }
  // A number at either edge is a count. Keep common product suffixes and years in the name.
  if (!found) {
    const first = words[0]
    const last = words.at(-1)
    // "a" with no unit is more likely the start of a food's name.
    if (first?.count != null && !/^an?$/i.test(first.text) && words.length > 1)
      found = { from: 0, to: 1, want: { count: first.count, unit: null } }
    else if (
      last?.count != null &&
      words.length > 1 &&
      !/^(?:19|20)\d{2}$/.test(last.text) &&
      !/(?:^|\s)(?:(?:omega|אומגה)\s+[369]|(?:milk|חלב)\s+3)$/iu.test(q.trim()) &&
      !/^an?$/i.test(last.text)
    )
      found = { from: words.length - 1, to: words.length, want: { count: last.count, unit: null } }
  }
  if (!found) return null
  let { from, to } = found
  // A modifier after the amount, and a joiner on either side ("כוס של חלב", "rice, cups of" …), go with it.
  while (isMod(words[to])) to++
  if (isJoin(words[to])) to++
  else if (isJoin(words[from - 1])) from--
  const term = [...words.slice(0, from), ...words.slice(to)].map((w) => w.text).join(' ')
  if (!term) return null
  return { term, want: found.want }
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
  tbsp: /^(?:כף|(?:(?:level|heaped|measuring) )?(?:tbsp|tablespoon|spoon))(?:$|\s)/iu,
  tsp: /^(?:כפית|(?:(?:level|heaped|measuring) )?(?:tsp|teaspoon))(?:$|\s)/iu,
  cup: /^(?:כוס|cup)(?:$|\s|,)/iu,
  handful: /^(?:חופן|handful)$/iu,
}

/** Whether a portion's name is that unit's ("כף גדושה" is a tbsp), to count the typed amount in the food's own unit. */
export const isUnitLabel = (unit: Exclude<AmountUnit, 'g'>, label: string) => PORTION_WORD[unit].test(label)

/** Large bare numbers are grams ("200 אורז"), small ones a count of the food's portion ("2 ביצים"). */
const BARE_GRAMS_FROM = 10

/** Search singular names too, so a saved "Apple" matches "10 apples". */
const singular = new Map([
  ['apples', 'apple'],
  ['eggs', 'egg'],
  ['olives', 'olive'],
  ['bananas', 'banana'],
  ['תפוחים', 'תפוח'],
  ['ביצים', 'ביצים'],
  ['זיתים', 'זית'],
  ['בננות', 'בננות'],
])

export function amountSearch(query: string, choice: 'piece' | 'g' | null) {
  const parsed = parseAmountQuery(query)
  if (!parsed) return { term: query, want: undefined, selectable: false }
  const { term, want } = parsed
  const name = singular.get(term.toLowerCase())
  const selectable = want.unit === null
  const unit: AmountUnit | null = want.unit ?? choice ?? (name ? 'piece' : null)
  return { term: name ?? term, want: { ...want, unit }, selectable }
}

/** Spoons, cups and plates measure a food; a bare count ("5 קשיו") is of pieces, not of them. */
const MEASURE =
  /^(?:כוס|כף|כפית|חופן|ספל|מצקת|צלחת|קערית)|\b(?:cup|tbsp|tsp|handful|mug|ladle|plate|bowl|glass|scoop)\b/iu

/** Whether the amount is a count of pieces: "5 קשיו", "3 יחידות". */
export const countsPieces = (want?: WantedAmount) =>
  !!want && (want.unit === 'piece' || (want.unit === null && want.count < BARE_GRAMS_FROM))

/**
 * The grams the wanted amount comes to for this food, and the portion it is counted in: the food's own when it lists
 * one (Tzameret's tbsp of tahini, its slice of bread), else a typical one, which the caller adds to the food's list.
 * A count of pieces ("5 קשיו") is in the food's own unit, else a typical piece of it (`piece`, 1.5 g of cashew), else
 * (a bare number only) its first portion, else its serving when it has a real one. Grams are null when the weight of
 * one is unknown.
 */
export function wantedGrams(
  want: WantedAmount,
  portions: readonly { label: string; grams: number; pack?: true }[],
  serving: number | null,
  lang: string,
  piece: number | null = null,
): { grams: number | null; portion: { label: string; grams: number } | null } {
  const round = (g: number) => Math.round(g * 10) / 10
  if (want.unit === 'g' || (want.unit === null && want.count >= BARE_GRAMS_FROM))
    return { grams: round(want.count), portion: null }
  const label = (unit: Portioned) => UNIT_LABEL[unit][lang === 'he' ? 1 : 0]
  const counted = (p: { label: string; grams: number } | null | undefined) =>
    p ? { grams: round(want.count * p.grams), portion: p } : null
  if (countsPieces(want)) {
    const own = portions.find((p) => !p.pack && !MEASURE.test(p.label))
    const typical = piece ? { label: label('piece'), grams: piece } : null
    const measure = want.unit === null ? portions.find((p) => !p.pack) : undefined
    const result = counted(own) ?? counted(typical) ?? counted(measure)
    if (result) return result
    if (serving === null) return { grams: null, portion: null }
    return want.unit === null
      ? { grams: round(want.count * serving), portion: null }
      : { grams: round(want.count * serving), portion: { label: label('piece'), grams: serving } }
  }
  const unit = want.unit ?? 'piece'
  const typical =
    unit === 'slice' || unit === 'piece'
      ? (portions.find((p) => !p.pack) ?? (serving === null ? null : { label: label(unit), grams: serving }))
      : { label: label(unit), grams: UNIT_GRAMS[unit] }
  const own =
    portions.find((p) => p.label === label(unit)) ?? portions.find((p) => PORTION_WORD[unit].test(p.label)) ?? typical
  return counted(own) ?? { grams: null, portion: null }
}
