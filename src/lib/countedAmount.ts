/**
 * An amount counted in a unit of the food ("3 פרוסות", "1 בננה (120 ג׳)", "6 יחידות בינוניות (כ-180 גרם)"): how many,
 * what one of them is called, and the grams when the amount names them. The amount page counts in that unit, so 2 means
 * 2 slices, not 2 times the whole portion.
 */

export interface CountedAmount {
  count: number
  /** The unit as one of it reads ("פרוסה") and as several read ("פרוסות"). */
  one: string
  many: string
  /** The grams of the whole amount, when it names them. */
  grams?: number
}

/** Hebrew unit and size words, one → many. Words not listed keep their form unless a regular ending gives it away. */
const HE: [one: string, many: string][] = [
  ['פרוסה', 'פרוסות'],
  ['יחידה', 'יחידות'],
  ['חתיכה', 'חתיכות'],
  ['כף', 'כפות'],
  ['כפית', 'כפיות'],
  ['כוס', 'כוסות'],
  ['חופן', 'חופנים'],
  ['ביצה', 'ביצים'],
  ['מנה', 'מנות'],
  ['גביע', 'גביעים'],
  ['שקית', 'שקיות'],
  ['קופסה', 'קופסאות'],
  ['בקבוק', 'בקבוקים'],
  ['פחית', 'פחיות'],
  ['חבילה', 'חבילות'],
  ['פיתה', 'פיתות'],
  ['לחמניה', 'לחמניות'],
  ['לחמנייה', 'לחמניות'],
  ['קציצה', 'קציצות'],
  ['לביבה', 'לביבות'],
  ['גדושה', 'גדושות'],
  ['שטוחה', 'שטוחות'],
  ['גדולה', 'גדולות'],
  ['קטנה', 'קטנות'],
  ['בינונית', 'בינוניות'],
  ['גדול', 'גדולים'],
  ['קטן', 'קטנים'],
  ['בינוני', 'בינוניים'],
  ['שלם', 'שלמים'],
  ['שלמה', 'שלמות'],
]
const MANY = new Map(HE)
const ONE = new Map(HE.map(([o, m]) => [m, o]))

/** One word in the other number: a listed word, a Hebrew ‑ה/‑ות ending, or an English -s. */
function inflect(word: string, toMany: boolean) {
  const listed = (toMany ? MANY : ONE).get(word)
  if (listed) return listed
  if (/^\p{Script=Hebrew}+$/u.test(word)) {
    if (toMany) return word.endsWith('ה') ? `${word.slice(0, -1)}ות` : word
    return word.endsWith('ות') && word.length > 3 ? `${word.slice(0, -2)}ה` : word
  }
  if (/^[a-z]+$/i.test(word)) {
    if (toMany) return /(?:s|x|ch|sh)$/i.test(word) ? word : `${word}s`
    return /[^s]s$/i.test(word) && word.length > 3 ? word.slice(0, -1) : word
  }
  return word
}

/**
 * The unit in both numbers. Hebrew turns word by word, adjectives too ("כפות גדושות" → "כף גדושה"); English only its last
 * word ("medium unit" → "medium units"); a unit with a comma stays as it is.
 */
export function unitForms(unit: string, count: number) {
  const turn = (toMany: boolean) => {
    if (unit.includes(',')) return unit
    const words = unit.split(' ')
    return words
      .map((w, i) => (/\p{Script=Hebrew}/u.test(w) || i === words.length - 1 ? inflect(w, toMany) : w))
      .join(' ')
  }
  return count === 1 ? { one: unit, many: turn(true) } : { one: turn(false), many: unit }
}

/** "1 פרוסה", "2 פרוסות": the count with its unit in the right number. */
export const countedText = (count: number, unit: { one: string; many: string }, n: (v: number) => string) =>
  `${n(count)} ${count === 1 ? unit.one : unit.many}`

const NUM = String.raw`\d+(?:[.,]\d+)?`
const GRAM = String.raw`(?:grams?|g|ג['׳’]|גרם)`
const COUNTED = new RegExp(
  String.raw`^(${NUM})\s*(?:[×x*]\s*(${NUM})\s*)?([^\d()]+?)\s*(?:\(\s*(?:כ[-־]?\s*|~\s*)?(${NUM})\s*${GRAM}\s*\))?$`,
  'iu',
)
const IS_GRAMS = new RegExp(`^${GRAM}$`, 'iu')

/** Reads a counted amount; null for grams alone ("120 ג׳"), text with no leading number, or anything else. */
export function countedIn(amount?: string): CountedAmount | null {
  const m = COUNTED.exec((amount ?? '').trim())
  if (!m) return null
  const num = (s?: string) => (s ? Number(s.replace(',', '.')) : 1)
  // "1 × 4 כפות" (an older way the app wrote a portion) is 4 of them.
  const count = num(m[1]) * num(m[2])
  const unit = (m[3] ?? '').trim()
  if (!count || !unit || IS_GRAMS.test(unit) || /[,،]/.test(unit)) return null
  const grams = m[4] ? num(m[4]) : undefined
  return { count, ...unitForms(unit, count), ...(grams ? { grams } : {}) }
}
