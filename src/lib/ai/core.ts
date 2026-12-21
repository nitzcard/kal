/** What every AI call shares: the error type, a fetch with a timeout, and the parts of the providers' answers that are read. */
import { z } from 'zod/mini'
import type { Settings } from '../../types'

export type AiErrorCode =
  | 'key'
  | 'nokey'
  | 'rate'
  | 'freeRate'
  | 'refusal'
  | 'parse'
  | 'timeout'
  | 'network'
  | 'image'
  | 'generic'

export class AiError extends Error {
  override name = 'AiError'
  readonly code: AiErrorCode
  constructor(code: AiErrorCode, message: string = code, options?: ErrorOptions) {
    super(message, options)
    this.code = code
  }
}

/** Upper bound for one estimate request; slow models on photos can take a while. */
export const REQUEST_TIMEOUT_MS = 90_000

/** The free AI: Cloudflare Workers AI through Kal's own server (worker/ai.ts), for a signed-in user, no key. */
export const FREE_AI_URL = '/api/ai'

/** Vercel AI Gateway: one OpenAI-compatible endpoint for many providers; the model is "provider/model" (openai/gpt-5-mini). */
export const VERCEL_AI_URL = 'https://ai-gateway.vercel.sh/v1/chat/completions'

/** fetch with a hard timeout, mapping network failures to AiError. */
export async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') throw new AiError('timeout', 'timeout', { cause: e })
    // The browser says only "Failed to fetch": offline, or the service refused without CORS headers (a busy free tier).
    if (e instanceof TypeError) throw new AiError('network', e.message, { cause: e })
    throw new AiError('generic', e instanceof Error ? e.message : String(e), { cause: e })
  }
}

// Provider response envelopes: only the fields we read. Optional/nullable so a
// missing field ends up as a parse error from `parseItems`, not a crash.
export const optText = z.optional(z.nullable(z.string()))
const openAiToolCall = z.object({ id: z.string(), function: z.object({ name: z.string(), arguments: z.string() }) })
export const openAiEnvelope = z.object({
  choices: z.optional(
    z.array(
      z.object({
        message: z.optional(
          z.object({ content: optText, refusal: optText, tool_calls: z.optional(z.nullable(z.array(openAiToolCall))) }),
        ),
      }),
    ),
  ),
})
export const geminiEnvelope = z.object({
  candidates: z.optional(
    z.array(
      z.object({
        // Loose parts: a function call's thought signature must go back to Gemini untouched.
        content: z.optional(
          z.object({
            parts: z.optional(
              z.array(
                z.looseObject({
                  text: optText,
                  functionCall: z.optional(z.object({ name: z.string(), args: z.optional(z.unknown()) })),
                }),
              ),
            ),
          }),
        ),
        finishReason: optText,
      }),
    ),
  ),
})

export type GeminiPart = NonNullable<
  NonNullable<NonNullable<z.infer<typeof geminiEnvelope>['candidates']>[number]['content']>['parts']
>[number]

/** Parse a provider's JSON envelope; a malformed one is an AI parse error. */
export async function readEnvelope<T>(res: Response, schema: z.ZodMiniType<T>): Promise<T> {
  const r = schema.safeParse(await res.json().catch(() => undefined))
  if (!r.success) throw new AiError('parse', 'parse', { cause: r.error })
  return r.data
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Models that accept server-side refusal fallbacks.
export const FALLBACK_MODELS = new Set([
  'claude-opus-5-6',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-6',
  'claude-sonnet-5-5',
  'claude-fable-5-2',
  'claude-fable-5-1',
])

/** Older Claude models refuse a request that sets `effort`. */
export const takesEffort = (model: string) =>
  !/^claude-(?:3|haiku-4|sonnet-4-5|sonnet-4-2|sonnet-4-0|opus-4-1|opus-4-2|opus-4-0)/.test(model)

export function hasKey(s: Settings) {
  return s.provider === 'free' || !!s.keys[s.provider]?.trim()
}
