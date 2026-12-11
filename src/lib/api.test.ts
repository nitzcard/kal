import { describe, expect, it } from 'vite-plus/test'
import { fakeServer, FAKE_PASSWORD } from '../test/fakeServer'
import { api, ApiError, register, signIn } from './api'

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
      [400, 'invalid'],
      [429, 'error'],
    ] as const) {
      fakeServer().intercept(answer(status))
      expect(await register('new', 'pass word')).toBe(result)
    }
  })
})
