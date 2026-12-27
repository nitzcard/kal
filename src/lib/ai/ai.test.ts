import { describe, expect, it, vi } from 'vite-plus/test'
import { AiError, hasKey } from './core'
import { agentSystemPrompt, askAi, askSystemPrompt, plainAnswer, type RunTool } from './chat'
import { estimateFood, parseItems, recalculateFoods } from './estimate'
import { appAgent } from '../appAgent'
import { defaultSettings, useStore } from '../../store'

const item = {
  name: 'Egg',
  amount: '2 large',
  kcal: 143.4,
  protein_g: 12.56,
  carbs_g: 0.7,
  fat_g: 9.5,
  fiber_g: 0,
}

describe('parseItems', () => {
  it('parses plain and fenced JSON and rounds', () => {
    const json = JSON.stringify({ items: [item] })
    for (const text of [json, '```json\n' + json + '\n```', `Sure! ${json} Enjoy.`]) {
      expect(parseItems(text)).toEqual([
        {
          name: 'Egg',
          amount: '2 large',
          kcal: 143,
          protein: 12.6,
          carbs: 0.7,
          fat: 9.5,
          fiber: 0,
        },
      ])
    }
  })

  it('keeps good items when one is malformed', () => {
    const out = parseItems(JSON.stringify({ items: [null, 42, { name: '' }, { ...item, name: 'Toast' }] }))
    expect(out.map((i) => i.name)).toEqual(['Toast'])
  })

  it('reads ranges, thousands and decimal commas', () => {
    const [i] = parseItems(
      JSON.stringify({ items: [{ name: 'Pizza', kcal: '1,200', protein_g: '12-15', fat_g: '12,5', carbs_g: '-5' }] }),
    )
    expect(i).toMatchObject({ kcal: 1200, protein: 12, fat: 12.5, carbs: 0 })
  })

  it('coerces string / missing / negative numbers safely', () => {
    const [i] = parseItems(JSON.stringify({ items: [{ name: 'Rice', kcal: '~200', protein_g: '4.3', carbs_g: -5 }] }))
    expect(i).toEqual({
      name: 'Rice',
      amount: '',
      kcal: 200,
      protein: 4.3,
      carbs: 0,
      fat: 0,
      fiber: 0,
    })
  })

  it('throws a parse error for non-JSON or wrong shape', () => {
    for (const bad of ['', 'no json here', '{"items": 3}', '{broken']) {
      expect(() => parseItems(bad)).toThrow(expect.objectContaining({ name: 'AiError', code: 'parse' }))
    }
  })
})

describe('estimateFood', () => {
  it('reports a missing key before making any request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const s = { ...defaultSettings(), provider: 'openai' as const }
    expect(hasKey(s)).toBe(false)
    await expect(estimateFood(s, 'egg')).rejects.toMatchObject({ code: 'nokey' })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('maps HTTP status codes to error codes', async () => {
    const s = {
      ...defaultSettings(),
      provider: 'openai' as const,
      keys: { anthropic: '', openai: 'sk-x', gemini: '', vercel: '' },
    }
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 401 }))
    await expect(estimateFood(s, 'egg')).rejects.toMatchObject({ code: 'key' })
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 429 }))
    await expect(estimateFood(s, 'egg')).rejects.toMatchObject({ code: 'rate' })
  })

  it('parses an OpenAI-style success response', async () => {
    const s = {
      ...defaultSettings(),
      provider: 'openai' as const,
      keys: { anthropic: '', openai: 'sk-x', gemini: '', vercel: '' },
    }
    const body = { choices: [{ message: { content: JSON.stringify({ items: [item] }) } }] }
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body))
    await expect(estimateFood(s, 'egg')).resolves.toHaveLength(1)
  })

  it('asks the Vercel AI Gateway with its key and the chosen model', async () => {
    const s = {
      ...defaultSettings(),
      provider: 'vercel' as const,
      keys: { anthropic: '', openai: '', gemini: '', vercel: 'vck-x' },
      models: { ...defaultSettings().models, vercel: 'anthropic/claude-sonnet-5-5' },
    }
    expect(hasKey(s)).toBe(true)
    const body = { choices: [{ message: { content: JSON.stringify({ items: [item] }) } }] }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body))
    await expect(estimateFood(s, 'egg')).resolves.toHaveLength(1)
    const [url, init] = fetchSpy.mock.calls[0] ?? []
    expect(url).toBe('https://ai-gateway.vercel.sh/v1/chat/completions')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer vck-x')
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '{}').model).toBe('anthropic/claude-sonnet-5-5')
  })

  it('maps network failures to AiError', async () => {
    const s = {
      ...defaultSettings(),
      provider: 'gemini' as const,
      keys: { anthropic: '', openai: '', gemini: 'AIza', vercel: '' },
    }
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(estimateFood(s, 'egg')).rejects.toBeInstanceOf(AiError)
  })
})

describe('recalculateFoods', () => {
  const s = {
    ...defaultSettings(),
    provider: 'openai' as const,
    keys: { anthropic: '', openai: 'sk-x', gemini: '', vercel: '' },
  }
  const reply = (n: number) =>
    Response.json({
      choices: [{ message: { content: JSON.stringify({ items: Array.from({ length: n }, () => item) }) } }],
    })

  it('numbers the foods and asks for one item per line', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(2))
    await expect(recalculateFoods(s, ['Egg — 2 large', 'Toast'])).resolves.toHaveLength(2)
    // The request body is JSON, so the newline between the lines is escaped.
    const body = fetchSpy.mock.calls[0]?.[1]?.body
    expect(body).toEqual(expect.stringContaining('1. Egg — 2 large\\n2. Toast'))
    expect(body).toEqual(expect.stringContaining('Return exactly 2 items'))
  })

  it('refuses an answer with a different number of foods', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(3))
    await expect(recalculateFoods(s, ['Egg', 'Toast'])).rejects.toMatchObject({ code: 'parse' })
  })
})

describe('askAi', () => {
  it('sends the data and the conversation, and returns plain text', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '**Good**\n- more fiber' } }] }))
    const s = {
      ...defaultSettings(),
      provider: 'openai' as const,
      keys: { anthropic: '', openai: 'sk-x', gemini: '', vercel: '' },
    }
    const system = askSystemPrompt('en', { totals: { kcal: 1234 } })
    const answer = await askAi(s, system, [{ role: 'user', text: 'How was today?' }])
    expect(answer).toBe('Good\n• more fiber')
    const sent = fetchSpy.mock.calls[0]?.[1]?.body
    const body = JSON.parse(typeof sent === 'string' ? sent : '{}')
    expect(body.messages[0].content).toContain('"kcal":1234')
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'How was today?' })
    fetchSpy.mockRestore()
  })

  it('lets the model call tools, then returns its final answer', async () => {
    const call = { id: 'c1', type: 'function', function: { name: 'get_day', arguments: '{"date":"2026-12-01"}' } }
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: null, tool_calls: [call] } }] }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'You ate 1200 kcal.' } }] }))
    const s = {
      ...defaultSettings(),
      provider: 'openai' as const,
      keys: { anthropic: '', openai: 'sk-x', gemini: '', vercel: '' },
    }
    const run = vi.fn<RunTool>().mockResolvedValue({ text: '{"kcal":1200}', isError: false })
    const answer = await askAi(s, 'sys', [{ role: 'user', text: 'Yesterday?' }], {
      tools: [{ name: 'get_day', description: 'd', inputSchema: { type: 'object' } }],
      run,
    })
    expect(answer).toBe('You ate 1200 kcal.')
    expect(run).toHaveBeenCalledWith('get_day', { date: '2026-12-01' })
    const sent = fetchSpy.mock.calls[1]?.[1]?.body
    const body = JSON.parse(typeof sent === 'string' ? sent : '{}')
    expect(body.messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"kcal":1200}' })
    expect(body.tools[0].function.name).toBe('get_day')
    fetchSpy.mockRestore()
  })

  it('streams the answer, and a tool call split over chunks', async () => {
    const sse = (...d: string[]) =>
      new Response(d.map((x) => `data: ${x}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } })
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        sse(
          '{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"get_day","arguments":"{\\"date\\":"}}]}}]}',
          '{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"2026-12-01\\"}"}}]}}]}',
          '[DONE]',
        ),
      )
      .mockResolvedValueOnce(
        sse('{"choices":[{"delta":{"content":"**Go"}}]}', '{"choices":[{"delta":{"content":"od**"}}]}', '[DONE]'),
      )
    const s = {
      ...defaultSettings(),
      provider: 'openai' as const,
      keys: { anthropic: '', openai: 'sk-x', gemini: '', vercel: '' },
    }
    const run = vi.fn<RunTool>().mockResolvedValue({ text: '{}', isError: false })
    const seen: string[] = []
    const answer = await askAi(
      s,
      '',
      [{ role: 'user', text: 'Hi' }],
      { tools: [{ name: 'get_day', description: 'd', inputSchema: { type: 'object' } }], run },
      (x) => seen.push(x),
    )
    expect(run).toHaveBeenCalledWith('get_day', { date: '2026-12-01' })
    expect(seen).toEqual(['', '', '**Go', 'Good'])
    expect(answer).toBe('Good')
    fetchSpy.mockRestore()
  })

  it('logs Hebrew food through the free provider with an English reply and no key', async ({ onTestFinished }) => {
    const food = {
      name: 'ביצה',
      amount: 'אחת',
      date: '2026-12-01',
      meal: 'breakfast',
      kcal: 78,
      protein: 6,
      carbs: 1,
      fat: 5,
    }
    const call = { id: 'c1', type: 'function', function: { name: 'add_food', arguments: JSON.stringify(food) } }
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '', tool_calls: [call] } }] }))
      .mockResolvedValueOnce(Response.json({ ok: true })) // POST /api/entries
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'Logged an egg.' } }] }))
    const { entries } = useStore.getState()
    onTestFinished(() => {
      fetchSpy.mockRestore()
      useStore.setState({ entries })
    })
    const answer = await askAi(
      { ...defaultSettings(), provider: 'free' },
      agentSystemPrompt('en', '2026-12-01'),
      [{ role: 'user', text: 'ביצה אחת' }],
      appAgent,
    )
    expect(answer).toBe('Logged an egg.')
    expect(useStore.getState().entries.at(-1)).toMatchObject(food)
    const saved = fetchSpy.mock.calls.find(([url]) => url === '/api/entries')?.[1]?.body
    expect(JSON.parse(typeof saved === 'string' ? saved : '{}')).toMatchObject({ entries: [food] })
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/api/ai')
    const sent = fetchSpy.mock.calls[0]?.[1]
    expect(new Headers(sent?.headers).get('Authorization')).toBeNull()
    const body = JSON.parse(typeof sent?.body === 'string' ? sent.body : '{}')
    expect(body.tools).toContainEqual(
      expect.objectContaining({ function: expect.objectContaining({ name: 'add_food' }) }),
    )
    expect(body.messages[0].content).toContain('Answer in English')
    expect(body.messages[0].content).toContain('keep food names and portions in the original language')
  })

  it('needs a key for a paid provider', async () => {
    await expect(askAi({ ...defaultSettings(), provider: 'gemini' }, '', [])).rejects.toMatchObject({ code: 'nokey' })
  })
})

describe('plainAnswer', () => {
  it('strips markdown', () => {
    expect(plainAnswer('## Day\n* one\n**two**')).toBe('Day\n• one\ntwo')
  })
})
