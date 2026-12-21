/**
 * What the diary API (worker/index.ts) answers, for the endpoints that return a body. The Worker builds each answer
 * with `satisfies` one of these types, and the app (./api.ts, src/store.ts) checks what arrives against the schema,
 * so the two sides can't drift apart unnoticed. Request bodies use the row schemas in src/schema.ts directly.
 */
import { z } from 'zod/mini'
import type { ResearchPaper, syncedSettingsSchema } from '../schema'
import type { DataSnapshot } from '../types'
import type { PageFood } from './pageFood'

/** `GET /api/diary`: the signed-in user's whole diary and their synced preferences. */
export type DiaryResponse = DataSnapshot & { user: string; settings?: z.infer<typeof syncedSettingsSchema> }

/** `GET /api/research`: the shared studies and the state of the job that fetches them. */
export interface ResearchResponse {
  papers: ResearchPaper[]
  /** ISO time the job last finished, or null if it never has. */
  fetchedAt: string | null
  /** Where the job is now, or null when none is running. */
  running: { stage: string; percent: number } | null
  /** When the Worker last tried to give bare studies a card (worker/mend.ts), and what came of it. */
  mend?: { at: string; note: string } | null
  /** The job's runs page on GitHub, where its log is, or null when not configured. */
  runsUrl: string | null
  /** Whether this server may start the job. */
  canRefresh?: boolean
}

/** `GET /api/research`, rows still unchecked: each paper is checked on its own so one bad row can't drop the rest. */
export const researchResponseSchema = z.object({
  papers: z.array(z.unknown()),
  fetchedAt: z.nullish(z.string()),
  running: z.nullish(z.object({ stage: z.string(), percent: z.number() })),
  runsUrl: z.nullish(z.string()),
})

const value = z.number().check(z.nonnegative(), z.refine(Number.isFinite))

/** `POST /api/hebrew-name`: a product's name (and brand) in Hebrew. */
export const hebrewNameSchema = z.object({ name: z.string().check(z.minLength(1)), brand: z.optional(z.string()) })

/** `POST /api/page`: the food page's name, nutrition values (null when none were found) and text for the AI. */
export const pageResponseSchema = z.object({
  name: z.string(),
  text: z.string(),
  nutrition: z.catch(
    z.nullable(
      z.object({
        kcal: value,
        protein: value,
        carbs: value,
        fat: value,
        fiber: value,
        basis: z.catch(z.enum(['g100', 'serving']), 'g100'),
        grams: z.catch(z.optional(z.number().check(z.positive())), undefined),
      }),
    ),
    null,
  ),
}) satisfies z.ZodMiniType<PageFood>
