import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { uid } from './uid'

describe('uid', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('works without crypto.randomUUID (plain http)', () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    const a = uid()
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(uid()).not.toBe(a)
  })
})
