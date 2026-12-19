/**
 * Runtime schemas for every piece of data that crosses a trust boundary:
 * localStorage (may be stale or hand-edited), backup files, and AI responses.
 * Static types in ./types are the source of truth; `satisfies` below keeps the
 * two in lockstep at compile time.
 */
import { z } from 'zod/mini'
import type { DayNote, FoodEntry, Profile, SavedFood, Settings, WeightEntry } from './types.ts'

const DATE_KEY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

// zod/mini: same validation as full zod, but a function-based API that tree-shakes (~4× smaller).
export const dateKey = z.string().check(z.regex(DATE_KEY))
const nonNeg = z.number().check(z.nonnegative())
const num = (min: number, max: number) => z.number().check(z.gte(min), z.lte(max))
/** Optional field that falls back to "unset" on a bad value instead of invalidating the parent. */
const optionalOrUnset = <T extends z.ZodMiniType>(s: T) => z.catch(z.optional(s), undefined)

export const mealSchema = z.enum(['breakfast', 'lunch', 'dinner', 'snack'])

export const foodEntrySchema = z.object({
  id: z.string().check(z.minLength(1)),
  date: dateKey,
  meal: mealSchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(500)),
  amount: z.optional(z.string().check(z.maxLength(200))),
  source: z.catch(z.enum(['ai', 'off', 'db', 'manual']), 'manual'),
  createdAt: z.number(),
  kcal: nonNeg,
  protein: nonNeg,
  carbs: nonNeg,
  fat: nonNeg,
  // Added later: older entries have no fiber, and a bad value shouldn't drop the entry.
  fiber: optionalOrUnset(nonNeg),
}) satisfies z.ZodMiniType<FoodEntry>

export const savedFoodSchema = z.object({
  id: z.string().check(z.minLength(1)),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(500)),
  amount: z.optional(z.string().check(z.maxLength(200))),
  grams: optionalOrUnset(z.number().check(z.positive())),
  createdAt: z.number(),
  kcal: nonNeg,
  protein: nonNeg,
  carbs: nonNeg,
  fat: nonNeg,
  fiber: optionalOrUnset(nonNeg),
}) satisfies z.ZodMiniType<SavedFood>

export const weightEntrySchema = z.object({
  date: dateKey,
  kg: num(20, 400),
}) satisfies z.ZodMiniType<WeightEntry>

/** Most characters in one day's thoughts. */
export const NOTE_MAX = 10_000

export const dayNoteSchema = z.object({
  date: dateKey,
  text: z.string().check(z.trim(), z.minLength(1), z.maxLength(NOTE_MAX)),
}) satisfies z.ZodMiniType<DayNote>

export const profileSchema = z.object({
  sex: z.enum(['male', 'female']),
  birthYear: z.int().check(z.gte(1900), z.lte(2100)),
  heightCm: num(100, 250),
  activity: z.enum(['sedentary', 'light', 'moderate', 'active', 'very']),
  goal: z.enum(['lose', 'maintain', 'gain']),
  rate: num(0, 2),
  proteinPerKg: optionalOrUnset(z.number().check(z.positive(), z.lte(5))),
  fiberMin: optionalOrUnset(z.number().check(z.positive(), z.lte(150))),
  targetWeightKg: optionalOrUnset(num(20, 400)),
  tdeeMode: optionalOrUnset(z.enum(['formula', 'measured'])),
  customCalories: optionalOrUnset(num(500, 10000)),
}) satisfies z.ZodMiniType<Profile>

const providerStrings = z.partial(
  z.object({ anthropic: z.string(), openai: z.string(), gemini: z.string(), vercel: z.string() }),
)

/** Settings are merged onto defaults, so every field is optional and bad values are dropped. */
export const settingsPatchSchema = z.partial(
  z.object({
    lang: z.enum(['en', 'he']),
    theme: z.enum(['system', 'light', 'dark']),
    provider: z.enum(['anthropic', 'openai', 'gemini', 'vercel', 'free']),
    keys: providerStrings,
    models: providerStrings,
  }),
) satisfies z.ZodMiniType<Partial<Record<keyof Settings, unknown>>>

/** The preferences kept on the server (API keys stay in the browser). */
export const syncedSettingsSchema = z.partial(
  z.object({
    lang: z.enum(['en', 'he']),
    theme: z.enum(['system', 'light', 'dark']),
    provider: z.enum(['anthropic', 'openai', 'gemini', 'vercel', 'free']),
    models: providerStrings,
  }),
)

export const researchTopics = ['nutrition', 'training', 'physio'] as const
export const researchDesigns = ['meta', 'review', 'rct'] as const

const text = (max: number) => z.string().check(z.trim(), z.minLength(1), z.maxLength(max))

/** Longest each part of a card's text may be. */
export const CARD_LIMITS = { title: 200, summary: 700, conclusion: 500, why: 400 } as const
const cardText = z.object({
  title: text(CARD_LIMITS.title),
  summary: text(CARD_LIMITS.summary),
  conclusion: text(CARD_LIMITS.conclusion),
  why: text(CARD_LIMITS.why),
})

/** The AI's plain-language card for a study: title, short description, conclusion and a quality rating with its reason. */
export const researchCardSchema = z.object({
  quality: z.enum(['low', 'medium', 'high']),
  en: cardText,
  he: cardText,
})
export type ResearchCard = z.infer<typeof researchCardSchema>

/** One study from the daily research job (scripts/research.ts), as stored in D1 and shown on the Research page. */
export const researchPaperSchema = z.object({
  pmid: z.string().check(z.regex(/^\d{1,10}$/)),
  /** The day the job stored it. */
  added: dateKey,
  /** Publication date (the electronic one when PubMed has it). */
  date: dateKey,
  title: text(1000),
  journal: z.catch(z.string().check(z.maxLength(300)), ''),
  design: z.enum(researchDesigns),
  topics: z.array(z.enum(researchTopics)).check(z.minLength(1)),
  /** People studied, read from the abstract. */
  n: optionalOrUnset(z.int().check(z.positive())),
  /** Studies pooled (reviews and meta-analyses), read from the abstract. */
  studies: optionalOrUnset(z.int().check(z.positive())),
  /** Version of the count reading (scripts/researchCounts.ts) that gave `n` and `studies`; older ones are re-read. */
  counted: optionalOrUnset(z.int().check(z.positive())),
  /** The abstract's own conclusion, in English. */
  conclusion: text(4000),
  /** Plain-language summary from the free AI; missing when it was unavailable. */
  summary: optionalOrUnset(z.object({ en: text(1500), he: text(1500) })),
  /** Newer, structured replacement for `summary`; studies stored before it have only `summary`. */
  card: optionalOrUnset(researchCardSchema),
})
export type ResearchPaper = z.infer<typeof researchPaperSchema>
export type ResearchTopic = (typeof researchTopics)[number]

/**
 * Parse a list leniently: keep valid rows and drop the rest, so one corrupt
 * record never wipes or crashes the whole diary.
 */
export function parseRows<T>(schema: z.ZodMiniType<T>, input: unknown): { rows: T[]; dropped: number } {
  if (!Array.isArray(input)) return { rows: [], dropped: 0 }
  const rows: T[] = []
  for (const item of input) {
    const r = schema.safeParse(item)
    if (r.success) rows.push(r.data)
  }
  return { rows, dropped: input.length - rows.length }
}

/** One weigh-in per day: the last row for a date wins. */
export function dedupeWeights(ws: WeightEntry[]): WeightEntry[] {
  return [...new Map(ws.map((w) => [w.date, w])).values()]
}

/** One note per day: the last row for a date wins. */
export function dedupeNotes(ns: DayNote[]): DayNote[] {
  return [...new Map(ns.map((n) => [n.date, n])).values()]
}

export function dedupeEntries(es: FoodEntry[]): FoodEntry[] {
  return [...new Map(es.map((e) => [e.id, e])).values()]
}

/* ---------- backup files ---------- */

export const BACKUP_APP = 'calorie-diary'
export const BACKUP_VERSION = 1

export interface Backup {
  entries: FoodEntry[]
  weights: WeightEntry[]
  profile: Profile | null
  foods?: SavedFood[]
  notes?: DayNote[]
  dropped: number
}

export function parseBackup(raw: unknown): Backup {
  const shell = z
    .object({
      entries: z.array(z.unknown()),
      weights: z.array(z.unknown()),
      profile: z.optional(z.unknown()),
      foods: z.optional(z.unknown()),
      notes: z.optional(z.unknown()),
    })
    .parse(raw)
  const e = parseRows(foodEntrySchema, shell.entries)
  const w = parseRows(weightEntrySchema, shell.weights)
  const p = shell.profile == null ? null : profileSchema.parse(shell.profile)
  if (shell.entries.length + shell.weights.length > 0 && e.rows.length + w.rows.length === 0) {
    throw new Error('No valid rows in backup')
  }
  const foods = shell.foods === undefined ? undefined : parseRows(savedFoodSchema, shell.foods)
  const notes = shell.notes === undefined ? undefined : parseRows(dayNoteSchema, shell.notes)
  return {
    entries: dedupeEntries(e.rows),
    weights: dedupeWeights(w.rows),
    profile: p,
    ...(foods ? { foods: foods.rows } : {}),
    ...(notes ? { notes: dedupeNotes(notes.rows) } : {}),
    dropped: e.dropped + w.dropped + (foods?.dropped ?? 0) + (notes?.dropped ?? 0),
  }
}
