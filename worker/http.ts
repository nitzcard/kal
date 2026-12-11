/** Response helpers shared by the API (`./index`) and the MCP server (`./mcp`): nothing they answer is cached. */
import type { z } from 'zod/mini'

const NO_STORE = { 'Cache-Control': 'no-store' }

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, ...headers } })

export const noContent = (headers: Record<string, string> = {}) =>
  new Response(null, { status: 204, headers: { ...NO_STORE, ...headers } })

/** Thrown for a body or path the API refuses; `handleApi` answers it with 400. */
export class BadRequest extends Error {}

/** The request's JSON body, checked against `schema`; anything else is a BadRequest. */
export async function readBody<T>(req: Request, schema: z.ZodMiniType<T>): Promise<T> {
  const r = schema.safeParse(await req.json().catch(() => undefined))
  if (!r.success) throw new BadRequest()
  return r.data
}
