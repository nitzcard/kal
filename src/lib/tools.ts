/**
 * The agent's tools: read slices of the diary and change what the app lets a person edit. One definition serves both
 * the MCP server (worker/mcp.ts, running on the database) and the in-app chat (src/pages/Ask.tsx, running
 * on the browser's store); each supplies its own `Ops`, the only part that differs. Every tool validates its arguments
 * and the rows it writes with the app's own schemas, and returns plain data the model reads.
 */
import { z } from 'zod/mini'
import {
  dateKey,
  foodEntrySchema,
  mealSchema,
  profileSchema,
  researchDesigns,
  researchTopics,
  type ResearchPaper,
} from '../schema'
import type { DataSnapshot, FoodEntry, Profile } from '../types'
import { addDays, daysBetween, HOME_TIME_ZONE, todayIn } from './date'
import { dayReport, findFoods, rangeReport } from './insights'
import { weightTrend } from './tdee'
import { uid } from './uid'

export type Diary = Pick<DataSnapshot, 'entries' | 'weights' | 'profile'>

/** How a change is saved: the Worker writes to D1, the app writes to its store (which syncs). */
export interface Ops {
  /** Adds the entry, or replaces the one with the same id. */
  putEntry: (e: FoodEntry) => Promise<void> | void
  deleteEntry: (id: string) => Promise<void> | void
  putWeight: (date: string, kg: number) => Promise<void> | void
  deleteWeight: (date: string) => Promise<void> | void
  putProfile: (p: Profile) => Promise<void> | void
}

export interface ToolContext {
  diary: Diary
  ops: Ops
  /** The person's today: the app sends its own; the MCP server sends today in HOME_TIME_ZONE. */
  today?: string
  /** The shared studies of the Research page (the daily research job), newest first; read only when a research tool runs. */
  research?: () => Promise<ResearchPaper[]> | ResearchPaper[]
}

export type ToolResult = { ok: true; data: unknown } | { ok: false; error: string }

export interface Tool {
  name: string
  title: string
  description: string
  /** JSON Schema of the arguments, as MCP and the AI providers want it. */
  inputSchema: Record<string, unknown>
  /** Changes the diary: needs permission on MCP, and the chat tells the person it happened. */
  write: boolean
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: false }
  call: (ctx: ToolContext, rawArgs: unknown) => Promise<ToolResult>
}

function tool<A>(def: {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  args: z.ZodMiniType<A>
  write?: { destructive?: boolean; idempotent?: boolean }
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
          openWorldHint: false,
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

const DATE = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  description: 'YYYY-MM-DD, in the person’s local time',
}
const optDate = z.optional(dateKey)
/** Longest period get_period reports on (about ten years). */
const MAX_PERIOD_DAYS = 3650

/** "Today" as far as the caller knows: the app's today, else the newest day with food or a weigh-in. */
const lastDay = (c: ToolContext) =>
  c.today ??
  [c.diary.entries.at(-1)?.date, c.diary.weights.at(-1)?.date]
    .filter((x) => x !== undefined)
    .toSorted()
    .at(-1) ??
  todayIn(HOME_TIME_ZONE)

/* ---------- research: the Research page's studies ---------- */

const pubmed = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`

async function studies(c: ToolContext) {
  if (!c.research) throw new Error('Studies are not available here')
  return c.research()
}

/** One line per study: enough to pick one, without the long texts. */
const studyLine = (p: ResearchPaper) => ({
  pmid: p.pmid,
  date: p.date,
  title: p.card?.en.title ?? p.title,
  journal: p.journal,
  design: p.design,
  topics: p.topics,
  people: p.n,
  studiesPooled: p.studies,
  quality: p.card?.quality,
  conclusion: p.card?.en.conclusion ?? p.summary?.en ?? p.conclusion,
  url: pubmed(p.pmid),
})

/** Text a search matches: the paper's title and conclusion and the AI card in both languages. */
const studyText = (p: ResearchPaper) =>
  [p.title, p.journal, p.conclusion, p.summary?.en, p.summary?.he, p.card?.en, p.card?.he]
    .flatMap((x) => (x === undefined ? [] : typeof x === 'string' ? [x] : Object.values(x)))
    .join('\n')
    .toLowerCase()

const RESEARCH_TOOLS = [
  tool({
    name: 'find_studies',
    title: 'Find studies',
    description:
      'Recent studies (meta-analyses, reviews and trials from PubMed on nutrition, training and physiotherapy) that Kal collects daily for its Research page, newest first: title, design, people studied, quality rating, conclusion and PubMed link. Filter by words in the title or summaries (English or Hebrew), topic and design. Use get_study for one study in full.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 1, description: 'Words that must all appear, e.g. "protein muscle"' },
        topic: { type: 'string', enum: researchTopics },
        design: { type: 'string', enum: researchDesigns, description: 'meta = meta-analysis, rct = randomized trial' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'default 20' },
      },
      additionalProperties: false,
    },
    args: z.object({
      query: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(200))),
      topic: z.optional(z.enum(researchTopics)),
      design: z.optional(z.enum(researchDesigns)),
      limit: z.optional(z.int().check(z.minimum(1), z.maximum(100))),
    }),
    run: async (c, a) => {
      const words = a.query?.toLowerCase().split(/\s+/) ?? []
      const all = await studies(c)
      const found = all.filter(
        (p) =>
          (!a.topic || p.topics.includes(a.topic)) &&
          (!a.design || p.design === a.design) &&
          words.every((w) => studyText(p).includes(w)),
      )
      return { total: found.length, of: all.length, studies: found.slice(0, a.limit ?? 20).map(studyLine) }
    },
  }),
  tool({
    name: 'get_study',
    title: 'One study',
    description:
      'One study from the Research page by its PubMed id, in full: the abstract’s own conclusion and the plain-language card (English and Hebrew) with its quality rating and reason.',
    inputSchema: {
      type: 'object',
      properties: { pmid: { type: 'string', pattern: '^\\d{1,10}$', description: 'PubMed id' } },
      required: ['pmid'],
      additionalProperties: false,
    },
    args: z.object({ pmid: z.string().check(z.regex(/^\d{1,10}$/)) }),
    run: async (c, a) => {
      const p = (await studies(c)).find((x) => x.pmid === a.pmid)
      if (!p) throw new Error(`No study ${a.pmid} in the Research list`)
      return { ...p, url: pubmed(p.pmid) }
    },
  }),
]

/* ---------- read: slices, never the whole diary ---------- */

const READ_TOOLS = [
  tool({
    name: 'get_day',
    title: 'One day of the diary',
    description:
      'Everything eaten on one day, by meal (each food has an id), with calories, protein, carbs, fat and fiber; the day’s totals against the person’s targets (calories, minimum protein and fiber); their profile and goal; and the average of the 7 days before. Without a date: today, or the latest day in the diary.',
    inputSchema: { type: 'object', properties: { date: DATE }, additionalProperties: false },
    args: z.object({ date: optDate }),
    run: (c, a) => dayReport(c.diary, a.date ?? lastDay(c)),
  }),
  tool({
    name: 'get_period',
    title: 'A period of the diary',
    description:
      'Daily totals against the calorie target for a period of at most 3650 days (weekly averages above 120 logged days), the daily average, average calories per meal, days over target, the weight trend and the foods that gave the most calories. Defaults: the 30 days ending today (or on the latest day in the diary).',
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
    run: (c, a) => {
      const to = a.to ?? lastDay(c)
      const from = a.from ?? addDays(to, -((a.days ?? 30) - 1))
      if (from > to) throw new Error(`from (${from}) is after to (${to})`)
      if (daysBetween(from, to) + 1 > MAX_PERIOD_DAYS)
        throw new Error(`A period can be at most ${MAX_PERIOD_DAYS} days`)
      return rangeReport(c.diary, from, to)
    },
  }),
  tool({
    name: 'find_foods',
    title: 'Find a food in the diary',
    description:
      'Every logged food whose name contains the text (names may be in Hebrew or English), newest first, with id, date, meal, portion and macros.',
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
    run: (c, a) => findFoods(c.diary, a.query, a.limit),
  }),
  tool({
    name: 'get_weights',
    title: 'Weigh-ins',
    description: 'Weigh-ins (kg) with the smoothed trend weight, oldest first, optionally limited to a date range.',
    inputSchema: { type: 'object', properties: { from: DATE, to: DATE }, additionalProperties: false },
    args: z.object({ from: optDate, to: optDate }),
    run: (c, a) =>
      weightTrend(c.diary.weights)
        .filter((w) => (!a.from || w.date >= a.from) && (!a.to || w.date <= a.to))
        .map((w) => ({ date: w.date, kg: w.kg, trendKg: Math.round(w.trend * 10) / 10 })),
  }),
  tool({
    name: 'get_profile',
    title: 'Profile and goal',
    description:
      'The person’s profile: sex, birth year, height, activity, goal (lose, maintain, gain), rate in kg per week, target weight, protein and fiber minimums, and how the calorie target is set. Null when not set up.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    args: z.object({}),
    run: (c) => c.diary.profile,
  }),
]

/* ---------- write ---------- */

const macro = z.number().check(z.gte(0), z.lte(100_000))
const MACRO = { type: 'number', minimum: 0, maximum: 100_000 }
const MEAL = { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] }
const NAME = { type: 'string', minLength: 1, maxLength: 500 }
const AMOUNT = { type: 'string', maxLength: 200, description: 'The portion, e.g. "2 slices" or "150 g"' }
const grams = (what: string) => ({ ...MACRO, description: `${what}, grams for the whole portion` })

const WRITE_TOOLS = [
  tool({
    name: 'add_food',
    title: 'Log a food',
    description:
      'Adds one food to the diary on a date and meal. Give the calories and macros for the whole portion eaten (not per 100 g); estimate them if the person did not. Returns the saved entry. It is added, never merged: logging the same food twice makes two entries.',
    inputSchema: {
      type: 'object',
      properties: {
        date: DATE,
        meal: MEAL,
        name: NAME,
        amount: AMOUNT,
        kcal: { ...MACRO, description: 'calories for the whole portion' },
        protein: grams('protein'),
        carbs: grams('carbs'),
        fat: grams('fat'),
        fiber: grams('fiber'),
      },
      required: ['date', 'meal', 'name', 'kcal', 'protein', 'carbs', 'fat'],
      additionalProperties: false,
    },
    args: z.object({
      date: dateKey,
      meal: mealSchema,
      name: z.string().check(z.trim(), z.minLength(1), z.maxLength(500)),
      amount: z.optional(z.string().check(z.maxLength(200))),
      kcal: macro,
      protein: macro,
      carbs: macro,
      fat: macro,
      fiber: z.optional(macro),
    }),
    write: {},
    run: async (c, a) => {
      const entry = foodEntrySchema.parse({ ...a, id: uid(), source: 'ai', createdAt: Date.now() })
      await c.ops.putEntry(entry)
      return entry
    },
  }),
  tool({
    name: 'update_food',
    title: 'Change a logged food',
    description:
      'Changes fields of a food already in the diary (find its id with get_day or find_foods). Only the fields given change. Move it to another day or meal with `date` / `meal`. Returns the updated entry.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', minLength: 1 },
        date: DATE,
        meal: MEAL,
        name: NAME,
        amount: AMOUNT,
        kcal: MACRO,
        protein: MACRO,
        carbs: MACRO,
        fat: MACRO,
        fiber: MACRO,
      },
      required: ['id'],
      additionalProperties: false,
    },
    args: z.object({
      id: z.string().check(z.minLength(1)),
      date: optDate,
      meal: z.optional(mealSchema),
      name: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(500))),
      amount: z.optional(z.string().check(z.maxLength(200))),
      kcal: z.optional(macro),
      protein: z.optional(macro),
      carbs: z.optional(macro),
      fat: z.optional(macro),
      fiber: z.optional(macro),
    }),
    write: { idempotent: true },
    run: async (c, { id, ...patch }) => {
      const old = c.diary.entries.find((e) => e.id === id)
      if (!old) throw new Error(`No food with id ${id}`)
      const changes = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
      const entry = foodEntrySchema.parse({ ...old, ...changes })
      await c.ops.putEntry(entry)
      return entry
    },
  }),
  tool({
    name: 'delete_food',
    title: 'Delete a logged food',
    description: 'Removes one food from the diary by its id (from get_day or find_foods). This cannot be undone.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', minLength: 1 } },
      required: ['id'],
      additionalProperties: false,
    },
    args: z.object({ id: z.string().check(z.minLength(1)) }),
    write: { destructive: true, idempotent: true },
    run: async (c, a) => {
      const old = c.diary.entries.find((e) => e.id === a.id)
      if (!old) throw new Error(`No food with id ${a.id}`)
      await c.ops.deleteEntry(a.id)
      return { deleted: old.name, date: old.date, meal: old.meal }
    },
  }),
  tool({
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
    write: { destructive: true, idempotent: true },
    run: async (c, a) => {
      await c.ops.putWeight(a.date, a.kg)
      return a
    },
  }),
  tool({
    name: 'delete_weight',
    title: 'Delete a weigh-in',
    description: 'Removes the weigh-in of one date. This cannot be undone.',
    inputSchema: { type: 'object', properties: { date: DATE }, required: ['date'], additionalProperties: false },
    args: z.object({ date: dateKey }),
    write: { destructive: true, idempotent: true },
    run: async (c, a) => {
      if (!c.diary.weights.some((w) => w.date === a.date)) throw new Error(`No weigh-in on ${a.date}`)
      await c.ops.deleteWeight(a.date)
      return { deleted: a.date }
    },
  }),
  tool({
    name: 'update_profile',
    title: 'Change the profile or goal',
    description:
      'Changes fields of the person’s profile and goal; only the fields given change. This moves their calorie target, so do it only when they asked. Needs a profile already set up in the app.',
    inputSchema: {
      type: 'object',
      properties: {
        sex: { type: 'string', enum: ['male', 'female'] },
        birthYear: { type: 'integer', minimum: 1900, maximum: 2100 },
        heightCm: { type: 'number', minimum: 100, maximum: 250 },
        activity: { type: 'string', enum: ['sedentary', 'light', 'moderate', 'active', 'very'] },
        goal: { type: 'string', enum: ['lose', 'maintain', 'gain'] },
        rate: { type: 'number', minimum: 0, maximum: 2, description: 'kg per week to lose or gain' },
        proteinPerKg: { type: 'number', exclusiveMinimum: 0, maximum: 5, description: 'minimum protein, g per kg' },
        fiberMin: { type: 'number', exclusiveMinimum: 0, maximum: 150, description: 'minimum fiber, g per day' },
        targetWeightKg: { type: 'number', minimum: 20, maximum: 400 },
        tdeeMode: { type: 'string', enum: ['formula', 'measured'] },
        customCalories: { type: 'number', minimum: 500, maximum: 10000, description: 'a fixed daily calorie target' },
      },
      additionalProperties: false,
    },
    args: z.object({
      sex: z.optional(z.enum(['male', 'female'])),
      birthYear: z.optional(z.int().check(z.gte(1900), z.lte(2100))),
      heightCm: z.optional(z.number().check(z.gte(100), z.lte(250))),
      activity: z.optional(z.enum(['sedentary', 'light', 'moderate', 'active', 'very'])),
      goal: z.optional(z.enum(['lose', 'maintain', 'gain'])),
      rate: z.optional(z.number().check(z.gte(0), z.lte(2))),
      proteinPerKg: z.optional(z.number().check(z.positive(), z.lte(5))),
      fiberMin: z.optional(z.number().check(z.positive(), z.lte(150))),
      targetWeightKg: z.optional(z.number().check(z.gte(20), z.lte(400))),
      tdeeMode: z.optional(z.enum(['formula', 'measured'])),
      customCalories: z.optional(z.number().check(z.gte(500), z.lte(10000))),
    }),
    write: { destructive: true, idempotent: true },
    run: async (c, a) => {
      if (!c.diary.profile) throw new Error('No profile yet: it is set up in the app (Settings)')
      const profile = profileSchema.parse({ ...c.diary.profile, ...a })
      await c.ops.putProfile(profile)
      return profile
    },
  }),
]

/** Diary reads, then the research reads. */
export const READ_ONLY_TOOLS: readonly Tool[] = [...READ_TOOLS, ...RESEARCH_TOOLS]
/** Read tools, then the ones that change the diary. */
export const ALL_TOOLS: readonly Tool[] = [...READ_ONLY_TOOLS, ...WRITE_TOOLS]
export const toolsFor = (write: boolean) => (write ? ALL_TOOLS : READ_ONLY_TOOLS)
