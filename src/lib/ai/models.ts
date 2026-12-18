/**
 * The models a provider offers, asked from the provider itself with the user's key (nothing is listed by hand in the
 * app). Each provider has a "list models" call; a failure (offline, key refused, no CORS) gives no list and Settings
 * falls back to a text box.
 */
import { z } from 'zod/mini'
import type { Provider } from '../../types'
import { fetchWithTimeout } from './core'

type Listing = { url: string; headers: Record<string, string>; read: (json: unknown) => string[] }

const ids = z.object({ data: z.array(z.object({ id: z.string(), type: z.optional(z.string()) })) })
const gemini = z.object({
  models: z.array(z.object({ name: z.string(), supportedGenerationMethods: z.optional(z.array(z.string())) })),
})

/** OpenAI lists embeddings, speech, image and moderation models too; only the ones that write text stay. */
const NOT_TEXT =
  /embed|whisper|tts|audio|realtime|transcribe|image|dall-e|moderation|sora|davinci|babbage|search|codex/i

function listing(provider: Exclude<Provider, 'free'>, key: string): Listing {
  switch (provider) {
    case 'anthropic':
      return {
        url: 'https://api.anthropic.com/v1/models?limit=100',
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        read: (json) => ids.parse(json).data.map((m) => m.id),
      }
    case 'openai':
      return {
        url: 'https://api.openai.com/v1/models',
        headers: { Authorization: `Bearer ${key}` },
        read: (json) =>
          ids
            .parse(json)
            .data.map((m) => m.id)
            .filter((id) => /^(gpt|o\d|chatgpt)/.test(id) && !NOT_TEXT.test(id)),
      }
    case 'gemini':
      return {
        url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
        headers: { 'x-goog-api-key': key },
        read: (json) =>
          gemini
            .parse(json)
            .models.filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
            .map((m) => m.name.replace(/^models\//, ''))
            .filter((id) => id.startsWith('gemini')),
      }
    case 'vercel':
      return {
        url: 'https://ai-gateway.vercel.sh/v1/models',
        headers: { Authorization: `Bearer ${key}` },
        read: (json) =>
          ids
            .parse(json)
            .data.filter((m) => m.type === undefined || m.type === 'language')
            .map((m) => m.id),
      }
    default: {
      const unknown: never = provider
      throw new Error(`Unknown provider: ${String(unknown)}`)
    }
  }
}

/** The provider's model names, sorted; empty when it can't be asked (no key, refused, offline). */
export async function listModels(provider: Provider, key: string): Promise<string[]> {
  if (provider === 'free' || !key.trim()) return []
  const l = listing(provider, key.trim())
  try {
    const res = await fetchWithTimeout(l.url, { headers: l.headers })
    if (!res.ok) return []
    return [...new Set(l.read(await res.json()))].toSorted()
  } catch {
    return []
  }
}
