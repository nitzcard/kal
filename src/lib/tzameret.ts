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
  /** Missing when Tzameret lists no fiber for the food (some brand products), so it isn't shown as a real 0. */
  fiber?: number
}

const API = 'https://data.gov.il/api/3/action/datastore_search'
const FOODS = 'c3cb0630-0650-46c1-a068-82d575c094b2'
const FIELDS = 'Code,shmmitzrach,english_name,food_energy,protein,total_fat,carbohydrates,total_dietary_fiber'
const FETCH = 100
const SHOW = 20
const TIMEOUT_MS = 10_000

/** Tzameret's own names and spellings for words people type differently ("גמבה" is "פלפל אדום" there). */
const SPELLING: Record<string, string> = {
  hummus: 'humus',
  schnitzel: 'shnitzel',
  tehina: 'tahini',
  גמבה: 'פלפל אדום',
  זוקיני: 'קישוא',
  עגבנייה: 'עגבניה',
  מלוואח: 'מלאווח',
}

const num = (v: unknown) => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : 0
}
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
/** A value the record leaves empty (null or ""), as opposed to a real 0. */
const given = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : num(v))

/** Map a raw (untrusted) record; null when it lacks a name or energy (a listed 0, as in water, counts). */
export function mapFood(r: unknown, lang: string): TzFood | null {
  if (!isRecord(r)) return null
  const he = str(r.shmmitzrach)
  const en = str(r.english_name)
  const name = (lang === 'he' ? he || en : en || he).replace(/\s+/g, ' ')
  const kcal = num(r.food_energy)
  // An empty record can carry a 0 too: with macros it isn't a real one.
  const zero = given(r.food_energy) === 0 && num(r.protein) + num(r.carbohydrates) + num(r.total_fat) < 1
  if (!name || !(kcal > 0 || zero)) return null
  return {
    id: String(num(r.Code) || name),
    name,
    kcal,
    protein: num(r.protein),
    carbs: num(r.carbohydrates),
    fat: num(r.total_fat),
    fiber: given(r.total_dietary_fiber),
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
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const sig = signal ? AbortSignal.any([signal, timeout]) : timeout
  const get = (extra: Record<string, string>) =>
    fetch(`${API}?${new URLSearchParams({ resource_id: FOODS, fields: FIELDS, limit: String(FETCH), ...extra })}`, {
      signal: sig,
    })
  // Every word matches as a prefix, so "ביסלי בר" finds "ביסלי ברביקיו" while it is still being typed.
  // The index splits words at a geresh ("צ'יפס" is "צ" + "יפס"), so the query splits there too.
  const prefixes = q
    .replace(/['’׳״]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => `${w}:*`)
    .join(' & ')
  let res = await get({ q: prefixes, plain: 'false' })
  if (!res.ok) res = await get({ q })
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

/* ---------- portions ---------- */

const SERVINGS = '755d28c0-75f7-40e1-9c8c-ecdd106f9b2d'

/** Tzameret's unit codes (its UNITS table is Hebrew only), as [English, Hebrew]. Grams (700) and kilograms (2000) are left out. */
const UNITS: Record<string, [string, string]> = {
  '100': ['unit', 'יחידה'],
  '101': ['very small unit', 'יחידה קטנה מאד'],
  '102': ['small unit', 'יחידה קטנה'],
  '103': ['medium unit', 'יחידה בינונית'],
  '104': ['large unit', 'יחידה גדולה'],
  '105': ['very large unit', 'יחידה גדולה מאד'],
  '106': ['small pouch', "פאוץ' קטן"],
  '107': ['medium pouch', "פאוץ' בינוני"],
  '200': ['cup', 'כוס'],
  '201': ['measuring cup', 'כוס מידה'],
  '202': ['mug', 'ספל'],
  '203': ['soup mug', 'ספל למרק'],
  '204': ['wine glass', 'כוס ליין'],
  '205': ['cup, cubed', 'כוס קוביות'],
  '206': ['cup, sliced', 'כוס פרוסות'],
  '207': ['cup, chopped', 'כוס קצוץ'],
  '208': ['cup, mashed', 'כוס מעוך'],
  '209': ['small wine glass', 'כוסית ליין'],
  '300': ['tbsp', 'כף'],
  '301': ['level tbsp', 'כף שטוחה'],
  '302': ['heaped tbsp', 'כף גדושה'],
  '304': ['ice cream scoop', 'כף לגלידה'],
  '305': ['small ladle', 'מצקת קטנה'],
  '307': ['large ladle', 'מצקת גדולה'],
  '308': ['measuring tbsp', 'כף מידה'],
  '400': ['tsp', 'כפית'],
  '401': ['level tsp', 'כפית שטוחה'],
  '402': ['heaped tsp', 'כפית גדושה'],
  '500': ['slice', 'פרוסה'],
  '501': ['thin slice', 'פרוסה דקה'],
  '502': ['medium slice', 'פרוסה בינונית'],
  '503': ['thick slice', 'פרוסה עבה'],
  '600': ['tub', 'גביע'],
  '601': ['very small tub', 'גביע קטן מאד'],
  '602': ['small tub', 'גביע קטן'],
  '603': ['medium tub', 'גביע בינוני'],
  '604': ['large tub', 'גביע גדול'],
  '605': ['split tub', 'גביע מחולק'],
  '800': ['serving', 'מנה'],
  '801': ['small serving', 'מנה קטנה'],
  '802': ['medium serving', 'מנה בינונית'],
  '803': ['large serving', 'מנה גדולה'],
  '900': ['package', 'אריזה'],
  '901': ['pack', 'חבילה'],
  '902': ['bar', 'חפיסה'],
  '903': ['bag', 'שקית'],
  '904': ['carton', 'קרטון'],
  '905': ['single pack', 'אריזה אישית'],
  '906': ['box', 'קופסה'],
  '907': ['tube', 'שפורפרת'],
  '908': ['jar', 'צנצנת'],
  '909': ['small carton', 'קרטון קטן'],
  '910': ['large carton', 'קרטון גדול'],
  '911': ['small pack', 'אריזה/שקית קטנה'],
  '912': ['large package', 'אריזה גדולה'],
  '1001': ['small plate', 'צלחת קטנה'],
  '1002': ['medium plate', 'צלחת בינונית'],
  '1003': ['large plate', 'צלחת גדולה'],
  '1004': ['soup plate', 'צלחת למרק'],
  '1005': ['soup bowl', 'קערית מרק'],
  '1006': ['dessert bowl', 'קערית לפתן'],
  '1007': ['disposable bowl', 'קערית חד-פעמית'],
  '1100': ['bottle', 'בקבוק'],
  '1101': ['small bottle', 'בקבוק קטן'],
  '1102': ['medium bottle', 'בקבוק בינוני'],
  '1103': ['large bottle', 'בקבוק גדול'],
  '1104': ['can', 'פחית'],
  '1105': ['small can', 'פחית קטנה'],
  '1106': ['large can', 'פחית גדולה'],
  '1201': ['stalk', 'גבעול'],
  '1202': ['strip', 'פס/מקל'],
  '1203': ['leaf', 'עלה'],
  '1204': ['ball', 'עיגול/כדור'],
  '1205': ['wedge', 'פלח'],
  '1206': ['triangle', 'משולש'],
  '1207': ['cube', 'ריבוע/ קוביה'],
  '1208': ['finger', 'אצבע'],
  '1209': ['roll', 'גליל'],
  '1210': ['tablet', 'טבליה'],
  '1211': ['clove', 'שן'],
  '1212': ['floret', 'פרח'],
  '1213': ['thick stick', 'מקל עבה'],
  '1214': ['thin stick', 'מקל דק'],
  '1215': ['head', 'ראש'],
  '1216': ['drop', 'טיפה'],
  '1217': ['cob', 'קלח'],
  '1218': ['handful', 'חופן'],
  '1219': ['snack bar', 'חטיף'],
  '1220': ['mini snack', 'חטיף מיני'],
  '1221': ['small snack', 'חטיף קטן'],
  '1222': ['medium snack', 'חטיף בינוני'],
  '1223': ['large snack', 'חטיף גדול'],
  '1224': ['roll (bread)', 'לחמניה'],
  '1225': ['candy', 'סוכריה'],
  '1226': ['pita', 'פיתה'],
  '1227': ['home-style pita', 'פיתה ביתית'],
  '1228': ['bunch', 'אשכולית'],
  '1229': ['small fillet', 'פילה קטן'],
  '1230': ['medium fillet', 'פילה בינוני'],
  '1231': ['large fillet', 'פילה גדול'],
  '1232': ['small, boneless', 'קטן ללא עצם'],
  '1233': ['medium, boneless', 'בינוני ללא עצם'],
  '1234': ['large, boneless', 'גדול ללא עצם'],
  '1235': ['small, whole', 'קטן שלם'],
  '1236': ['medium, whole', 'בינוני שלם'],
  '1237': ['large, whole', 'גדול שלם'],
}

export interface TzPortion {
  label: string
  grams: number
  /** A tub, package, bottle, can or snack as sold. */
  pack?: true
}

/** Tubs (6xx), packages (9xx), bottles and cans (11xx), pouches and snacks. */
const isPack = (code: number) => /^(6\d\d|9\d\d|11\d\d|10[67]|12(19|2[0-3]))$/.test(String(code))

/** Map raw (untrusted) serving rows to named portions, in Tzameret's unit order; unknown units and grams are dropped. */
export function mapPortions(records: unknown[], lang: string): TzPortion[] {
  const weights = new Map<number, number>()
  for (const r of records) {
    if (!isRecord(r)) continue
    const code = num(r.mida)
    const grams = num(r.mishkal)
    if (UNITS[String(code)] && grams > 0) weights.set(code, grams)
  }
  // A food measured by the spoon gets both spoons: 1 tbsp = 3 tsp. Prefer the plain spoon, else the level one.
  const tbsp = weights.get(300) ?? weights.get(301)
  const tsp = weights.get(400) ?? weights.get(401)
  if (tbsp && !tsp) weights.set(400, tbsp / 3)
  if (tsp && !tbsp) weights.set(300, tsp * 3)
  const out = [...weights].map(([code, grams]) => {
    const unit = UNITS[String(code)] ?? ['', '']
    return { code, label: lang === 'he' ? unit[1] : unit[0], grams: Math.round(grams * 10) / 10 }
  })
  return out
    .toSorted((a, b) => a.code - b.code)
    .map(({ code, label, grams }) => (isPack(code) ? { label, grams, pack: true } : { label, grams }))
}

/** The portions Tzameret lists for one food (1 tbsp, 1 pita…), with their weight in grams. */
export async function portionsTzameret(code: string, lang: string, signal?: AbortSignal): Promise<TzPortion[]> {
  const params = new URLSearchParams({
    resource_id: SERVINGS,
    filters: JSON.stringify({ mmitzrach: code }),
    limit: '50',
  })
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const res = await fetch(`${API}?${params}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  if (!res.ok) throw new Error(`Tzameret ${res.status}`)
  const data: unknown = await res.json()
  const records: unknown[] =
    isRecord(data) && isRecord(data.result) && Array.isArray(data.result.records) ? data.result.records : []
  return mapPortions(records, lang)
}
