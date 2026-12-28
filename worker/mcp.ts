/**
 * An MCP server (read-only unless the person allows changes; Streamable HTTP, stateless JSON responses) so an AI app such as Claude can read a diary (and, if allowed, log to it).
 * The address is `/mcp/<token>`, or `/mcp` with `Authorization: Bearer <token>`; the token is made in Settings
 * (`/api/mcp-token`) and only its SHA-256 is stored. The tools are defined in src/lib/tools.ts, shared with the in-app chat.
 */
import { z } from 'zod/mini'
import { HOME_TIME_ZONE, todayIn } from '../src/lib/date'
import { issueBody, issueTitle, openIssue } from './feedback'
import { toolsFor, type Ops } from '../src/lib/tools'
import { hex, sha256 } from './auth'
import * as db from './db'
import { json } from './http'

interface McpEnv {
  DB: D1Database
  GITHUB_TOKEN?: string
  GITHUB_REPO?: string
}

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']

/* ---------- tokens ---------- */

async function tokenUser(d1: D1Database, token: string): Promise<{ user: string; write: boolean } | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null
  const row = await d1
    .prepare(
      'SELECT t.username, t.can_write FROM mcp_tokens t JOIN users u ON u.username = t.username WHERE t.token_hash = ?1',
    )
    .bind(await sha256(token))
    .first<{ username: string; can_write: number }>()
  return row ? { user: row.username, write: row.can_write === 1 } : null
}

/** A new token for the user; any earlier one stops working. Returned once, never stored. */
export async function createToken(d1: D1Database, user: string, write = false, now = Date.now()) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  await d1.batch([
    d1.prepare('DELETE FROM mcp_tokens WHERE username = ?1').bind(user),
    d1
      .prepare('INSERT INTO mcp_tokens (token_hash, username, created_at, can_write) VALUES (?1, ?2, ?3, ?4)')
      .bind(await sha256(token), user, now, write ? 1 : 0),
  ])
  return { token, createdAt: now, write }
}

export async function tokenStatus(d1: D1Database, user: string) {
  const row = await d1
    .prepare('SELECT created_at, can_write FROM mcp_tokens WHERE username = ?1')
    .bind(user)
    .first<{ created_at: number; can_write: number }>()
  return { createdAt: row?.created_at ?? null, write: row?.can_write === 1 }
}

export async function revokeToken(d1: D1Database, user: string) {
  await d1.prepare('DELETE FROM mcp_tokens WHERE username = ?1').bind(user).run()
}

/* ---------- tools (src/lib/tools.ts) ---------- */

/* ---------- JSON-RPC ---------- */

const rpcRequest = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.optional(z.union([z.string(), z.number(), z.null()])),
  method: z.string(),
  params: z.optional(z.record(z.string(), z.unknown())),
})

type Id = string | number | null
type Access = { user: string; write: boolean }
const reply = (id: Id, result: unknown) => ({ jsonrpc: '2.0', id, result })
const fail = (id: Id, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })

async function callTool(env: McpEnv, { user, write }: Access, params: Record<string, unknown> | undefined) {
  const tool = toolsFor(write).find((x) => x.name === params?.name)
  if (!tool) return null
  const ops: Ops = {
    putEntry: (e) => db.putEntries(env.DB, user, [e]),
    deleteEntry: (id) => db.deleteEntry(env.DB, user, id),
    putWeight: (date, kg) => db.putWeight(env.DB, user, date, kg),
    deleteWeight: (date) => db.deleteWeight(env.DB, user, date),
    putProfile: (p) => db.putProfile(env.DB, user, p),
    feedback: async (message) => {
      if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) throw new Error('Feedback is not configured')
      const issue = await openIssue(
        env.GITHUB_TOKEN,
        env.GITHUB_REPO,
        issueTitle(message),
        issueBody({ message, user, page: 'MCP', at: new Date().toISOString() }),
      )
      if ('status' in issue) throw new Error('Could not submit feedback')
      return issue.number
    },
    putNote: (date, text) => db.putNote(env.DB, user, date, text),
  }
  const r = await tool.call(
    {
      diary: await db.loadDiary(env.DB, user),
      ops,
      today: todayIn(HOME_TIME_ZONE),
      research: () => db.loadResearch(env.DB),
    },
    params?.arguments,
  )
  return r.ok
    ? { content: [{ type: 'text', text: JSON.stringify(r.data) }] }
    : { content: [{ type: 'text', text: r.error }], isError: true }
}

async function answer(env: McpEnv, access: Access, msg: unknown) {
  const r = rpcRequest.safeParse(msg)
  if (!r.success) return fail(null, -32600, 'Invalid request')
  const { id, method, params } = r.data
  if (id === undefined) return null // a notification: nothing to answer
  switch (method) {
    case 'initialize': {
      const asked = typeof params?.protocolVersion === 'string' ? params.protocolVersion : ''
      return reply(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'kal', title: 'Kal calorie diary', version: '1.0.0' },
        instructions:
          (access.write
            ? 'Access to one person’s calorie and macro diary from Kal: it can be read, and food, weigh-ins, the Thoughts for the day and the profile can be added, changed or deleted. Ask before changing anything the person did not clearly ask you to change. '
            : 'Read-only access to one person’s calorie and macro diary from Kal. ') +
          'It can also search the recent nutrition and training studies on Kal’s Research page. ' +
          'Dates are YYYY-MM-DD in their local time. Without a date, tools take today in Israel (Asia/Jerusalem); pass the date if the person is elsewhere. ' +
          'Food names and portions stay in the person’s own language: send them exactly as they said them, never translated (they may be Hebrew). ' +
          'When a food’s calories or macros are needed and the person gave none, take them from Israeli data — Tzameret, the Ministry of Health database, or the product as sold in Israel — not from USDA or other American values you happen to know, and say it is an estimate.',
      })
    }
    case 'ping':
      return reply(id, {})
    case 'tools/list':
      return reply(id, {
        tools: toolsFor(access.write).map((x) => ({
          name: x.name,
          title: x.title,
          description: x.description,
          inputSchema: x.inputSchema,
          annotations: x.annotations,
        })),
      })
    case 'tools/call': {
      const result = await callTool(env, access, params)
      return result ? reply(id, result) : fail(id, -32602, `Unknown tool: ${String(params?.name)}`)
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`)
  }
}

export async function handleMcp(req: Request, env: McpEnv, pathToken: string | null): Promise<Response> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1]
  const access = await tokenUser(env.DB, pathToken || bearer || '')
  if (!access) return json(fail(null, -32001, 'Unknown or revoked connection address'), 401)
  // Stateless: no server-sent stream to open and no session to end.
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const body: unknown = await req.json().catch(() => undefined)
  if (body === undefined) return json(fail(null, -32700, 'Parse error'), 400)
  if (Array.isArray(body)) {
    if (body.length === 0) return json(fail(null, -32600, 'Invalid request'), 400)
    // One after the other, in the order sent: a change may build on the one before it.
    const out: unknown[] = []
    for (const m of body) {
      const r = await answer(env, access, m)
      if (r) out.push(r)
    }
    return out.length ? json(out) : new Response(null, { status: 202 })
  }
  const out = await answer(env, access, body)
  return out ? json(out) : new Response(null, { status: 202 })
}
