/**
 * Compact, read-only summaries of a diary for an AI to reason over: one day, or a range of days. The same summaries
 * feed the in-app Ask sheet (sent to the user's AI provider) and the MCP tools on the server (worker/mcp.ts).
 */
import type { DataSnapshot, FoodEntry, Macros, Profile } from '../types'
import { MEALS } from '../types'
import { addDays, daysBetween, rangeKeys } from './date'
import { round1, sumMacros } from './macros'
import { meetsProteinMin, proteinPerKg } from './protein'
import { ageFromBirthYear, computeTargets, totalsByDay, weightTrend } from './tdee'

type Diary = Pick<DataSnapshot, 'entries' | 'weights' | 'profile' | 'notes'>

/** Above this many days a range is summarised per week, so the prompt stays small. */
const MAX_DAILY_ROWS = 120

const r0 = (v: number) => Math.round(v)

const macros = (m: Macros) => ({
  kcal: r0(m.kcal),
  protein: round1(m.protein),
  carbs: round1(m.carbs),
  fat: round1(m.fat),
  fiber: round1(m.fiber ?? 0),
})

function average(list: Macros[]) {
  const s = sumMacros(list)
  const k = Math.max(1, list.length)
  return macros({ kcal: s.kcal / k, protein: s.protein / k, carbs: s.carbs / k, fat: s.fat / k, fiber: s.fiber / k })
}

function aboutMe(profile: Profile | null, d: Diary, at: string) {
  const trend = weightTrend(d.weights.filter((w) => w.date <= at)).at(-1)
  if (!profile) return { profile: 'not set up', weightKg: trend ? round1(trend.trend) : null }
  return {
    sex: profile.sex,
    age: ageFromBirthYear(profile.birthYear, at),
    heightCm: profile.heightCm,
    activity: profile.activity,
    goal: profile.goal,
    ...(profile.goal === 'maintain' ? {} : { rateKgPerWeek: profile.rate, goalWeightKg: profile.targetWeightKg }),
    weightKg: trend ? round1(trend.trend) : null,
  }
}

function targetsAt(d: Diary, at: string, daily?: Map<string, Macros>) {
  const t = computeTargets(d.profile, d.entries, d.weights, at, daily)
  return {
    weightKg: t.weightKg ? round1(t.weightKg) : null,
    kcal: t.kcal,
    proteinMinG: r0(t.protein),
    proteinMinGPerKg: t.proteinPerKg,
    fiberMinG: r0(t.fiber),
    tdee: r0(t.tdee),
    tdeeSource: t.tdeeSource,
    measuredTdee: t.adaptive ? r0(t.adaptive.tdee) : null,
  }
}

/** Protein in g per kg of the body weight the targets use, and whether that meets the minimum. */
function proteinVsWeight(protein: number, t: ReturnType<typeof targetsAt>) {
  const perKg = proteinPerKg(protein, t.weightKg)
  return { proteinGPerKg: perKg, proteinMinMet: perKg === null ? null : meetsProteinMin(perKg, t.proteinMinGPerKg) }
}

const food = (e: FoodEntry) => ({ id: e.id, name: e.name, ...(e.amount ? { amount: e.amount } : {}), ...macros(e) })

/** One day: every food by meal, totals against the targets, and the week before it for comparison. */
export function dayReport(d: Diary, date: string) {
  const day = d.entries.filter((e) => e.date === date).toSorted((a, b) => a.createdAt - b.createdAt)
  const daily = totalsByDay(d.entries)
  const before = rangeKeys(addDays(date, -7), addDays(date, -1)).flatMap((k) => {
    const m = daily.get(k)
    return m && m.kcal > 0 ? [m] : []
  })
  const targets = targetsAt(d, date, daily)
  const totals = macros(sumMacros(day))
  return {
    date,
    me: aboutMe(d.profile, d, date),
    targets,
    totals: { ...totals, ...proteinVsWeight(totals.protein, targets) },
    meals: Object.fromEntries(MEALS.map((meal) => [meal, day.filter((e) => e.meal === meal).map(food)])),
    previous7Days: { loggedDays: before.length, dailyAverage: before.length ? average(before) : null },
    thoughtsForTheDay: d.notes?.find((n) => n.date === date)?.text ?? null,
  }
}

/** A range of days: daily (or weekly) totals against the target, averages, weight trend and the most eaten foods. */
export function rangeReport(d: Diary, from: string, to: string) {
  const daily = totalsByDay(d.entries)
  const keys = rangeKeys(from, to)
  const logged = keys.filter((k) => (daily.get(k)?.kcal ?? 0) > 0)
  const rows = logged.map((k) => ({ date: k, ...macros(daily.get(k)!), target: targetsAt(d, k, daily).kcal }))
  const weekly = rows.length > MAX_DAILY_ROWS
  const weeks = new Map<number, typeof rows>()
  for (const r of rows) {
    const w = Math.floor(daysBetween(from, r.date) / 7)
    weeks.set(w, [...(weeks.get(w) ?? []), r])
  }
  const weekRows = [...weeks.values()].map((week) => ({
    weekFrom: week[0]?.date,
    loggedDays: week.length,
    ...average(week),
    target: r0(week.reduce((s, r) => s + r.target, 0) / week.length),
  }))

  const inRange = d.entries.filter((e) => e.date >= from && e.date <= to)
  const foods = new Map<string, { name: string; times: number; kcal: number }>()
  for (const e of inRange) {
    const key = e.name.trim().toLowerCase()
    const f = foods.get(key) ?? { name: e.name.trim(), times: 0, kcal: 0 }
    f.times++
    f.kcal += e.kcal
    foods.set(key, f)
  }
  const totalKcal = inRange.reduce((s, e) => s + e.kcal, 0)
  const topFoods = [...foods.values()]
    .toSorted((a, b) => b.kcal - a.kcal)
    .slice(0, 15)
    .map((f) => ({ name: f.name, times: f.times, kcalShare: totalKcal ? round1((f.kcal / totalKcal) * 100) : 0 }))

  const trend = weightTrend(d.weights).filter((w) => w.date >= from && w.date <= to)
  const first = trend[0]
  const last = trend.at(-1)
  const byMeal = Object.fromEntries(
    MEALS.map((meal) => [
      meal,
      r0(inRange.filter((e) => e.meal === meal).reduce((s, e) => s + e.kcal, 0) / Math.max(1, logged.length)),
    ]),
  )

  const targetsNow = targetsAt(d, to, daily)
  const dailyAverage = logged.length ? average(logged.map((k) => daily.get(k)!)) : null
  return {
    from,
    to,
    me: aboutMe(d.profile, d, to),
    targetsNow,
    daysInRange: keys.length,
    loggedDays: logged.length,
    dailyAverage: dailyAverage && { ...dailyAverage, ...proteinVsWeight(dailyAverage.protein, targetsNow) },
    averageKcalByMeal: byMeal,
    daysOverTarget: rows.filter((r) => r.kcal > r.target).length,
    weight:
      first && last
        ? {
            weighIns: trend.length,
            trendStartKg: round1(first.trend),
            trendEndKg: round1(last.trend),
            changeKg: round1(last.trend - first.trend),
          }
        : null,
    topFoodsByCalories: topFoods,
    thoughtsForTheDay: (d.notes ?? [])
      .filter((n) => n.date >= from && n.date <= to)
      .toSorted((a, b) => a.date.localeCompare(b.date)),
    ...(weekly ? { weeks: weekRows } : { days: rows }),
  }
}

/** Every logged food whose name contains the text, newest first (for "when did I last eat…"). */
export function findFoods(d: Diary, text: string, limit = 50) {
  const q = text.trim().toLowerCase()
  if (!q) return []
  return d.entries
    .filter((e) => e.name.toLowerCase().includes(q))
    .toSorted((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, limit)
    .map((e) => ({ date: e.date, meal: e.meal, ...food(e) }))
}
