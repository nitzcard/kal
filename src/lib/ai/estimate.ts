/** Food estimates: a description or photo in, a list of foods with calories and macros out, from the chosen provider. */
import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod/mini'
import type { EstimatedItem, Lang, Settings } from '../../types'
import { round1 } from '../macros'
import { firstNumber } from '../number'
import {
  AiError,
  FALLBACK_MODELS,
  fetchWithTimeout,
  geminiEnvelope,
  openAiEnvelope,
  readEnvelope,
  REQUEST_TIMEOUT_MS,
  sleep,
  hasKey,
  takesEffort,
  FREE_AI_URL,
  VERCEL_AI_URL,
} from './core'

export interface AiImage {
  /** base64 without the data: prefix */
  data: string
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
}

const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Short food name' },
          amount: { type: 'string', description: 'Portion as eaten, e.g. "2 large", "150 g", "1 cup"' },
          grams: { type: 'number', description: 'Estimated weight of the portion in grams' },
          kcal: { type: 'number' },
          protein_g: { type: 'number' },
          carbs_g: { type: 'number' },
          fat_g: { type: 'number' },
          fiber_g: { type: 'number' },
        },
        required: ['name', 'amount', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
} as const

function systemPrompt(lang: Lang) {
  const language = lang === 'he' ? 'Hebrew' : 'English'
  return `You estimate the nutrition of food a person ate, for their calorie diary.

Split the description (and photo, if one is attached) into separate food items. For each item give the portion as eaten and your best estimate of total calories and grams of protein, carbohydrates, fat and dietary fiber for that portion — not per 100 g.

- When a portion is not stated, assume a typical single adult portion and say what you assumed in "amount".
- When the text includes nutrition values (e.g. a table copied from a nutrition site such as foodsdictionary), use those values, scaled from their basis (often per 100 g) to the portion eaten; if no portion eaten is stated, use the serving it lists, or else 100 g. A pasted table is one food, not a list of foods.
- In "grams", give the weight of the portion in grams (estimate it if not stated).
- Account for cooking oil, butter, sauces and dressings that the dish normally includes; list a large added fat (e.g. a tablespoon of oil) as its own item.
- Use local knowledge for regional dishes and brands, including Israeli foods (e.g. hummus, sabich, bourekas, Tnuva products).
- Round kcal to whole numbers and macros to one decimal. Make kcal consistent with 4/4/9 kcal per gram of protein/carbs/fat, allowing for alcohol and fibre.
- Write "name" and "amount" in ${language}.
- If the input is not food or drink, return an empty items list.

Respond with JSON only, matching: {"items":[{"name":string,"amount":string,"grams":number,"kcal":number,"protein_g":number,"carbs_g":number,"fat_g":number,"fiber_g":number}]}`
}

function recalcPrompt(lang: Lang, count: number) {
  return `${systemPrompt(lang)}

This is a re-check of foods already logged in the diary. The message is a numbered list of ${count} foods, each with the portion as logged after "—".
- Return exactly ${count} items, one per line, in the same order. Never split a line into several items, merge lines or drop one.
- Keep each "name" and "amount" exactly as written in the line; when a line has no portion, assume a typical single adult portion and give it in "amount".
- Estimate the nutrition of that exact portion as carefully as you can.`
}

/** Lenient number: models sometimes return "12.5", "~120" or "1,200 kcal"; anything unusable becomes 0. */
const looseNum = z.pipe(
  z.optional(z.unknown()),
  z.transform((v) => {
    const n = firstNumber(v)
    return Number.isFinite(n) && n >= 0 ? n : 0
  }),
)

const rawItemSchema = z.object({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(500)),
  amount: z.catch(z.string().check(z.maxLength(200)), ''),
  grams: looseNum,
  kcal: looseNum,
  protein_g: looseNum,
  carbs_g: looseNum,
  fat_g: looseNum,
  fiber_g: looseNum,
})
const responseSchema = z.object({ items: z.array(z.unknown()) })

export function parseItems(text: string): EstimatedItem[] {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end < start) throw new AiError('parse')
  let json: unknown
  try {
    json = JSON.parse(cleaned.slice(start, end + 1))
  } catch (e) {
    throw new AiError('parse', 'parse', { cause: e })
  }
  const data = responseSchema.safeParse(json)
  if (!data.success) throw new AiError('parse', 'parse', { cause: data.error })
  // Validate each item on its own: one malformed item shouldn't discard the rest.
  return data.data.items.flatMap((raw) => {
    const r = rawItemSchema.safeParse(raw)
    if (!r.success) return []
    const i = r.data
    return [
      {
        name: i.name,
        amount: i.amount.trim(),
        grams: Math.round(i.grams) || undefined,
        kcal: Math.round(i.kcal),
        protein: round1(i.protein_g),
        carbs: round1(i.carbs_g),
        fat: round1(i.fat_g),
        fiber: round1(i.fiber_g),
      },
    ]
  })
}

const userText = (description: string, hasImage: boolean) =>
  description.trim() || (hasImage ? 'Estimate the food in this photo.' : '')

/* ---------- Claude (Anthropic SDK) ---------- */

async function estimateAnthropic(s: Settings, description: string, image?: AiImage, system = systemPrompt(s.lang)) {
  // Loaded on demand so the SDK stays out of the initial bundle.
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey: s.keys.anthropic, dangerouslyAllowBrowser: true, timeout: REQUEST_TIMEOUT_MS })
  const content: Anthropic.Beta.BetaContentBlockParam[] = []
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } })
  content.push({ type: 'text', text: userText(description, !!image) })
  const model = s.models.anthropic || 'claude-opus-5-5'
  const useFallback = FALLBACK_MODELS.has(model)
  try {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      system,
      messages: [{ role: 'user', content }],
      output_config: {
        ...(takesEffort(model) ? { effort: 'medium' as const } : {}),
        format: { type: 'json_schema', schema: ITEM_SCHEMA },
      },
      ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    })
    if (response.stop_reason === 'refusal') throw new AiError('refusal')
    // Newer models end this way when the answer never matched the schema: it may be cut off, so none of it is used.
    if (String(response.stop_reason) === 'schema_enforcement_failed') throw new AiError('parse')
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    return parseItems(text)
  } catch (e) {
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
      throw new AiError('key')
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', 'rate', { cause: e })
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new AiError('timeout', 'timeout', { cause: e })
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('network', e.message, { cause: e })
    if (e instanceof Anthropic.APIError) throw new AiError('generic', e.message, { cause: e })
    throw new AiError('generic', e instanceof Error ? e.message : String(e), { cause: e })
  }
}

/* ---------- OpenAI-compatible (OpenAI, the free AI through Kal's server) ---------- */

async function estimateOpenAiCompatible(
  url: string,
  key: string | undefined,
  model: string,
  strictSchema: boolean,
  s: Settings,
  description: string,
  image?: AiImage,
  system = systemPrompt(s.lang),
) {
  const userContent: unknown[] = [{ type: 'text', text: userText(description, !!image) }]
  if (image)
    userContent.unshift({ type: 'image_url', image_url: { url: `data:${image.mediaType};base64,${image.data}` } })
  const body = {
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userContent },
    ],
    response_format: strictSchema
      ? { type: 'json_schema', json_schema: { name: 'food_items', strict: true, schema: ITEM_SCHEMA } }
      : { type: 'json_object' },
  }
  const send = () =>
    fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body),
    })
  let res = await send()
  // The free service is often briefly saturated; wait and retry a couple of times.
  const busy = (r: Response) => r.status === 402 || r.status === 429 || r.status === 503
  // oxlint-disable-next-line no-unmodified-loop-condition -- `key` is a guard: only the keyless free tier retries
  for (let attempt = 0; !key && busy(res) && attempt < 2; attempt++) {
    await sleep(6000 * (attempt + 1))
    res = await send()
  }
  if (!key && busy(res)) throw new AiError('freeRate')
  if (res.status === 401 || res.status === 403) throw new AiError('key')
  if (res.status === 429 || res.status === 503) throw new AiError('rate')
  if (!res.ok) throw new AiError('generic', `${res.status} ${(await res.text()).slice(0, 200)}`)
  const data = await readEnvelope(res, openAiEnvelope)
  const msg = data.choices?.[0]?.message
  if (msg?.refusal) throw new AiError('refusal')
  return parseItems(msg?.content ?? '')
}

/* ---------- Google Gemini ---------- */

async function estimateGemini(s: Settings, description: string, image?: AiImage, system = systemPrompt(s.lang)) {
  const model = s.models.gemini || 'gemini-2.5-flash'
  const parts: unknown[] = [{ text: userText(description, !!image) }]
  if (image) parts.unshift({ inline_data: { mime_type: image.mediaType, data: image.data } })
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.keys.gemini },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    },
  )
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    const txt = await res.text()
    if (/api key|API_KEY|permission/i.test(txt)) throw new AiError('key')
    throw new AiError('generic', txt.slice(0, 200))
  }
  if (res.status === 429 || res.status === 503) throw new AiError('rate')
  if (!res.ok) throw new AiError('generic', `${res.status}`)
  const data = await readEnvelope(res, geminiEnvelope)
  const c = data.candidates?.[0]
  if (!c || c.finishReason === 'SAFETY') throw new AiError('refusal')
  return parseItems(c.content?.parts?.map((p) => p.text ?? '').join('') ?? '')
}

/* ---------- entry point ---------- */

export const supportsImages = (s: Settings) => s.provider !== 'free'

export async function estimateFood(
  s: Settings,
  description: string,
  image?: AiImage,
  system = systemPrompt(s.lang),
): Promise<EstimatedItem[]> {
  if (!hasKey(s)) throw new AiError('nokey')
  switch (s.provider) {
    case 'anthropic':
      return estimateAnthropic(s, description, image, system)
    case 'openai':
      return estimateOpenAiCompatible(
        'https://api.openai.com/v1/chat/completions',
        s.keys.openai,
        s.models.openai || 'gpt-5-mini',
        true,
        s,
        description,
        image,
        system,
      )
    case 'gemini':
      return estimateGemini(s, description, image, system)
    case 'vercel':
      return estimateOpenAiCompatible(
        VERCEL_AI_URL,
        s.keys.vercel,
        s.models.vercel || 'openai/gpt-5-mini',
        false,
        s,
        description,
        image,
        system,
      )
    case 'free':
      return estimateOpenAiCompatible(FREE_AI_URL, undefined, 'free', false, s, description, undefined, system)
    default: {
      const unknown: never = s.provider
      throw new AiError('generic', `Unknown provider: ${String(unknown)}`)
    }
  }
}

/**
 * Re-checks foods already in the diary: one line per food ("name — amount"), one estimate back per line, in the same
 * order. The model keeps each line as one food, so the answers can be matched to the lines by position; an answer with
 * a different count is refused rather than guessed at.
 */
export async function recalculateFoods(s: Settings, lines: readonly string[]): Promise<EstimatedItem[]> {
  const list = lines.map((l, i) => `${i + 1}. ${l}`).join('\n')
  const items = await estimateFood(s, list, undefined, recalcPrompt(s.lang, lines.length))
  if (items.length !== lines.length) throw new AiError('parse', `expected ${lines.length} items, got ${items.length}`)
  return items
}

/** Downscale a photo before upload: smaller payload, faster, cheaper. */
export async function fileToImage(file: File, maxSide = 1280): Promise<AiImage & { preview: string }> {
  let bitmap: ImageBitmap
  try {
    // Fails for formats the browser can't decode (e.g. HEIC outside Safari).
    bitmap = await createImageBitmap(file)
  } catch (e) {
    throw new AiError('image', 'image', { cause: e })
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new AiError('image')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const preview = canvas.toDataURL('image/jpeg', 0.85)
    const data = preview.slice(preview.indexOf(',') + 1)
    if (!data) throw new AiError('image')
    return { data, mediaType: 'image/jpeg', preview }
  } finally {
    bitmap.close()
  }
}
