import { describe, expect, it, vi } from 'vite-plus/test'
import { fakeServer } from '../test/fakeServer'
import { createSaveQueue, PENDING_SAVES_KEY } from './saveQueue'

const hooks = (user: string | null = 'me') => ({
  currentUser: () => user,
  onFailed: vi.fn<(e: unknown) => void>(),
  onIdle: vi.fn<() => void>(),
})
const weight = (date: string) => ({ method: 'PUT' as const, path: `/api/weights/${date}`, body: { kg: 70 } })

/** A server that gets no requests through until `online` is set. */
function flaky() {
  const server = fakeServer()
  const net = { online: false }
  server.intercept((method) => {
    if (!net.online && method !== 'GET') throw new TypeError('Failed to fetch')
    return undefined
  })
  return { server, net }
}

describe('save queue', () => {
  it('holds saves while offline and sends them in order once back online', async () => {
    const { server, net } = flaky()
    const h = hooks()
    const q = createSaveQueue(h)
    q.add(weight('2026-06-01'), 'me')
    q.add({ method: 'DELETE', path: '/api/weights/2026-06-01' }, 'me')
    await vi.waitFor(() => expect(server.calls).toContain('PUT /api/weights/2026-06-01'))
    expect(JSON.parse(localStorage.getItem(PENDING_SAVES_KEY)!)).toHaveLength(2)
    net.online = true
    await new Promise((resolve) => setTimeout(resolve, 20)) // let the failed try settle into its pause
    window.dispatchEvent(new Event('online'))
    await q.settled()
    expect(server.calls.filter((c) => !c.startsWith('GET')).slice(-2)).toEqual([
      'PUT /api/weights/2026-06-01',
      'DELETE /api/weights/2026-06-01',
    ])
    expect(server.weights).toEqual([])
    expect(h.onFailed).not.toHaveBeenCalled()
    expect(h.onIdle).toHaveBeenCalledOnce()
    expect(localStorage.getItem(PENDING_SAVES_KEY)).toBeNull()
  })

  it('sends saves kept from an earlier run once their account is signed in', async () => {
    const server = fakeServer()
    localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify([{ ...weight('2026-06-02'), user: 'me' }]))
    let user: string | null = null
    const q = createSaveQueue({ ...hooks(), currentUser: () => user })
    expect(q.hasPendingFor('me')).toBe(true)
    q.resume()
    await q.settled()
    expect(server.weights).toEqual([]) // nobody signed in yet: held
    user = 'me'
    q.resume()
    await q.settled()
    expect(server.weights).toEqual([{ date: '2026-06-02', kg: 70 }])
  })

  it('drops saves made by another account', async () => {
    const server = fakeServer()
    localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify([{ ...weight('2026-06-03'), user: 'someone' }]))
    const q = createSaveQueue(hooks('me'))
    expect(q.hasPendingFor('me')).toBe(false)
    q.resume()
    await q.settled()
    expect(server.weights).toEqual([])
    expect(localStorage.getItem(PENDING_SAVES_KEY)).toBeNull()
  })

  it('reports a refused save instead of trying it again', async () => {
    const server = fakeServer()
    server.intercept((method) => (method === 'PUT' ? new Response(null, { status: 500 }) : undefined))
    const h = hooks()
    const q = createSaveQueue(h)
    q.add(weight('2026-06-04'), 'me')
    await q.settled()
    expect(h.onFailed).toHaveBeenCalledOnce()
    expect(server.calls).toEqual(['PUT /api/weights/2026-06-04'])
  })

  it('ignores a broken stored line', () => {
    localStorage.setItem(PENDING_SAVES_KEY, '{oops')
    expect(createSaveQueue(hooks()).hasPendingFor('me')).toBe(false)
    localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify([{ method: 'GET', path: 'https://evil', user: 'me' }]))
    expect(createSaveQueue(hooks()).hasPendingFor('me')).toBe(false)
  })
})
