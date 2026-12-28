/** What every agent tool is made of: the context it runs in, how a change is saved, and the `tool()` builder. */
import { z } from 'zod/mini'
import { dateKey, type ResearchPaper } from '../../schema'
import type { DataSnapshot, FoodEntry, Profile } from '../../types'
import { HOME_TIME_ZONE, todayIn } from '../date'

export type Diary = Pick<DataSnapshot, 'entries' | 'weights' | 'profile' | 'notes'>

/** How a change is saved: the Worker writes to D1, the app writes to its store (which syncs). */
export interface Ops {
  /** Adds the entry, or replaces the one with the same id. */
  putEntry: (e: FoodEntry) => Promise<void> | void
  deleteEntry: (id: string) => Promise<void> | void
  putWeight: (date: string, kg: number) => Promise<void> | void
  deleteWeight: (date: string) => Promise<void> | void
  putProfile: (p: Profile) => Promise<void> | void
  /** Saves a day's thoughts; empty text removes them. */
  feedback: (message: string) => Promise<number>
  putNote: (date: string, text: string) => Promise<void> | void
}

export interface ToolContext {
  diary: Diary
  ops: Ops
  /** The person's today: the app sends its own; the MCP server sends today in HOME_TIME_ZONE. */
  today?: string
  /** The shared studies of the Research page (the daily research job), newest first; read only when a research tool runs. */
  research?: () => Promise<ResearchPaper[]> | ResearchPaper[]
}

type ToolResult = { ok: true; data: unknown } | { ok: false; error: string }

export interface Tool {
  name: string
  title: string
  description: string
  /** JSON Schema of the arguments, as MCP and the AI providers want it. */
  inputSchema: Record<string, unknown>
  /** Changes the diary: needs permission on MCP, and the chat tells the person it happened. */
  write: boolean
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean }
  call: (ctx: ToolContext, rawArgs: unknown) => Promise<ToolResult>
}

export function tool<A>(def: {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  args: z.ZodMiniType<A>
  write?: { external?: boolean; destructive?: boolean; idempotent?: boolean }
  run: (ctx: ToolContext, a: A) => unknown
}): Tool {
  return {
    name: def.name,
    title: def.title,
    description: def.description,
    inputSchema: def.inputSchema,
    write: !!def.write,
    annotations: def.write
      ? {
          readOnlyHint: false,
          destructiveHint: def.write.destructive ?? false,
          idempotentHint: def.write.idempotent ?? false,
          openWorldHint: def.write.external ?? false,
        }
      : { readOnlyHint: true, openWorldHint: false },
    call: async (ctx, raw) => {
      const args = def.args.safeParse(raw ?? {})
      if (!args.success) return { ok: false, error: `Invalid arguments: ${z.prettifyError(args.error)}` }
      try {
        return { ok: true, data: await def.run(ctx, args.data) }
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : String(e) }
      }
    },
  }
}

export const DATE = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  description: 'YYYY-MM-DD, in the person’s local time',
}
export const optDate = z.optional(dateKey)
/** Longest period get_period reports on (about ten years). */
export const MAX_PERIOD_DAYS = 3650

/** "Today" as far as the caller knows: the app's today, else the newest day with food or a weigh-in. */
export const lastDay = (c: ToolContext) =>
  c.today ??
  [c.diary.entries.at(-1)?.date, c.diary.weights.at(-1)?.date]
    .filter((x) => x !== undefined)
    .toSorted()
    .at(-1) ??
  todayIn(HOME_TIME_ZONE)
