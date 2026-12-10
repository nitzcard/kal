/**
 * An MCP server (read-only unless the person allows changes; Streamable HTTP, stateless JSON responses) so an AI app such as Claude can read a diary.
 * The address is `/mcp/<token>`, or `/mcp` with `Authorization: Bearer <token>`; the token is made in Settings
 * (`/api/mcp-token`) and only its SHA-256 is stored. Tools return the summaries from src/lib/insights.ts.
 */
import { z } from 'zod/mini'
import { dateKey, foodEntrySchema, mealSchema } from '../src/schema'
import { addDays } from '../src/lib/date'
import { dayReport, findFoods, rangeReport } from '../src/lib/insights'
import { weightTrend } from '../src/lib/tdee'
import { hex, sha256 } from './auth'
import * as db from './db'

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']

/* ---------- tokens ---------- */

export async function tokenUser(d1: D1Database, token: string): Promise<{ user: string; write: boolean } | null> {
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

/* ---------- write tools (only for a connection the person allowed to change the diary) ---------- */

const macro = z.number().check(z.gte(0), z.lte(100_000))
const MACRO = { type: 'number', minimum: 0, maximum: 100_000 }

const addFoodArgs = z.object({
  date: dateKey,
  meal: mealSchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(500)),
  amount: z.optional(z.string().check(z.maxLength(200))),
  kcal: macro,
  protein: macro,
  carbs: macro,
  fat: macro,
  fiber: z.optional(macro),
})

const WRITE_TOOLS = [
  {
    name: 'add_food',
    title: 'Log a food',
    description:
      'Adds one food to the diary on a date and meal. Give the calories and macros for the whole portion eaten (not per 100 g); estimate them if the person did not. Returns the saved entry. It is added, never merged: logging the same food twice makes two entries.',
    inputSchema: {
      type: 'object',
      properties: {
        date: DATE,
        meal: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
        name: { type: 'string', minLength: 1, maxLength: 500 },
        amount: { type: 'string', maxLength: 200, description: 'The portion, e.g. "2 slices" or "150 g"' },
        kcal: MACRO,
        protein: { ...MACRO, description: 'grams' },
        carbs: { ...MACRO, description: 'grams' },
        fat: { ...MACRO, description: 'grams' },
        fiber: { ...MACRO, description: 'grams' },
      },
      required: ['date', 'meal', 'name', 'kcal', 'protein', 'carbs', 'fat'],
      additionalProperties: false,
    },
    args: addFoodArgs,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (d1: D1Database, user: string, a: z.infer<typeof addFoodArgs>) => {
      const entry = foodEntrySchema.parse({ ...a, id: crypto.randomUUID(), source: 'ai', createdAt: Date.now() })
      await db.putEntries(d1, user, [entry])
      return entry
    },
  },
  {
    name: 'log_weight',
    title: 'Log a weigh-in',
    description: 'Saves the body weight in kg for a date. A second weigh-in for the same date replaces the first.',
    inputSchema: {
      type: 'object',
      properties: { date: DATE, kg: { type: 'number', minimum: 20, maximum: 500 } },
      required: ['date', 'kg'],
      additionalProperties: false,
    },
    args: z.object({ date: dateKey, kg: z.number().check(z.gte(20), z.lte(500)) }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: async (d1: D1Database, user: string, a: { date: string; kg: number }) => {
      await db.putWeight(d1, user, a.date, a.kg)
      return a
    },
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
type Access = { user: string; write: boolean }
const reply = (id: Id, result: unknown) => ({ jsonrpc: '2.0', id, result })
const fail = (id: Id, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

async function callWriteTool(env: { DB: D1Database }, user: string, params: Record<string, unknown> | undefined) {
  const tool = WRITE_TOOLS.find((x) => x.name === params?.name)
  if (!tool) return null
  const args = tool.args.safeParse(params?.arguments ?? {})
  if (!args.success)
    return { content: [{ type: 'text', text: `Invalid arguments: ${z.prettifyError(args.error)}` }], isError: true }
  // oxlint-disable-next-line typescript/no-explicit-any, typescript/no-unsafe-argument -- each tool's own schema parsed its args
  const out = await (tool.run as (d: D1Database, u: string, a: any) => Promise<unknown>)(env.DB, user, args.data)
  return { content: [{ type: 'text', text: JSON.stringify(out) }] }
}

async function callTool(env: { DB: D1Database }, { user, write }: Access, params: Record<string, unknown> | undefined) {
  if (write) {
    const done = await callWriteTool(env, user, params)
    if (done) return done
  }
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

async function answer(env: { DB: D1Database }, access: Access, msg: unknown) {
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
            ? 'Access to one person’s calorie and macro diary from Kal: it can be read, and food and weigh-ins can be added. Ask before logging something the person did not clearly ask you to log. '
            : 'Read-only access to one person’s calorie and macro diary from Kal. ') +
          'Dates are YYYY-MM-DD in their local time; the server has no time zone, so pass the date when asking about "today". Food names may be Hebrew.',
      })
    }
    case 'ping':
      return reply(id, {})
    case 'tools/list':
      return reply(id, {
        tools: [
          ...TOOLS.map((x) => ({
            name: x.name,
            title: x.title,
            description: x.description,
            inputSchema: x.inputSchema,
            annotations: { readOnlyHint: true, openWorldHint: false },
          })),
          ...(access.write
            ? WRITE_TOOLS.map((x) => ({
                name: x.name,
                title: x.title,
                description: x.description,
                inputSchema: x.inputSchema,
                annotations: x.annotations,
              }))
            : []),
        ],
      })
    case 'tools/call': {
      const result = await callTool(env, access, params)
      return result ? reply(id, result) : fail(id, -32602, `Unknown tool: ${String(params?.name)}`)
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`)
  }
}

export async function handleMcp(req: Request, env: { DB: D1Database }, pathToken: string | null): Promise<Response> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1]
  const access = await tokenUser(env.DB, pathToken || bearer || '')
  if (!access) return json(fail(null, -32001, 'Unknown or revoked connection address'), 401)
  // Stateless: no server-sent stream to open and no session to end.
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const body: unknown = await req.json().catch(() => undefined)
  if (body === undefined) return json(fail(null, -32700, 'Parse error'), 400)
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => answer(env, access, m)))).filter((x) => x !== null)
    return out.length ? json(out) : new Response(null, { status: 202 })
  }
  const out = await answer(env, access, body)
  return out ? json(out) : new Response(null, { status: 202 })
}
