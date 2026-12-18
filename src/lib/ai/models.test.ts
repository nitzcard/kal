import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { listModels } from './models'

afterEach(() => vi.restoreAllMocks())

const answer = (body: unknown) => vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json(body))

describe('listModels', () => {
  it('asks Anthropic for its models with the key', async () => {
    const spy = answer({ data: [{ id: 'claude-sonnet-5-5' }, { id: 'claude-haiku-5-5' }] })
    expect(await listModels('anthropic', ' sk-ant ')).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5'])
    const [url, init] = spy.mock.calls[0] ?? []
    expect(url).toBe('https://api.anthropic.com/v1/models?limit=100')
    expect(new Headers(init?.headers).get('x-api-key')).toBe('sk-ant')
  })

  it('keeps only OpenAI models that write text', async () => {
    answer({
      data: [{ id: 'gpt-5-mini' }, { id: 'text-embedding-3-small' }, { id: 'gpt-4o-transcribe' }, { id: 'o3' }],
    })
    expect(await listModels('openai', 'sk-x')).toEqual(['gpt-5-mini', 'o3'])
  })

  it('keeps Gemini models that can generate text, without the models/ prefix', async () => {
    answer({
      models: [
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
      ],
    })
    expect(await listModels('gemini', 'AIza')).toEqual(['gemini-2.5-flash'])
  })

  it('keeps the Vercel gateway language models', async () => {
    answer({
      data: [
        { id: 'openai/gpt-5-mini', type: 'language' },
        { id: 'openai/text-embedding-3-small', type: 'embedding' },
      ],
    })
    expect(await listModels('vercel', 'vck')).toEqual(['openai/gpt-5-mini'])
  })

  it('gives no list without a key, for the free provider, or when the provider refuses or is unreachable', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    expect(await listModels('openai', '  ')).toEqual([])
    expect(await listModels('free', 'x')).toEqual([])
    expect(spy).not.toHaveBeenCalled()
    spy.mockResolvedValueOnce(new Response('', { status: 401 }))
    expect(await listModels('openai', 'bad')).toEqual([])
    spy.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await listModels('gemini', 'k')).toEqual([])
  })
})
