/** The Ask chat: streamed answers about the diary, with the app's tools when the provider supports them. */
import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod/mini'
import type { Lang, Settings } from '../../types'
import {
  AiError,
  FALLBACK_MODELS,
  fetchWithTimeout,
  geminiEnvelope,
  hasKey,
  openAiEnvelope,
  optText,
  readEnvelope,
  REQUEST_TIMEOUT_MS,
  takesEffort,
  type GeminiPart,
  FREE_AI_URL,
  VERCEL_AI_URL,
} from './core'

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
}

/** Instructions for the Ask sheet: a short coach's answer about the data that follows. */
export function askSystemPrompt(lang: Lang, data: unknown) {
  const language = lang === 'he' ? 'Hebrew' : 'English'
  return `You are the nutrition coach inside Kal, a calorie and macro diary. The person's diary is below as JSON (kcal, grams, kg; dates are YYYY-MM-DD), for when they ask about it.

- Answer only what was asked. Bring up their diary, calories, foods or targets only when the question is about them; for anything else (a general question, small talk, a question about you or the app) just answer it, without turning it to their eating. A question about you ("which model are you?") is about the AI, not a nutrition model: say you are Kal's AI assistant and, if you know it, which AI model you are.
- Answer in ${language}, short enough for a phone screen: a few short sentences, or at most 6 list items.
- Plain text only: no markdown, no headings, no bold. Write in short sentences and paragraphs; use "• " bullets only for a real list of separate items (foods, options, steps), never on every line.
- When they ask about their eating, be specific: name the foods, meals and numbers from the data, and suggest concrete swaps or additions.
- Judge against their minimum protein and fiber and their goal; carbs and fat have no target. There is no calorie target: show calories next to their TDEE in neutral words, and never call a day "over", "exceeded" or a failure.
- If the data is too thin to say something, say so instead of guessing. Never invent foods or numbers.
- The person may also ask general questions about food, nutrition, exercise or how to use the app: answer those too, briefly.
- This is general guidance, not medical advice; don't moralise about food.

Data:
${JSON.stringify(data)}`
}

/** Called with the text of the current model turn so far, each time more of it arrives (empty when a new turn starts). */
type OnText = (soFar: string) => void

/** The `data:` payloads of a server-sent-events body, one per event. */
async function* sseData(res: Response): AsyncGenerator<string> {
  if (!res.body) return
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += value
    const events = buf.split(/\r?\n\r?\n/)
    buf = events.pop() ?? ''
    for (const ev of events) {
      const data = ev
        .split(/\r?\n/)
        .flatMap((l) => (l.startsWith('data:') ? [l.slice(5).trimStart()] : []))
        .join('\n')
      if (data) yield data
    }
  }
  const rest = buf.startsWith('data:') ? buf.slice(5).trim() : ''
  if (rest) yield rest
}

/** Maps a failure while reading a stream to an AiError. */
function streamError(e: unknown): AiError {
  if (e instanceof AiError) return e
  if (e instanceof DOMException && e.name === 'TimeoutError') return new AiError('timeout', 'timeout', { cause: e })
  if (e instanceof TypeError) return new AiError('network', e.message, { cause: e })
  return new AiError('generic', e instanceof Error ? e.message : String(e), { cause: e })
}

const openAiChunk = z.object({
  choices: z.optional(
    z.array(
      z.object({
        delta: z.optional(
          z.object({
            content: optText,
            refusal: optText,
            tool_calls: z.optional(
              z.nullable(
                z.array(
                  z.object({
                    index: z.optional(z.number()),
                    id: z.optional(z.nullable(z.string())),
                    function: z.optional(z.object({ name: optText, arguments: optText })),
                  }),
                ),
              ),
            ),
          }),
        ),
      }),
    ),
  ),
})

/** A tool the model may call while answering (the app's own, src/lib/tools.ts). */
interface AgentTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  /** Changes the diary (the chat notes it). */
  write?: boolean
}
/** Runs one tool call; the text goes back to the model, and an error tells it what went wrong. */
export type RunTool = (name: string, args: unknown) => Promise<{ text: string; isError: boolean }>
export interface Agent {
  tools: readonly AgentTool[]
  run: RunTool
}
/** Most model → tool → model rounds in one answer. */
const MAX_ROUNDS = 8

/** Instructions for the chat that has tools: it looks the diary up itself instead of being handed all of it. */
export function agentSystemPrompt(
  lang: Lang,
  today: string,
  /** What the person has open (a day or a period, from src/lib/insights.ts), so the first answer needs no lookup. */
  open?: unknown,
) {
  const language = lang === 'he' ? 'Hebrew' : 'English'
  return `You are the nutrition coach and assistant inside Kal, a calorie and macro diary. Today is ${today} (dates are YYYY-MM-DD; kcal, grams, kg).

You have tools. Use them: look up the days, periods, foods, weigh-ins or profile the question needs, instead of guessing; take only the slice you need, and look nothing up when the question isn't about their data. For questions about what research says, search the studies on Kal's Research page and cite the ones you use. You can also change the diary (add, edit or delete foods, weigh-ins, the profile) when the person asks you to.

- Answer in ${language}, short enough for a phone screen: a few short sentences, or at most 6 list items. Plain text only: no markdown, no headings, no bold. Write in short sentences and paragraphs; use "• " bullets only for a real list of separate items (foods, options, steps), never on every line.
- Answer only what was asked. Bring up their diary, calories, foods or targets only when the question is about them; for anything else (a general question, small talk, a question about you or the app) just answer it, without turning it to their eating. A question about you ("which model are you?") is about the AI, not a nutrition model: say you are Kal's AI assistant and, if you know it, which AI model you are.
- When they ask about their eating, be specific: name the foods, meals and numbers from the tool results. Judge against their minimum protein and fiber and their goal; carbs and fat have no target. There is no calorie target: show calories next to their TDEE in neutral words, and never call a day "over", "exceeded" or a failure. Never invent foods or numbers; if the data is too thin, say so.
- Change the diary only for what the person asked for. When logging a food, estimate the calories and macros for the whole portion if they gave none, and say it is an estimate. Before deleting something, or changing the profile or goal, say what you are about to do and ask them to confirm, unless they already said so clearly.
- For add_food and update_food, keep food names and portions in the original language, regardless of the answer language. Never translate them. For "שתי פרוסות לחם" use name "לחם" and amount "שתי פרוסות". Keep the meal enum in English.
- After a change, say in one line what you changed.
- You may also answer general questions about food, nutrition, exercise or the app, briefly. This is general guidance, not medical advice; don't moralise about food.${
    open === undefined
      ? ''
      : `

What the person has open in the app now (JSON, the same as the tools return; look up anything else with the tools):
${JSON.stringify(open)}`
  }`
}

const anthropicChat = async (
  s: Settings,
  system: string,
  messages: ChatMessage[],
  agent: Agent | undefined,
  onText: OnText,
) => {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey: s.keys.anthropic, dangerouslyAllowBrowser: true, timeout: REQUEST_TIMEOUT_MS })
  const model = s.models.anthropic || 'claude-opus-5-5'
  const convo: Anthropic.Beta.BetaMessageParam[] = messages.map((m) => ({ role: m.role, content: m.text }))
  try {
    for (let round = 0; ; round++) {
      onText('')
      const stream = client.beta.messages.stream({
        model,
        // The model's thinking counts too, so a low limit could end the turn before any answer.
        max_tokens: 16000,
        system,
        messages: convo,
        ...(takesEffort(model) ? { output_config: { effort: 'low' as const } } : {}),
        ...(agent
          ? {
              tools: agent.tools.map((t) => ({
                name: t.name,
                description: t.description,
                input_schema: { type: 'object' as const, ...t.inputSchema },
              })),
              // The last round answers without tools. They stay listed: taking them away mid-answer is refused.
              ...(round < MAX_ROUNDS ? {} : { tool_choice: { type: 'none' as const } }),
            }
          : {}),
        ...(FALLBACK_MODELS.has(model)
          ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
          : {}),
      })
      stream.on('text', (_delta, soFar) => onText(soFar))
      const response = await stream.finalMessage()
      if (response.stop_reason === 'refusal') throw new AiError('refusal')
      // A call in a turn that was cut off may be half written, so it isn't run.
      const calls = response.stop_reason === 'tool_use' ? response.content.filter((b) => b.type === 'tool_use') : []
      if (!agent || !calls.length || round >= MAX_ROUNDS) {
        return response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
      }
      convo.push({ role: 'assistant', content: response.content })
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = []
      for (const c of calls) {
        const r = await agent.run(c.name, c.input)
        results.push({ type: 'tool_result', tool_use_id: c.id, content: r.text, is_error: r.isError })
      }
      convo.push({ role: 'user', content: results })
    }
  } catch (e) {
    if (e instanceof AiError) throw e
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
      throw new AiError('key')
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', 'rate', { cause: e })
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new AiError('timeout', 'timeout', { cause: e })
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('network', e.message, { cause: e })
    throw new AiError('generic', e instanceof Error ? e.message : String(e), { cause: e })
  }
}

interface OpenAiMessage {
  content: string
  refusal: string
  tool_calls: { id: string; function: { name: string; arguments: string } }[]
}

/** One model turn from an OpenAI-style response: a stream of deltas, or (a server that ignores `stream`) one JSON body. */
async function readOpenAiMessage(res: Response, onText: OnText): Promise<OpenAiMessage> {
  if (!res.headers.get('Content-Type')?.includes('text/event-stream')) {
    const m = (await readEnvelope(res, openAiEnvelope)).choices?.[0]?.message
    const content = m?.content ?? ''
    if (content) onText(content)
    return { content, refusal: m?.refusal ?? '', tool_calls: m?.tool_calls ?? [] }
  }
  const msg: OpenAiMessage = { content: '', refusal: '', tool_calls: [] }
  try {
    for await (const data of sseData(res)) {
      if (data === '[DONE]') break
      const chunk = openAiChunk.safeParse(JSON.parse(data))
      const delta = chunk.success ? chunk.data.choices?.[0]?.delta : undefined
      if (!delta) continue
      if (delta.refusal) msg.refusal += delta.refusal
      if (delta.content) onText((msg.content += delta.content))
      // A tool call arrives in pieces, told apart by `index`.
      for (const [i, c] of (delta.tool_calls ?? []).entries()) {
        const call = (msg.tool_calls[c.index ?? i] ??= { id: '', function: { name: '', arguments: '' } })
        if (c.id) call.id = c.id
        call.function.name += c.function?.name ?? ''
        call.function.arguments += c.function?.arguments ?? ''
      }
    }
  } catch (e) {
    throw streamError(e)
  }
  return { ...msg, tool_calls: msg.tool_calls.filter(Boolean) }
}

async function openAiChat(
  url: string,
  key: string | undefined,
  model: string,
  system: string,
  messages: ChatMessage[],
  agent: Agent | undefined,
  onText: OnText,
) {
  const convo: Record<string, unknown>[] = [
    { role: 'system', content: system },
    ...messages.map((m) => ({ role: m.role, content: m.text })),
  ]
  for (let round = 0; ; round++) {
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({
        model,
        stream: true,
        messages: convo,
        ...(agent && round < MAX_ROUNDS
          ? {
              tools: agent.tools.map((t) => ({
                type: 'function',
                function: { name: t.name, description: t.description, parameters: t.inputSchema },
              })),
            }
          : {}),
      }),
    })
    if (!key && (res.status === 402 || res.status === 429 || res.status >= 500)) throw new AiError('freeRate')
    if (res.status === 401 || res.status === 403) throw new AiError('key')
    if (res.status === 429 || res.status === 503) throw new AiError('rate')
    if (!res.ok) throw new AiError('generic', `${res.status} ${(await res.text()).slice(0, 200)}`)
    onText('')
    const msg = await readOpenAiMessage(res, onText)
    if (msg.refusal) throw new AiError('refusal')
    const calls = msg.tool_calls
    if (!agent || !calls.length || round >= MAX_ROUNDS) return msg.content
    convo.push({
      role: 'assistant',
      content: msg.content || null,
      tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: c.function })),
    })
    for (const c of calls) {
      let args: unknown
      try {
        args = JSON.parse(c.function.arguments || '{}')
      } catch {
        args = undefined
      }
      const r = await agent.run(c.function.name, args)
      convo.push({ role: 'tool', tool_call_id: c.id, content: r.text })
    }
  }
}

async function geminiChat(
  s: Settings,
  system: string,
  messages: ChatMessage[],
  agent: Agent | undefined,
  onText: OnText,
) {
  const model = s.models.gemini || 'gemini-2.5-flash'
  const contents: Record<string, unknown>[] = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }],
  }))
  for (let round = 0; ; round++) {
    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.keys.gemini },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          ...(agent && round < MAX_ROUNDS
            ? {
                tools: [
                  {
                    functionDeclarations: agent.tools.map((t) => ({
                      name: t.name,
                      description: t.description,
                      parametersJsonSchema: t.inputSchema,
                    })),
                  },
                ],
              }
            : {}),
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
    onText('')
    const parts: GeminiPart[] = []
    let text = ''
    try {
      for await (const data of sseData(res)) {
        const c = geminiEnvelope.safeParse(JSON.parse(data))
        const cand = c.success ? c.data.candidates?.[0] : undefined
        if (cand?.finishReason === 'SAFETY') throw new AiError('refusal')
        for (const p of cand?.content?.parts ?? []) {
          parts.push(p)
          if (p.text) onText((text += p.text))
        }
      }
    } catch (e) {
      throw streamError(e)
    }
    if (!parts.length) throw new AiError('refusal')
    const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []))
    if (!agent || !calls.length || round >= MAX_ROUNDS) return parts.map((p) => p.text ?? '').join('')
    contents.push({ role: 'model', parts })
    const answers: Record<string, unknown>[] = []
    for (const call of calls) {
      const r = await agent.run(call.name, call.args)
      answers.push({
        functionResponse: { name: call.name, response: r.isError ? { error: r.text } : { result: r.text } },
      })
    }
    contents.push({ role: 'user', parts: answers })
  }
}

/** Strips the markdown a model adds anyway, so the answer reads as plain text. */
export const plainAnswer = (text: string) =>
  text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .trim()

/** One answer from the chosen provider, given the conversation so far (which ends with the user's question). */
export async function askAi(
  s: Settings,
  system: string,
  messages: ChatMessage[],
  /** With tools the model looks things up (and changes the diary) as it answers. */
  agent?: Agent,
  /** Gets the model's text as it is written (plain, markdown removed); empty when a new turn starts after a tool call. */
  onText: OnText = () => {},
): Promise<string> {
  if (!hasKey(s)) throw new AiError('nokey')
  const partial: OnText = (soFar) => onText(plainAnswer(soFar))
  let text: string
  switch (s.provider) {
    case 'anthropic':
      text = await anthropicChat(s, system, messages, agent, partial)
      break
    case 'openai':
      text = await openAiChat(
        'https://api.openai.com/v1/chat/completions',
        s.keys.openai,
        s.models.openai || 'gpt-5-mini',
        system,
        messages,
        agent,
        partial,
      )
      break
    case 'gemini':
      text = await geminiChat(s, system, messages, agent, partial)
      break
    case 'vercel':
      text = await openAiChat(
        VERCEL_AI_URL,
        s.keys.vercel,
        s.models.vercel || 'openai/gpt-5-mini',
        system,
        messages,
        agent,
        partial,
      )
      break
    case 'free':
      text = await openAiChat(FREE_AI_URL, undefined, 'free', system, messages, agent, partial)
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
