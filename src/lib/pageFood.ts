/**
 * Reads nutrition values out of a food or product web page (worker/index.ts `POST /api/page` fetches it).
 * First schema.org `NutritionInformation` in JSON-LD; else the label text ("Energy 250 kcal", "חלבונים 12 גרם").
 */
import { isRecord } from './guards'

export interface PageNutrition {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  /** 'g100': per 100 g / 100 ml (Israeli labels give this); 'serving': per one serving of `grams` g, when known. */
  basis: 'g100' | 'serving'
  grams?: number
}

export interface PageFood {
  name: string
  nutrition: PageNutrition | null
  /** Page text around the nutrition labels, for the AI when no values could be read. */
  text: string
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

const decode = (s: string) =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })

/** Visible text: scripts, styles and tags dropped; block ends become line breaks. */
export function htmlToText(html: string): string {
  return decode(
    html
      .replace(/<(head|title|script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/?(p|div|tr|li|h\d|br|table|section|article|dt|dd)\b[^>]*>/gi, '\n')
      .replace(/<\/t[dh]>/gi, ' \t ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n[\s]*/g, '\n')
    .trim()
}

/** A number like "12", "12.5" or "12,5" at the start of a value ("12 g", "250 kcal"); NaN when there is none. */
const leadingNumber = (v: unknown) => {
  if (typeof v === 'number') return v
  if (typeof v !== 'string') return NaN
  const m = v.match(/-?\d+(?:[.,]\d+)?/)
  return m ? Number(m[0].replace(',', '.')) : NaN
}

const meta = (html: string, prop: string) =>
  html
    .match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i'))?.[0]
    .match(/content=(?:"([^"]*)"|'([^']*)')/i)
    ?.slice(1)
    .find((v) => v !== undefined)

/** The product name: JSON-LD name, else og:title, else <title>, without the " | Site" tail. */
function pageName(html: string, ldName?: string) {
  const raw = ldName ?? meta(html, 'og:title') ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''
  const name = decode(raw).replace(/\s+/g, ' ').trim()
  return name.split(/ [|–—] /)[0]?.trim() || name
}

/** Every JSON-LD object on the page, nested graphs and arrays flattened. */
function jsonLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk)
    if (!isRecord(v)) return
    out.push(v)
    if (v['@graph']) walk(v['@graph'])
  }
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1] ?? ''))
    } catch {
      // A broken block is skipped; the label text is still read.
    }
  }
  return out
}

function fromJsonLd(html: string): { name?: string; nutrition: PageNutrition | null } {
  for (const o of jsonLd(html)) {
    const n = o.nutrition
    if (!isRecord(n)) continue
    const kcal = leadingNumber(n.calories)
    if (!Number.isFinite(kcal)) continue
    const val = (k: string) => {
      const x = leadingNumber(n[k])
      return Number.isFinite(x) ? x : 0
    }
    const size = typeof n.servingSize === 'string' ? n.servingSize : ''
    const grams = /\d\s*(g|gr|gram|ml|גרם|ג|מ"ל)\b/i.test(size) ? leadingNumber(size) : NaN
    const per100 = grams === 100
    return {
      name: typeof o.name === 'string' ? o.name : undefined,
      nutrition: {
        kcal,
        protein: val('proteinContent'),
        carbs: val('carbohydrateContent'),
        fat: val('fatContent'),
        fiber: val('fiberContent'),
        basis: per100 ? 'g100' : 'serving',
        grams: !per100 && grams > 0 ? grams : undefined,
      },
    }
  }
  return { nutrition: null }
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`
/** Between a label and its value: no digits, at most a short run of words ("(g)", "ל-100 גרם" is caught separately). */
const GAP = String.raw`[^\d]{0,30}?`

/** The first value after any of these labels, skipping "of which" rows by matching the main label first. */
function labelValue(text: string, labels: string[]) {
  for (const label of labels) {
    const m = text.match(new RegExp(`(?:^|[^\\p{L}])(?:${label})${GAP}${NUM}`, 'iu'))
    if (m?.[1]) return Number(m[1].replace(',', '.'))
  }
  return NaN
}

/** Energy in kcal: a number marked kcal/קלוריות wins; kJ alone is converted. */
function energy(text: string) {
  const near = text.match(new RegExp(`(?:אנרגיה|קלוריות|energy|calories)[^\\n]{0,80}`, 'iu'))?.[0] ?? ''
  const kcal = near.match(new RegExp(`${NUM}\\s*(?:kcal|ק"ק|קק"ל|קלוריות|cal\\b)`, 'iu'))?.[1]
  if (kcal) return Number(kcal.replace(',', '.'))
  const kj = near.match(new RegExp(`${NUM}\\s*(?:kj|קילו\\s*ג'?ול)`, 'iu'))?.[1]
  if (kj) return Math.round(Number(kj.replace(',', '.')) / 4.184)
  return labelValue(text, ['אנרגיה', 'קלוריות', 'energy', 'calories'])
}

function fromText(text: string): PageNutrition | null {
  let kcal = energy(text)
  const protein = labelValue(text, ['חלבונים', 'חלבון', 'proteins?'])
  const carbs = labelValue(text, ['סך(?:\\s*ה)?פחמימות', 'פחמימות', 'carbohydrates?', 'carbs'])
  const fat = labelValue(text, ['סך(?:\\s*ה)?שומנים', 'שומנים', 'שומן', 'total fat', 'fat'])
  const fiber = labelValue(text, ['סיבים תזונתיים', 'סיבים', 'dietary fib(?:er|re)', 'fib(?:er|re)'])
  const macros = [protein, carbs, fat].filter(Number.isFinite)
  if (!macros.length) return null
  const z = (v: number) => (Number.isFinite(v) ? v : 0)
  if (!Number.isFinite(kcal)) kcal = Math.round(z(protein) * 4 + z(carbs) * 4 + z(fat) * 9)
  if (!kcal) return null
  // Israeli labels list values per 100 g / 100 ml by law, so that is assumed unless only a serving is named.
  const serving = /(?:per|ל-?|למנה של)\s*(?:serving|מנה)/iu.test(text) && !/100\s*(?:g|ml|גרם|ג|מ"ל)/iu.test(text)
  return {
    kcal,
    protein: z(protein),
    carbs: z(carbs),
    fat: z(fat),
    fiber: z(fiber),
    basis: serving ? 'serving' : 'g100',
  }
}

const MAX_TEXT = 3000
const LABELS = /ערכים תזונתיים|סימון תזונתי|אנרגיה|קלוריות|nutrition|energy|calories/iu

export function extractPageFood(html: string): PageFood {
  const ld = fromJsonLd(html)
  const text = htmlToText(html)
  // Labels are read from the nutrition section on, so "low fat" in a description earlier on is not taken for a value.
  const at = text.search(LABELS)
  const nutrition = ld.nutrition ?? (at < 0 ? null : fromText(text.slice(at)))
  return {
    name: pageName(html, ld.name),
    nutrition,
    text: at < 0 ? text.slice(0, MAX_TEXT) : text.slice(Math.max(0, at - 300), at - 300 + MAX_TEXT),
  }
}

/** A pasted link: anything starting with http(s):// or www. */
export const isLink = (q: string) => /^(https?:\/\/|www\.)\S+$/i.test(q.trim())

/** The barcode of an Open Food Facts product link; its own API answers those. */
export const offBarcode = (url: string) => url.match(/openfoodfacts\.org\/(?:[a-z-]+\/)?product\/(\d{8,14})/i)?.[1]
