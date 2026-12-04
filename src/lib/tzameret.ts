/**
 * Tzameret — the Israeli Ministry of Health food composition database, served free (no key, CORS open)
 * by the data.gov.il CKAN datastore API. Values are per 100 g.
 */

import { isRecord } from './guards'

export interface TzFood {
  id: string
  name: string
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber: number
}

const API = 'https://data.gov.il/api/3/action/datastore_search'
const FOODS = 'c3cb0630-0650-46c1-a068-82d575c094b2'
const FIELDS = 'Code,shmmitzrach,english_name,food_energy,protein,total_fat,carbohydrates,total_dietary_fiber'
const FETCH = 100
const SHOW = 20
const TIMEOUT_MS = 10_000

/** Tzameret's own English spellings for words people type differently. */
const SPELLING: Record<string, string> = { hummus: 'humus', schnitzel: 'shnitzel', tehina: 'tahini' }

const num = (v: unknown) => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : 0
}
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Map a raw (untrusted) record; null when it lacks a name or energy. */
export function mapFood(r: unknown, lang: string): TzFood | null {
  if (!isRecord(r)) return null
  const he = str(r.shmmitzrach)
  const en = str(r.english_name)
  const name = (lang === 'he' ? he || en : en || he).replace(/\s+/g, ' ')
  const kcal = num(r.food_energy)
  if (!name || !kcal) return null
  return {
    id: String(num(r.Code) || name),
    name,
    kcal,
    protein: num(r.protein),
    carbs: num(r.carbohydrates),
    fat: num(r.total_fat),
    fiber: num(r.total_dietary_fiber),
  }
}

/** The API's own order is poor ("humus" lists snacks first), so plain foods named after the term come first. */
export function rank(foods: TzFood[], term: string): TzFood[] {
  const t = term.toLowerCase()
  const score = (name: string) => {
    const n = name.toLowerCase()
    if (n === t) return 0
    if (n.split(',')[0]?.trim() === t) return 1
    if (n.startsWith(t)) return 2
    return 3
  }
  return foods
    .map((f) => ({ f, s: score(f.name) }))
    .toSorted((a, b) => a.s - b.s || a.f.name.length - b.f.name.length)
    .map((x) => x.f)
}

export async function searchTzameret(query: string, lang: string, signal?: AbortSignal): Promise<TzFood[]> {
  const term = query
    .replace(/[^\p{L}\p{M}\p{N}'’׳״ ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (term.length < 2 || /^\d+$/.test(term)) return []
  const q = term
    .split(' ')
    .map((w) => SPELLING[w.toLowerCase()] ?? w)
    .join(' ')
  const params = new URLSearchParams({ resource_id: FOODS, q, fields: FIELDS, limit: String(FETCH) })
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const res = await fetch(`${API}?${params}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  if (!res.ok) throw new Error(`Tzameret ${res.status}`)
  const data: unknown = await res.json()
  const records: unknown[] =
    isRecord(data) && isRecord(data.result) && Array.isArray(data.result.records) ? data.result.records : []
  const seen = new Set<string>()
  const foods = records
    .map((r) => mapFood(r, lang))
    .filter((f): f is TzFood => {
      if (!f || seen.has(f.id)) return false
      seen.add(f.id)
      return true
    })
  return rank(foods, q).slice(0, SHOW)
}
