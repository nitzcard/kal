/**
 * An in-memory stand-in for the diary API (worker/index.ts) behind `fetch`, for component and store tests. Every test
 * gets a fresh one (src/test/setup.ts); call `fakeServer()` again to seed it or to inspect requests. The real API
 * and its SQL are tested in worker/.
 */
import { vi } from 'vite-plus/test'
import type { ResearchPaper } from '../schema'
import type { DataSnapshot } from '../types'

/** The fake account is `me` with this password. */
export const FAKE_PASSWORD = 'secret pass'

type Handler = (method: string, path: string) => Response | undefined

export interface FakeServer extends DataSnapshot {
  /** The account's saved preferences, if any. */
  settings?: Record<string, unknown>
  user: string
  /** What GET /api/research lists. */
  research: ResearchPaper[]
  /** When the research job last finished (ISO), or null. */
  researchFetchedAt: string | null
  /** The running job's stage and percent, or null. */
  researchRunning: { stage: string; percent: number } | null
  /** "METHOD path" of every request, in order. */
  calls: string[]
  /** Answer requests matching `handler` (return undefined to fall through), e.g. to simulate failures. */
  intercept: (handler: Handler) => void
}

export function fakeServer(seed: Partial<DataSnapshot> = {}): FakeServer {
  const server: FakeServer = {
    entries: [],
    weights: [],
    profile: null,
    user: 'me',
    research: [],
    researchFetchedAt: null,
    researchRunning: null,
    calls: [],
    intercept: (h) => handlers.push(h),
    ...structuredClone(seed),
  }
  const handlers: Handler[] = []
  const noContent = () => new Response(null, { status: 204 })

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      const path = input
      server.calls.push(`${method} ${path}`)
      for (const h of handlers) {
        const res = h(method, path)
        if (res) return res
      }
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
      const param = decodeURIComponent(path.split('/').pop() ?? '')
      if (method === 'POST' && path === '/api/login') {
        return body.username === server.user && body.password === FAKE_PASSWORD
          ? Response.json({ user: server.user })
          : Response.json({ error: 'invalid' }, { status: 401 })
      }
      if (method === 'POST' && path === '/api/logout') return noContent()
      if (method === 'GET' && path === '/api/diary') {
        const { entries, weights, profile, user, settings, notes } = server
        return Response.json(structuredClone({ user, entries, weights, profile, settings, notes }))
      }
      if (method === 'GET' && path === '/api/research')
        return Response.json({
          papers: server.research,
          fetchedAt: server.researchFetchedAt,
          running: server.researchRunning,
        })
      if (method === 'POST' && path === '/api/research/refresh') return Response.json({}, { status: 202 })
      if (method === 'POST' && path === '/api/entries') {
        for (const e of body.entries) server.entries = [...server.entries.filter((x) => x.id !== e.id), e]
        return noContent()
      }
      if (method === 'DELETE' && path.startsWith('/api/entries/')) {
        server.entries = server.entries.filter((x) => x.id !== param)
        return noContent()
      }
      if (path.startsWith('/api/weights/')) {
        server.weights = server.weights.filter((w) => w.date !== param)
        if (method === 'PUT') server.weights = [...server.weights, { date: param, kg: body.kg }]
        return noContent()
      }
      if (method === 'PUT' && path.startsWith('/api/notes/')) {
        const text = String(body.text).trim()
        server.notes = [
          ...(server.notes ?? []).filter((n) => n.date !== param),
          ...(text ? [{ date: param, text }] : []),
        ]
        return noContent()
      }
      if (method === 'PUT' && path === '/api/settings') {
        server.settings = body.settings
        return noContent()
      }
      if (method === 'PUT' && path === '/api/profile') {
        server.profile = body.profile
        return noContent()
      }
      if (method === 'POST' && path === '/api/import') {
        if (body.mode === 'replace') Object.assign(server, { entries: [], weights: [], profile: null })
        const ids = new Set(body.entries.map((e: { id: string }) => e.id))
        server.entries = [...server.entries.filter((e) => !ids.has(e.id)), ...body.entries]
        server.weights = [...server.weights, ...body.weights]
        if (body.profile && !(body.mode === 'merge' && server.profile)) server.profile = body.profile
        return noContent()
      }
      return Response.json({ error: 'not found' }, { status: 404 })
    }),
  )
  return server
}
