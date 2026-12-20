/** Diary reads: a day, a period, weigh-ins, foods and the profile, as slices, never the whole diary. */
import { z } from 'zod/mini'
import { addDays, daysBetween } from '../date'
import { dayReport, findFoods, rangeReport } from '../insights'
import { weightTrend } from '../tdee'
import { shownProfile } from '../../types'
import { tool, DATE, optDate, MAX_PERIOD_DAYS, lastDay, type Tool } from './core'

export const READ_TOOLS: readonly Tool[] = [
  tool({
    name: 'get_day',
    title: 'One day of the diary',
    description:
      'Everything eaten on one day, by meal (each food has an id), with calories, protein, carbs, fat and fiber; the day’s totals next to their TDEE and their minimum protein and fiber (there is no calorie target), with protein in g per kg of body weight (proteinGPerKg) and whether it meets their g/kg minimum (default 1.6); their profile and goal; the average of the 7 days before; and their Thoughts for the day (free text they wrote about the day, e.g. how hungry they felt; null when none). Without a date: today, or the latest day in the diary.',
    inputSchema: { type: 'object', properties: { date: DATE }, additionalProperties: false },
    args: z.object({ date: optDate }),
    run: (c, a) => dayReport(c.diary, a.date ?? lastDay(c)),
  }),
  tool({
    name: 'get_period',
    title: 'A period of the diary',
    description:
      'Daily totals next to TDEE (there is no calorie target) for a period of at most 3650 days (weekly averages above 120 logged days), the daily average (with protein in g per kg of body weight against their g/kg minimum), average calories per meal, the weight trend, the foods that gave the most calories, and every Thoughts for the day note in the period (date and the person’s free text about that day: hunger, coping, how it went), oldest first. Defaults: the 30 days ending today (or on the latest day in the diary).',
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
      'The person’s profile: sex, birth year, height, activity, goal (lose, maintain, gain), goal weight, protein and fiber minimums, and whether TDEE comes from the formula or is measured. There is no calorie target. Null when not set up.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    args: z.object({}),
    run: (c) => (c.diary.profile ? shownProfile(c.diary.profile) : null),
  }),
]
