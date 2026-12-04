import { describe, expect, it, vi } from 'vite-plus/test'
import { AiError, estimateFood, hasKey, parseItems } from './ai'
import { defaultSettings } from '../store'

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
      keys: { anthropic: '', openai: 'sk-x', gemini: '' },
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
      keys: { anthropic: '', openai: 'sk-x', gemini: '' },
    }
    const body = { choices: [{ message: { content: JSON.stringify({ items: [item] }) } }] }
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body))
    await expect(estimateFood(s, 'egg')).resolves.toHaveLength(1)
  })

  it('maps network failures to AiError', async () => {
    const s = {
      ...defaultSettings(),
      provider: 'gemini' as const,
      keys: { anthropic: '', openai: '', gemini: 'AIza' },
    }
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(estimateFood(s, 'egg')).rejects.toBeInstanceOf(AiError)
  })
})
