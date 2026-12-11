/**
 * The diary API: `/api/*`, the read-only MCP server `/mcp` (`./mcp`), and `/research/<pmid>` for link previews (wrangler.jsonc `run_worker_first`); everything
 * else is the static app.
 * Sign-in is username + password with a session cookie (`./auth`). Every body is validated with the app's own schemas
 * (src/schema.ts) before it reaches the database.
 */
import { z } from 'zod/mini'
import {
  dateKey,
  foodEntrySchema,
  parseBackup,
  profileSchema,
  savedFoodSchema,
  syncedSettingsSchema,
  weightEntrySchema,
} from '../src/schema'
import { pickLang, withPreview } from './share'
import { decodePage, extractPageFood } from '../src/lib/pageFood'
import { authenticate, login, logout, register } from './auth'
import * as db from './db'
import { createToken, handleMcp, revokeToken, tokenStatus } from './mcp'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  /** A GitHub token that may start workflows (`wrangler secret put GITHUB_TOKEN`); without it, refresh is off. */
  GITHUB_TOKEN?: string
  /** `owner/name` of the repository whose research workflow the refresh starts (wrangler.jsonc `vars`). */
  GITHUB_REPO?: string
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
const noContent = (headers: Record<string, string> = {}) =>
  new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', ...headers } })

class BadRequest extends Error {}

async function readBody<T>(req: Request, schema: z.ZodMiniType<T>): Promise<T> {
  const r = schema.safeParse(await req.json().catch(() => undefined))
  if (!r.success) throw new BadRequest()
  return r.data
}

/** Least time between two refresh requests: the job takes many minutes, so a second press would only queue another. */
export const REFRESH_GAP_MS = 15 * 60_000

/** Asks GitHub to run the Research workflow now; the job itself stores the studies and the finish time. */
async function startResearchJob(env: Env): Promise<boolean> {
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/research.yml/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'kal',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({ ref: 'main', inputs: { days: '14' } }),
  }).catch(() => null)
  return res?.status === 204
}

const PAGE_TIMEOUT_MS = 10_000
/** Most of a page read: product pages are big, but the nutrition table never needs more. */
const MAX_PAGE_BYTES = 3_000_000

/** A public web address: http(s), a domain name (no IP literals, localhost or internal names), default port. */
export function publicUrl(raw: string): URL | null {
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }
  const host = u.hostname.toLowerCase()
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password) return null
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[')) return null
  if (/(^|\.)(localhost|local|internal|lan|home\.arpa)$/.test(host)) return null
  return u
}

/** Most redirects a page read follows. */
const MAX_REDIRECTS = 5

/** Fetch a page, following redirects by hand so every hop is checked with `publicUrl`, not only the first address. */
async function fetchPublic(url: URL, init: RequestInit): Promise<Response | null> {
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(url, { ...init, redirect: 'manual' }).catch(() => null)
    if (!res || res.status < 300 || res.status > 399) return res
    const location = res.headers.get('Location')
    void res.body?.cancel().catch(() => {})
    let next: URL | null = null
    try {
      next = location ? publicUrl(new URL(location, url).href) : null
    } catch {
      next = null
    }
    if (!next) return null
    url = next
  }
  return null
}

/** Fetch a food page for the app (the browser can't: other sites don't allow it) and read its nutrition values. */
async function readPage(url: URL) {
  const res = await fetchPublic(url, {
    headers: {
      // Shops answer a plain browser; a bot name gets a block page.
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  })
  if (!res?.ok || !res.body || !/html|xml|text/.test(res.headers.get('Content-Type') ?? '')) return null
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < MAX_PAGE_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.byteLength
  }
  void reader.cancel().catch(() => {})
  const html = decodePage(new Uint8Array(await new Blob(chunks).arrayBuffer()), res.headers.get('Content-Type'))
  return extractPageFood(html)
}

/** Most entries one request may add; the app sends a handful at a time. */
const MAX_ENTRIES = 200

const loginBody = z.object({
  username: z.string().check(z.maxLength(64)),
  password: z.string().check(z.maxLength(1000)),
})

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url)
  const { pathname } = url
  const route = `${req.method} ${pathname}`
  const param = (prefix: string) => {
    try {
      return decodeURIComponent(pathname.slice(prefix.length))
    } catch {
      throw new BadRequest() // malformed percent-encoding
    }
  }
  // The session cookie is SameSite=Lax already; also refuse any write another site's page tries to make.
  const origin = req.headers.get('Origin')
  if (req.method !== 'GET' && origin && origin !== url.origin) return json({ error: 'forbidden' }, 403)

  try {
    if (route === 'POST /api/login') {
      const { username, password } = await readBody(req, loginBody)
      const r = await login(req, env.DB, username, password)
      if (!r.ok) return json({ error: r.reason }, r.reason === 'locked' ? 429 : 401)
      return json({ user: r.username }, 200, { 'Set-Cookie': r.setCookie })
    }
    if (route === 'POST /api/register') {
      const { username, password } = await readBody(req, loginBody)
      const r = await register(req, env.DB, username, password)
      if (!r.ok) return json({ error: r.reason }, r.reason === 'taken' ? 409 : r.reason === 'locked' ? 429 : 400)
      return json({ user: r.username }, 201, { 'Set-Cookie': r.setCookie })
    }
    if (route === 'POST /api/logout') return noContent({ 'Set-Cookie': await logout(req, env.DB) })

    // Shared studies, no personal data: readable without signing in.
    if (route === 'GET /api/research') {
      const { fetchedAt, running } = await db.loadResearchRun(env.DB)
      const runsUrl = env.GITHUB_REPO ? `https://github.com/${env.GITHUB_REPO}/actions/workflows/research.yml` : null
      return json({
        papers: await db.loadResearch(env.DB),
        fetchedAt,
        running,
        runsUrl,
        canRefresh: !!env.GITHUB_TOKEN,
      })
    }
    const user = await authenticate(req, env.DB)
    if (!user) return json({ error: 'unauthorized' }, 401)

    if (route === 'GET /api/diary') return json({ user, ...(await db.loadDiary(env.DB, user)) })

    if (route === 'POST /api/research/refresh') {
      if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return json({ error: 'not configured' }, 501)
      const now = Date.now()
      const { requestedAt } = await db.loadResearchRun(env.DB)
      if (requestedAt && now - Date.parse(requestedAt) < REFRESH_GAP_MS)
        return json({ error: 'busy', requestedAt }, 429)
      if (!(await startResearchJob(env))) return json({ error: 'github refused' }, 502)
      const at = new Date(now).toISOString()
      await db.markResearchRequested(env.DB, at)
      return json({ requestedAt: at }, 202)
    }

    if (route === 'POST /api/page') {
      const body = await readBody(req, z.object({ url: z.string().check(z.maxLength(2000)) }))
      const target = publicUrl(body.url.trim())
      if (!target) throw new BadRequest()
      const page = await readPage(target)
      return page ? json(page) : json({ error: 'unreadable' }, 502)
    }

    if (route === 'POST /api/entries') {
      const { entries } = await readBody(
        req,
        z.object({
          entries: z.array(foodEntrySchema).check(z.minLength(1), z.maxLength(MAX_ENTRIES)),
        }),
      )
      await db.putEntries(env.DB, user, entries)
      return noContent()
    }
    if (req.method === 'DELETE' && pathname.startsWith('/api/entries/')) {
      await db.deleteEntry(env.DB, user, param('/api/entries/'))
      return noContent()
    }

    if (route === 'POST /api/foods') {
      await db.putFood(env.DB, user, (await readBody(req, z.object({ food: savedFoodSchema }))).food)
      return noContent()
    }
    if (req.method === 'DELETE' && pathname.startsWith('/api/foods/')) {
      await db.deleteFood(env.DB, user, param('/api/foods/'))
      return noContent()
    }

    if (pathname.startsWith('/api/weights/') && (req.method === 'PUT' || req.method === 'DELETE')) {
      const date = dateKey.safeParse(param('/api/weights/'))
      if (!date.success) throw new BadRequest()
      if (req.method === 'DELETE') await db.deleteWeight(env.DB, user, date.data)
      else
        await db.putWeight(env.DB, user, date.data, (await readBody(req, z.pick(weightEntrySchema, { kg: true }))).kg)
      return noContent()
    }

    if (route === 'PUT /api/profile') {
      await db.putProfile(env.DB, user, (await readBody(req, z.object({ profile: profileSchema }))).profile)
      return noContent()
    }

    if (route === 'PUT /api/settings') {
      await db.putSettings(env.DB, user, (await readBody(req, z.object({ settings: syncedSettingsSchema }))).settings)
      return noContent()
    }

    if (route === 'GET /api/mcp-token') return json(await tokenStatus(env.DB, user))
    if (route === 'POST /api/mcp-token') {
      // The body is optional: no body means a read-only connection.
      const raw: unknown = await req.json().catch(() => ({}))
      const body = z.object({ write: z.optional(z.boolean()) }).safeParse(raw)
      return json(await createToken(env.DB, user, body.success && body.data.write === true))
    }
    if (route === 'DELETE /api/mcp-token') {
      await revokeToken(env.DB, user)
      return noContent()
    }

    if (route === 'POST /api/feedback') {
      const { message } = await readBody(
        req,
        z.object({
          message: z.string().check(z.trim(), z.minLength(1), z.maxLength(db.FEEDBACK_MAX)),
        }),
      )
      await db.addFeedback(env.DB, user, message)
      return noContent()
    }

    if (route === 'POST /api/import') {
      const raw = await req.json().catch(() => undefined)
      const mode = z.object({ mode: z.enum(['replace', 'merge']) }).safeParse(raw)
      if (!mode.success) throw new BadRequest()
      let diary
      try {
        diary = parseBackup(raw)
      } catch {
        throw new BadRequest()
      }
      await db.importDiary(env.DB, user, diary, mode.data.mode)
      return noContent()
    }
  } catch (e) {
    if (e instanceof BadRequest) return json({ error: 'bad request' }, 400)
    throw e
  }

  return json({ error: 'not found' }, 404)
}

/**
 * `/research/<pmid>`: the app's own page, with that study's title and conclusion in its head so a chat app can show
 * a preview of the link. The app then moves to `#/research/<pmid>`. A study that is gone gets the plain page.
 */
async function studyPage(req: Request, env: Env, pmid: string): Promise<Response> {
  const shell = await env.ASSETS.fetch(new Request(new URL('/', req.url), { headers: req.headers }))
  const paper = shell.ok ? await db.loadResearchPaper(env.DB, pmid) : null
  if (!paper) return shell
  const html = withPreview(await shell.text(), paper, pickLang(req.headers.get('Accept-Language')), req.url)
  const headers = new Headers(shell.headers)
  headers.delete('Content-Length')
  headers.delete('ETag')
  return new Response(html, { status: 200, headers })
}

export default {
  async fetch(req, env) {
    if (new URL(req.url).pathname.startsWith('/api/')) return handleApi(req, env)
    const mcp = /^\/mcp(?:\/([0-9a-f]{64}))?\/?$/.exec(new URL(req.url).pathname)
    if (mcp) return handleMcp(req, env, mcp[1] ?? null)
    const study = /^\/research\/(\d{1,10})\/?$/.exec(new URL(req.url).pathname)
    if (study?.[1] && req.method === 'GET') return studyPage(req, env, study[1])
    return env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<Env>
