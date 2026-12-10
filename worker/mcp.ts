/**
 * A read-only MCP server (Streamable HTTP, stateless JSON responses) so an AI app such as Claude can read a diary.
 * The address is `/mcp/<token>`, or `/mcp` with `Authorization: Bearer <token>`; the token is made in Settings
 * (`/api/mcp-token`) and only its SHA-256 is stored. Tools return the summaries from src/lib/insights.ts.
 */
import { z } from 'zod/mini'
import { dateKey } from '../src/schema'
import { addDays } from '../src/lib/date'
import { dayReport, findFoods, rangeReport } from '../src/lib/insights'
import { weightTrend } from '../src/lib/tdee'
import { hex, sha256 } from './auth'
import * as db from './db'

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']

/* ---------- tokens ---------- */

export async function tokenUser(d1: D1Database, token: string): Promise<string | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null
  const row = await d1
    .prepare('SELECT t.username FROM mcp_tokens t JOIN users u ON u.username = t.username WHERE t.token_hash = ?1')
    .bind(await sha256(token))
    .first<{ username: string }>()
  return row?.username ?? null
}

/** A new token for the user; any earlier one stops working. Returned once, never stored. */
export async function createToken(d1: D1Database, user: string, now = Date.now()) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)))
  await d1.batch([
    d1.prepare('DELETE FROM mcp_tokens WHERE username = ?1').bind(user),
    d1
      .prepare('INSERT INTO mcp_tokens (token_hash, username, created_at) VALUES (?1, ?2, ?3)')
      .bind(await sha256(token), user, now),
  ])
  return { token, createdAt: now }
}

export async function tokenCreatedAt(d1: D1Database, user: string): Promise<number | null> {
  const row = await d1
    .prepare('SELECT created_at FROM mcp_tokens WHERE username = ?1')
    .bind(user)
    .first<{ created_at: number }>()
  return row?.created_at ?? null
}

export async function revokeToken(d1: D1Database, user: string) {
  await d1.prepare('DELETE FROM mcp_tokens WHERE username = ?1').bind(user).run()
}

/* ---------- tools ---------- */

type Diary = Awaited<ReturnType<typeof db.loadDiary>>

const DATE = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  description: 'YYYY-MM-DD, in the person’s local time',
}

/** The newest day with food or a weigh-in: "today" as far as the diary knows, since the server has no time zone. */
const lastDay = (d: Diary) =>
  [d.entries.at(-1)?.date, d.weights.at(-1)?.date]
    .filter((x) => x !== undefined)
    .toSorted()
    .at(-1) ?? new Date().toISOString().slice(0, 10)

const optDate = z.optional(dateKey)

const TOOLS = [
  {
    name: 'get_day',
    title: 'One day of the diary',
    description:
      'Everything eaten on one day, by meal, with calories, protein, carbs, fat and fiber; the day’s totals against the person’s targets (calories, minimum protein and fiber); their profile and goal; and the average of the 7 days before. Without a date: the latest day in the diary.',
    inputSchema: { type: 'object', properties: { date: DATE }, additionalProperties: false },
    args: z.object({ date: optDate }),
    run: (d: Diary, a: { date?: string }) => dayReport(d, a.date ?? lastDay(d)),
  },
  {
    name: 'get_period',
    title: 'A period of the diary',
    description:
      'Daily totals against the calorie target for a period (weekly averages above 120 logged days), the daily average, average calories per meal, days over target, the weight trend and the foods that gave the most calories. Defaults: the 30 days ending on the latest day in the diary.',
    inputSchema: {
      type: 'object',
      properties: {
        from: DATE,
        to: DATE,
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 3650,
          description: 'Length of the period when `from` is not given (default 30)',
        },
      },
      additionalProperties: false,
    },
    args: z.object({ from: optDate, to: optDate, days: z.optional(z.int().check(z.minimum(1), z.maximum(3650))) }),
    run: (d: Diary, a: { from?: string; to?: string; days?: number }) => {
      const to = a.to ?? lastDay(d)
      return rangeReport(d, a.from ?? addDays(to, -((a.days ?? 30) - 1)), to)
    },
  },
  {
    name: 'find_foods',
    title: 'Find a food in the diary',
    description:
      'Every logged food whose name contains the text (names may be in Hebrew or English), newest first, with date, meal, portion and macros.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', minLength: 1 }, limit: { type: 'integer', minimum: 1, maximum: 200 } },
      required: ['query'],
      additionalProperties: false,
    },
    args: z.object({
      query: z.string().check(z.minLength(1), z.maxLength(200)),
      limit: z.optional(z.int().check(z.minimum(1), z.maximum(200))),
    }),
    run: (d: Diary, a: { query: string; limit?: number }) => findFoods(d, a.query, a.limit),
  },
  {
    name: 'get_weights',
    title: 'Weigh-ins',
    description: 'Weigh-ins (kg) with the smoothed trend weight, oldest first, optionally limited to a date range.',
    inputSchema: { type: 'object', properties: { from: DATE, to: DATE }, additionalProperties: false },
    args: z.object({ from: optDate, to: optDate }),
    run: (d: Diary, a: { from?: string; to?: string }) =>
      weightTrend(d.weights)
        .filter((w) => (!a.from || w.date >= a.from) && (!a.to || w.date <= a.to))
        .map((w) => ({ date: w.date, kg: w.kg, trendKg: Math.round(w.trend * 10) / 10 })),
  },
] as const

/* ---------- JSON-RPC ---------- */

const rpcRequest = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.optional(z.union([z.string(), z.number(), z.null()])),
  method: z.string(),
  params: z.optional(z.record(z.string(), z.unknown())),
})

type Id = string | number | null
const reply = (id: Id, result: unknown) => ({ jsonrpc: '2.0', id, result })
const fail = (id: Id, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

async function callTool(env: { DB: D1Database }, user: string, params: Record<string, unknown> | undefined) {
  const tool = TOOLS.find((x) => x.name === params?.name)
  if (!tool) return null
  const args = tool.args.safeParse(params?.arguments ?? {})
  if (!args.success)
    return { content: [{ type: 'text', text: `Invalid arguments: ${z.prettifyError(args.error)}` }], isError: true }
  const diary = await db.loadDiary(env.DB, user)
  // oxlint-disable-next-line typescript/no-explicit-any, typescript/no-unsafe-argument -- each tool's own schema parsed its args
  const out = (tool.run as (d: Diary, a: any) => unknown)(diary, args.data)
  return { content: [{ type: 'text', text: JSON.stringify(out) }] }
}

async function answer(env: { DB: D1Database }, user: string, msg: unknown) {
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
          'Read-only access to one person’s calorie and macro diary from Kal. Dates are YYYY-MM-DD in their local time; the server has no time zone, so pass the date when asking about "today". Food names may be Hebrew.',
      })
    }
    case 'ping':
      return reply(id, {})
    case 'tools/list':
      return reply(id, {
        tools: TOOLS.map((x) => ({
          name: x.name,
          title: x.title,
          description: x.description,
          inputSchema: x.inputSchema,
          annotations: { readOnlyHint: true, openWorldHint: false },
        })),
      })
    case 'tools/call': {
      const result = await callTool(env, user, params)
      return result ? reply(id, result) : fail(id, -32602, `Unknown tool: ${String(params?.name)}`)
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`)
  }
}

export async function handleMcp(req: Request, env: { DB: D1Database }, pathToken: string | null): Promise<Response> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1]
  const user = await tokenUser(env.DB, pathToken || bearer || '')
  if (!user) return json(fail(null, -32001, 'Unknown or revoked connection address'), 401)
  // Stateless: no server-sent stream to open and no session to end.
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const body: unknown = await req.json().catch(() => undefined)
  if (body === undefined) return json(fail(null, -32700, 'Parse error'), 400)
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => answer(env, user, m)))).filter((x) => x !== null)
    return out.length ? json(out) : new Response(null, { status: 202 })
  }
  const out = await answer(env, user, body)
  return out ? json(out) : new Response(null, { status: 202 })
}
