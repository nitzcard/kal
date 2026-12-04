/** Open Food Facts — free, open product database (no key needed). */

import { isRecord } from './guards'

export interface OffProduct {
  id: string
  name: string
  brand?: string
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  serving?: number
}

const FIELDS = 'code,product_name,product_name_he,product_name_en,brands,serving_quantity,nutriments'

const str = (v: unknown) => (typeof v === 'string' ? v : undefined)

const num = (v: unknown) => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : 0
}

/** Map a raw (untrusted) Open Food Facts product; null when it lacks a name or energy. */
export function mapProduct(p: unknown, lang: string): OffProduct | null {
  if (!isRecord(p)) return null
  const nm = isRecord(p.nutriments) ? p.nutriments : {}
  let kcal = num(nm['energy-kcal_100g'])
  if (!kcal && nm['energy_100g']) kcal = num(nm['energy_100g']) / 4.184
  const local = str(lang === 'he' ? p.product_name_he : p.product_name_en)
  const name = (local || str(p.product_name))?.trim()
  if (!name || !kcal) return null
  const serving = num(p.serving_quantity)
  return {
    id: str(p.code) ?? name,
    name,
    brand: str(p.brands)?.split(',')[0]?.trim(),
    kcal,
    protein: num(nm['proteins_100g']),
    carbs: num(nm['carbohydrates_100g']),
    fat: num(nm['fat_100g']),
    fiber: num(nm['fiber_100g']),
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
    if (!res.ok) return []
    const data: unknown = await res.json()
    const p = isRecord(data) ? mapProduct(data.product, lang) : null
    return p ? [p] : []
  }
  const params = new URLSearchParams({
    search_terms: q,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: '24',
    fields: FIELDS,
    lc: lang,
  })
  // The Israeli subdomain ranks local products first, which helps Hebrew queries.
  const hosts =
    lang === 'he'
      ? ['il.openfoodfacts.org', 'world.openfoodfacts.org']
      : ['world.openfoodfacts.org', 'world.openfoodfacts.org']
  let res: Response | undefined
  // Search is rate-limited and occasionally returns 503; retry once (on the other host for Hebrew).
  for (const [i, host] of hosts.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1500))
    signal?.throwIfAborted()
    res = await fetch(`https://${host}/cgi/search.pl?${params}`, { signal: withTimeout(signal) })
    if (res.ok || (res.status !== 503 && res.status !== 429)) break
  }
  if (!res?.ok) throw new Error(`Open Food Facts ${res?.status}`)
  const data: unknown = await res.json()
  const products: unknown[] = isRecord(data) && Array.isArray(data.products) ? data.products : []
  const seen = new Set<string>()
  return products
    .map((p) => mapProduct(p, lang))
    .filter((p): p is OffProduct => {
      if (!p || seen.has(p.id)) return false
      seen.add(p.id)
      return true
    })
}
