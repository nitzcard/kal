import { describe, expect, it } from 'vite-plus/test'
import { fakeServer, FAKE_PASSWORD } from '../test/fakeServer'
import { api, ApiError, fetchPageFood, register, signIn } from './api'

const answer = (status: number) => () => Response.json({ error: 'x' }, { status })

describe('api', () => {
  it('carries the status of a failed answer', async () => {
    fakeServer().intercept(answer(500))
    const e: unknown = await api('GET', '/api/diary').catch((x: unknown) => x)
    expect(e).toBeInstanceOf(ApiError)
    expect(e).toMatchObject({ failure: 'server', status: 500 })
  })

  it('maps sign-in answers', async () => {
    fakeServer()
    expect(await signIn('me', FAKE_PASSWORD)).toBe('ok')
    expect(await signIn('me', 'wrong')).toBe('invalid')
    fakeServer().intercept(answer(429))
    expect(await signIn('me', FAKE_PASSWORD)).toBe('locked')
    fakeServer().intercept(answer(500))
    expect(await signIn('me', FAKE_PASSWORD)).toBe('error')
  })

  it('maps register answers', async () => {
    for (const [status, result] of [
      [409, 'taken'],
      [400, 'badUsername'],
      [429, 'tooMany'],
      [500, 'error'],
    ] as const) {
      fakeServer().intercept(answer(status))
      expect(await register('new', 'pass word')).toBe(result)
    }
  })
})

describe('fetchPageFood', () => {
  const page = (body: unknown) =>
    fakeServer().intercept((_, p) => (p === '/api/page' ? Response.json(body) : undefined))
  const n = { kcal: 250, protein: 10, carbs: 30, fat: 9, fiber: 2 }

  it('keeps valid values and drops broken ones', async () => {
    page({ name: 'Bread', text: 't', nutrition: { ...n, basis: 'serving', grams: 40 } })
    expect(await fetchPageFood('https://x')).toEqual({
      name: 'Bread',
      text: 't',
      nutrition: { ...n, basis: 'serving', grams: 40 },
    })
    page({ name: 'Bread', text: 't', nutrition: { ...n, basis: '?', grams: -1 } })
    expect((await fetchPageFood('https://x')).nutrition).toEqual({ ...n, basis: 'g100', grams: undefined })
    page({ name: 'Bread', text: 't', nutrition: { ...n, kcal: -5 } })
    expect((await fetchPageFood('https://x')).nutrition).toBeNull()
  })

  it('refuses an answer without a name', async () => {
    page({ text: 't' })
    await expect(fetchPageFood('https://x')).rejects.toBeInstanceOf(ApiError)
  })
})
