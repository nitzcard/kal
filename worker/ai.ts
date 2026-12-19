/**
 * The free AI: Cloudflare Workers AI through this Worker's `AI` binding (wrangler.jsonc), so it needs no key and no
 * token. The app's "free" provider (food estimate and Ask AI) calls `POST /api/ai`, which speaks just enough of
 * OpenAI's Chat Completions for the app's own client (src/lib/ai/): `messages`, `stream`, and the answer as
 * `choices[0].message` or as `choices[0].delta` chunks. The Research page's mend step uses `askAi` too.
 *
 * It replaced Pollinations' free endpoint (text.pollinations.ai), which Pollinations switched off in December 2026:
 * it answered every request with 400 "Invalid model or alias: openai/gpt-6-luna:classic".
 */
import { z } from 'zod/mini'
import { json } from './http'

/** The binding, typed by what this file uses (the real type lists every model). */
export interface AiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>
}

/** Good Hebrew and English, fast, within the free daily allowance for one household's use. */
export const FREE_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

/** Most text one request may send: the chat's day report and 90-day summary fit well inside it. */
export const MAX_PROMPT_CHARS = 60_000
const MAX_TOKENS = 2048

const part = z.object({ type: z.string(), text: z.optional(z.string()) })
const freeRequest = z.object({
  messages: z.array(
    z.object({
      role: z.enum(['system', 'user', 'assistant']),
      // The estimate sends its text as parts (an image part is never sent: the free provider takes no photos).
      content: z.union([z.string(), z.array(part)]),
    }),
  ),
  stream: z.optional(z.boolean()),
})

export type FreeMessage = { role: 'system' | 'user' | 'assistant'; content: string }

/** The request's messages as plain text, or null when it is not one the app sends (empty, an image, too long). */
export function readMessages(raw: unknown): { messages: FreeMessage[]; stream: boolean } | null {
  const r = freeRequest.safeParse(raw)
  if (!r.success || r.data.messages.length === 0) return null
  const messages: FreeMessage[] = []
  for (const m of r.data.messages) {
    if (typeof m.content === 'string') messages.push({ role: m.role, content: m.content })
    else if (m.content.every((p) => p.type === 'text'))
      messages.push({ role: m.role, content: m.content.map((p) => p.text ?? '').join('\n') })
    else return null
  }
  if (messages.reduce((n, m) => n + m.content.length, 0) > MAX_PROMPT_CHARS) return null
  return { messages, stream: r.data.stream === true }
}

/** Workers AI's "used up today's free allowance" and "too many requests" errors: the app says the free AI is busy. */
export const BUSY = /\b(3036|4006|3040)\b|neurons|capacity|rate.?limit|too many/i

const answerSchema = z.object({ response: z.optional(z.unknown()) })

/** One whole answer from the free model. */
export async function askAi(ai: AiBinding, messages: FreeMessage[]): Promise<string> {
  const out = answerSchema.safeParse(await ai.run(FREE_MODEL, { messages, max_tokens: MAX_TOKENS }))
  const response = out.success ? out.data.response : undefined
  // A model asked for JSON may hand back the parsed object instead of its text.
  if (response && typeof response === 'object') return JSON.stringify(response)
  return typeof response === 'string' || typeof response === 'number' ? String(response) : ''
}

const encoder = new TextEncoder()
const chunk = (content: string) =>
  encoder.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`)
/** Workers AI sends a token that is all digits ("225" of 2255) as a JSON number, so a number is text too. */
const tokenSchema = z.object({ response: z.optional(z.union([z.string(), z.number()])) })

/** Workers AI's stream (`data: {"response": "…"}` lines) as OpenAI chunks, so the app's reader takes it unchanged. */
export function toOpenAiStream(source: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder()
  let buffer = ''
  const lines = (text: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    buffer += text
    const parts = buffer.split('\n')
    buffer = parts.pop() ?? ''
    for (const line of parts) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : ''
      if (!data || data === '[DONE]') continue
      try {
        const t = tokenSchema.safeParse(JSON.parse(data))
        const token = t.success && t.data.response !== undefined ? String(t.data.response) : ''
        if (token) controller.enqueue(chunk(token))
      } catch {
        // a broken line: skip it
      }
    }
  }
  return source.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(bytes, controller) {
        lines(decoder.decode(bytes, { stream: true }), controller)
      },
      flush(controller) {
        lines(`${decoder.decode()}\n`, controller)
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
      },
    }),
  )
}

/** `POST /api/ai`, for a signed-in user. */
export async function freeChat(ai: AiBinding | undefined, raw: unknown): Promise<Response> {
  if (!ai) return json({ error: 'not set up' }, 503)
  const req = readMessages(raw)
  if (!req) return json({ error: 'bad request' }, 400)
  try {
    if (!req.stream) {
      const content = await askAi(ai, req.messages)
      return json({ choices: [{ index: 0, message: { role: 'assistant', content } }] })
    }
    const stream = await ai.run(FREE_MODEL, { messages: req.messages, max_tokens: MAX_TOKENS, stream: true })
    if (!(stream instanceof ReadableStream)) return json({ error: 'no stream' }, 502)
    return new Response(toOpenAiStream(stream), {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' },
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    // 429: the app says the free AI is busy and to try again later.
    return json({ error: message.slice(0, 200) }, BUSY.test(message) ? 429 : 502)
  }
}
