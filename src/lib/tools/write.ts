/** Tools that change the diary: food entries, weigh-ins and the profile, checked with the app's own schemas. */
import { z } from 'zod/mini'
import { dateKey, foodEntrySchema, mealSchema, NOTE_MAX, profileSchema } from '../../schema'
import { shownProfile } from '../../types'
import { uid } from '../uid'
import { tool, DATE, optDate, type Tool } from './core'

const macro = z.number().check(z.gte(0), z.lte(100_000))
const MACRO = { type: 'number', minimum: 0, maximum: 100_000 }
const MEAL = { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] }
const NAME = {
  type: 'string',
  minLength: 1,
  maxLength: 500,
  description: 'Food name in the original language, never translated',
}
const AMOUNT = {
  type: 'string',
  maxLength: 200,
  description: 'Portion in the original language, e.g. "שתי פרוסות" or "2 slices"',
}
const grams = (what: string) => ({ ...MACRO, description: `${what}, grams for the whole portion` })

export const WRITE_TOOLS: readonly Tool[] = [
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
      properties: { date: DATE, kg: { type: 'number', minimum: 20, maximum: 400 } },
      required: ['date', 'kg'],
      additionalProperties: false,
    },
    args: z.object({ date: dateKey, kg: z.number().check(z.gte(20), z.lte(400)) }),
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
    name: 'set_day_thoughts',
    title: 'Write the Thoughts for the day',
    description: `Saves the person’s Thoughts for the day for a date: free text about the day (how hungry they felt, how they coped, how it went), up to ${NOTE_MAX} characters. It replaces that day’s text, so to add to it, read it with get_day and send the whole new text. Empty text removes it.`,
    inputSchema: {
      type: 'object',
      properties: { date: DATE, text: { type: 'string', maxLength: NOTE_MAX } },
      required: ['date', 'text'],
      additionalProperties: false,
    },
    args: z.object({ date: dateKey, text: z.string().check(z.maxLength(NOTE_MAX)) }),
    write: { destructive: true, idempotent: true },
    run: async (c, a) => {
      const text = a.text.trim()
      await c.ops.putNote(a.date, text)
      return text ? { date: a.date, text } : { deleted: a.date }
    },
  }),
  tool({
    name: 'update_profile',
    title: 'Change the profile or goal',
    description:
      'Changes fields of the person’s profile and goal; only the fields given change. Do it only when they asked. Needs a profile already set up in the app.',
    inputSchema: {
      type: 'object',
      properties: {
        sex: { type: 'string', enum: ['male', 'female'] },
        birthYear: { type: 'integer', minimum: 1900, maximum: 2100 },
        heightCm: { type: 'number', minimum: 100, maximum: 250 },
        activity: { type: 'string', enum: ['sedentary', 'light', 'moderate', 'active', 'very'] },
        goal: { type: 'string', enum: ['lose', 'maintain', 'gain'] },
        proteinPerKg: { type: 'number', exclusiveMinimum: 0, maximum: 5, description: 'minimum protein, g per kg' },
        fiberMin: { type: 'number', exclusiveMinimum: 0, maximum: 150, description: 'minimum fiber, g per day' },
        targetWeightKg: { type: 'number', minimum: 20, maximum: 400 },
        tdeeMode: { type: 'string', enum: ['formula', 'measured'] },
      },
      additionalProperties: false,
    },
    args: z.object({
      sex: z.optional(z.enum(['male', 'female'])),
      birthYear: z.optional(z.int().check(z.gte(1900), z.lte(2100))),
      heightCm: z.optional(z.number().check(z.gte(100), z.lte(250))),
      activity: z.optional(z.enum(['sedentary', 'light', 'moderate', 'active', 'very'])),
      goal: z.optional(z.enum(['lose', 'maintain', 'gain'])),
      proteinPerKg: z.optional(z.number().check(z.positive(), z.lte(5))),
      fiberMin: z.optional(z.number().check(z.positive(), z.lte(150))),
      targetWeightKg: z.optional(z.number().check(z.gte(20), z.lte(400))),
      tdeeMode: z.optional(z.enum(['formula', 'measured'])),
    }),
    write: { destructive: true, idempotent: true },
    run: async (c, a) => {
      if (!c.diary.profile) throw new Error('No profile yet: it is set up in the app (Settings)')
      const profile = profileSchema.parse({ ...c.diary.profile, ...a })
      await c.ops.putProfile(profile)
      return shownProfile(profile)
    },
  }),
  tool({
    name: 'send_feedback',
    title: 'Send feedback to Kal',
    description:
      'Opens a potentially public GitHub issue. Only send feedback explicitly requested by the user. Show the exact message and ask for confirmation first. Never include private diary or account data.',
    inputSchema: {
      type: 'object',
      properties: {
        message: { type: 'string', minLength: 1, maxLength: 2000 },
        confirmed: { type: 'boolean', const: true },
      },
      required: ['message', 'confirmed'],
      additionalProperties: false,
    },
    args: z.object({
      message: z.string().check(z.trim(), z.minLength(1), z.maxLength(2000)),
      confirmed: z.literal(true),
    }),
    write: { external: true },
    run: async (c, a) => ({ issue: await c.ops.feedback(a.message) }),
  }),
]
