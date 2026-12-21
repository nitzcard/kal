/**
 * Numbers as people, food labels and AI answers write them: "12.5", "12,5" (decimal comma), "1,200" (thousands),
 * ".5". A comma before exactly three digits is a thousands mark, unless the number starts with 0 ("0,125").
 */

/** A number inside a larger pattern (no capture groups). */
export const NUMBER = String.raw`(?:[1-9]\d{0,2}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:[.,]\d+)?)`

const THOUSANDS = /^-?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/

/** The value of text matched by NUMBER; NaN when it isn't a number. */
export const toNumber = (s: string) =>
  s === '' ? NaN : Number(THOUSANDS.test(s) ? s.replaceAll(',', '') : s.replace(',', '.'))

/** The first number in a value ("~120 kcal", "12-15" → 12, "-5" → -5); NaN when there is none. */
export function firstNumber(v: unknown): number {
  if (typeof v === 'number') return v
  if (typeof v !== 'string') return NaN
  // A minus counts only when it opens the number ("-5"), not between two ("12-15").
  const m = new RegExp(String.raw`(?<![\p{L}\d])[-−]?(?:${NUMBER}|\.\d+)|${NUMBER}`, 'u').exec(v)
  return m ? toNumber(m[0].replace('−', '-').replace(/^(-?)\./, '$10.')) : NaN
}
