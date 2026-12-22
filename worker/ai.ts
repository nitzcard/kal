/**
 * The free AI: Cloudflare Workers AI through this Worker's `AI` binding (cloudflare.config.ts), so it needs no key and no
 * token. The app's "free" provider (food estimate and Ask AI) calls `POST /api/ai`, which speaks just enough of
 * OpenAI's Chat Completions for the app's own client (src/lib/ai/): `messages`, `stream`, `tools` (the Ask chat's, so
 * the free AI can read and change the diary too), and the answer as `choices[0].message` (with `tool_calls`) or as
 * `choices[0].delta` chunks. The Research page's mend step uses `askAi` too.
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
const toolCall = z.object({
  id: z.optional(z.string()),
  function: z.object({ name: z.string(), arguments: z.optional(z.string()) }),
})
const toolDef = z.object({
  type: z.optional(z.string()),
  function: z.object({
    name: z.string(),
    description: z.optional(z.string()),
    parameters: z.optional(
      z.looseObject({
        properties: z.optional(z.record(z.string(), z.record(z.string(), z.unknown()))),
        required: z.optional(z.array(z.string())),
      }),
    ),
  }),
})
const freeRequest = z.object({
  messages: z.array(
    z.object({
      role: z.enum(['system', 'user', 'assistant', 'tool']),
      // The estimate sends its text as parts (an image part is never sent: the free provider takes no photos).
      // An assistant turn that only called tools has no text.
      content: z.optional(z.nullable(z.union([z.string(), z.array(part)]))),
      tool_calls: z.optional(z.nullable(z.array(toolCall))),
    }),
  ),
  stream: z.optional(z.boolean()),
  tools: z.optional(z.array(toolDef)),
})

export type FreeMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string }
/** A tool as Workers AI takes it: every argument has a type and a description, or the request is refused. */
export interface FreeTool {
  type: 'function'
  function: { name: string; description: string; parameters: { type: 'object'; properties: Record<string, Prop> } }
}
type Prop = Record<string, unknown> & { type: string; description: string }

/** The app's tools (src/lib/tools/) in the shape Workers AI checks for. */
function freeTools(tools: z.infer<typeof toolDef>[]): FreeTool[] {
  return tools.map(({ function: f }) => {
    const params = f.parameters ?? {}
    const props = params.properties ?? {}
    const properties = Object.fromEntries(
      Object.entries(props).map(([k, v]) => [
        k,
        {
          ...v,
          type: typeof v.type === 'string' ? v.type : 'string',
          description: typeof v.description === 'string' ? v.description : k,
        },
      ]),
    )
    const required = params.required ? { required: params.required } : {}
    return {
      type: 'function',
      function: {
        name: f.name,
        description: f.description ?? f.name,
        parameters: { type: 'object', properties, ...required },
      },
    }
  })
}

/** A tool call written into the conversation the way Llama writes one, so the model sees what it asked for. */
const callText = (c: z.infer<typeof toolCall>) => {
  let parameters: unknown = {}
  try {
    parameters = JSON.parse(c.function.arguments || '{}')
  } catch {
    // keep {}
  }
  return JSON.stringify({ name: c.function.name, parameters })
}

/**
 * The request's messages as plain text (a tool call becomes its JSON, a tool result a `tool` turn), and its tools; null
 * when it is not one the app sends (empty, an image, too long).
 */
export function readMessages(
  raw: unknown,
): { messages: FreeMessage[]; stream: boolean; tools: FreeTool[] | undefined } | null {
  const r = freeRequest.safeParse(raw)
  if (!r.success || r.data.messages.length === 0) return null
  const messages: FreeMessage[] = []
  for (const m of r.data.messages) {
    const c = m.content ?? ''
    let content: string
    if (typeof c === 'string') content = c
    else if (c.every((p) => p.type === 'text')) content = c.map((p) => p.text ?? '').join('\n')
    else return null
    const calls = m.tool_calls ?? []
    if (calls.length) content = [content, ...calls.map(callText)].filter(Boolean).join('\n')
    messages.push({ role: m.role, content })
  }
  const tools = r.data.tools?.length ? freeTools(r.data.tools) : undefined
  const size = messages.reduce((n, m) => n + m.content.length, 0) + (tools ? JSON.stringify(tools).length : 0)
  if (size > MAX_PROMPT_CHARS) return null
  return { messages, stream: r.data.stream === true, tools }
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

const toolAnswerSchema = z.object({
  response: z.optional(z.nullable(z.unknown())),
  tool_calls: z.optional(
    z.nullable(z.array(z.object({ name: z.optional(z.string()), arguments: z.optional(z.unknown()) }))),
  ),
})

/** Arguments as the tool's schema types them: the model at times writes a number as text ("150"). */
function typedArgs(tool: FreeTool | undefined, args: unknown): Record<string, unknown> {
  let obj = args
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj)
    } catch {
      obj = {}
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {}
  const props = tool?.function.parameters.properties ?? {}
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => {
      const type = props[k]?.type
      if ((type === 'number' || type === 'integer') && typeof v === 'string' && v.trim() && !isNaN(Number(v)))
        return [k, Number(v)]
      return [k, v]
    }),
  )
}

const textCall = z.object({ name: z.string(), parameters: z.optional(z.unknown()), arguments: z.optional(z.unknown()) })

/**
 * Tool calls the model wrote as text instead of as calls: Llama's own `{"name": …, "parameters": …}` (one per line, or
 * `;`-separated) or `<function=name>{…}</function>`. Only names of the tools it was given count.
 */
export function callsInText(text: string, tools: FreeTool[]): { name: string; arguments: unknown }[] {
  const names = new Set(tools.map((t) => t.function.name))
  const t = text
    .trim()
    .replace(/^<\|python_tag\|>/, '')
    .trim()
  const tagged = [...t.matchAll(/<function=([\w-]+)>\s*(\{[\s\S]*?\})?\s*<\/function>/g)]
  if (tagged.length)
    return tagged.flatMap((m) => (m[1] && names.has(m[1]) ? [{ name: m[1], arguments: m[2] ?? '{}' }] : []))
  if (!t.startsWith('{')) return []
  const pieces = (() => {
    try {
      return [JSON.parse(t) as unknown]
    } catch {
      try {
        return t.split(/\s*[;\n]\s*(?=\{)/).map((x) => JSON.parse(x) as unknown)
      } catch {
        return []
      }
    }
  })()
  return pieces.flatMap((p) => {
    const o = textCall.safeParse(p)
    return o.success && names.has(o.data.name)
      ? [{ name: o.data.name, arguments: o.data.parameters ?? o.data.arguments ?? {} }]
      : []
  })
}

/** The conversation with the tools described in the system prompt and their results as user turns, for a model run without `tools`. */
export function toolsInPrompt(messages: FreeMessage[], tools: FreeTool[]): FreeMessage[] {
  const list = tools.map((t) => JSON.stringify(t.function)).join('\n')
  const how = `You can call these tools (JSON Schema of each one's parameters):\n${list}\n\nTo call one, answer with only {"name": "<tool>", "parameters": {…}} and nothing else; its result comes back in the next message. Otherwise answer normally.`
  const out: FreeMessage[] = messages.map((m) =>
    m.role === 'tool' ? { role: 'user', content: `Tool result:\n${m.content}` } : m,
  )
  const sys = out.findIndex((m) => m.role === 'system')
  const first = out[sys]
  if (first) out[sys] = { role: 'system', content: `${first.content}\n\n${how}` }
  else out.unshift({ role: 'system', content: how })
  return out
}

/** One answer from the free model with tools: its text, or the tools it calls, as an OpenAI message. */
export async function toolAnswer(ai: AiBinding, messages: FreeMessage[], tools: FreeTool[]) {
  let raw: unknown
  try {
    raw = await ai.run(FREE_MODEL, { messages, tools, max_tokens: MAX_TOKENS })
  } catch (e) {
    // Busy: say so. Any other refusal (a tool or a `tool` turn it won't take): list the tools in the prompt instead,
    // and read the call from the text.
    if (BUSY.test(e instanceof Error ? e.message : String(e))) throw e
    raw = await ai.run(FREE_MODEL, { messages: toolsInPrompt(messages, tools), max_tokens: MAX_TOKENS })
  }
  const out = toolAnswerSchema.safeParse(raw)
  const response = out.success ? out.data.response : undefined
  let text =
    typeof response === 'string' || typeof response === 'number'
      ? String(response)
      : response && typeof response === 'object'
        ? JSON.stringify(response)
        : ''
  let calls = (out.success ? (out.data.tool_calls ?? []) : []).flatMap((c) =>
    c.name ? [{ name: c.name, arguments: c.arguments }] : [],
  )
  if (!calls.length) {
    calls = callsInText(text, tools)
    if (calls.length) text = ''
  }
  const tool_calls = calls.map((c, i) => ({
    id: `call_${Date.now().toString(36)}_${i}`,
    type: 'function' as const,
    function: {
      name: c.name,
      arguments: JSON.stringify(
        typedArgs(
          tools.find((t) => t.function.name === c.name),
          c.arguments,
        ),
      ),
    },
  }))
  // The model asks again for what it already has (the free model loops on a lookup): make it answer from the results.
  const seen = messages.filter((m) => m.role === 'assistant').map((m) => m.content)
  const repeats = tool_calls.some((c) =>
    seen.some((t) =>
      t.includes(JSON.stringify({ name: c.function.name, parameters: JSON.parse(c.function.arguments) })),
    ),
  )
  if (repeats) {
    const plain = messages.map((m): FreeMessage =>
      m.role === 'tool' ? { role: 'user', content: `Tool result:\n${m.content}` } : m,
    )
    const final = await askAi(ai, [
      ...plain,
      {
        role: 'user',
        content: 'You have the tool results above. Answer the question now in plain text; do not call a tool.',
      },
    ])
    return { role: 'assistant' as const, content: final }
  }
  return { role: 'assistant' as const, content: text, ...(tool_calls.length ? { tool_calls } : {}) }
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
    // With tools the answer comes whole: Workers AI reports tool calls only at the end of a stream, if at all.
    if (req.tools) return json({ choices: [{ index: 0, message: await toolAnswer(ai, req.messages, req.tools) }] })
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

/** A product name in Hebrew: the model's answer must hold Hebrew letters and stay short. */
const hebrewText = (v: unknown) => {
  const s =
    typeof v === 'string'
      ? v
          .trim()
          .replace(/^["'“”״]+|["'“”״.]+$/g, '')
          .trim()
      : ''
  return /\p{Script=Hebrew}/u.test(s) && s.length <= 80 ? s : undefined
}

/**
 * `POST /api/hebrew-name`: the Hebrew name (and brand) of a product that Open Food Facts lists only in English, so a
 * barcode search in Hebrew doesn't show "Chocolate With Nuts" for עלית's שוקולד עם אגוזים. Null when the model is unsure.
 */
export async function hebrewName(
  ai: AiBinding,
  name: string,
  brand?: string,
): Promise<{ name: string; brand?: string } | null> {
  const text = await askAi(ai, [
    {
      role: 'system',
      content:
        'You give the Hebrew name of a food product sold in Israel, as Israeli shops list it, for a calorie diary. ' +
        'Reply with JSON only: {"name": "<product name in Hebrew, without the brand>", "brand": "<brand in Hebrew>"}. ' +
        'Keep numbers and percentages. Leave "brand" out when none was given.',
    },
    { role: 'user', content: JSON.stringify(brand ? { name, brand } : { name }) },
  ])
  let out: unknown
  try {
    out = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  } catch {
    return null
  }
  if (!out || typeof out !== 'object') return null
  const he = hebrewText('name' in out ? out.name : undefined)
  if (!he) return null
  const heBrand = brand ? hebrewText('brand' in out ? out.brand : undefined) : undefined
  return heBrand ? { name: he, brand: heBrand } : { name: he }
}
