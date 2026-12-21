/** Open Food Facts — free, open product database (no key needed). */

import { isRecord, MAX_PACKAGE_G } from './guards'

export interface OffProduct {
  id: string
  name: string
  brand?: string
  /** The product's barcode, when the API sent one. */
  barcode?: string
  kcal: number
  protein: number
  carbs: number
  fat: number
  /** Missing when the product lists no fiber, so it isn't shown as a real 0. */
  fiber?: number
  serving?: number
}

const FIELDS = 'code,product_name,product_name_he,product_name_en,brands,product_quantity,serving_quantity,nutriments'

const str = (v: unknown) => (typeof v === 'string' ? v : undefined)

/** The barcode API sends brands as "A, B"; search sends ["xx:A", "xx:B"]. */
const firstBrand = (v: unknown) =>
  str(Array.isArray(v) ? v[0] : v)
    ?.split(',')[0]
    ?.replace(/^[a-z]{2}:/, '')
    .trim()

/** The search endpoint parses `q` as Lucene syntax, so strip punctuation and lowercase AND / OR / NOT. */
const plainTerms = (q: string) =>
  q
    .replace(/[^\p{L}\p{M}\p{N}%.,'’׳״]+/gu, ' ')
    .trim()
    .toLowerCase()

const num = (v: unknown) => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : 0
}

/** A value given as a real 0, as opposed to one left out. */
const listsZero = (v: unknown) => v === 0 || (typeof v === 'string' && v.trim() !== '' && Number(v) === 0)

/** Map a raw (untrusted) Open Food Facts product; null when it lacks a name or energy (a listed 0, as in water, counts). */
export function mapProduct(p: unknown, lang: string): OffProduct | null {
  if (!isRecord(p)) return null
  const nm = isRecord(p.nutriments) ? p.nutriments : {}
  let kcal = num(nm['energy-kcal_100g'])
  if (!kcal && nm['energy_100g']) kcal = num(nm['energy_100g']) / 4.184
  const local = str(lang === 'he' ? p.product_name_he : p.product_name_en)
  const name = (local || str(p.product_name))?.trim()
  const macros = num(nm['proteins_100g']) + num(nm['carbohydrates_100g']) + num(nm['fat_100g'])
  const zero = listsZero(nm['energy-kcal_100g'] ?? nm['energy_100g']) && macros < 1
  if (!name || !(kcal > 0 || zero)) return null
  const pack = num(p.product_quantity)
  const serving = pack > 0 && pack <= MAX_PACKAGE_G ? pack : num(p.serving_quantity)
  return {
    id: str(p.code) ?? name,
    name,
    brand: firstBrand(p.brands),
    barcode: str(p.code)?.match(/^\d{8,14}$/)?.[0],
    kcal,
    protein: num(nm['proteins_100g']),
    carbs: num(nm['carbohydrates_100g']),
    fat: num(nm['fat_100g']),
    fiber:
      nm['fiber_100g'] === undefined || nm['fiber_100g'] === null || nm['fiber_100g'] === ''
        ? undefined
        : num(nm['fiber_100g']),
    serving: serving > 0 ? serving : undefined,
  }
}

const TIMEOUT_MS = 15_000

/** Caller's abort signal combined with a hard timeout, so a hung request can't spin forever. */
const withTimeout = (signal?: AbortSignal) =>
  signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS)

export async function searchOff(query: string, lang: string, signal?: AbortSignal): Promise<OffProduct[]> {
  const q = query.trim()
  if (/^\d{8,14}$/.test(q)) {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${q}.json?fields=${FIELDS}`, {
      signal: withTimeout(signal),
    })
    if (res.status === 404) return [] // no such product; any other failure is shown as one
    if (!res.ok) throw new Error(`Open Food Facts ${res.status}`)
    const data: unknown = await res.json()
    const p = isRecord(data) ? mapProduct(data.product, lang) : null
    return p ? [p] : []
  }
  const terms = plainTerms(q)
  if (!terms) return []
  const params = new URLSearchParams({
    // The last word is a prefix, so a half-typed word still finds products.
    q: /[\p{L}\p{N}]$/u.test(terms) ? `${terms}*` : terms,
    langs: lang === 'he' ? 'he,en' : 'en',
    page_size: '24',
    fields: FIELDS,
  })
  // The legacy /cgi/search.pl answers 503 to anyone who isn't signed in, so search goes to Search-a-licious.
  const hits = async (p: URLSearchParams): Promise<unknown[]> => {
    const url = `https://search.openfoodfacts.org/search?${p}`
    let res = await fetch(url, { signal: withTimeout(signal) })
    if (res.status === 503 || res.status === 429) {
      await new Promise((r) => setTimeout(r, 1500))
      signal?.throwIfAborted()
      res = await fetch(url, { signal: withTimeout(signal) })
    }
    if (!res.ok) throw new Error(`Open Food Facts ${res.status}`)
    const data: unknown = await res.json()
    return isRecord(data) && Array.isArray(data.hits) ? data.hits : []
  }
  // The brand is not part of free-text search, so "מקרל השף המהיר" (product + brand) finds nothing.
  // Each word is also looked up in the brand field; a brand hit must then match every word in name or brand.
  const words = terms.split(' ').slice(0, 3)
  const namedHits = hits(params)
  const brandHits = words.map((w) =>
    hits(new URLSearchParams({ q: `brands:*${w}*`, page_size: '50', fields: FIELDS })).catch(() => []),
  )
  const [named, ...branded] = await Promise.all([namedHits, ...brandHits])
  const matchesAll = (p: OffProduct) => {
    const hay = `${p.name} ${p.brand ?? ''}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  }
  const seen = new Set<string>()
  return [
    ...(named ?? []).map((p) => mapProduct(p, lang)),
    ...branded.flat().map((p) => {
      const m = mapProduct(p, lang)
      return m && matchesAll(m) ? m : null
    }),
  ].filter((p): p is OffProduct => {
    if (!p || seen.has(p.id)) return false
    seen.add(p.id)
    return true
  })
}
