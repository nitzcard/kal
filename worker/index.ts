/**
 * The diary API: `/api/*`, the read-only MCP server `/mcp` (`./mcp`), and `/research/<pmid>` for link previews (cloudflare.config.ts `runWorkerFirst`); everything
 * else is the static app.
 * Sign-in is username + password with a session cookie (`./auth`). Every body is validated with the app's own schemas
 * (src/schema.ts) before it reaches the database.
 */
import { z } from 'zod/mini'
import {
  dateKey,
  foodEntrySchema,
  NOTE_MAX,
  parseBackup,
  profileSchema,
  savedFoodSchema,
  syncedSettingsSchema,
  weightEntrySchema,
} from '../src/schema'
import type { DiaryResponse, ResearchResponse } from '../src/lib/apiContract'
import type { PageFood } from '../src/lib/pageFood'
import { freeChat, hebrewName, type AiBinding } from './ai'
import { mendResearch, recountResearch } from './mend'
import { pickLang, withPreview } from './share'
import { publicUrl, readPage } from './page'
import { authenticate, login, logout, register } from './auth'
import * as db from './db'
import { createToken, handleMcp, revokeToken, tokenStatus } from './mcp'
import { BadRequest, json, noContent, readBody } from './http'
import { MAX_USERNAME_LENGTH } from './password'
import {
  FEEDBACK_MAX,
  issueBody,
  issueTitle,
  MAX_SCREENSHOT,
  newShotKey,
  openIssue,
  parseShot,
  SHOT_KEY,
} from './feedback'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  /** A GitHub token that may start workflows and open issues (`cf workers secrets update GITHUB_TOKEN --worker kal`); without it, research refresh and feedback are off. */
  GITHUB_TOKEN?: string
  /** `owner/name` of the repository whose research workflow the refresh starts (cloudflare.config.ts `env`). */
  GITHUB_REPO?: string
  /** Workers AI (cloudflare.config.ts `AI`): the app's free AI and the research mend, with no key. */
  AI?: AiBinding
}

/** Least time between two refresh requests: the job takes many minutes, so a second press would only queue another. */
const REFRESH_GAP_MS = 15 * 60_000

/** Asks GitHub to run one of this repository's workflows now, on main. */
async function startWorkflow(env: Env, file: string, inputs: Record<string, string> = {}): Promise<boolean> {
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${file}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'kal',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({ ref: 'main', inputs }),
  }).catch(() => null)
  return res?.status === 204
}

/** Most entries one request may add; the app sends a handful at a time. */
const MAX_ENTRIES = 200

const loginBody = z.object({
  username: z.string().check(z.maxLength(MAX_USERNAME_LENGTH)),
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
      const { fetchedAt, running, mend } = await db.loadResearchRun(env.DB)
      const runsUrl = env.GITHUB_REPO ? `https://github.com/${env.GITHUB_REPO}/actions/workflows/research.yml` : null
      return json({
        papers: await db.loadResearch(env.DB),
        fetchedAt,
        running,
        mend,
        runsUrl,
        canRefresh: !!env.GITHUB_TOKEN,
      } satisfies ResearchResponse)
    }
    // A feedback screenshot, shown in its GitHub issue: no sign-in, the long random key is the access.
    if (req.method === 'GET' && pathname.startsWith('/api/feedback-image/')) {
      const key = pathname.slice('/api/feedback-image/'.length)
      const shot = SHOT_KEY.test(key) ? await db.loadShot(env.DB, key) : null
      if (!shot) return json({ error: 'not found' }, 404)
      const bytes = Uint8Array.from(atob(shot.data), (c) => c.charCodeAt(0))
      return new Response(bytes, {
        headers: { 'Content-Type': shot.type, 'Cache-Control': 'public, max-age=31536000, immutable' },
      })
    }
    const user = await authenticate(req, env.DB)
    if (!user) return json({ error: 'unauthorized' }, 401)

    if (route === 'GET /api/diary') return json({ user, ...(await db.loadDiary(env.DB, user)) } satisfies DiaryResponse)

    if (route === 'POST /api/ai') {
      const raw: unknown = await req.json().catch(() => null)
      return freeChat(env.AI, raw)
    }

    if (route === 'POST /api/research/refresh') {
      if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return json({ error: 'not configured' }, 501)
      const now = Date.now()
      const { requestedAt } = await db.loadResearchRun(env.DB)
      if (requestedAt && now - Date.parse(requestedAt) < REFRESH_GAP_MS)
        return json({ error: 'busy', requestedAt }, 429)
      if (!(await startWorkflow(env, 'research.yml', { days: '14' }))) return json({ error: 'github refused' }, 502)
      const at = new Date(now).toISOString()
      await db.markResearchRequested(env.DB, at)
      return json({ requestedAt: at }, 202)
    }

    if (route === 'POST /api/page') {
      const body = await readBody(req, z.object({ url: z.string().check(z.maxLength(2000)) }))
      const target = publicUrl(body.url.trim())
      if (!target) throw new BadRequest()
      const page = await readPage(target)
      return page ? json(page satisfies PageFood) : json({ error: 'unreadable' }, 502)
    }

    if (route === 'POST /api/hebrew-name') {
      const body = await readBody(
        req,
        z.object({
          name: z.string().check(z.minLength(1), z.maxLength(200)),
          brand: z.optional(z.string().check(z.maxLength(100))),
        }),
      )
      if (!env.AI) return json({ error: 'not configured' }, 501)
      const he = await hebrewName(env.AI, body.name, body.brand).catch(() => null)
      return he ? json(he) : json({ error: 'no name' }, 502)
    }

    if (route === 'POST /api/entries') {
      const { entries } = await readBody(
        req,
        z.object({ entries: z.array(foodEntrySchema).check(z.minLength(1), z.maxLength(MAX_ENTRIES)) }),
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

    if (req.method === 'PUT' && pathname.startsWith('/api/notes/')) {
      const date = dateKey.safeParse(param('/api/notes/'))
      if (!date.success) throw new BadRequest()
      const { text } = await readBody(req, z.object({ text: z.string().check(z.maxLength(NOTE_MAX)) }))
      await db.putNote(env.DB, user, date.data, text)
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
      const body = await readBody(
        req,
        z.object({
          message: z.string().check(z.trim(), z.minLength(1), z.maxLength(FEEDBACK_MAX)),
          screenshot: z.optional(z.string().check(z.maxLength(MAX_SCREENSHOT))),
          page: z.optional(z.string().check(z.maxLength(200))),
          browser: z.optional(z.string().check(z.maxLength(400))),
        }),
      )
      if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return json({ error: 'not configured' }, 501)
      const shot = body.screenshot === undefined ? null : parseShot(body.screenshot)
      if (body.screenshot !== undefined && !shot) throw new BadRequest()
      const key = shot ? newShotKey() : null
      if (shot && key) await db.addShot(env.DB, key, shot.type, shot.data)
      const issue = await openIssue(
        env.GITHUB_TOKEN,
        env.GITHUB_REPO,
        issueTitle(body.message),
        issueBody({
          message: body.message,
          user,
          at: new Date().toISOString(),
          page: body.page,
          browser: body.browser,
          shotUrl: key ? `${url.origin}/api/feedback-image/${key}` : undefined,
        }),
      )
      if ('status' in issue) {
        if (key) await db.deleteShot(env.DB, key)
        // 504: GitHub didn't answer. 503: it refused the server's token (wrong, expired, or without Issues: write).
        // 502: any other refusal.
        const status = issue.status === 0 ? 504 : [401, 403, 404].includes(issue.status) ? 503 : 502
        return json({ error: 'github refused', github: issue.status }, status)
      }
      return json({ issue: issue.number }, 201)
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
 * a preview of the link. A study that is gone gets the plain page.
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
  // Every 15 minutes: re-count studies read by an older count reading, then give a card to a few studies stored
  // without one (./mend), including those whose counts just changed.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      recountResearch(env)
        .catch(() => 0)
        .then(() => mendResearch(env))
        .then(() => undefined),
    )
  },
} satisfies ExportedHandler<Env>
