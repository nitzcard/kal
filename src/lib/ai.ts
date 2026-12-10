import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod/mini'
import type { EstimatedItem, Lang, Settings } from '../types'

export type AiErrorCode = 'key' | 'nokey' | 'rate' | 'freeRate' | 'refusal' | 'parse' | 'timeout' | 'image' | 'generic'

export class AiError extends Error {
  override name = 'AiError'
  readonly code: AiErrorCode
  constructor(code: AiErrorCode, message: string = code, options?: ErrorOptions) {
    super(message, options)
    this.code = code
  }
}

/** Upper bound for one estimate request; slow models on photos can take a while. */
const REQUEST_TIMEOUT_MS = 90_000

/** fetch with a hard timeout, mapping network failures to AiError. */
async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') throw new AiError('timeout', 'timeout', { cause: e })
    throw new AiError('generic', e instanceof Error ? e.message : String(e), { cause: e })
  }
}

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

/** Lenient number: models sometimes return "12.5" or "~120"; anything unusable becomes 0. */
const looseNum = z.pipe(
  z.optional(z.unknown()),
  z.transform((v) => {
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^\d.]/g, ''))
    return Number.isFinite(n) && n >= 0 ? n : 0
  }),
)
const round1 = (v: number) => Math.round(v * 10) / 10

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

// Provider response envelopes: only the fields we read. Optional/nullable so a
// missing field ends up as a parse error from `parseItems`, not a crash.
const optText = z.optional(z.nullable(z.string()))
const openAiEnvelope = z.object({
  choices: z.optional(z.array(z.object({ message: z.optional(z.object({ content: optText, refusal: optText })) }))),
})
const geminiEnvelope = z.object({
  candidates: z.optional(
    z.array(
      z.object({
        content: z.optional(z.object({ parts: z.optional(z.array(z.object({ text: optText }))) })),
        finishReason: optText,
      }),
    ),
  ),
})

/** Parse a provider's JSON envelope; a malformed one is an AI parse error. */
async function readEnvelope<T>(res: Response, schema: z.ZodMiniType<T>): Promise<T> {
  const r = schema.safeParse(await res.json().catch(() => undefined))
  if (!r.success) throw new AiError('parse', 'parse', { cause: r.error })
  return r.data
}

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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const userText = (description: string, hasImage: boolean) =>
  description.trim() || (hasImage ? 'Estimate the food in this photo.' : '')

/* ---------- Claude (Anthropic SDK) ---------- */

// Models that accept server-side refusal fallbacks.
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-2'])

async function estimateAnthropic(s: Settings, description: string, image?: AiImage) {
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
      system: systemPrompt(s.lang),
      messages: [{ role: 'user', content }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ITEM_SCHEMA } },
      ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    })
    if (response.stop_reason === 'refusal') throw new AiError('refusal')
    const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    return parseItems(text)
  } catch (e) {
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
      throw new AiError('key')
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', 'rate', { cause: e })
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new AiError('timeout', 'timeout', { cause: e })
    if (e instanceof Anthropic.APIError) throw new AiError('generic', e.message, { cause: e })
    throw new AiError('generic', e instanceof Error ? e.message : String(e), { cause: e })
  }
}

/* ---------- OpenAI-compatible (OpenAI, free Pollinations) ---------- */

async function estimateOpenAiCompatible(
  url: string,
  key: string | undefined,
  model: string,
  strictSchema: boolean,
  s: Settings,
  description: string,
  image?: AiImage,
) {
  const userContent: unknown[] = [{ type: 'text', text: userText(description, !!image) }]
  if (image)
    userContent.unshift({ type: 'image_url', image_url: { url: `data:${image.mediaType};base64,${image.data}` } })
  const body = {
    model,
    messages: [
      { role: 'system', content: systemPrompt(s.lang) },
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

async function estimateGemini(s: Settings, description: string, image?: AiImage) {
  const model = s.models.gemini || 'gemini-2.5-flash'
  const parts: unknown[] = [{ text: userText(description, !!image) }]
  if (image) parts.unshift({ inline_data: { mime_type: image.mediaType, data: image.data } })
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.keys.gemini },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt(s.lang) }] },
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

export function hasKey(s: Settings) {
  return s.provider === 'free' || !!s.keys[s.provider]?.trim()
}

export async function estimateFood(s: Settings, description: string, image?: AiImage): Promise<EstimatedItem[]> {
  if (!hasKey(s)) throw new AiError('nokey')
  switch (s.provider) {
    case 'anthropic':
      return estimateAnthropic(s, description, image)
    case 'openai':
      return estimateOpenAiCompatible(
        'https://api.openai.com/v1/chat/completions',
        s.keys.openai,
        s.models.openai || 'gpt-5-mini',
        true,
        s,
        description,
        image,
      )
    case 'gemini':
      return estimateGemini(s, description, image)
    case 'free':
      return estimateOpenAiCompatible('https://text.pollinations.ai/openai', undefined, 'openai', false, s, description)
    default: {
      const unknown: never = s.provider
      throw new AiError('generic', `Unknown provider: ${String(unknown)}`)
    }
  }
}

/* ---------- Ask: free-text answers about the diary ---------- */

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
}

/** Instructions for the Ask sheet: a short coach's answer about the data that follows. */
export function askSystemPrompt(lang: Lang, data: unknown) {
  const language = lang === 'he' ? 'Hebrew' : 'English'
  return `You are the nutrition coach inside Kal, a calorie and macro diary. The person asks about their own data, which is below as JSON (kcal, grams, kg; dates are YYYY-MM-DD).

- Answer in ${language}, short enough for a phone screen: at most 6 points, each one or two sentences.
- Plain text only: no markdown, no headings, no bold. Start each point on its own line with "• ".
- Be specific: name the foods, meals and numbers from the data, and suggest concrete swaps or additions.
- Judge against their targets (calories, minimum protein and fiber) and goal; carbs and fat have no target.
- If the data is too thin to say something, say so instead of guessing. Never invent foods or numbers.
- The person may also ask general questions about food, nutrition, exercise or how to use the app: answer those too, briefly.
- This is general guidance, not medical advice; don't moralise about food.

Data:
${JSON.stringify(data)}`
}

const anthropicChat = async (s: Settings, system: string, messages: ChatMessage[]) => {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey: s.keys.anthropic, dangerouslyAllowBrowser: true, timeout: REQUEST_TIMEOUT_MS })
  const model = s.models.anthropic || 'claude-opus-5-5'
  try {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 4000,
      system,
      messages: messages.map((m) => ({ role: m.role, content: m.text })),
      output_config: { effort: 'low' },
      ...(FALLBACK_MODELS.has(model)
        ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
        : {}),
    })
    if (response.stop_reason === 'refusal') throw new AiError('refusal')
    return response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
  } catch (e) {
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
      throw new AiError('key')
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', 'rate', { cause: e })
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new AiError('timeout', 'timeout', { cause: e })
    throw new AiError('generic', e instanceof Error ? e.message : String(e), { cause: e })
  }
}

async function openAiChat(
  url: string,
  key: string | undefined,
  model: string,
  system: string,
  messages: ChatMessage[],
) {
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role, content: m.text }))],
    }),
  })
  if (!key && (res.status === 402 || res.status === 429 || res.status === 503)) throw new AiError('freeRate')
  if (res.status === 401 || res.status === 403) throw new AiError('key')
  if (res.status === 429 || res.status === 503) throw new AiError('rate')
  if (!res.ok) throw new AiError('generic', `${res.status} ${(await res.text()).slice(0, 200)}`)
  const msg = (await readEnvelope(res, openAiEnvelope)).choices?.[0]?.message
  if (msg?.refusal) throw new AiError('refusal')
  return msg?.content ?? ''
}

async function geminiChat(s: Settings, system: string, messages: ChatMessage[]) {
  const model = s.models.gemini || 'gemini-2.5-flash'
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.keys.gemini },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] })),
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
  const c = (await readEnvelope(res, geminiEnvelope)).candidates?.[0]
  if (!c || c.finishReason === 'SAFETY') throw new AiError('refusal')
  return c.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
}

/** Strips the markdown a model adds anyway, so the answer reads as plain text. */
export const plainAnswer = (text: string) =>
  text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .trim()

/** One answer from the chosen provider, given the conversation so far (which ends with the user's question). */
export async function askAi(s: Settings, system: string, messages: ChatMessage[]): Promise<string> {
  if (!hasKey(s)) throw new AiError('nokey')
  let text: string
  switch (s.provider) {
    case 'anthropic':
      text = await anthropicChat(s, system, messages)
      break
    case 'openai':
      text = await openAiChat(
        'https://api.openai.com/v1/chat/completions',
        s.keys.openai,
        s.models.openai || 'gpt-5-mini',
        system,
        messages,
      )
      break
    case 'gemini':
      text = await geminiChat(s, system, messages)
      break
    case 'free':
      text = await openAiChat('https://text.pollinations.ai/openai', undefined, 'openai', system, messages)
      break
    default: {
      const unknown: never = s.provider
      throw new AiError('generic', `Unknown provider: ${String(unknown)}`)
    }
  }
  const answer = plainAnswer(text)
  if (!answer) throw new AiError('parse')
  return answer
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
